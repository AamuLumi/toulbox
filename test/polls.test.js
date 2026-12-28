import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { ButtonStyle, Collection, ComponentType, ModalSubmitFields } from 'discord.js';
import { POLL } from '../src/commands.js';
import { handleInteraction } from '../src/handlers.js';
import { DEFAULT_LANGUAGE, locales, setLanguage } from '../src/i18n.js';
import { PollStore } from '../src/poll-store.js';

const MINUTE = 60_000;
const ITEMS = 'Red\nGreen\nBlue';

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

/** Users are described by their ID; `roles` gives them roles. */
async function setup({ roles = {} } = {}) {
  const file = join(await mkdtemp(join(tmpdir(), 'bot-')), 'polls.json');
  const polls = await PollStore.open(file);
  const hiddenFrom = new Set();
  const channel = {
    id: '10',
    sent: [],
    edits: [],
    isSendable: () => true,
    isThread: () => false,
    permissionsFor: (member) => ({ has: () => !hiddenFrom.has(member.id) }),
    messages: { edit: async (id, payload) => channel.edits.push(payload) },
    async send(payload) {
      this.sent.push(payload);
      return {
        id: String(100 + this.sent.length),
        url: `https://discord.test/${this.sent.length}`,
      };
    },
  };
  const client = { channels: { fetch: async () => channel } };

  const run = async (user, extra) => {
    const interaction = {
      client,
      channel,
      guild: {
        channels: { cache: new Map([['10', channel]]) },
        roles: { cache: new Map([['5', {}]]) },
      },
      user: { id: user, tag: user },
      member: {
        id: user,
        permissions: { has: () => user === 'admin' },
        roles: { cache: new Map((roles[user] ?? []).map((id) => [id, {}])) },
      },
      inCachedGuild: () => true,
      isAutocomplete: () => false,
      isRoleSelectMenu: () => false,
      isButton: () => false,
      isModalSubmit: () => false,
      isCommand: () => false,
      isChatInputCommand: () => false,
      async deferUpdate() {
        this.deferred = true;
      },
      async deferReply() {
        this.deferred = true;
      },
      async deleteReply() {},
      async showModal(modal) {
        assert.ok(!this.deferred, 'a modal must be the first response');
        this.answer = modal.toJSON();
      },
      async reply(payload) {
        this.answer = payload;
      },
      async editReply(payload) {
        this.answer = typeof payload === 'string' ? { content: payload } : payload;
      },
      async respond(choices) {
        this.answer = choices;
      },
      ...extra,
    };
    await handleInteraction(interaction, { polls });
    return interaction.answer;
  };
  const optionsOf = (subcommand, options) => ({
    getSubcommand: () => subcommand,
    getString: () => null,
    getInteger: (name) => options[name] ?? null,
  });
  const command = (user, subcommand, options = {}) =>
    run(user, {
      commandName: POLL,
      isCommand: () => true,
      isChatInputCommand: () => true,
      options: optionsOf(subcommand, options),
    });
  const suggest = (user, subcommand, typed = '') =>
    run(user, {
      commandName: POLL,
      isAutocomplete: () => true,
      options: { ...optionsOf(subcommand, {}), getFocused: () => typed },
    });
  /** Submits a modal as Discord would, through discord.js's own field reader. */
  const submit = (user, settings, values = {}) => {
    const { title = 'Color?', description = '', items = ITEMS, voters = [] } = values;
    const text = (id, value) => ({ type: ComponentType.TextInput, customId: id, value });
    const components = [
      text('title', title),
      text('description', description),
      text('items', items),
      {
        type: ComponentType.RoleSelect,
        customId: 'roles',
        values: voters,
        ...(voters.length && { roles: new Collection(voters.map((id) => [id, { id }])) }),
      },
      text('settings', settings),
    ].map((component) => ({ type: ComponentType.Label, component }));
    return run(user, {
      customId: 'poll',
      isModalSubmit: () => true,
      fields: new ModalSubmitFields(components),
    });
  };
  const click = (user, customId) => run(user, { customId, isButton: () => true });
  return { file, polls, channel, hiddenFrom, command, suggest, submit, click };
}

const embedOf = (message) => message.embeds[0].toJSON();
const buttonsOf = (message) => message.components.flatMap((row) => row.toJSON().components);
const blueOf = (message) =>
  buttonsOf(message)
    .filter(({ style }) => style === ButtonStyle.Primary)
    .map(({ label }) => label);

/** Lets the background update of the public message finish. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

test('create opens a valid modal in all languages', async () => {
  const { command } = await setup();
  for (const language of Object.keys(locales)) {
    setLanguage(language);
    const modal = await command('alice', 'create'); // the builders check Discord's limits
    assert.equal(modal.custom_id, 'poll');
    assert.ok(modal.components.length <= 5);
    assert.equal(
      modal.components.at(-1).component.value,
      'votesDisplayedDuringVote:false votersDisplayedAtEnd:false duration:0 votes:1',
    );
  }
});

test('polls get increasing IDs, kept after a restart', async () => {
  const { file, polls, channel, submit } = await setup();
  assert.match((await submit('alice', '')).content, /Poll #1 started/);
  await submit('alice', '');
  assert.deepEqual(
    polls.open.map(({ id }) => id),
    [1, 2],
  );
  assert.equal(embedOf(channel.sent[1]).footer.text, 'Poll #2');
  const reopened = await PollStore.open(file);
  assert.equal((await reopened.add({})).id, 3);
});

test('an invalid modal publishes nothing and gives the text back', async () => {
  const { polls, channel, submit } = await setup();
  const lines = (count, text = 'item') => Array.from({ length: count }, (_, i) => `${text}${i}`);
  for (const [values, message] of [
    [{ items: 'Red\n\n red ' }, /at least 2 different/],
    [{ items: lines(21).join('\n') }, /at most 20 items, and yours has 21/],
    [{ items: `Red\n${'x'.repeat(81)}` }, /over 80 characters/],
    [{ title: ' ' }, /title cannot be empty/],
    [{ description: 'd'.repeat(1000), items: lines(20, '~'.repeat(78)).join('\n') }, /too long/],
  ]) {
    const answer = await submit('alice', '', values);
    assert.match(answer.content, message);
    assert.ok(answer.files[0].attachment.toString().includes(values.items ?? ITEMS));
  }
  assert.equal(channel.sent.length, 0);
  assert.equal(polls.all.length, 0);
});

test('settings are read from one field, with defaults for missing ones', async () => {
  const { polls, submit } = await setup();
  for (const [text, expected] of [
    ['', [false, 0, 1]],
    ['votesDisplayedDuringVote:true duration:10 votes:2', [true, 10, 2]],
    [' VOTES : 3,  duration: 5 ', [false, 5, 3]],
    ['votes:20', [false, 0, 3]], // no more votes than items
  ]) {
    await submit('alice', text);
    const { showVotes, duration, maxVotes } = polls.all.at(-1);
    assert.deepEqual([showVotes, duration, maxVotes], expected);
  }

  const { length } = polls.all;
  for (const text of [
    'votes:0',
    'votes:21',
    'duration:10081',
    'duration:-1',
    'duration:1.5',
    'duration:',
    'duration',
    'vote:2',
    'constructor:1',
    'votesDisplayedDuringVote:yes',
    'votersDisplayedAtEnd:1',
    'votesDisplayedDuringVote:constructor',
  ]) {
    for (const language of Object.keys(locales)) {
      setLanguage(language);
      const answer = await submit('alice', `votes:1 ${text}`);
      assert.ok(answer.content.includes(`\`${text.toLowerCase()}\``), text);
      assert.match(answer.content, /votesDisplayedDuringVote:true duration:10 votes:3/);
      assert.ok(answer.files[0].attachment.toString().endsWith(text));
    }
  }
  assert.equal(polls.all.length, length);
});

test('with one vote per member, another choice replaces the first', async () => {
  const { channel, submit, click } = await setup();
  await submit('alice', '', { description: 'Pick *one*' });
  assert.match(embedOf(channel.sent[0]).description, /^Pick \*one\*\n\n- Red\n- Green\n- Blue\n\n/);
  assert.deepEqual(blueOf(await click('bob', 'vote:1:0')), ['Red']);
  assert.deepEqual(blueOf(await click('bob', 'vote:1:2')), ['Blue']);
  assert.deepEqual(blueOf(await click('bob', 'vote:1:2')), []);
});

test('the number of votes per member is limited', async () => {
  const { polls, submit, click } = await setup();
  await submit('alice', 'duration:0 votes:2');
  await click('bob', 'vote:1:0');
  const full = await click('bob', 'vote:1:1');
  assert.deepEqual(blueOf(full), ['Red', 'Green']);
  assert.deepEqual(
    buttonsOf(full).map(({ disabled }) => disabled),
    [false, false, true],
  );
  await click('bob', 'vote:1:2'); // from an older ballot
  assert.deepEqual(polls.find(1).votes, [{ userId: 'bob', choices: [0, 1] }]);
});

test('hidden votes only show who voted, in order of first vote', async () => {
  const { channel, submit, click } = await setup();
  await submit('alice', '');
  await click('bob', 'vote:1:2');
  await click('carol', 'vote:1:0');
  await settle();
  const embed = embedOf(channel.edits.at(-1));
  assert.deepEqual(embed.fields, [{ name: 'Already voted (2)', value: '<@bob>, <@carol>' }]);
  assert.match(embed.description, /- Red\n- Green\n- Blue\n/);

  // Changing a hidden vote must not even cause an update.
  const { length } = channel.edits;
  await click('bob', 'vote:1:1');
  await settle();
  assert.equal(channel.edits.length, length);
});

test('visible votes are updated during the poll', async () => {
  const { channel, submit, click } = await setup();
  await submit('alice', 'votesDisplayedDuringVote:true');
  await click('bob', 'vote:1:2');
  await click('bob', 'vote:1:1');
  await settle();
  assert.match(
    embedOf(channel.edits.at(-1)).description,
    /- Red: 0 votes\n- Green: 1 vote\n- Blue: 0 votes\n/,
  );
});

test('simultaneous votes share updates, and none lands after the end', async () => {
  const { channel, submit, click, command } = await setup();
  await submit('alice', '');
  const waiting = [];
  channel.messages.edit = (id, payload) =>
    new Promise((resolve) => {
      waiting.push(() => {
        channel.edits.push(payload);
        resolve();
      });
    });
  for (const user of ['a', 'b', 'c', 'd']) await click(user, 'vote:1:0');
  await settle();
  assert.equal(waiting.length, 1);
  waiting.shift()();
  await settle();
  assert.equal(waiting.length, 1);

  const closing = command('alice', 'close', { id: 1 });
  await new Promise((resolve) => setTimeout(resolve, 20)); // real file writes
  waiting.shift()();
  await new Promise((resolve) => setTimeout(resolve, 20));
  waiting.shift()();
  await closing;
  assert.equal(waiting.length, 0);
  assert.deepEqual(channel.edits.at(-1).components, []);
  assert.equal(embedOf(channel.edits.at(-1)).fields[0].name, 'Already voted (4)');
});

test('only the chosen roles can vote, even for an admin', async () => {
  const { polls, channel, submit, click } = await setup({ roles: { bob: ['5'] } });
  await submit('alice', '', { voters: ['5'] });
  assert.deepEqual(embedOf(channel.sent[0]).fields, [{ name: 'Who can vote', value: '<@&5>' }]);
  assert.match((await click('admin', 'ballot:1')).content, /None of your roles/);
  assert.match((await click('admin', 'vote:1:0')).content, /None of your roles/);
  await click('bob', 'vote:1:0');
  assert.deepEqual(polls.find(1).votes, [{ userId: 'bob', choices: [0] }]);
});

test('close publishes the results and erases the votes', async () => {
  const { polls, channel, submit, click, command } = await setup();
  await submit('alice', '');
  await click('bob', 'vote:1:1');
  assert.match((await command('bob', 'close', { id: 1 })).content, /Only the member who started/);
  await command('alice', 'close', { id: 1 });
  const results = embedOf(channel.sent[1]);
  assert.equal(results.title, 'Results: Color?');
  assert.equal(
    results.description,
    '1 member voted.\n\n- 🏆 Green: 1 vote\n- Red: 0 votes\n- Blue: 0 votes',
  );
  assert.deepEqual(polls.find(1).votes, []);
  assert.match((await command('alice', 'close', { id: 1 })).content, /over/);
  assert.match((await command('alice', 'close', { id: 9 })).content, /could not find/);
  assert.match((await click('bob', 'vote:1:0')).content, /over/);
});

test('results can show who voted for each item, and voters are told', async () => {
  const { channel, submit, click, command } = await setup();
  await submit('alice', 'votersDisplayedAtEnd:true votes:2');
  assert.match(embedOf(channel.sent[0]).description, /The results will show who voted for what/);
  await click('bob', 'vote:1:2');
  await click('carol', 'vote:1:2');
  await click('carol', 'vote:1:0');
  await settle();
  // Not before the end.
  assert.doesNotMatch(embedOf(channel.edits.at(-1)).description, /<@/);
  await command('alice', 'close', { id: 1 });
  assert.equal(
    embedOf(channel.sent[1]).description,
    '2 members voted.\n\n- 🏆 Blue: 2 votes\n  <@bob>, <@carol>\n- Red: 1 vote\n  <@carol>\n- Green: 0 votes',
  );
});

test('voters in the results share the space of one message', async () => {
  const { polls, channel, submit, command } = await setup();
  const user = (i) => String(1234567890123450000n + BigInt(i));
  const settings = 'votersDisplayedAtEnd:true';

  await submit('alice', settings);
  polls.find(1).votes = Array.from({ length: 500 }, (_, i) => ({
    userId: user(i),
    choices: [i < 3 ? 0 : 1],
  }));
  await command('alice', 'close', { id: 1 });
  const { description } = embedOf(channel.sent.at(-1));
  assert.ok(description.length > 3900 && description.length <= 4096);
  assert.match(description, /<@\d+> and \d+ more\n- Red: 3 votes\n  <@\d+>, <@\d+>, <@\d+>\n/);

  for (const character of ['x', '~']) {
    const items = Array.from({ length: 20 }, (_, i) => `${10 + i}${character.repeat(78)}`);
    await submit('alice', settings, { items: items.join('\n') });
    const poll = polls.all.at(-1);
    poll.votes = Array.from({ length: 2000 }, (_, i) => ({ userId: user(i), choices: [i % 20] }));
    await command('alice', 'close', { id: poll.id });
    assert.ok(embedOf(channel.sent.at(-1)).description.length <= 4096);
  }
});

test('a poll without duration stays open, others end on time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { polls, submit } = await setup();
  await submit('alice', '');
  await submit('alice', 'duration:5 votes:1');
  t.mock.timers.tick(7 * 24 * 60 * MINUTE);
  for (let i = 0; i < 1000 && polls.open.length > 1; i++) await settle();
  assert.deepEqual(
    polls.open.map(({ id }) => id),
    [1],
  );
});

test('clone fills in the modal, for open and closed polls', async () => {
  const { polls, submit, command } = await setup();
  const settings = 'votesDisplayedDuringVote:true votersDisplayedAtEnd:true duration:30 votes:2';
  await submit('alice', settings, { description: 'Hi', voters: ['5', 'deleted'] });
  await command('alice', 'close', { id: 1 });
  const modal = await command('bob', 'clone', { id: 1 });
  const [title, description, items, roles, shown] = modal.components.map(
    (label) => label.component,
  );
  assert.deepEqual([title.value, description.value, items.value], ['Color?', 'Hi', ITEMS]);
  assert.deepEqual(roles.default_values, [{ id: '5', type: 'role' }]);
  assert.equal(shown.value, settings);
  assert.equal(polls.all.length, 1); // nothing is created before submission
});

test('suggestions show IDs and titles of the polls the member can use', async () => {
  const { hiddenFrom, submit, suggest, command } = await setup();
  await submit('alice', '');
  await submit('bob', '', { title: 'x'.repeat(120) });
  await submit('alice', '', { title: 'Lunch?' });
  await command('alice', 'close', { id: 1 });
  const ids = async (...args) => (await suggest(...args)).map(({ value }) => value);

  assert.deepEqual(await suggest('alice', 'close'), [{ name: '#3 Lunch?', value: 3 }]);
  assert.deepEqual(await ids('admin', 'close'), [3, 2]);
  assert.deepEqual(await ids('carol', 'close'), []);
  assert.deepEqual(await ids('carol', 'clone'), [3, 2, 1]);
  assert.deepEqual(await ids('carol', 'clone', 'color'), [1]);
  assert.deepEqual(await ids('carol', 'clone', '#2'), [2]);
  assert.ok((await suggest('carol', 'clone')).every(({ name }) => name.length <= 100));

  hiddenFrom.add('carol');
  assert.deepEqual(await ids('carol', 'clone'), []);
  assert.match((await command('admin', 'clone', { id: 9 })).content, /could not find/);
});

test('the largest poll fits in Discord limits', async () => {
  const roles = Array.from({ length: 25 }, (_, i) => `12345678901234567${10 + i}`);
  const { polls, channel, submit, command } = await setup();
  const items = Array.from({ length: 20 }, (_, i) => `${10 + i}${'x'.repeat(78)}`).join('\n');
  const values = { title: '*'.repeat(120), description: 'd'.repeat(1000), items, voters: roles };
  await submit('alice', 'votesDisplayedDuringVote:true duration:5 votes:3', values);
  polls.find(1).votes = Array.from({ length: 5000 }, (_, i) => ({
    userId: String(1234567890123450000n + BigInt(i)),
    choices: [i % 20],
  }));
  await command('alice', 'close', { id: 1 });
  for (const message of [...channel.sent, ...channel.edits]) {
    const { title, description, fields = [], footer } = embedOf(message);
    const texts = [title, description, footer.text, ...fields.flatMap((f) => [f.name, f.value])];
    assert.ok(texts.join('').length <= 6000);
  }
  assert.match(embedOf(channel.edits.at(-1)).fields[1].value, /and \d+ more$/);
});

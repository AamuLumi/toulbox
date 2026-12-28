import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ButtonStyle } from 'discord.js';
import { WATCHLIST } from '../src/commands.js';
import { handleInteraction } from '../src/handlers.js';
import { PollStore } from '../src/poll-store.js';
import { resumePolls } from '../src/polls.js';
import { WatchlistStore } from '../src/watchlist-store.js';

const MINUTE = 60_000;
let lastId = 0;

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'bot-'));
  const file = join(dir, 'watchlist.json');
  const pollsFile = join(dir, 'polls.json');
  const watchlist = await WatchlistStore.open(file);
  const polls = await PollStore.open(pollsFile);
  const channel = {
    id: '10',
    sent: [],
    edits: [],
    isSendable: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    messages: { edit: async (id, payload) => channel.edits.push({ id, ...payload }) },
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
      id: String(++lastId),
      client,
      channel,
      user: { id: user, tag: user },
      member: { permissions: { has: () => user === 'admin' } },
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
      async deleteReply() {},
      async deferReply(payload) {
        this.deferred = true;
        this.deferPayload = payload;
      },
      async editReply(payload) {
        // Ballots and lists are returned whole, plain messages as text.
        this.answer = payload.components?.length ? payload : (payload.content ?? payload);
      },
      async followUp(payload) {
        this.answer = [this.answer, payload].flat();
      },
      async respond(choices) {
        this.answer = choices;
      },
      ...extra,
    };
    await handleInteraction(interaction, { watchlist, polls });
    return interaction.answer;
  };
  const command = (user, subcommand, options = {}) =>
    run(user, {
      commandName: WATCHLIST,
      isCommand: () => true,
      isChatInputCommand: () => true,
      options: {
        getSubcommand: () => subcommand,
        getString: (name) => options[name] ?? null,
        getInteger: (name) => options[name] ?? null,
      },
    });
  const click = (user, customId) => run(user, { customId, isButton: () => true });
  const suggest = (typed) =>
    run('alice', {
      commandName: WATCHLIST,
      isAutocomplete: () => true,
      options: { getFocused: () => typed },
    });
  const fill = async (count) => {
    for (let i = 1; i <= count; i++) {
      await watchlist.add({ name: `Movie ${i}`, access: 'Netflix', addedBy: 'alice' });
    }
  };
  return { file, pollsFile, watchlist, polls, channel, client, command, click, suggest, fill };
}

const buttonsOf = (message) =>
  message.components.flatMap((row) => row.toJSON().components).map((button) => button.custom_id);
const blueOf = (message) =>
  message.components
    .flatMap((row) => row.toJSON().components)
    .filter((button) => button.style === ButtonStyle.Primary)
    .map((button) => button.label);
const embedOf = (message) => message.embeds[0].toJSON();

/** Lets pending promises and file writes finish while timers are mocked. */
async function waitFor(condition) {
  for (let i = 0; i < 1000 && !condition(); i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.ok(condition());
}

test('items are added, suggested and persisted, without duplicates', async () => {
  const { file, watchlist, command, suggest } = await setup();
  await command('alice', 'add', { name: ' Alien ', access: 'https://example.com' });
  assert.match(await command('bob', 'add', { name: 'ALIEN', access: 'x' }), /already in/);
  assert.match(await command('bob', 'add', { name: ' ', access: 'x' }), /cannot be empty/);
  const expected = [{ name: 'Alien', access: 'https://example.com', addedBy: 'alice' }];
  assert.deepEqual(watchlist.items, expected);
  assert.deepEqual((await WatchlistStore.open(file)).items, expected);
  assert.deepEqual(await suggest('ali'), [{ name: 'Alien', value: 'Alien' }]);
  assert.deepEqual(await suggest('zzz'), []);
});

test('only the member who added an item or an admin can change or remove it', async () => {
  const { watchlist, command, fill } = await setup();
  await fill(2);
  assert.match(await command('bob', 'remove', { name: 'Movie 1' }), /Only the member who added/);
  assert.match(
    await command('bob', 'edit', { name: 'Movie 1', new_name: 'x' }),
    /Only the member who added/,
  );
  assert.deepEqual(
    watchlist.items.map(({ name }) => name),
    ['Movie 1', 'Movie 2'],
  );
  await command('alice', 'remove', { name: 'movie 1' });
  await command('admin', 'remove', { name: 'Movie 2' });
  assert.equal(watchlist.items.length, 0);
  assert.match(await command('alice', 'remove', { name: 'Movie 1' }), /not in the watchlist/);
});

test('edit changes only the given fields', async () => {
  const { watchlist, command, fill } = await setup();
  await fill(2);
  await command('alice', 'edit', { name: 'Movie 1', new_name: 'MOVIE 1' });
  await command('admin', 'edit', { name: 'Movie 1', new_access: 'Arte' });
  assert.deepEqual(watchlist.items[0], { name: 'MOVIE 1', access: 'Arte', addedBy: 'alice' });
  assert.match(await command('alice', 'edit', { name: 'Movie 1' }), /Nothing to change/);
  assert.match(
    await command('alice', 'edit', { name: 'Movie 1', new_name: 'movie 2' }),
    /already in/,
  );
});

test('list shows every item, over several private messages if needed', async () => {
  const { watchlist, command, fill } = await setup();
  assert.match(await command('bob', 'list'), /empty/);
  await fill(2);
  const short = embedOf(await command('bob', 'list'));
  assert.equal(short.title, 'Watchlist (2 items)');
  assert.equal(
    short.description.trim(),
    '- **Movie 1**: Netflix (<@alice>)\n- **Movie 2**: Netflix (<@alice>)',
  );
  for (let i = 0; i < 28; i++) {
    await watchlist.add({ name: `Long ${i}`, access: 'x'.repeat(200), addedBy: 'alice' });
  }
  const messages = await command('bob', 'list');
  assert.equal(messages.length, 2);
  const texts = messages.map((message) => embedOf(message).description);
  assert.ok(texts.every((text) => text.length <= 4096));
  assert.equal(texts.join('').trim().split('\n').length, 30);
});

test('a poll offers at most 15 distinct items and fits in Discord limits', async () => {
  const { watchlist, channel, command, click } = await setup();
  assert.match(await command('alice', 'poll', { duration: 5 }), /empty/);
  for (let i = 10; i < 30; i++) {
    await watchlist.add({ name: `${i}${'*'.repeat(78)}`, access: 'x'.repeat(200), addedBy: 'a' });
  }
  await command('alice', 'poll', { duration: 5 });
  const ballot = await click('alice', buttonsOf(channel.sent[0])[0]);
  assert.equal(new Set(buttonsOf(ballot)).size, 15);
  assert.equal(ballot.components.length, 3);
  await command('alice', 'poll-close');
  const poll = embedOf(channel.sent[0]);
  assert.ok(poll.description.length <= 4096);
  assert.doesNotMatch(JSON.stringify(poll), /xxx/); // where to watch is only in the results
  const { title, description, fields } = embedOf(channel.sent[1]);
  assert.equal(new Set(fields.map(({ name }) => name)).size, 15);
  assert.ok(fields.every(({ value }) => value === 'x'.repeat(200)));
  const texts = [title, description, ...fields.flatMap(({ name, value }) => [name, value])];
  assert.ok(texts.join('').length <= 6000);
});

test('votes stay hidden until the poll ends on time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { polls, channel, command, click, fill } = await setup();
  await fill(3);
  await command('alice', 'poll', { duration: 5 });
  assert.match(await command('bob', 'poll', { duration: 5 }), /already in progress/);
  const [open] = buttonsOf(channel.sent[0]);
  const [first, second] = buttonsOf(await click('alice', open));
  const names = polls.open[0].items.map(({ name }) => name);

  await click('alice', first);
  assert.deepEqual(blueOf(await click('alice', second)), [names[0], names[1]]);
  assert.deepEqual(blueOf(await click('bob', open)), []);
  await click('bob', second);
  assert.deepEqual(blueOf(await click('alice', first)), [names[1]]);
  assert.deepEqual(blueOf(await click('alice', open)), [names[1]]);
  t.mock.timers.tick(5 * MINUTE - 1);
  assert.equal(channel.sent.length, 1);
  // During the poll, only the names of voters are public, in the order of their first vote.
  const during = embedOf(channel.edits.at(-1));
  assert.deepEqual(during.fields, [{ name: 'Already voted (2)', value: '<@alice>, <@bob>' }]);
  assert.doesNotMatch(during.description, /\d votes?\b/);

  t.mock.timers.tick(1);
  await waitFor(() => channel.edits.at(-1).components.length === 0);
  const results = embedOf(channel.sent[1]);
  assert.equal(results.description, '2 members voted.');
  assert.deepEqual(
    results.fields.map(({ name }) => name),
    [`🏆 ${names[1]}: 2 votes`, `${names[0]}: 0 votes`, `${names[2]}: 0 votes`],
  );
  assert.equal(channel.sent[1].reply.messageReference, '101');
  assert.equal(polls.open.length, 0);
  assert.match(await click('alice', first), /over/);
  assert.match(await click('alice', open), /over/);
});

test('poll-close publishes the results once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { polls, channel, command, fill } = await setup();
  assert.match(await command('alice', 'poll-close'), /No poll/);
  await fill(1);
  await command('alice', 'poll', { duration: 5 });
  assert.match(await command('bob', 'poll-close'), /Only the member who started/);
  assert.equal(channel.sent.length, 1);
  await Promise.all([command('alice', 'poll-close'), command('admin', 'poll-close')]);
  assert.equal(channel.sent.length, 2);
  assert.equal(embedOf(channel.sent[1]).description, 'Nobody voted.');

  // The timer of the closed poll must not end the next one.
  t.mock.timers.tick(4 * MINUTE);
  await command('alice', 'poll', { duration: 5 });
  t.mock.timers.tick(MINUTE);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(channel.sent.length, 3);
  assert.equal(polls.open.length, 1);
});

test('a poll that ended during a restart is closed with its votes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { pollsFile, polls, channel, client, command, click, fill } = await setup();
  await fill(1);
  await command('alice', 'poll', { duration: 5 });
  const ballot = await click('alice', buttonsOf(channel.sent[0])[0]);
  await click('alice', buttonsOf(ballot)[0]);

  const reopened = await PollStore.open(pollsFile);
  t.mock.timers.setTime(Date.now() + 10 * MINUTE);
  await polls.close(polls.open[0]); // the first instance has stopped, so its timer must do nothing
  resumePolls(client, reopened);
  t.mock.timers.tick(1);
  await waitFor(() => reopened.open.length === 0);
  assert.equal(embedOf(channel.sent.at(-1)).fields[0].name, '🏆 Movie 1: 1 vote');
});

test('a failure to publish never loses the votes or blocks polls', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { polls, channel, client, command, fill } = await setup();
  await fill(1);
  const { send } = channel;
  const fail = (code) => async () => {
    throw Object.assign(new Error('Discord error'), { code });
  };

  channel.send = fail(50013);
  assert.match(await command('alice', 'poll', { duration: 5 }), /missing permissions/);
  assert.equal(polls.open.length, 0);

  channel.send = send;
  await command('alice', 'poll', { duration: 5 });
  channel.send = fail(50013);
  assert.match(await command('alice', 'poll-close'), /missing permissions/);
  assert.equal(polls.open.length, 1);

  client.channels.fetch = fail(10003);
  assert.match(await command('alice', 'poll-close'), /no longer exists/);
  assert.equal(polls.open.length, 0);
});

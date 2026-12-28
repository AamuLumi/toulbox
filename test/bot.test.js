import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { commands, CREATE, EDIT, PREPARE_EDIT, ROLES } from '../src/commands.js';
import { handleInteraction } from '../src/handlers.js';
import { Store } from '../src/store.js';

const tempFile = async () => join(await mkdtemp(join(tmpdir(), 'bot-')), 'data', 'messages.json');

function setup({ roles = [], admin = false, author = 'bot', content = 'before' } = {}) {
  const message = {
    id: '100',
    channelId: '10',
    url: 'https://discord.test/100',
    author: { id: author },
    content,
    async edit(payload) {
      this.content = payload.content;
      this.lastEdit = payload;
    },
  };
  const channel = {
    id: '10',
    sent: [],
    isSendable: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    messages: { fetch: async () => message },
    async send(payload) {
      this.sent.push(payload);
      return message;
    },
  };
  const base = {
    client: { user: { id: 'bot' } },
    user: { id: '1', tag: 'alice' },
    member: {
      permissions: { has: () => admin },
      roles: { cache: new Map(roles.map((id) => [id, {}])) },
    },
    guild: {
      channels: { fetch: async () => channel },
      roles: { cache: new Map([['5', {}], ['6', {}]]) },
    },
    channel,
    inCachedGuild: () => true,
  };
  const make = (extra) => ({
    ...base,
    replies: [],
    deferred: false,
    replied: false,
    async deferReply() { this.deferred = true; },
    async reply(payload) { this.replies.push(payload); },
    async deleteReply() { this.deleted = true; },
    async editReply(payload) { this.replies.push(payload); },
    async deferUpdate() { this.deferred = true; },
    ...extra,
  });
  const command = (commandName, options) =>
    make({
      commandName,
      targetMessage: message,
      options: { getChannel: () => null, getString: (name) => options?.[name] ?? null },
      isRoleSelectMenu: () => false,
      isCommand: () => true,
      isChatInputCommand: () => options !== undefined,
    });
  const select = (customId, values) =>
    make({
      customId,
      values,
      isRoleSelectMenu: () => true,
      isCommand: () => false,
      isChatInputCommand: () => false,
    });
  return { message, channel, command, select };
}

/** Runs "Edit message" and returns the reference it gives. */
async function getReference(command, store) {
  const prepare = command(PREPARE_EDIT);
  await handleInteraction(prepare, store);
  const [reply] = prepare.replies;
  return (reply.content ?? reply).match(/\d+-\d+-[0-9a-f]{16}/)[0];
}

test('command definitions are valid', () => {
  assert.deepEqual(
    commands.map((command) => command.toJSON().name),
    [CREATE, EDIT, PREPARE_EDIT, ROLES],
  );
});

test('the store persists, even with concurrent writes', async () => {
  const file = await tempFile();
  const store = await Store.open(file);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.setRoles(String(i), [`r${i}`])));
  const reopened = await Store.open(file);
  assert.deepEqual(reopened.getRoles('19'), ['r19']);
  assert.deepEqual(reopened.getRoles('unknown'), []);
});

test('a corrupt file blocks startup without being overwritten', async () => {
  const file = await tempFile();
  await Store.open(file);
  await writeFile(file, '{oops');
  await assert.rejects(Store.open(file), SyntaxError);
  assert.equal(await readFile(file, 'utf8'), '{oops');
});

test('create sends the message without pings and saves the roles', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command } = setup({ admin: true });
  const text = 'hello\nworld';
  await handleInteraction(command(CREATE, { text, roles: '<@&5> <@&6>, <@&5>' }), store);
  assert.deepEqual(channel.sent, [{ content: text, allowedMentions: { parse: [] } }]);
  assert.deepEqual(store.getRoles('100'), ['5', '6']);
});

test('create works without roles', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command } = setup({ admin: true });
  await handleInteraction(command(CREATE, { text: 'hello' }), store);
  assert.equal(channel.sent.length, 1);
  assert.deepEqual(store.getRoles('100'), []);
});

test('create publishes nothing if a role is not recognized, and returns the text', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command } = setup({ admin: true });
  for (const roles of ['@Mods', '<@&5> Mods', '<@&999>']) {
    const sent = command(CREATE, { text: 'hello', roles });
    await handleInteraction(sent, store);
    assert.match(sent.replies[0].content, /could not read `roles`/);
    assert.equal(sent.replies[0].files.length, 1);
  }
  assert.equal(channel.sent.length, 0);
});

test('"Edit message" gives a command containing the current text', async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, content: 'line 1\nline 2' });
  const prepare = command(PREPARE_EDIT);
  await handleInteraction(prepare, store);
  assert.match(
    prepare.replies[0],
    /```\n\/edit message:10-100-[0-9a-f]{16} text:line 1\nline 2\n```$/,
  );
});

test('"Edit message" attaches text that does not fit in a code block', async () => {
  const store = await Store.open(await tempFile());
  for (const content of ['x'.repeat(2000), '```js\ncode\n```']) {
    const { command } = setup({ admin: true, content });
    const prepare = command(PREPARE_EDIT);
    await handleInteraction(prepare, store);
    assert.equal(prepare.replies[0].files[0].attachment.toString(), content);
    assert.match(prepare.replies[0].content, /10-100-[0-9a-f]{16}/);
  }
});

test('an allowed role can edit', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command } = setup({ roles: ['5'] });
  const reference = await getReference(command, store);
  await handleInteraction(command(EDIT, { message: reference, text: 'after' }), store);
  assert.equal(message.content, 'after');
  assert.deepEqual(message.lastEdit.allowedMentions, { parse: [] });
});

test('the edit confirmation is deleted after 10 seconds, but errors stay', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true });
  const reference = await getReference(command, store);
  const edited = command(EDIT, { message: reference, text: 'after' });
  await handleInteraction(edited, store);
  const refused = command(EDIT, { message: reference, text: 'again' });
  await handleInteraction(refused, store);
  t.mock.timers.tick(9_999);
  assert.equal(edited.deleted, undefined);
  t.mock.timers.tick(1);
  assert.equal(edited.deleted, true);
  assert.equal(refused.deleted, undefined);
});

test('a member without an allowed role is refused', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command } = setup({ roles: ['6'] });
  const reference = '10-100-0123456789abcdef';
  for (const sent of [command(PREPARE_EDIT), command(EDIT, { message: reference, text: 'after' })]) {
    await handleInteraction(sent, store);
    assert.match(sent.replies[0].content, /None of your roles/);
  }
  assert.equal(message.content, 'before');
});

test('an invalid reference is refused and returns the text', async () => {
  const store = await Store.open(await tempFile());
  const { message, command } = setup({ admin: true });
  const sent = command(EDIT, { message: '100', text: 'after' });
  await handleInteraction(sent, store);
  assert.match(sent.replies[0].content, /Invalid message reference/);
  assert.equal(sent.replies[0].files.length, 1);
  assert.equal(message.content, 'before');
});

test('a concurrent edit is not overwritten', async () => {
  const store = await Store.open(await tempFile());
  const { message, command } = setup({ admin: true });
  const reference = await getReference(command, store);
  message.content = "Bob's version";
  const sent = command(EDIT, { message: reference, text: "Alice's version" });
  await handleInteraction(sent, store);
  assert.equal(message.content, "Bob's version");
  assert.match(sent.replies[0].content, /has changed since/);
  assert.equal(sent.replies[0].files.length, 1);
});

test("another author's message is refused, even for an admin", async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, author: 'bob' });
  for (const name of [PREPARE_EDIT, ROLES]) {
    const sent = command(name);
    await handleInteraction(sent, store);
    assert.match(sent.replies[0].content, /my own messages/);
  }
});

test('editor roles can be changed, then cleared', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5', 'deleted']);
  const { command, select } = setup({ admin: true });
  const open = command(ROLES);
  await handleInteraction(open, store);
  const menu = open.replies[0].components[0].toJSON().components[0];
  assert.deepEqual(menu.default_values, [{ id: '5', type: 'role' }]);
  await handleInteraction(select(menu.custom_id, ['6']), store);
  assert.deepEqual(store.getRoles('100'), ['6']);
  await handleInteraction(select(menu.custom_id, []), store);
  assert.deepEqual(store.getRoles('100'), []);
});

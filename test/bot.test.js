import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MessageType } from 'discord.js';
import {
  buildCommands,
  EDIT,
  EVENT,
  MESSAGE,
  POLL,
  ROLES,
  SETTING,
  WATCHLIST,
} from '../src/commands.js';
import { handleInteraction, handleMessage } from '../src/handlers.js';
import { Store } from '../src/store.js';

const tempFile = async () => join(await mkdtemp(join(tmpdir(), 'bot-')), 'data', 'messages.json');

// The bot remembers each user's pending edits, so each setup gets its own user.
let lastUserId = 0;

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
    user: { id: String(++lastUserId), tag: 'alice' },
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
    isAutocomplete: () => false,
    isButton: () => false,
    isModalSubmit: () => false,
  };
  const make = (extra) => ({
    ...base,
    replies: [],
    deferred: false,
    replied: false,
    async deferReply() { this.deferred = true; },
    async reply(payload) { this.replies.push(payload); },
    async editReply(payload) { this.replies.push(payload); },
    async deleteReply() { this.replyDeleted = true; },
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
  const reply = (text, extra) => ({
    type: MessageType.Reply,
    client: base.client,
    author: { ...base.user, bot: false },
    member: base.member,
    mentions: { users: new Map([['bot', {}]]) },
    reference: { messageId: '100' },
    channel,
    content: text,
    attachments: new Map(),
    stickers: new Map(),
    notices: [],
    deleted: false,
    async delete() { this.deleted = true; },
    async reply(payload) {
      const notice = { ...payload, deleted: false, async delete() { this.deleted = true; } };
      this.notices.push(notice);
      return notice;
    },
    ...extra,
  });
  return { message, channel, command, select, reply };
}

test('command definitions are valid', () => {
  assert.deepEqual(
    buildCommands().map((command) => command.toJSON().name),
    [MESSAGE, EDIT, ROLES, WATCHLIST, POLL, EVENT, SETTING],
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
  await handleInteraction(command(MESSAGE, { text, roles: '<@&5> <@&6>, <@&5>' }), { store });
  assert.deepEqual(channel.sent, [{ content: text, allowedMentions: { parse: [] } }]);
  assert.deepEqual(store.getRoles('100'), ['5', '6']);
});

test('confirmations disappear after 10 seconds, but not errors', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = await Store.open(await tempFile());
  const { command, select } = setup({ admin: true });
  const created = command(MESSAGE, { text: 'hello' });
  const saved = select('roles:10:100', ['6']);
  const failed = command(MESSAGE, { text: 'hello', roles: 'oops' });
  const shown = command(EDIT);
  for (const sent of [created, saved, failed, shown]) await handleInteraction(sent, { store });
  t.mock.timers.tick(9_999);
  assert.equal(created.replyDeleted, undefined);
  t.mock.timers.tick(1);
  assert.equal(created.replyDeleted, true);
  assert.equal(saved.replyDeleted, true);
  assert.equal(failed.replyDeleted, undefined);
  assert.equal(shown.replyDeleted, undefined);
});

test('create works without roles', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command } = setup({ admin: true });
  await handleInteraction(command(MESSAGE, { text: 'hello' }), { store });
  assert.equal(channel.sent.length, 1);
  assert.deepEqual(store.getRoles('100'), []);
});

test('create publishes nothing if a role is not recognized, and returns the text', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command } = setup({ admin: true });
  for (const roles of ['@Mods', '<@&5> Mods', '<@&999>']) {
    const sent = command(MESSAGE, { text: 'hello', roles });
    await handleInteraction(sent, { store });
    assert.match(sent.replies[0].content, /could not read `roles`/);
    assert.equal(sent.replies[0].files.length, 1);
  }
  assert.equal(channel.sent.length, 0);
});

test('"Edit message" gives the current text to copy', async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, content: 'line 1\nline 2' });
  const show = command(EDIT);
  await handleInteraction(show, { store });
  assert.match(show.replies[0], /```\nline 1\nline 2\n```$/);
});

test('"Edit message" attaches text that does not fit in a code block', async () => {
  const store = await Store.open(await tempFile());
  for (const content of ['x'.repeat(2000), '```js\ncode\n```']) {
    const { command } = setup({ admin: true, content });
    const show = command(EDIT);
    await handleInteraction(show, { store });
    assert.equal(show.replies[0].files[0].attachment.toString(), content);
  }
});

test('a reply from an allowed role replaces the message and is deleted', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, reply } = setup({ roles: ['5'] });
  await handleInteraction(command(EDIT), { store });
  const sent = reply('line 1\nline 2');
  await handleMessage(sent, store);
  assert.deepEqual(message.lastEdit, {
    content: 'line 1\nline 2',
    allowedMentions: { parse: [] },
  });
  assert.equal(sent.deleted, true);
  assert.equal(sent.notices.length, 0);
});

test('a member without an allowed role is refused', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, reply } = setup({ roles: ['6'] });
  const show = command(EDIT);
  await handleInteraction(show, { store });
  assert.match(show.replies[0].content, /None of your roles/);
  const sent = reply('after');
  await handleMessage(sent, store);
  assert.equal(message.content, 'before');
  assert.equal(sent.deleted, false);
  assert.equal(sent.notices.length, 0);
});

test('a role removed after "Edit message" blocks the edit', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, reply } = setup({ roles: ['5'] });
  await handleInteraction(command(EDIT), { store });
  await store.setRoles('100', []);
  const sent = reply('after');
  await handleMessage(sent, store);
  assert.equal(message.content, 'before');
  assert.equal(sent.deleted, false);
  assert.match(sent.notices[0].content, /None of your roles/);
});

test('a reply without "Edit message" first is ignored, including after an edit', async () => {
  const store = await Store.open(await tempFile());
  const { message, command, reply } = setup({ admin: true });
  const assertIgnored = async (sent) => {
    const { content } = message;
    await handleMessage(sent, store);
    assert.equal(message.content, content);
    assert.equal(sent.deleted, false);
    assert.equal(sent.notices.length, 0);
  };
  await assertIgnored(reply('thanks'));
  await handleInteraction(command(EDIT), { store });
  await assertIgnored(reply('hello', { type: MessageType.Default, reference: null }));
  await assertIgnored(reply('hello', { reference: { messageId: '101' } }));
  await handleMessage(reply('after'), store);
  assert.equal(message.content, 'after');
  await assertIgnored(reply('thanks'));
});

test('a pending edit expires after 30 minutes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const store = await Store.open(await tempFile());
  const { message, command, reply } = setup({ admin: true });
  await handleInteraction(command(EDIT), { store });
  t.mock.timers.tick(30 * 60_000 + 1);
  const sent = reply('after');
  await handleMessage(sent, store);
  assert.equal(message.content, 'before');
  assert.match(sent.notices[0].content, /too much time/);
});

test('an unusable reply is kept, with a notice deleted after 10 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = await Store.open(await tempFile());
  const { message, command, reply } = setup({ admin: true });
  await handleInteraction(command(EDIT), { store });
  for (const sent of [
    reply('', { mentions: { users: new Map() } }),
    reply('after', { attachments: new Map([['1', {}]]) }),
    reply('x'.repeat(2001)),
    reply(''),
  ]) {
    await handleMessage(sent, store);
    assert.equal(sent.deleted, false);
    assert.equal(sent.notices.length, 1);
    t.mock.timers.tick(9_999);
    assert.equal(sent.notices[0].deleted, false);
    t.mock.timers.tick(1);
    assert.equal(sent.notices[0].deleted, true);
  }
  // The pending edit survives, so a corrected reply works.
  await handleMessage(reply('after'), store);
  assert.equal(message.content, 'after');
});

test('a missing permission to delete the reply is reported', async (t) => {
  t.mock.method(console, 'error', () => {});
  const store = await Store.open(await tempFile());
  const { message, command, reply } = setup({ admin: true });
  await handleInteraction(command(EDIT), { store });
  const sent = reply('after', {
    async delete() {
      throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
    },
  });
  await handleMessage(sent, store);
  assert.equal(message.content, 'after');
  assert.match(sent.notices[0].content, /Manage Messages/);
});

test('a concurrent edit is not overwritten without warning', async () => {
  const store = await Store.open(await tempFile());
  const { message, command, reply } = setup({ admin: true });
  await handleInteraction(command(EDIT), { store });
  message.content = "Bob's version";
  const sent = reply("Alice's version");
  await handleMessage(sent, store);
  assert.equal(message.content, "Bob's version");
  assert.match(sent.notices[0].content, /has changed since/);
  assert.equal(sent.deleted, false);
  await handleMessage(reply("Alice's version"), store);
  assert.equal(message.content, "Alice's version");
});

test("another author's message is refused, even for an admin", async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, author: 'bob' });
  for (const name of [EDIT, ROLES]) {
    const sent = command(name);
    await handleInteraction(sent, { store });
    assert.match(sent.replies[0].content, /my own messages/);
  }
});

test('editor roles can be changed, then cleared', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5', 'deleted']);
  const { command, select } = setup({ admin: true });
  const open = command(ROLES);
  await handleInteraction(open, { store });
  const menu = open.replies[0].components[0].toJSON().components[0];
  assert.deepEqual(menu.default_values, [{ id: '5', type: 'role' }]);
  await handleInteraction(select(menu.custom_id, ['6']), { store });
  assert.deepEqual(store.getRoles('100'), ['6']);
  await handleInteraction(select(menu.custom_id, []), { store });
  assert.deepEqual(store.getRoles('100'), []);
});

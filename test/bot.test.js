import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { EDIT, PUBLISH, ROLES } from '../src/commands.js';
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
    async editReply(payload) { this.replies.push(payload); },
    async showModal(modal) { this.modal = modal.toJSON(); },
    ...extra,
  });
  const command = (commandName) =>
    make({
      commandName,
      targetMessage: message,
      options: { getChannel: () => null },
      isModalSubmit: () => false,
      isCommand: () => true,
    });
  const submit = (customId, { content, selected } = {}) =>
    make({
      customId,
      isModalSubmit: () => true,
      isCommand: () => false,
      fields: {
        fields: new Map(content === undefined ? [] : [['content', {}]]),
        getTextInputValue: () => content,
        getSelectedRoles: () => (selected ? new Map(selected.map((id) => [id, {}])) : null),
      },
    });
  return { message, channel, command, submit };
}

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

test('publishing sends the message without pings and saves the roles', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command, submit } = setup({ admin: true });
  const open = command(PUBLISH);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { content: 'hello', selected: ['5'] }), store);
  assert.deepEqual(channel.sent, [{ content: 'hello', allowedMentions: { parse: [] } }]);
  assert.deepEqual(store.getRoles('100'), ['5']);
});

test('an allowed role can edit', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, submit } = setup({ roles: ['5'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { content: 'after' }), store);
  assert.equal(message.content, 'after');
});

test('a member without an allowed role is refused', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { command } = setup({ roles: ['6'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  assert.equal(open.modal, undefined);
  assert.match(open.replies[0].content, /None of your roles/);
});

test('a role removed while editing blocks the submit and returns the text', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, submit } = setup({ roles: ['5'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  await store.setRoles('100', []);
  const sent = submit(open.modal.custom_id, { content: 'after' });
  await handleInteraction(sent, store);
  assert.equal(message.content, 'before');
  assert.equal(sent.replies[0].files.length, 1);
});

test('a concurrent edit is not overwritten', async () => {
  const store = await Store.open(await tempFile());
  const { message, command, submit } = setup({ admin: true });
  const open = command(EDIT);
  await handleInteraction(open, store);
  message.content = "Bob's version";
  const sent = submit(open.modal.custom_id, { content: "Alice's version" });
  await handleInteraction(sent, store);
  assert.equal(message.content, "Bob's version");
  assert.match(sent.replies[0].content, /Someone changed/);
  assert.equal(sent.replies[0].files.length, 1);
});

test("another author's message is refused, even for an admin", async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, author: 'bob' });
  for (const name of [EDIT, ROLES]) {
    const open = command(name);
    await handleInteraction(open, store);
    assert.equal(open.modal, undefined);
    assert.match(open.replies[0].content, /my own messages/);
  }
});

test('editor roles can be changed, then cleared', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5', 'deleted']);
  const { command, submit } = setup({ admin: true });
  const open = command(ROLES);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { selected: ['6'] }), store);
  assert.deepEqual(store.getRoles('100'), ['6']);
  await handleInteraction(submit(open.modal.custom_id), store);
  assert.deepEqual(store.getRoles('100'), []);
});

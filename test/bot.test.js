import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { EDIT, PUBLISH, ROLES } from '../src/commands.js';
import { handleInteraction } from '../src/handlers.js';
import { Store } from '../src/store.js';

const tempFile = async () => join(await mkdtemp(join(tmpdir(), 'bot-')), 'data', 'messages.json');

function setup({ roles = [], admin = false, author = 'bot', content = 'avant' } = {}) {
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
  const submit = (customId, { contenu, selected } = {}) =>
    make({
      customId,
      isModalSubmit: () => true,
      isCommand: () => false,
      fields: {
        fields: new Map(contenu === undefined ? [] : [['contenu', {}]]),
        getTextInputValue: () => contenu,
        getSelectedRoles: () => (selected ? new Map(selected.map((id) => [id, {}])) : null),
      },
    });
  return { message, channel, command, submit };
}

test('le store persiste, y compris avec des écritures simultanées', async () => {
  const file = await tempFile();
  const store = await Store.open(file);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.setRoles(String(i), [`r${i}`])));
  const reopened = await Store.open(file);
  assert.deepEqual(reopened.getRoles('19'), ['r19']);
  assert.deepEqual(reopened.getRoles('inconnu'), []);
});

test('un fichier corrompu bloque le démarrage sans être écrasé', async () => {
  const file = await tempFile();
  await Store.open(file);
  await writeFile(file, '{oups');
  await assert.rejects(Store.open(file), SyntaxError);
  assert.equal(await readFile(file, 'utf8'), '{oups');
});

test('publier envoie le message sans ping et enregistre les rôles', async () => {
  const store = await Store.open(await tempFile());
  const { channel, command, submit } = setup({ admin: true });
  const open = command(PUBLISH);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { contenu: 'salut', selected: ['5'] }), store);
  assert.deepEqual(channel.sent, [{ content: 'salut', allowedMentions: { parse: [] } }]);
  assert.deepEqual(store.getRoles('100'), ['5']);
});

test('un rôle autorisé peut éditer', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, submit } = setup({ roles: ['5'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { contenu: 'après' }), store);
  assert.equal(message.content, 'après');
});

test('un membre sans rôle autorisé est refusé', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { command } = setup({ roles: ['6'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  assert.equal(open.modal, undefined);
  assert.match(open.replies[0].content, /Aucun de tes rôles/);
});

test("un rôle retiré pendant l'édition bloque l'envoi et rend le texte", async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5']);
  const { message, command, submit } = setup({ roles: ['5'] });
  const open = command(EDIT);
  await handleInteraction(open, store);
  await store.setRoles('100', []);
  const sent = submit(open.modal.custom_id, { contenu: 'après' });
  await handleInteraction(sent, store);
  assert.equal(message.content, 'avant');
  assert.equal(sent.replies[0].files.length, 1);
});

test("une édition concurrente n'est pas écrasée", async () => {
  const store = await Store.open(await tempFile());
  const { message, command, submit } = setup({ admin: true });
  const open = command(EDIT);
  await handleInteraction(open, store);
  message.content = 'version de Bob';
  const sent = submit(open.modal.custom_id, { contenu: "version d'Alice" });
  await handleInteraction(sent, store);
  assert.equal(message.content, 'version de Bob');
  assert.match(sent.replies[0].content, /Quelqu'un a modifié/);
  assert.equal(sent.replies[0].files.length, 1);
});

test("le message d'un autre auteur est refusé, même pour un admin", async () => {
  const store = await Store.open(await tempFile());
  const { command } = setup({ admin: true, author: 'bob' });
  for (const name of [EDIT, ROLES]) {
    const open = command(name);
    await handleInteraction(open, store);
    assert.equal(open.modal, undefined);
    assert.match(open.replies[0].content, /mes propres messages/);
  }
});

test('les rôles éditeurs peuvent être changés puis vidés', async () => {
  const store = await Store.open(await tempFile());
  await store.setRoles('100', ['5', 'supprimé']);
  const { command, submit } = setup({ admin: true });
  const open = command(ROLES);
  await handleInteraction(open, store);
  await handleInteraction(submit(open.modal.custom_id, { selected: ['6'] }), store);
  assert.deepEqual(store.getRoles('100'), ['6']);
  await handleInteraction(submit(open.modal.custom_id), store);
  assert.deepEqual(store.getRoles('100'), []);
});

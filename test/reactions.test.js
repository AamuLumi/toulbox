import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Collection, MessageType } from 'discord.js';
import { handleMessage } from '../src/handlers.js';

const FEUR = ['🇫', '🇪', '🇺', '🇷'];
const ACAB = ['🇦', '🇨', '🅰️', '🇧'];

async function reactionsTo(content, { emojis = ['bonk', 'horny'], ...extra } = {}) {
  const reactions = [];
  await handleMessage({
    id: '100',
    type: MessageType.Default,
    client: { user: { id: '99' } },
    author: { id: '1', bot: false },
    member: {},
    guild: { emojis: { cache: new Collection(emojis.map((name) => [name, { name }])) } },
    mentions: { users: new Map() },
    content,
    react: async (emoji) => reactions.push(emoji.name ?? emoji),
    reply: async () => {},
    ...extra,
  });
  return reactions;
}

test('"quoi ?" gets FEUR, in order', async () => {
  for (const text of ['quoi ?', 'Quoi?', 'Tu dis QUOI ?!', 'quoi\u00a0?', 'pourquoi ?']) {
    assert.deepEqual(await reactionsTo(text), FEUR, text);
  }
  for (const text of ['quoi', 'quoi de neuf ?', '']) {
    assert.deepEqual(await reactionsTo(text), [], text);
  }
});

test('a sexual message gets a bonk 90% of the time, horny otherwise', async (t) => {
  let value;
  t.mock.method(Math, 'random', () => value);
  for (const [random, emoji] of [[0, 'horny'], [0.099, 'horny'], [0.1, 'bonk'], [0.99, 'bonk']]) {
    value = random;
    assert.deepEqual(await reactionsTo('Envoie des nudes'), [emoji]);
  }
  assert.deepEqual(await reactionsTo('du sexe, quoi ?'), [...FEUR, 'bonk']);
});

test('sexual words are recognized as whole words, whatever the case and accents', async () => {
  for (const text of ['PÉNIS', 'du porno', 'baisé', 'so horny']) {
    assert.equal((await reactionsTo(text)).length, 1, text);
  }
  const ordinary = [
    'un calcul',
    'la culture',
    'Sussex',
    'un document',
    'du sucre',
    'il habite ici',
    '<:horny:123>',
    'https://example.com/sex',
  ];
  for (const text of ordinary) assert.deepEqual(await reactionsTo(text), [], text);
});

test('a message about the police gets ACAB, in order', async () => {
  for (const text of ['La POLICE arrive', 'une policière', 'les flics', 'cops!', 'two policemen']) {
    assert.deepEqual(await reactionsTo(text), ACAB, text);
  }
  const ordinary = [
    'une copie',
    'la politesse',
    'la COP 30',
    "une police d'écriture",
    'deux polices de caractères',
    "ma police d'assurance",
  ];
  for (const text of ordinary) assert.deepEqual(await reactionsTo(text), [], text);
  assert.deepEqual(await reactionsTo('la police ? quoi ?'), [...FEUR, ...ACAB]);
});

test('bots are ignored', async () => {
  assert.deepEqual(await reactionsTo('quoi ?', { author: { id: '2', bot: true } }), []);
});

test('a missing emoji or a refused reaction is only logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  assert.deepEqual(await reactionsTo('sexe', { emojis: [] }), []);
  assert.equal(logged.mock.callCount(), 1);
  const react = async () => {
    throw new Error('Missing permissions');
  };
  await reactionsTo('quoi ?', { react });
  assert.equal(logged.mock.callCount(), 2);
});

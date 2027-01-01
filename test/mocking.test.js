import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Collection, MessageType } from 'discord.js';
import { handleMessage } from '../src/handlers.js';
import { spongeBob } from '../src/mocking.js';

async function repliesTo(content, extra = {}) {
  const replies = [];
  await handleMessage({
    id: '100',
    type: MessageType.Default,
    client: { user: { id: '99' } },
    author: { id: '1', bot: false },
    member: {},
    guild: { emojis: { cache: new Collection() } },
    mentions: { users: new Map() },
    content,
    react: async () => {},
    reply: async (answer) => replies.push(answer),
    ...extra,
  });
  return replies;
}

test('letters alternate between lower and upper case', () => {
  assert.equal(spongeBob("You can't do that"), "yOu CaN't Do ThAt");
  assert.equal(spongeBob('ÉTÉ à la plage'), 'éTé À lA pLaGe');
});

test('links, mentions, emojis and timestamps are kept as they are', () => {
  for (const kept of [
    'https://example.com/aBc',
    '<@123>',
    '<a:Bonk:123>',
    '<t:123:R>',
    '</poll create:123>',
  ]) {
    assert.equal(spongeBob(`abc ${kept} def`), `aBc ${kept} DeF`);
  }
});

test('one message in 5000 is mocked, without pinging anyone', async (t) => {
  let value = 0.00019;
  t.mock.method(Math, 'random', () => value);
  assert.deepEqual(await repliesTo('Je suis sérieux'), [
    { content: 'jE sUiS sÉrIeUx', allowedMentions: { parse: [] } },
  ]);
  value = 0.0002;
  assert.deepEqual(await repliesTo('Je suis sérieux'), []);
});

test('some messages are never mocked', async (t) => {
  t.mock.method(Math, 'random', () => 0);
  assert.deepEqual(await repliesTo('hello', { author: { id: '2', bot: true } }), []);
  assert.deepEqual(await repliesTo('hello', { system: true }), []);
  for (const text of ['', '😀 123', 'https://example.com', 'A'.repeat(2001)]) {
    assert.deepEqual(await repliesTo(text), [], text);
  }
  const mentions = { users: new Map([['99', {}]]) };
  assert.equal((await repliesTo('<@99> hello', { mentions })).length, 1); // only the usual answer
});

test('a refused reply is only logged', async (t) => {
  t.mock.method(Math, 'random', () => 0);
  const logged = t.mock.method(console, 'error', () => {});
  const reply = async () => {
    throw new Error('Missing permissions');
  };
  await repliesTo('hello', { reply });
  assert.equal(logged.mock.callCount(), 1);
});

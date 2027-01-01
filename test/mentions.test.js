import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { MessageType } from 'discord.js';
import { handleMessage } from '../src/handlers.js';
import { DEFAULT_LANGUAGE, locales, setLanguage } from '../src/i18n.js';

const { mentionAnswers, mentionInsults, mentionCompliments, mentionLove, mentionReports } =
  locales.en;

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

let lastAnswerId = 1000;

/** Sends a message and returns the bot's answers, with their message IDs. */
async function send(content, extra = {}) {
  const answers = [];
  await handleMessage({
    type: MessageType.Default,
    client: { user: { id: '99' } },
    author: { id: '1', bot: false },
    member: {},
    mentions: { users: new Map([['99', {}]]) },
    content,
    reply: async (payload) => {
      const answer = { id: String(++lastAnswerId), ...payload };
      answers.push(answer);
      return answer;
    },
    ...extra,
  });
  return answers;
}

const replyTo = (messageId, content, extra) =>
  send(content, { type: MessageType.Reply, reference: { messageId }, ...extra });

/** Makes Math.random return the value of `random.value`. */
function mockRandom(t) {
  const random = { value: 0 };
  t.mock.method(Math, 'random', () => random.value);
  return random;
}

test('questions get an answer, without pings', async () => {
  const questions = [
    '<@99> will it rain?',
    'Il va pleuvoir <@99> ?',
    '<@99> tu vas bien ? Réponds',
    '<@99> est-ce que tu dors',
    "<@99> qu'est ce que tu fais",
    '<@99>, pourquoi tu dors',
    '<@99> peux-tu te taire',
    '<@99> are you sleeping',
  ];
  for (const question of questions) {
    for (let i = 0; i < 2; i++) {
      const [answer] = await send(question);
      assert.ok(mentionAnswers.includes(answer.content), question);
      assert.deepEqual(answer.allowedMentions, { parse: [] });
    }
  }
});

test('anything else gets a mood', async () => {
  const statements = [
    '<@99>',
    '<@99> tu es nul',
    "<@99> c'est ce que je dis",
    '<@99> taisez-vous',
    '<@99> https://example.com/?a=b',
  ];
  for (const statement of statements) {
    const [answer] = await send(statement);
    assert.ok(!mentionAnswers.includes(answer.content), statement);
    assert.deepEqual(answer.allowedMentions, { parse: [] });
  }
});

test('moods have 60, 30, 8 and 2% of chances', async (t) => {
  const random = mockRandom(t);
  for (const [value, texts] of [
    [0, mentionInsults],
    [0.599, mentionInsults],
    [0.601, mentionCompliments],
    [0.899, mentionCompliments],
    [0.901, mentionLove],
    [0.979, mentionLove],
    [0.981, mentionReports],
    [0.999, mentionReports],
  ]) {
    random.value = value;
    const [answer] = await send('<@99> you are here');
    assert.ok(texts.includes(answer.content), String(value));
  }
});

test('each reply in a conversation doubles the weight of the previous mood', async (t) => {
  const random = mockRandom(t);
  const [first] = await send('<@99> you are here'); // insult

  // Insults: 120 / 160 = 75%
  random.value = 0.751;
  assert.ok(mentionCompliments.includes((await replyTo(first.id, 'oh'))[0].content));
  random.value = 0.749;
  const [second] = await replyTo(first.id, 'oh');
  assert.ok(mentionInsults.includes(second.content));

  // A question changes nothing to the weights
  const [third] = await replyTo(second.id, 'really?');
  assert.ok(mentionAnswers.includes(third.content));

  // Insults: 240 / 280 = 85.7%
  random.value = 0.856;
  assert.ok(mentionInsults.includes((await replyTo(third.id, 'oh'))[0].content));
  random.value = 0.858;
  assert.ok(mentionCompliments.includes((await replyTo(third.id, 'oh'))[0].content));

  // A new mention starts over
  random.value = 0.601;
  assert.ok(mentionCompliments.includes((await send('<@99> you are here'))[0].content));
});

test('a reply to an answer counts even with its mention off', async () => {
  const [answer] = await send('<@99> hello');
  const mentions = { users: new Map() };
  assert.equal((await replyTo(answer.id, 'oh', { mentions })).length, 1);
});

test('a reply to any other message counts only if the mention is written in it', async () => {
  assert.deepEqual(await replyTo('100', 'thanks'), []);
  const [answer] = await replyTo('100', 'really, <@99>?');
  assert.ok(mentionAnswers.includes(answer.content));
});

test('a reply to an answer is never mocked as well', async (t) => {
  mockRandom(t);
  const [answer] = await send('<@99> hello');
  assert.equal((await replyTo(answer.id, 'hello')).length, 1);
});

test('bots and messages without a mention are ignored', async () => {
  const author = { id: '2', bot: true };
  assert.deepEqual(await send('<@99> hello', { author }), []);
  const [answer] = await send('<@99> hello');
  assert.deepEqual(await replyTo(answer.id, 'hello', { author }), []);
  assert.deepEqual(await send('', { mentions: { users: new Map() } }), []);
});

test('mentions are answered in the current language', async () => {
  setLanguage('fr');
  const [answer] = await send('<@99> ça va ?');
  assert.ok(locales.fr.mentionAnswers.includes(answer.content));
});

test('a failure to answer is only logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const reply = async () => {
    throw new Error('Missing permissions');
  };
  await send('<@99> hello', { reply });
  assert.equal(logged.mock.callCount(), 1);
});

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { MessageType } from 'discord.js';
import { handleMessage } from '../src/handlers.js';
import { DEFAULT_LANGUAGE, locales, setLanguage } from '../src/i18n.js';

const { mentionAnswers, mentionInsults } = locales.en;

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

// The bot remembers who mentioned it, so each test uses its own users.
let lastUserId = 0;
const newUser = () => `mention-${++lastUserId}`;

async function send(userId, content = '<@99> will it rain?', extra = {}) {
  const answers = [];
  await handleMessage({
    type: MessageType.Default,
    client: { user: { id: '99' } },
    author: { id: userId, bot: false },
    member: {},
    mentions: { users: new Map([['99', {}]]) },
    content,
    reply: async (payload) => answers.push(payload),
    ...extra,
  });
  return answers;
}

test('a mention gets an answer, then insults, without pings', async () => {
  const user = newUser();
  const [first] = await send(user);
  assert.ok(mentionAnswers.includes(first.content));
  assert.deepEqual(first.allowedMentions, { parse: [] });
  for (let i = 0; i < 2; i++) {
    const [next] = await send(user);
    assert.ok(mentionInsults.includes(next.content));
    assert.deepEqual(next.allowedMentions, { parse: [] });
  }
  const [other] = await send(newUser());
  assert.ok(mentionAnswers.includes(other.content));
});

test('the bot calms down 10 minutes after the last mention', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const user = newUser();
  await send(user);
  t.mock.timers.tick(10 * 60_000 - 1);
  assert.ok(mentionInsults.includes((await send(user))[0].content));
  t.mock.timers.tick(10 * 60_000);
  assert.ok(mentionAnswers.includes((await send(user))[0].content));
});

test('a reply counts only if the mention is written in it', async () => {
  const reply = { type: MessageType.Reply, reference: { messageId: '100' } };
  const user = newUser();
  assert.deepEqual(await send(user, 'thanks', reply), []);
  const [answer] = await send(user, 'really, <@99>?', reply);
  assert.ok(mentionAnswers.includes(answer.content));
});

test('bots and messages without a mention are ignored', async () => {
  const user = newUser();
  assert.deepEqual(await send(user, undefined, { author: { id: user, bot: true } }), []);
  assert.deepEqual(await send(user, '', { mentions: { users: new Map() } }), []);
});

test('mentions are answered in the current language', async () => {
  setLanguage('fr');
  const [answer] = await send(newUser());
  assert.ok(locales.fr.mentionAnswers.includes(answer.content));
});

test('a failure to answer is only logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const reply = async () => {
    throw new Error('Missing permissions');
  };
  await send(newUser(), undefined, { reply });
  assert.equal(logged.mock.callCount(), 1);
});

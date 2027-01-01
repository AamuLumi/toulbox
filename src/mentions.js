import { MessageType } from 'discord.js';
import { t } from './i18n.js';
import { normalize } from './reactions.js';
import { NO_PINGS } from './shared.js';

// Chances of each mood when a member tells the bot something. They are relative: a
// conversation doubles the weight of each mood the bot has shown, without rescaling the others.
const MOODS = { insult: 60, compliment: 30, love: 8, report: 2 };
const MOOD_TEXTS = {
  insult: 'mentionInsults',
  compliment: 'mentionCompliments',
  love: 'mentionLove',
  report: 'mentionReports',
};

const MAX_CONVERSATIONS = 1000; // older answers are forgotten, to bound the memory used

// The bot's answers, by message ID, to the weights for replies to them. Forgotten on restart.
const conversations = new Map();

// Questions are often written without a question mark. Ambiguous openings are left out on
// purpose ("quand tu parles...", "what an idiot"), as is "-vous" ("taisez-vous").
const QUESTIONS = [
  /\?/,
  /\best-ce\b|(^|\bqu['’ ])est ce qu/,
  /\w-(tu|je|ils?|elles?|on)\b/,
  /^(pourquoi|combien|why|who|where)\b/,
  /^(do|does|did|are|is|am|can|could|will|would|should|have|has) (you|i|we|he|she|it|they)\b/,
];

const pick = (texts) => texts[Math.floor(Math.random() * texts.length)];

function pickMood(weights) {
  const entries = Object.entries(weights);
  let rest = Math.random() * entries.reduce((total, [, weight]) => total + weight, 0);
  for (const [mood, weight] of entries) {
    if (rest < weight) return mood;
    rest -= weight;
  }
  return entries.at(-1)[0]; // only reachable through rounding
}

function isQuestion(content) {
  const text = normalize(content)
    .replace(/<@[!&]?\d+>/g, ' ')
    .replace(/^[^\p{L}?]+/u, ''); // what is left before the first word, such as a comma
  return QUESTIONS.some((question) => question.test(text));
}

/** Replying to the bot also mentions it, so only a mention written in the text counts. */
function isMentioned(message) {
  const { id } = message.client.user;
  return (
    message.mentions.users.has(id) &&
    (message.content.includes(`<@${id}>`) || message.content.includes(`<@!${id}>`))
  );
}

/** The weights left by the bot's answer this message replies to, if any. */
const previousWeights = (message) =>
  message.type === MessageType.Reply
    ? conversations.get(message.reference?.messageId)
    : undefined;

/** Whether the message talks to the bot: it mentions it, or replies to one of its answers. */
export const isAddressed = (message) =>
  isMentioned(message) || previousWeights(message) !== undefined;

function remember(answer, weights) {
  conversations.set(answer.id, weights);
  if (conversations.size > MAX_CONVERSATIONS) {
    conversations.delete(conversations.keys().next().value);
  }
}

/** Answers a member who talks to the bot: an opinion for a question, a mood for the rest. */
export async function answerMention(message) {
  // Answering bots could start an endless conversation.
  if (message.author.bot || !message.member || !isAddressed(message)) return;

  let weights = previousWeights(message) ?? MOODS;
  let texts;
  if (isQuestion(message.content)) {
    texts = t('mentionAnswers');
  } else {
    const mood = pickMood(weights);
    texts = t(MOOD_TEXTS[mood]);
    weights = { ...weights, [mood]: weights[mood] * 2 };
  }

  try {
    const answer = await message.reply({ content: pick(texts), allowedMentions: NO_PINGS });
    remember(answer, weights);
  } catch (error) {
    console.error(error);
  }
}

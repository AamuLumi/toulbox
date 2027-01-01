import { randomInt } from 'node:crypto';
import { t } from './i18n.js';
import { NO_PINGS } from './shared.js';

const PATIENCE_MS = 10 * 60_000; // mentioning the bot again within this time gets an insult

const lastMentions = new Map(); // user ID to time, forgotten on restart

const pick = (texts) => texts[randomInt(texts.length)];

/** Replying to the bot also mentions it, so only a mention written in the text counts. */
export function isMentioned(message) {
  const { id } = message.client.user;
  return (
    message.mentions.users.has(id) &&
    (message.content.includes(`<@${id}>`) || message.content.includes(`<@!${id}>`))
  );
}

/** Answers a member who mentions the bot, and insults them if they insist. */
export async function answerMention(message) {
  // Answering bots could start an endless conversation.
  if (message.author.bot || !message.member || !isMentioned(message)) return;

  const last = lastMentions.get(message.author.id);
  const now = Date.now();
  lastMentions.set(message.author.id, now);
  const insists = last !== undefined && now - last < PATIENCE_MS;

  try {
    await message.reply({
      content: pick(insists ? t('mentionInsults') : t('mentionAnswers')),
      allowedMentions: NO_PINGS,
    });
  } catch (error) {
    console.error(error);
  }
}

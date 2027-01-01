import { isAddressed } from './mentions.js';
import { NO_PINGS } from './shared.js';

const MOCKING_CHANCE = 1 / 5000;
const MAX_CONTENT = 2000; // Discord's limit for bots; members with Nitro can write more

// Changing the case of links, mentions, custom emojis or timestamps would break them.
const UNTOUCHABLE_OR_LETTER = /(https?:\/\/\S+|<\/[^>]+>|<[^>\s]+>)|\p{L}/gu;

/** "You can't do that" becomes "yOu CaN't Do ThAt", as in the mocking SpongeBob meme. */
export function spongeBob(text) {
  let upper = false;
  return text.replace(UNTOUCHABLE_OR_LETTER, (match, untouchable) => {
    if (untouchable) return match;
    const letter = upper ? match.toUpperCase() : match.toLowerCase();
    upper = !upper;
    return letter;
  });
}

/** Rarely, repeats a member's message mockingly. */
export async function mock(message) {
  // A message to the bot already gets an answer.
  if (message.author.bot || message.system || !message.member || isAddressed(message)) return;
  if (Math.random() >= MOCKING_CHANCE) return;

  const content = spongeBob(message.content);
  // Unchanged: nothing to mock, such as an image, a link or an emoji alone.
  if (content === message.content || content.length > MAX_CONTENT) return;

  try {
    await message.reply({ content, allowedMentions: NO_PINGS });
  } catch (error) {
    console.error(error);
  }
}

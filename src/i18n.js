import en from './locales/en.js';
import fr from './locales/fr.js';

export const locales = { en, fr };
export const DEFAULT_LANGUAGE = 'en';

// The bot serves a single guild, so one language at a time is enough.
let current = DEFAULT_LANGUAGE;

export function setLanguage(language) {
  if (!Object.hasOwn(locales, language)) throw new Error(`Unknown language: ${language}`);
  current = language;
}

/** Text in the bot's current language. Call it when the text is needed, never at module load. */
export function t(key, params) {
  const text = locales[current][key];
  if (text === undefined) throw new Error(`Unknown text: ${key}`);
  return typeof text === 'function' ? text(params) : text;
}

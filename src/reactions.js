const FEUR = ['🇫', '🇪', '🇺', '🇷'];
// A message cannot get the same reaction twice, so the second A is another emoji.
const ACAB = ['🇦', '🇨', '🅰️', '🇧'];
const HORNY_CHANCE = 0.1; // the rest of the time, it is a bonk

// Whole words, without accents. Members mix languages, so all are always checked.
// Left out on purpose: ambiguous words ("chaud", "queue"), and those of serious
// conversations ("viol", "sexuel"), where a joke would be out of place.
const SEXUAL_WORDS = [
  // French
  'sexe',
  'bites?',
  'couilles?',
  'chattes?',
  'culs?',
  'nichons?',
  'seins?',
  'tetons?',
  'penis',
  'vagins?',
  'clito(ris)?',
  'bais(er|ee?s?)',
  'niqu(er|ee?s?)',
  'suc(er|e|es|ee|ees)',
  'branl(er|e|es|ee|ees|ette|ettes)',
  'masturb(er|e|es|ation)',
  'ejacul(er|e|es|ation)',
  'fellations?',
  'cunni(lingus)?',
  'sodomi(e|es|ser)',
  'levrette',
  'orgasmes?',
  'partouzes?',
  'godes?',
  'porno?s?',
  'zgeg',
  'quequette',
  'vulve',
  'fouet',
  'maitre',
  'maitresse',
  // English
  'sex',
  'sexy',
  'horny',
  'boobs?',
  'tits',
  'dicks?',
  'cocks?',
  'puss(y|ies)',
  'blowjobs?',
  'handjobs?',
  'cum',
  'cumming',
  'orgasms?',
  'dildos?',
  'nudes?',
  'milfs?',
  'hentai',
  'nsfw',
  'bdsm',
  'cockring',
  'milking',
  'cuck',
  'omegaverse',
  'peg',
];

// Left out on purpose: ambiguous words ("poulet", "bac").
const POLICE_WORDS = [
  // French
  "polices?(?! (d['’ ]?(ecriture|assurance)|de caracteres?))", // fonts and insurance policies
  'polici(er|ere)s?',
  'flics?',
  'keufs?',
  'condes?',
  'gendarmes?',
  'gendarmeries?',
  'commissariats?',
  'crs',
  // English
  'cops?(?! ?\\d)', // not the climate conferences, such as "COP 30"
  'police(man|men|woman|women)',
  'acab',
];

const wholeWords = (words) => new RegExp(`\\b(${words.join('|')})\\b`);
const SEXUAL = wholeWords(SEXUAL_WORDS);
const POLICE = wholeWords(POLICE_WORDS);

/** Links and custom emojis are dropped: their names are not what the member says. */
export const normalize = (text) =>
  text
    .replace(/https?:\/\/\S+|<a?:\w+:\d+>/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

function findEmoji(guild, name) {
  const emoji = guild.emojis.cache.find((candidate) => candidate.name === name);
  if (!emoji) console.error(`The server has no :${name}: emoji, so the reaction is skipped.`);
  return emoji;
}

/** Adds joke reactions to members' messages. */
export async function react(message) {
  if (message.author.bot || !message.member) return;
  const text = normalize(message.content);

  const emojis = [];
  if (/quoi\s*\?/.test(text)) emojis.push(...FEUR);
  if (POLICE.test(text)) emojis.push(...ACAB);
  if (SEXUAL.test(text)) {
    const emoji = findEmoji(message.guild, Math.random() < HORNY_CHANCE ? 'horny' : 'bonk');
    if (emoji) emojis.push(emoji);
  }
  if (!emojis.length) return;

  try {
    // One at a time: the letters must stay in order.
    for (const emoji of emojis) await message.react(emoji);
  } catch (error) {
    if (error.code !== 10008) console.error(error); // 10008: message deleted meanwhile
  }
}

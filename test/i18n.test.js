import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { buildCommands, EDIT, SETTING, WATCHLIST } from '../src/commands.js';
import { handleInteraction } from '../src/handlers.js';
import { DEFAULT_LANGUAGE, locales, setLanguage, t } from '../src/i18n.js';
import { SettingsStore } from '../src/settings-store.js';
import { WatchlistStore } from '../src/watchlist-store.js';

const tempFile = async (name) => join(await mkdtemp(join(tmpdir(), 'bot-')), name);

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

async function run({ commandName, subcommand, options = {}, watchlist, settings, register }) {
  const interaction = {
    commandName,
    client: { application: { commands: { set: register } } },
    guild: { id: '1' },
    user: { id: '2', tag: 'alice' },
    member: { permissions: { has: () => true } },
    options: { getSubcommand: () => subcommand, getString: (name) => options[name] ?? null },
    inCachedGuild: () => true,
    isAutocomplete: () => false,
    isRoleSelectMenu: () => false,
    isButton: () => false,
    isModalSubmit: () => false,
    isCommand: () => true,
    isChatInputCommand: () => true,
    async deferReply() {
      this.deferred = true;
    },
    async deleteReply() {},
    async editReply(payload) {
      this.answer = payload.content ?? payload;
    },
  };
  await handleInteraction(interaction, { watchlist, settings });
  return interaction.answer;
}

test('all languages have the same texts, of the same kind', () => {
  const shape = (texts) =>
    Object.entries(texts)
      .map(([key, text]) => `${key}: ${typeof text}`)
      .sort();
  for (const texts of Object.values(locales)) assert.deepEqual(shape(texts), shape(locales.en));
});

test('every text used in the code exists, and every text is used', async () => {
  const src = new URL('../src/', import.meta.url);
  const files = (await readdir(src)).filter((file) => file.endsWith('.js'));
  const code = (
    await Promise.all(files.map((file) => readFile(new URL(file, src), 'utf8')))
  ).join();
  for (const [, key] of code.matchAll(/\bt\('(\w+)'/g)) assert.ok(key in locales.en, key);
  for (const key of Object.keys(locales.en)) assert.ok(code.includes(`'${key}'`), key);
});

test('command definitions are valid in all languages, with stable names', () => {
  const names = buildCommands().map((command) => command.toJSON().name);
  for (const language of Object.keys(locales)) {
    setLanguage(language);
    // The builders check Discord's limits, such as the length of descriptions.
    const definitions = buildCommands().map((command) => command.toJSON());
    assert.deepEqual(
      definitions.map(({ name }) => name),
      names,
    );
    const edit = definitions.find(({ name }) => name === EDIT);
    assert.deepEqual([...new Set(Object.values(edit.name_localizations))], [t('editCommand')]);
  }
});

test('/setting lang changes the language, updates the commands and persists', async () => {
  const file = await tempFile('settings.json');
  const settings = await SettingsStore.open(file);
  const watchlist = await WatchlistStore.open(await tempFile('watchlist.json'));
  const registered = [];
  const register = async (commands, guildId) => registered.push({ commands, guildId });
  const speak = (language) =>
    run({ commandName: SETTING, subcommand: 'lang', options: { language }, settings, register });
  const list = () => run({ commandName: WATCHLIST, subcommand: 'list', watchlist });

  assert.match(await list(), /The watchlist is empty/);
  assert.equal(await speak('fr'), 'Le bot parle maintenant français.');
  assert.match(await list(), /La watchlist est vide/);
  assert.equal(registered[0].guildId, '1');
  assert.equal(
    registered[0].commands[0].toJSON().options[0].description,
    'Publier un message modifiable par les rôles de ton choix',
  );

  setLanguage('en');
  await SettingsStore.open(file);
  assert.match(await list(), /La watchlist est vide/);

  assert.equal(await speak('en'), 'The bot now speaks English.');
  assert.match(await list(), /The watchlist is empty/);
});

test('the language changes even if the commands cannot be updated', async (context) => {
  context.mock.method(console, 'error', () => {});
  const settings = await SettingsStore.open(await tempFile('settings.json'));
  const register = async () => {
    throw new Error('Discord is down');
  };
  const options = { language: 'fr' };
  const answer = await run({
    commandName: SETTING,
    subcommand: 'lang',
    options,
    settings,
    register,
  });
  assert.match(answer, /je n'ai pas pu mettre à jour les commandes/);
  assert.equal(settings.language, 'fr');
});

test('an unknown language in the file blocks startup', async () => {
  const file = await tempFile('settings.json');
  await writeFile(file, '{"language":"xx"}');
  await assert.rejects(SettingsStore.open(file), /Unknown language/);
});

test('French plurals', () => {
  setLanguage('fr');
  assert.equal(t('resultsItem', { name: 'Alien', count: 0 }), 'Alien : 0 vote');
  assert.equal(t('resultsItem', { name: 'Alien', count: 2 }), 'Alien : 2 votes');
  assert.equal(t('resultsVoters', { count: 0 }), "Personne n'a voté.");
  assert.equal(t('resultsVoters', { count: 1 }), '1 membre a voté.');
  assert.equal(t('resultsVoters', { count: 2 }), '2 membres ont voté.');
});

import { Client, Events, GatewayIntentBits } from 'discord.js';
import { buildCommands } from './commands.js';
import { startEventSchedule } from './event-schedule.js';
import { EventStore } from './event-store.js';
import { handleInteraction, handleMessage } from './handlers.js';
import { PollStore } from './poll-store.js';
import { resumePolls } from './polls.js';
import { SettingsStore } from './settings-store.js';
import { Store } from './store.js';
import { WatchlistStore } from './watchlist-store.js';

const {
  DISCORD_TOKEN,
  GUILD_ID,
  DATA_FILE = 'data/messages.json',
  WATCHLIST_FILE = 'data/watchlist.json',
  POLLS_FILE = 'data/polls.json',
  SETTINGS_FILE = 'data/settings.json',
  EVENTS_FILE = 'data/events.json',
  TIMEZONE = 'Europe/Paris',
} = process.env;
if (!DISCORD_TOKEN || !GUILD_ID) {
  console.error('DISCORD_TOKEN and GUILD_ID are required (see .env.example).');
  process.exit(1);
}

// The weekly schedule uses local dates, and a server or container is often in UTC.
try {
  new Intl.DateTimeFormat('en', { timeZone: TIMEZONE });
} catch {
  console.error(`Unknown TIMEZONE: ${TIMEZONE} (expected a name like Europe/Paris).`);
  process.exit(1);
}
process.env.TZ = TIMEZONE;

const store = await Store.open(DATA_FILE);
const watchlist = await WatchlistStore.open(WATCHLIST_FILE);
const polls = await PollStore.open(POLLS_FILE);
const settings = await SettingsStore.open(SETTINGS_FILE);
const events = await EventStore.open(EVENTS_FILE);
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildExpressions, // keeps the list of custom emojis up to date
    GatewayIntentBits.MessageContent, // privileged: must be enabled in the developer portal
  ],
});

client.once(Events.ClientReady, async () => {
  resumePolls(client, polls);
  startEventSchedule(client, { polls, events, settings });
  try {
    await client.application.commands.set(buildCommands(), GUILD_ID);
    console.log(`Logged in as ${client.user.tag}, commands registered.`);
  } catch (error) {
    console.error(
      'Could not register commands: is GUILD_ID correct, and has the bot been invited?',
      error,
    );
    process.exit(1);
  }
});

client.on(Events.InteractionCreate, (interaction) =>
  handleInteraction(interaction, { store, watchlist, polls, settings, events }),
);
client.on(Events.MessageCreate, (message) => handleMessage(message, store));
client.on(Events.Error, console.error);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy();
    process.exit(0);
  });
}

await client.login(DISCORD_TOKEN);

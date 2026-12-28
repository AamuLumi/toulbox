import { Client, Events, GatewayIntentBits } from 'discord.js';
import { commands } from './commands.js';
import { handleInteraction } from './handlers.js';
import { Store } from './store.js';

const { DISCORD_TOKEN, GUILD_ID, DATA_FILE = 'data/messages.json' } = process.env;
if (!DISCORD_TOKEN || !GUILD_ID) {
  console.error('DISCORD_TOKEN et GUILD_ID sont requis (voir .env.example).');
  process.exit(1);
}

const store = await Store.open(DATA_FILE);
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async () => {
  try {
    await client.application.commands.set(commands, GUILD_ID);
    console.log(`Connecté en tant que ${client.user.tag}, commandes enregistrées.`);
  } catch (error) {
    console.error("Enregistrement des commandes impossible : GUILD_ID est-il bon, le bot est-il invité ?", error);
    process.exit(1);
  }
});

client.on(Events.InteractionCreate, (interaction) => handleInteraction(interaction, store));
client.on(Events.Error, console.error);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy();
    process.exit(0);
  });
}

await client.login(DISCORD_TOKEN);

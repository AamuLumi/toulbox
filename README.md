# Role-editable message bot

The bot publishes messages under its own name. For each message, you choose which roles can edit it.

## Usage

| Action | Where | Who (by default) |
| --- | --- | --- |
| Publish a message | `/publish` (`channel` option) | "Manage Server" |
| Edit a message | right-click the message > Apps > **Edit message** | the message's editor roles and "Manage Server" |
| Change the editor roles | right-click the message > Apps > **Editor roles** | "Manage Server" |

On mobile, long-press instead of right-clicking.

To open `/publish` or **Editor roles** to other roles: Server Settings > Integrations > your bot.

## Create the bot on Discord

1. On <https://discord.com/developers/applications>, create an application.
2. Under **Bot**, generate the token. No "Privileged Gateway Intent" is needed.
3. Invite the bot, replacing `APPLICATION_ID`:

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot%20applications.commands&permissions=68608
   ```

   Requested permissions: view channels, send messages, read message history.
   To publish in threads, add "Send Messages in Threads".

## Run

```sh
cp .env.example .env   # then fill in DISCORD_TOKEN and GUILD_ID
```

With Docker:

```sh
docker compose up -d --build
docker compose logs -f
```

Without Docker (Node.js 22 or later):

```sh
npm install
npm start
```

Example systemd service, `/etc/systemd/system/discord-message-bot.service` (adjust the user and paths):

```ini
[Unit]
Description=Discord bot for role-editable messages
After=network-online.target
Wants=network-online.target

[Service]
User=discordbot
WorkingDirectory=/opt/discord-message-bot
ExecStart=/usr/bin/node --env-file=.env src/index.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

The bot opens an outgoing connection to Discord: there is no port to expose.

## Good to know

- The bot can only edit its own messages; this is a Discord limitation.
- A message can be at most 2000 characters long.
- Mentions are displayed but notify nobody (`NO_PINGS` in `src/handlers.js`).
- If two people edit at the same time, the second one is warned and gets their text back as an attachment.
- Roles are stored in `data/messages.json`, which you should back up. If it is lost, messages can still be managed with **Editor roles**.
- Every publish, edit and role change is written to the logs with its author.

## Tests

```sh
npm test
```

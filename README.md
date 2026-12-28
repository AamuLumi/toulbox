# Role-editable message bot

The bot publishes messages under its own name. For each message, you choose which roles can edit it.

## Usage

| Action | Where | Who (by default) |
| --- | --- | --- |
| Publish a message | `/create text:… roles:… channel:…` (`roles` and `channel` are optional) | "Manage Server" |
| Edit a message | right-click the message > Apps > **Edit message**, then send the `/edit` command it gives you | the message's editor roles and "Manage Server" |
| Change the editor roles | right-click the message > Apps > **Editor roles** | "Manage Server" |

On mobile, long-press instead of right-clicking.

In `roles`, type `@` and pick each role from the list, separated by spaces: `@Mods @Writers`.

Discord does not let a bot fill in your message box. **Edit message** therefore replies, visible only to you, with an `/edit` command containing the current text: copy it, paste it in the message box, change the text and send. If the text is too long or contains a code block, you get it as an attachment, along with the reference to put in the `message` option.

To open `/create` or **Editor roles** to other roles: Server Settings > Integrations > your bot.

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
- The confirmation shown after an edit disappears after 10 seconds. Error messages stay.
- Mentions are displayed but notify nobody (`NO_PINGS` in `src/handlers.js`).
- An `/edit` command only works while the message is unchanged. If someone edits it first, you are warned and get your text back as an attachment.
- Roles are stored in `data/messages.json`, which you should back up. If it is lost, messages can still be managed with **Editor roles**.
- Every creation, edit and role change is written to the logs with its author.

## Tests

```sh
npm test
```

# Role-editable message bot

The bot publishes messages under its own name. For each message, you choose which roles can edit it.

## Usage

| Action | Where | Who (by default) |
| --- | --- | --- |
| Publish a message | `/create text:… roles:… channel:…` (`roles` and `channel` are optional) | "Manage Server" |
| Edit a message | right-click the message > Apps > **Edit message**, then **reply** to it with the new text | the message's editor roles and "Manage Server" |
| Change the editor roles | right-click the message > Apps > **Editor roles** | "Manage Server" |

On mobile, long-press instead of right-clicking.

In `roles`, type `@` and pick each role from the list, separated by spaces: `@Mods @Writers`.

To edit a message:

1. **Edit message** shows you its current text, ready to copy. Only you can see it.
2. Within 30 minutes, reply to the message with the new text, keeping the mention on (the `@` button in the reply bar). Your reply replaces the whole text, then is deleted.

You must be able to send messages in that channel, and your reply is briefly visible to others. A reply sent without using **Edit message** first is an ordinary reply and changes nothing. Each edit needs its own **Edit message**.

To open `/create` or **Editor roles** to other roles: Server Settings > Integrations > your bot.

## Create the bot on Discord

1. On <https://discord.com/developers/applications>, create an application.
2. Under **Bot**, generate the token. No "Privileged Gateway Intent" is needed.
3. Invite the bot, replacing `APPLICATION_ID`:

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot%20applications.commands&permissions=76800
   ```

   Requested permissions: view channels, send messages, manage messages (to delete replies used as edits), read message history.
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
- If an edit fails, your reply stays in place and the bot's explanation disappears after 10 seconds.
- Mentions are displayed but notify nobody (`NO_PINGS` in `src/handlers.js`).
- If a message changes between your **Edit message** and your reply, you are warned instead of overwriting it. Sending the reply again overwrites it.
- Edits in progress are forgotten when the bot restarts: use **Edit message** again.
- Roles are stored in `data/messages.json`, which you should back up. If it is lost, messages can still be managed with **Editor roles**.
- Every creation, edit and role change is written to the logs with its author.

## Tests

```sh
npm test
```

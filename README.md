# Role-editable message bot

The bot publishes messages under its own name. For each message, you choose which roles can edit it.

It also runs [polls](#polls), and manages a community [watchlist](#watchlist) with polls to choose what to watch.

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

To open `/create`, **Editor roles** or `/setting` to other roles: Server Settings > Integrations > your bot.

## Polls

| Action | Command | Who |
| --- | --- | --- |
| Create a poll | `/poll create` | everyone who can write in the channel |
| Close a poll and show its results | `/poll close id:…` | the member who started it and "Manage Server" |
| Create a poll from an existing one | `/poll clone id:…` | everyone who can see the original's channel |

`create` opens a form with the title, an optional description, the items (2 to 20, one per line), the roles that can vote (everyone by default) and the settings. Settings share one field, as Discord limits forms to 5, and are written like this: `votesDisplayedDuringVote:true duration:10 votes:3`. Any of them can be left out:

- `votesDisplayedDuringVote`: `true` to show votes during the poll, `false` (default) to hide them until the end.
- `votersDisplayedAtEnd`: `true` to show who voted for each item in the results, `false` (default) to only show the number of votes. The poll tells members about it before they vote. If there are too many names for one message (about 150 in total), the others are counted.
- `duration`: in minutes, up to 7 days. By default (0), the poll stays open until someone closes it.
- `votes`: number of votes per member, from 1 (default) to 20.

`clone` opens the same form, filled in with the original poll. You can change anything before submitting it. `close` and `clone` suggest polls by ID or title.

The **Vote** button opens your own ballot, which only you can see. Click an item to vote for it: it turns blue. Click again to remove your vote. With a single vote, clicking another item moves it.

The poll always shows who has already voted. Unless you chose to show votes, it does not show what was voted for. When it ends, the bot posts the results as a reply to it. Several polls can run at the same time, and they survive a restart: polls that ended while the bot was offline are closed at startup.

## Watchlist

| Action | Command | Who |
| --- | --- | --- |
| Add an item | `/watchlist add name:… access:…` (`access` is a URL or a platform name) | everyone |
| Remove an item | `/watchlist remove name:…` | the member who added it and "Manage Server" |
| Change an item | `/watchlist edit name:… new_name:… new_access:…` (at least one of the last two) | the member who added it and "Manage Server" |
| Show the list | `/watchlist list` (only you see it) | everyone |
| Start a poll | `/watchlist poll duration:…` (in minutes, up to 7 days) | everyone who can write in the channel |
| End the poll early | `/watchlist poll-close` | the member who started it and "Manage Server" |

Names are unique, regardless of case. `remove` and `edit` suggest existing names as you type.

The poll works like any other [poll](#polls), with up to 15 random items and as many votes as you like. The results also show where to watch each item. There is one watchlist poll at a time, and changing the watchlist does not affect it.

## Language

The bot speaks English (by default) and French. Members with "Manage Server" can change its language for the whole server with `/setting lang language:FR` or `/setting lang language:EN`.

This changes every message, button, command description and right-click command: in French, **Edit message** becomes **Modifier le message** and **Editor roles** becomes **Rôles éditeurs**. Slash command and option names stay the same. Messages already posted, such as a poll in progress, are not translated. If the old descriptions still show, reload Discord.

## Create the bot on Discord

1. On <https://discord.com/developers/applications>, create an application.
2. Under **Bot**, generate the token. No "Privileged Gateway Intent" is needed.
3. Invite the bot, replacing `APPLICATION_ID`:

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot%20applications.commands&permissions=93184
   ```

   Requested permissions: view channels, send messages, manage messages (to delete replies used as edits), read message history, embed links (for polls).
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
- Confirmations disappear after 10 seconds. Errors stay until you dismiss them.
- If an edit fails, your reply stays in place and the bot's explanation disappears after 10 seconds.
- Mentions are displayed but notify nobody (`NO_PINGS` in `src/shared.js`).
- If a message changes between your **Edit message** and your reply, you are warned instead of overwriting it. Sending the reply again overwrites it.
- Edits in progress are forgotten when the bot restarts: use **Edit message** again.
- Roles are stored in `data/messages.json`, which you should back up. If it is lost, messages can still be managed with **Editor roles**.
- The watchlist is stored in `data/watchlist.json` and polls in `data/polls.json`, which you should back up too. The second file shows who voted for what in open polls; votes are erased when a poll closes.
- The language is stored in `data/settings.json`.
- If the poll results cannot be posted, the votes are kept: fix the problem, then use `/poll close` or `/watchlist poll-close`.
- Every creation, edit, role change, watchlist change, poll and language change is written to the logs with its author.

## Tests

```sh
npm test
```

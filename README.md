# Toulbox

Toulbox is a Discord bot for communities. It publishes messages under its own name. For each message, you choose which roles can edit it.

It also runs [polls](#polls), and manages a community [watchlist](#watchlist) with polls to choose what to watch. Every week, it can also organize [events](#events): it asks when members are available and what they want to do, then schedules the events on the server.

## Usage

| Action | Where | Who (by default) |
| --- | --- | --- |
| Publish a message | `/message create text:… roles:… channel:…` (`roles` and `channel` are optional) | "Manage Server" |
| Edit a message | right-click the message > Apps > **Edit message**, then **reply** to it with the new text | the message's editor roles and "Manage Server" |
| Change the editor roles | right-click the message > Apps > **Editor roles** | "Manage Server" |

On mobile, long-press instead of right-clicking.

In `roles`, type `@` and pick each role from the list, separated by spaces: `@Mods @Writers`.

To edit a message:

1. **Edit message** shows you its current text, ready to copy. Only you can see it.
2. Within 30 minutes, reply to the message with the new text, keeping the mention on (the `@` button in the reply bar). Your reply replaces the whole text, then is deleted.

You must be able to send messages in that channel, and your reply is briefly visible to others. A reply sent without using **Edit message** first is an ordinary reply and changes nothing. Each edit needs its own **Edit message**.

To open `/message`, **Editor roles** or `/setting` to other roles: Server Settings > Integrations > your bot.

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

## Events

| Action | Command | Who |
| --- | --- | --- |
| Add an event | `/event add name:… type:… description:… image:…` | the event role and "Manage Server" |
| Remove an event | `/event remove name:…` | the event role and "Manage Server" |
| Change an event | `/event edit name:… new_name:… new_type:… new_description:… new_image:…` (at least one of the last four) | the event role and "Manage Server" |
| Show the list | `/event list` (only you see it) | everyone |
| Set up the weekly events | `/setting events role:… channel:… voice:…` (at least one) | "Manage Server" |

An event is of type `chill`, `farm` or `special`. The image is a PNG or JPEG file of at most 8 MB. The list holds up to 25 events, Discord's limit for a ballot.

`/setting events` sets:

- `role`: the role that can change the list. Until it is set, only "Manage Server" can.
- `channel`: where the weekly polls and the schedule are posted. **Nothing is sent until it is set.**
- `voice`: the voice channel where events take place. Without it, events are scheduled with the server's name as their location and last 2 hours.

Then, every week, in the `TIMEZONE` time zone (Europe/Paris by default):

| When | What |
| --- | --- |
| Monday 19:00 | Poll on availability for the following week: every day at 21:00, and also at 15:00 on Saturday and Sunday |
| Thursday 19:00 | Reminder |
| Thursday, midnight (end of the day) | End of the poll |
| Friday 9:00 | Poll on the events of the list |
| Sunday 19:00 | Reminder |
| Sunday, midnight (end of the day) | End of the poll; a minute later, the events are scheduled and announced |

Members can vote for as many dates and events as they like. The schedule is then chosen as follows:

1. **Dates**: the 3 most voted, or only 2 if the third has less than two thirds of the votes of the second. If dates are tied, those that leave a day off between events are preferred.
2. **Events**: the most voted ones, as many as there are dates. Nothing without votes is chosen.
3. **Who goes where**: chill events go around Tuesday, special ones around Friday and farm ones around Sunday, give or take a day. Among the equivalent choices, the bot takes the one where the most voters of each event are available.

If the bot was offline, it starts a poll late, as long as its reminder is not due yet. Without a poll on availability, there is no poll on events that week. If the list is empty, the second poll waits for an event to be added. An event removed from the list during the poll is not scheduled. If Discord refuses to create an event, the bot logs it and tries again every minute.

Members with "Manage Server" can end these polls early with `/poll close`.

## Mentions

Mention the bot in a message to talk to it:

- Ask it a question, and it answers at random: "Yes", "No", "I have my doubts", "Only on odd days"... A question contains a question mark, or is phrased like one ("est-ce que...", "peux-tu...", "why...", "are you...").
- Tell it anything else, and you get an insult (60%), a compliment (30%), a declaration of love (8%) or the news that you have been reported on internet-signalement.gouv.fr (2%). That last one is a joke: nothing is sent.

Reply to one of these answers to continue the conversation, with no need to mention the bot again. The weight of its previous mood then doubles each time: after one insult, the chances of another are 120 out of 160 (75%), then 240 out of 280 (86%). A new mention starts over, and conversations are forgotten when the bot restarts.

Replying to any other message of the bot does not count, unless you also write its mention in the text.

## Mocking

Once in 5000 messages, the bot replies to a member with their own message in the style of the mocking SpongeBob meme: "You can't do that" becomes "yOu CaN't Do ThAt". Links, mentions and custom emojis are kept as they are. Messages addressed to the bot, and those that have no text to change or exceed 2000 characters are never mocked.

## Reactions

The bot reacts to members' messages:

- "quoi ?", with or without the space and even inside "pourquoi ?", gets 🇫 🇪 🇺 🇷.
- A message containing a sexual word, in French or English, gets the server's `:bonk:` emoji 9 times out of 10, and `:horny:` otherwise. The words are listed in `src/reactions.js`.
- A message about the police ("police", "policier", "flics", "cops"...) gets 🇦 🇨 🅰️ 🇧. The second A is a different emoji because Discord does not allow the same reaction twice. The words are in `src/reactions.js` too.

The server must have custom emojis named exactly `bonk` and `horny`. If one is missing, its reaction is skipped and logged.

## Language

The bot speaks English (by default) and French. Members with "Manage Server" can change its language for the whole server with `/setting lang language:FR` or `/setting lang language:EN`.

This changes every message, button, command description and right-click command: in French, **Edit message** becomes **Modifier le message** and **Editor roles** becomes **Rôles éditeurs**. Slash command and option names stay the same. Messages already posted, such as a poll in progress, are not translated. If the old descriptions still show, reload Discord.

## Create the bot on Discord

1. On <https://discord.com/developers/applications>, create an application.
2. Under **Bot**, generate the token and enable **Message Content Intent**, needed for the [reactions](#reactions) and the [mocking](#mocking). Without it, the bot cannot start.
3. Invite the bot, replacing `APPLICATION_ID`:

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot%20applications.commands&permissions=17592187186240
   ```

   Requested permissions: view channels, send messages, manage messages (to delete replies used as edits), read message history, add reactions, embed links (for polls), create events and connect (for the weekly events, the second one for those in a voice channel).
   If the bot was invited before events existed, give its role the "Create Events" and "Connect" permissions.
   If it was invited before reactions existed, also give it "Add Reactions".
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

Example systemd service, `/etc/systemd/system/toulbox.service` (adjust the user and paths):

```ini
[Unit]
Description=Toulbox Discord bot
After=network-online.target
Wants=network-online.target

[Service]
User=toulbox
WorkingDirectory=/opt/toulbox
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
- The watchlist is stored in `data/watchlist.json` and polls in `data/polls.json`, which you should back up too. The second file shows who voted for what in open polls; votes are erased when a poll closes, or once the week is scheduled for the weekly event polls.
- Events are stored in `data/events.json` and their images in `data/event-images`. Back up both.
- The language and the event settings are stored in `data/settings.json`.
- If the poll results cannot be posted, the votes are kept: fix the problem, then use `/poll close` or `/watchlist poll-close`.
- Every creation, edit, role change, watchlist or event change, poll and setting change is written to the logs with its author.

## Tests

```sh
npm test
```

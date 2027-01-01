# Project guide for LLMs

Toulbox is a Discord bot that publishes messages under its own name and lets chosen roles edit them. It also runs polls, manages a community watchlist and schedules weekly events. It answers questions when mentioned, and insults, compliments or loves those who tell it anything else. It adds joke reactions to messages, and rarely repeats one mockingly. It speaks English or French. It serves a single guild. User-facing documentation is in `README.md`.

## Stack

- Node.js >= 22, plain JavaScript with ES modules. No build step, no TypeScript.
- `discord.js` v14 is the only dependency.
- Tests use the built-in `node:test` runner.

## Commands

- `npm install`: install dependencies
- `npm test`: run the tests (no Discord connection or token needed)
- `npm start`: run the bot; it connects to Discord and overwrites the guild's registered commands
- `docker compose up -d --build`: run it in Docker, with data in the `data` volume

## Configuration

Environment variables (template in `.env.example`), loaded from `.env` by `npm start` and Docker Compose. Never commit `.env` or print its contents.

- `DISCORD_TOKEN` (required)
- `GUILD_ID` (required)
- `DATA_FILE` (optional, default `data/messages.json`)
- `WATCHLIST_FILE` (optional, default `data/watchlist.json`)
- `POLLS_FILE` (optional, default `data/polls.json`)
- `SETTINGS_FILE` (optional, default `data/settings.json`)
- `EVENTS_FILE` (optional, default `data/events.json`; images go in `event-images` next to it)
- `TIMEZONE` (optional, default `Europe/Paris`; `index.js` copies it to `TZ`)

## Layout

- `src/index.js`: entry point; checks the environment, opens the stores, registers commands, resumes polls, starts the weekly schedule, wires events
- `src/commands.js`: command names (`MESSAGE`, `EDIT`, `ROLES`, `WATCHLIST`, `POLL`, `EVENT`, `SETTING`) and `buildCommands`, their definitions in the current language
- `src/i18n.js`: `t(key, params)`, the text in the bot's current language, and `setLanguage`
- `src/locales/en.js`, `src/locales/fr.js`: all user-facing texts; a text with parameters is a function, and random answers are arrays
- `src/settings.js`: `/setting` subcommands
- `src/handlers.js`: interaction dispatch, errors, and the message features: commands, role menu, edits by reply
- `src/mentions.js`: answers when the bot is mentioned or its answers replied to: question detection, moods and their weights
- `src/mocking.js`: rare reply repeating a message in alternating case (SpongeBob meme)
- `src/reactions.js`: joke reactions to messages ("quoi ?", sexual words, police)
- `src/polls.js`: poll engine used by `/poll`, `/watchlist` and the weekly events: public message, ballots, votes, end and results
- `src/poll-commands.js`: `/poll` subcommands, their modal and suggestions
- `src/watchlist.js`: `/watchlist` subcommands
- `src/events.js`: `/event` subcommands
- `src/event-schedule.js`: weekly schedule: polls, reminders, creation of the server's scheduled events
- `src/event-planner.js`: pure functions choosing dates and events from the votes
- `src/shared.js`: what several features use (`UserError`, `NO_PINGS`, permission checks, `log`, `confirm`, list display and name suggestions)
- `src/json-file.js`: `JsonFile`, queued and atomic JSON storage used by all stores
- `src/store.js`: `Store`, a JSON file mapping message ID to an array of editor role IDs
- `src/watchlist-store.js`: `WatchlistStore`, a JSON file holding the items
- `src/poll-store.js`: `PollStore`, a JSON file holding all polls and the next poll ID
- `src/event-store.js`: `EventStore`, a JSON file holding the events and unfinished plans, plus the image files
- `src/settings-store.js`: `SettingsStore`, a JSON file holding the language and the event settings
- `test/bot.test.js`: tests driving `handleInteraction` and `handleMessage` with fake objects and a real temporary store
- `test/watchlist.test.js`: the same for the watchlist
- `test/polls.test.js`: the same for `/poll`
- `test/events.test.js`: `/event`, `/setting events`, the planner and the weekly schedule with a mocked clock
- `test/mentions.test.js`: answers to mentions
- `test/mocking.test.js`: mocking replies
- `test/reactions.test.js`: joke reactions
- `test/i18n.test.js`: catalogs, `/setting lang` and French output

## How it works

`handleInteraction` defers an ephemeral reply, then picks a function from `commandHandlers`. `/poll` is the exception: a modal must be the first response, so its handler defers by itself when needed.

- `/message create text roles? channel?`: publishes the message. `roles` is a string of role mentions, because Discord has no multi-role option.
- **Edit message** (message context menu): shows the current text to copy, since bots cannot fill in a user's input box. It also records a pending edit for that user and message, in memory (`pendingEdits`), with the text's fingerprint and a 30-minute expiry.
- **Editor roles** (message context menu): shows a role select menu whose `customId` is `roles:<channelId>:<messageId>`. Selecting saves immediately (`saveRoles`).

Editing goes through `handleMessage`: when a user with a pending edit replies to that message, the reply replaces its text and is then deleted (this needs "Manage Messages"). A successful edit consumes the pending edit; a failed one keeps it, unless it expired. The reply's mention must be on, to show that it is meant for the bot.

Any other message goes to `react`, which adds joke reactions, to `mock`, which has 1 chance in 5000 to repeat the message in alternating case (unless it is addressed to the bot), and to `answerMention`. A question gets a random answer; anything else gets a mood picked by weight (`MOODS`). Replying to one of these answers continues the conversation: the weight of each mood shown is doubled for the next reply. Weights are kept in memory, per answer of the bot (`conversations`).

Message content lives only in Discord. `Store` holds only the editor roles.

`/poll create` and `/poll clone` open the same modal. Discord allows 5 fields per modal, so four settings share a text field, written as `votesDisplayedDuringVote:true duration:10 votes:3` (`formatSettings` and `readSettings`). Anything unrecognized in it is refused. On submission (`customId`: `poll`), `submitPoll` calls `startPoll`.

`/watchlist` has the subcommands `add`, `remove`, `edit`, `list`, `poll` and `poll-close`. `poll` and `poll-close` use the poll engine.

A poll is a public message listing the items and the voters, with a **Vote** button (`ballot:<pollId>`) that opens an ephemeral ballot. The ballot has one button per item (`vote:<pollId>:<index>`); clicking toggles a vote and redraws the ballot, with the member's votes in blue. A timer is set when a poll with a duration starts, and again at startup (`resumePolls`). The results are a new message replying to the poll, whose button is then removed.

`runEventSchedule` runs every minute and does whatever is due, in steps: start the dates poll, start the events poll, send reminders, turn votes into plans, apply plans. It keeps no state of its own: weekly polls are found by `kind` and `week` (the Monday being planned), and plans are in `EventStore`. A failed step is tried again the next minute, and logged once. Times come from `calendar`, which uses local dates so that hours survive clock changes. The module is off until `/setting events` sets a channel.

`/setting lang` saves the language, applies it to `t`, then registers the commands again, since Discord stores their descriptions. The language is global, not per user.

## Invariants to preserve

- Edit rights (`canEdit`: "Manage Server" or an editor role) are checked both in **Edit message** and when the reply arrives, since roles can change in between.
- A reply without a pending edit is an ordinary reply: ignore it silently, unless the bot's mention is written in its text or it replies to an answer to a mention. The mention Discord adds to replies does not count.
- Never answer mentions from bots, which could loop.
- `/message`, **Editor roles** and `/setting` are restricted through Discord's default command permissions, which server admins can override. The bot does not check "Manage Server" again for them.
- Before publishing, the member must be able to send messages in the target channel themselves.
- `/message create` publishes nothing if any part of `roles` is not recognized.
- The bot only acts on its own messages.
- Every send and edit passes `allowedMentions: NO_PINGS`.
- An edit is refused once if the text changed since that user's **Edit message**. Sending the reply again overwrites.
- Never lose the user's text: a failed `/message create` or poll modal returns it as an attachment, and a reply is deleted only after a successful edit.
- Store writes are queued and atomic (temporary file, then rename). A corrupt file must stop startup, never be overwritten.
- Only the member who added an item, or "Manage Server", can edit or remove it. Only the member who started a poll, or "Manage Server", can end it early. The other subcommands are open to everyone.
- Only the event role, or "Manage Server", can change the list of events (`assertCanManage`).
- Weekly event polls keep their votes after closing (`keepVotes`), until the plan made from them is saved. Then the votes are erased.
- Each scheduled event is saved in the plan as soon as it is created, so that a retry never creates it twice.
- Polls are saved at each vote, so they survive restarts. Closed ones are kept without votes, for `/poll clone`. There is at most one open watchlist poll, which works on a copy of the items.
- Unless `showVotes` is on, nothing public reveals votes before a poll ends, only who voted, in order of first vote. Never list voters item by item: the order would reveal their votes.
- The results name the voters of each item only if `showVoters` is on, and the poll must say so from the start.
- A member's votes show on their ephemeral ballot, with no confirmation message. The right to vote is checked at each click.
- Poll results are published once, and the poll is closed only after they are (or if its channel is gone).
- Updates of a poll's public message are grouped (`refreshPoll`), as Discord limits edits. None may land after the final one, which removes the button.
- `/poll clone` only offers polls from channels the member can see.
- Poll messages must fit in Discord's embed limits (4096 characters for the description, 6000 in total): mind this when raising length limits.
- `EDIT` and `ROLES` are identifiers and never change with the language: only their `name_localizations` do. Renaming a command loses the permissions set by admins.
- `MessageContent`, needed by the reactions and the mocking, is the only privileged gateway intent. It must be enabled in the developer portal, or the bot cannot log in. Never log or store the content of members' messages.
- `:bonk:` and `:horny:` are custom emojis of the server, found by name.

## Conventions

- English for code, comments, logs, tests and docs.
- Every user-facing text goes through `t`, called when the text is needed and never at module load. Add each text to all files in `src/locales`, with the same key.
- To add a language, create its file in `src/locales` and add it to `locales` in `src/i18n.js`. Discord limits descriptions to 100 characters.
- Answer a successful action with `confirm`, which deletes the message after 10 seconds. Errors, ballots, lists and text to copy stay.
- Throw `UserError` for messages meant for the user. Map Discord API error codes to text keys in `DISCORD_ERRORS`. Anything else is logged and shown as a generic error.
- Comments explain why, not what.
- When you change a command name, a `customId` or a user-facing message, update the tests and `README.md` too.
- Formatting follows `.prettierrc.js` (2 spaces, single quotes, 100 columns). Prettier is not a project dependency.

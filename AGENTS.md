# Project guide for LLMs

Discord bot that publishes messages under its own name and lets chosen roles edit them. It also manages a community watchlist with polls. It speaks English or French. It serves a single guild. User-facing documentation is in `README.md`.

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
- `SETTINGS_FILE` (optional, default `data/settings.json`)

## Layout

- `src/index.js`: entry point; checks the environment, opens the stores, registers commands, resumes the poll, wires events
- `src/commands.js`: command names (`CREATE`, `EDIT`, `ROLES`, `WATCHLIST`, `SETTING`) and `buildCommands`, their definitions in the current language
- `src/i18n.js`: `t(key, params)`, the text in the bot's current language, and `setLanguage`
- `src/locales/en.js`, `src/locales/fr.js`: all user-facing texts; a text with parameters is a function
- `src/settings.js`: `/setting` subcommands
- `src/handlers.js`: interaction dispatch, errors, and the message features: commands, role menu, edits by reply
- `src/watchlist.js`: `/watchlist` subcommands, votes and the end of polls
- `src/shared.js`: what both features use (`UserError`, `NO_PINGS`, permission checks, `log`, `confirm`)
- `src/json-file.js`: `JsonFile`, queued and atomic JSON storage used by all stores
- `src/store.js`: `Store`, a JSON file mapping message ID to an array of editor role IDs
- `src/watchlist-store.js`: `WatchlistStore`, a JSON file holding the items and the current poll
- `src/settings-store.js`: `SettingsStore`, a JSON file holding the language
- `test/bot.test.js`: tests driving `handleInteraction` and `handleMessage` with fake objects and a real temporary store
- `test/watchlist.test.js`: the same for the watchlist
- `test/i18n.test.js`: catalogs, `/setting lang` and French output

## How it works

`handleInteraction` defers an ephemeral reply, then picks a function from `commandHandlers`. There are no modals.

- `/create text roles? channel?`: publishes the message. `roles` is a string of role mentions, because Discord has no multi-role option.
- **Edit message** (message context menu): shows the current text to copy, since bots cannot fill in a user's input box. It also records a pending edit for that user and message, in memory (`pendingEdits`), with the text's fingerprint and a 30-minute expiry.
- **Editor roles** (message context menu): shows a role select menu whose `customId` is `roles:<channelId>:<messageId>`. Selecting saves immediately (`saveRoles`).

Editing goes through `handleMessage`: when a user with a pending edit replies to that message, the reply replaces its text and is then deleted (this needs "Manage Messages"). A successful edit consumes the pending edit; a failed one keeps it, unless it expired. Discord only gives the bot the content of messages that mention it, so the reply's mention must be on.

Message content lives only in Discord. `Store` holds only the editor roles.

`/watchlist` has the subcommands `add`, `remove`, `edit`, `list`, `poll` and `poll-close`. A poll is a public message listing names only, with a **Vote** button (`ballot:<pollId>`) that opens an ephemeral ballot. The ballot has one button per item (`vote:<pollId>:<index>`); clicking toggles a vote and redraws the ballot, with the member's votes in blue. `schedulePollEnd` sets a timer when a poll starts and again at startup. The results are a new message replying to the poll, whose button is then removed.

`/setting lang` saves the language, applies it to `t`, then registers the commands again, since Discord stores their descriptions. The language is global, not per user.

## Invariants to preserve

- Edit rights (`canEdit`: "Manage Server" or an editor role) are checked both in **Edit message** and when the reply arrives, since roles can change in between.
- A reply without a pending edit is an ordinary reply: ignore it silently.
- `/create`, **Editor roles** and `/setting` are restricted through Discord's default command permissions, which server admins can override. The bot does not check "Manage Server" again for them.
- Before publishing, the member must be able to send messages in the target channel themselves.
- `/create` publishes nothing if any part of `roles` is not recognized.
- The bot only acts on its own messages.
- Every send and edit passes `allowedMentions: NO_PINGS`.
- An edit is refused once if the text changed since that user's **Edit message**. Sending the reply again overwrites.
- Never lose the user's text: a failed `/create` returns it as an attachment, and a reply is deleted only after a successful edit.
- Store writes are queued and atomic (temporary file, then rename). A corrupt file must stop startup, never be overwritten.
- Only the member who added an item, or "Manage Server", can edit or remove it. Only the member who started a poll, or "Manage Server", can end it early. The other subcommands are open to everyone.
- There is at most one poll. It works on a copy of the items and is saved at each vote, so it survives restarts.
- Nothing public reveals votes before a poll ends. Votes only show on the member's ephemeral ballot, with no confirmation message.
- Poll results are published once, and the poll is cleared only after they are (or if its channel is gone).
- A poll of 15 items must fit in Discord's 6000-character embed limit: mind this when raising length limits.
- `EDIT` and `ROLES` are identifiers and never change with the language: only their `name_localizations` do. Renaming a command loses the permissions set by admins.
- No privileged gateway intents: the bot only uses `Guilds` and `GuildMessages`, not `MessageContent`.

## Conventions

- English for code, comments, logs, tests and docs.
- Every user-facing text goes through `t`, called when the text is needed and never at module load. Add each text to all files in `src/locales`, with the same key.
- To add a language, create its file in `src/locales` and add it to `locales` in `src/i18n.js`. Discord limits descriptions to 100 characters.
- Answer a successful action with `confirm`, which deletes the message after 10 seconds. Errors, ballots, lists and text to copy stay.
- Throw `UserError` for messages meant for the user. Map Discord API error codes to text keys in `DISCORD_ERRORS`. Anything else is logged and shown as a generic error.
- Comments explain why, not what.
- When you change a command name, a `customId` or a user-facing message, update the tests and `README.md` too.
- Formatting follows `.prettierrc.js` (2 spaces, single quotes, 100 columns). Prettier is not a project dependency.

# Project guide for LLMs

Discord bot that publishes messages under its own name and lets chosen roles edit them. It serves a single guild. User-facing documentation is in `README.md`.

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

## Layout

- `src/index.js`: entry point; checks the environment, opens the store, registers commands, wires events
- `src/commands.js`: command definitions and their names (`PUBLISH`, `EDIT`, `ROLES`)
- `src/handlers.js`: all interaction logic: opening modals, handling submits, permissions, errors
- `src/store.js`: `Store`, a JSON file mapping message ID to an array of editor role IDs
- `test/bot.test.js`: tests driving `handleInteraction` with fake interactions and a real temporary store

## How it works

1. A command (`/publish`, or the **Edit message** and **Editor roles** message context menus) reaches `handleInteraction`, which picks an `open*` function from `openers`. It shows a modal.
2. The modal's `customId` carries the state, separated by `:`
   - `publish:<channelId>`
   - `edit:<channelId>:<messageId>:<fingerprint>`
   - `roles:<channelId>:<messageId>`
3. On submit, the first segment picks a `submit*` function from `submitters`; the rest are its arguments. The reply is deferred and ephemeral.

Message content lives only in Discord. The store holds only the editor roles.

## Invariants to preserve

- Edit rights (`canEdit`: "Manage Server" or an editor role) are checked both when the modal opens and on submit, since roles can change in between.
- `/publish` and **Editor roles** are restricted through Discord's default command permissions, which server admins can override. The bot does not check "Manage Server" again for them.
- Before publishing, the member must be able to send messages in the target channel themselves.
- The bot only acts on its own messages.
- Every send and edit passes `allowedMentions: NO_PINGS`.
- An edit is refused if the message's fingerprint changed since the modal opened.
- When a submit with text fails, the text is returned to the user as an attachment.
- Store writes are queued and atomic (temporary file, then rename). A corrupt file must stop startup, never be overwritten.
- No privileged gateway intents: the bot only uses `Guilds`.

## Conventions

- English everywhere: code, comments, user-facing text, logs, tests and docs.
- Throw `UserError` for messages meant for the user. Map Discord API error codes in `DISCORD_ERRORS`. Anything else is logged and shown as a generic error.
- Comments explain why, not what.
- When you change a command name, a `customId` or a user-facing message, update the tests and `README.md` too.
- Formatting follows `.prettierrc.js` (2 spaces, single quotes, 100 columns). Prettier is not a project dependency.

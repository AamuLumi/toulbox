import { createHash } from 'node:crypto';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  MessageFlags,
  MessageType,
  RoleSelectMenuBuilder,
} from 'discord.js';
import { CREATE, EDIT, MAX_LENGTH, ROLES, WATCHLIST } from './commands.js';
import {
  assertCanPublish,
  confirm,
  isAdmin,
  log,
  NO_PINGS,
  NOTICE_MS,
  UserError,
} from './shared.js';
import { handleWatchlist, openBallot, suggestNames, vote } from './watchlist.js';

const MAX_ROLES = 25; // Discord's limit for a select menu
const EDIT_WINDOW_MS = 30 * 60_000; // how long a reply can edit after "Edit message"

const DISCORD_ERRORS = {
  10003: 'This channel no longer exists.',
  10008: 'This message no longer exists.',
  50001: "I don't have access to this channel.",
  50013: "I'm missing permissions in this channel.",
};

const GENERIC_ERROR = 'Something went wrong, check the bot logs.';

/** Returns undefined for unexpected errors. */
const describeError = (error) =>
  error instanceof UserError ? error.message : DISCORD_ERRORS[error.code];

const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function canEdit(member, roleIds) {
  return isAdmin(member) || roleIds.some((id) => member.roles.cache.has(id));
}

function assertOwnMessage(message, client) {
  if (message.author.id !== client.user.id) {
    throw new UserError(
      "I can only act on my own messages: Discord doesn't allow editing other people's.",
    );
  }
}

function assertCanEdit(interaction, store, messageId) {
  if (!canEdit(interaction.member, store.getRoles(messageId))) {
    throw new UserError('None of your roles allow you to edit this message.');
  }
}

async function fetchMessage(interaction, channelId, messageId) {
  const channel = await interaction.guild.channels.fetch(channelId);
  const message = await channel.messages.fetch({ message: messageId, force: true });
  assertOwnMessage(message, interaction.client);
  return message;
}

function readText(interaction) {
  const text = interaction.options.getString('text');
  if (!text.trim()) throw new UserError('The message cannot be empty.');
  return text;
}

/** Discord has no multi-role option, so roles come as mentions in a string. */
function readRoles(interaction) {
  const input = interaction.options.getString('roles') ?? '';
  const ids = [...new Set(Array.from(input.matchAll(/<@&(\d+)>/g), ([, id]) => id))];
  const rest = input.replace(/<@&\d+>/g, '').replace(/[\s,]+/g, '');
  // Anything unrecognized is refused: silently dropping a role would be hard to notice.
  if (rest || ids.some((id) => !interaction.guild.roles.cache.has(id))) {
    throw new UserError(
      'I could not read `roles`: type @ and pick each role from the list, separated by spaces.',
    );
  }
  if (ids.length > MAX_ROLES) throw new UserError(`You can choose at most ${MAX_ROLES} roles.`);
  return ids;
}

const formatRoles = (ids) =>
  ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : 'none (only members with "Manage Server")';

// --- Commands ---------------------------------------------------------------

async function create(interaction, store) {
  const text = readText(interaction);
  const roles = readRoles(interaction);
  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  assertCanPublish(interaction.member, channel);

  const message = await channel.send({ content: text, allowedMentions: NO_PINGS });
  log(interaction.user, `create message=${message.id}`);
  await store.setRoles(message.id, roles);
  await confirm(
    interaction,
    `Message published: ${message.url}\nEditor roles: ${formatRoles(roles)}`,
  );
}

// Edits started with "Edit message" and not sent yet. Without one, a reply is just a reply.
const pendingEdits = new Map();
const editKey = (user, messageId) => `${user.id}:${messageId}`;

/** Bots cannot fill in the user's input box, so we give them the raw text to copy. */
async function showText(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);
  assertCanEdit(interaction, store, message.id);
  pendingEdits.set(editKey(interaction.user, message.id), {
    before: fingerprint(message.content),
    expiresAt: Date.now() + EDIT_WINDOW_MS,
  });

  const intro =
    'Within 30 minutes, **reply** to the message with its new text, keeping the mention on. Your reply will replace the message, then be deleted. Current text:';
  const content = `${intro}\n\`\`\`\n${message.content}\n\`\`\``;
  if (content.length <= MAX_LENGTH && !message.content.includes('```')) {
    await interaction.editReply(content);
    return;
  }

  // Too long for one message, or the text would close the code block early.
  await interaction.editReply({
    content: intro,
    files: [new AttachmentBuilder(Buffer.from(message.content), { name: 'current-text.txt' })],
  });
}

async function chooseRoles(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);

  const menu = new RoleSelectMenuBuilder()
    .setCustomId(`roles:${message.channelId}:${message.id}`)
    .setPlaceholder('No roles')
    .setMinValues(0)
    .setMaxValues(MAX_ROLES);
  // Discord would reject the menu if it contained a role deleted since.
  const selected = store.getRoles(message.id).filter((id) => interaction.guild.roles.cache.has(id));
  if (selected.length) menu.setDefaultRoles(selected);

  await interaction.editReply({
    content: 'Who can edit this message? Members with "Manage Server" always can.',
    components: [new ActionRowBuilder().addComponents(menu)],
  });
}

// --- Role menu --------------------------------------------------------------

async function saveRoles(interaction, store, [channelId, messageId]) {
  const roles = [...interaction.values];
  const message = await fetchMessage(interaction, channelId, messageId);
  await store.setRoles(messageId, roles);
  log(interaction.user, `roles=[${roles}] message=${messageId}`);
  await confirm(interaction, {
    content: `Editor roles for ${message.url}: ${formatRoles(roles)}`,
    components: [],
  });
}

// --- Edit by reply ----------------------------------------------------------

/** Replaces a message with the text of a reply to it, if the author used "Edit message" first. */
export async function handleMessage(reply, store) {
  if (reply.type !== MessageType.Reply || !reply.member) return;
  const key = editKey(reply.author, reply.reference.messageId);
  const pending = pendingEdits.get(key);
  if (!pending) return;

  try {
    await applyEdit(reply, store, pending);
    pendingEdits.delete(key);
  } catch (error) {
    // The reply is left in place, so the text is not lost.
    const known = describeError(error);
    if (!known) console.error(error);
    await notify(reply, known ?? GENERIC_ERROR);
    return;
  }

  try {
    await reply.delete();
  } catch (error) {
    if (error.code === 10008) return; // already deleted
    console.error(error);
    await notify(
      reply,
      'Message edited, but I could not delete your reply: I need the "Manage Messages" permission.',
    );
  }
}

async function applyEdit(reply, store, pending) {
  const messageId = reply.reference.messageId;
  if (Date.now() > pending.expiresAt) {
    pendingEdits.delete(editKey(reply.author, messageId));
    throw new UserError(`Message not edited: too much time has passed, use **${EDIT}** again.`);
  }
  if (!canEdit(reply.member, store.getRoles(messageId))) {
    throw new UserError('None of your roles allow you to edit this message.');
  }
  // Discord hides the content of messages that don't mention the bot.
  if (!reply.mentions.users.has(reply.client.user.id)) {
    throw new UserError(
      'Message not edited: I can only read your reply if its mention is on (the @ button).',
    );
  }
  // The reply gets deleted, so its files would be lost.
  if (reply.attachments.size || reply.stickers.size) {
    throw new UserError('Message not edited: I can only use text, not files or stickers.');
  }
  if (!reply.content.trim()) throw new UserError('The message cannot be empty.');
  if (reply.content.length > MAX_LENGTH) {
    throw new UserError(`Message not edited: the text is over ${MAX_LENGTH} characters.`);
  }

  const target = await reply.channel.messages.fetch({ message: messageId, force: true });
  const current = fingerprint(target.content);
  if (pending.before !== current) {
    pending.before = current; // now warned, so sending again overwrites
    throw new UserError(
      `Message not edited: it has changed since you used **${EDIT}**. Use it again to get the latest version, or send your reply again to overwrite it.`,
    );
  }

  await target.edit({ content: reply.content, allowedMentions: NO_PINGS });
  log(reply.author, `edit message=${messageId}`);
}

/** Only interactions can get ephemeral replies, so this notice is public but temporary. */
async function notify(message, content) {
  try {
    const notice = await message.reply({ content, allowedMentions: NO_PINGS });
    setTimeout(() => notice.delete().catch(() => {}), NOTICE_MS).unref();
  } catch (error) {
    console.error(error);
  }
}

// --- Dispatch ---------------------------------------------------------------

const commandHandlers = {
  [CREATE]: create,
  [EDIT]: showText,
  [ROLES]: chooseRoles,
  [WATCHLIST]: (interaction, store, watchlist) => handleWatchlist(interaction, watchlist),
};

export async function handleInteraction(interaction, store, watchlist) {
  if (!interaction.inCachedGuild()) return;
  if (interaction.isAutocomplete()) {
    // Autocomplete cannot show an error, so a failure is only logged.
    if (interaction.commandName === WATCHLIST) {
      await suggestNames(interaction, watchlist).catch(console.error);
    }
    return;
  }
  try {
    if (interaction.isRoleSelectMenu()) {
      const [action, ...args] = interaction.customId.split(':');
      if (action !== 'roles') return;
      await interaction.deferUpdate();
      await saveRoles(interaction, store, args);
    } else if (interaction.isButton()) {
      const [action, ...args] = interaction.customId.split(':');
      if (action === 'ballot') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await openBallot(interaction, watchlist, args);
      } else if (action === 'vote') {
        await interaction.deferUpdate();
        await vote(interaction, watchlist, args);
      }
    } else if (interaction.isCommand() && Object.hasOwn(commandHandlers, interaction.commandName)) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await commandHandlers[interaction.commandName](interaction, store, watchlist);
    }
  } catch (error) {
    await reportError(interaction, error);
  }
}

async function reportError(interaction, error) {
  const known = describeError(error);
  if (!known) console.error(error);
  const reply = { content: known ?? GENERIC_ERROR };
  // The error replaces the ballot, whose buttons may no longer match the saved votes.
  if (interaction.isButton()) reply.components = [];

  // The submitted text is returned as an attachment so nobody ever loses their work.
  const text = interaction.isChatInputCommand() ? interaction.options.getString('text') : null;
  if (text?.trim()) {
    reply.content += '\nYour text is attached.';
    reply.files = [new AttachmentBuilder(Buffer.from(text), { name: 'my-text.txt' })];
  }

  try {
    if (interaction.deferred) await interaction.editReply(reply);
    else if (!interaction.replied)
      await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
  } catch (replyError) {
    console.error(replyError);
  }
}

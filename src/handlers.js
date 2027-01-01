import { createHash } from 'node:crypto';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  MessageFlags,
  MessageType,
  RoleSelectMenuBuilder,
} from 'discord.js';
import { EDIT, EVENT, MAX_LENGTH, MESSAGE, POLL, ROLES, SETTING, WATCHLIST } from './commands.js';
import { handleEvent } from './events.js';
import { t } from './i18n.js';
import { answerMention } from './mentions.js';
import { mock } from './mocking.js';
import { handlePoll, submitPoll, submittedText, suggestPolls } from './poll-commands.js';
import { openBallot, vote } from './polls.js';
import { react } from './reactions.js';
import { handleSetting } from './settings.js';
import {
  assertCanPublish,
  confirm,
  isAdmin,
  log,
  MAX_ROLES,
  NO_PINGS,
  NOTICE_MS,
  suggestNames,
  UserError,
} from './shared.js';
import { handleWatchlist } from './watchlist.js';

const EDIT_WINDOW_MS = 30 * 60_000; // how long a reply can edit after "Edit message"

// Keys of the texts to show for Discord API error codes.
const DISCORD_ERRORS = {
  10003: 'unknownChannel',
  10008: 'unknownMessage',
  50001: 'missingAccess',
  50013: 'missingPermissions',
};

/** Returns undefined for unexpected errors. */
function describeError(error) {
  if (error instanceof UserError) return error.message;
  const key = DISCORD_ERRORS[error.code];
  return key && t(key);
}

const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function canEdit(member, roleIds) {
  return isAdmin(member) || roleIds.some((id) => member.roles.cache.has(id));
}

function assertOwnMessage(message, client) {
  if (message.author.id !== client.user.id) {
    throw new UserError(t('notOwnMessage'));
  }
}

function assertCanEdit(interaction, store, messageId) {
  if (!canEdit(interaction.member, store.getRoles(messageId))) {
    throw new UserError(t('cannotEdit'));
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
  if (!text.trim()) throw new UserError(t('emptyMessage'));
  return text;
}

/** Discord has no multi-role option, so roles come as mentions in a string. */
function readRoles(interaction) {
  const input = interaction.options.getString('roles') ?? '';
  const ids = [...new Set(Array.from(input.matchAll(/<@&(\d+)>/g), ([, id]) => id))];
  const rest = input.replace(/<@&\d+>/g, '').replace(/[\s,]+/g, '');
  // Anything unrecognized is refused: silently dropping a role would be hard to notice.
  if (rest || ids.some((id) => !interaction.guild.roles.cache.has(id))) {
    throw new UserError(t('unreadableRoles'));
  }
  if (ids.length > MAX_ROLES) throw new UserError(t('tooManyRoles', { max: MAX_ROLES }));
  return ids;
}

const formatRoles = (ids) =>
  ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : t('noEditorRoles');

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
    t('messagePublished', { url: message.url, roles: formatRoles(roles) }),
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

  const intro = t('editIntro');
  const content = `${intro}\n\`\`\`\n${message.content}\n\`\`\``;
  if (content.length <= MAX_LENGTH && !message.content.includes('```')) {
    await interaction.editReply(content);
    return;
  }

  // Too long for one message, or the text would close the code block early.
  await interaction.editReply({
    content: intro,
    files: [new AttachmentBuilder(Buffer.from(message.content), { name: t('currentTextFile') })],
  });
}

async function chooseRoles(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);

  const menu = new RoleSelectMenuBuilder()
    .setCustomId(`roles:${message.channelId}:${message.id}`)
    .setPlaceholder(t('rolesPlaceholder'))
    .setMinValues(0)
    .setMaxValues(MAX_ROLES);
  // Discord would reject the menu if it contained a role deleted since.
  const selected = store.getRoles(message.id).filter((id) => interaction.guild.roles.cache.has(id));
  if (selected.length) menu.setDefaultRoles(selected);

  await interaction.editReply({
    content: t('rolesPrompt'),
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
    content: t('rolesSaved', { url: message.url, roles: formatRoles(roles) }),
    components: [],
  });
}

// --- Messages ---------------------------------------------------------------

/** A reply sent after "Edit message" is an edit. Any other message may get an answer or reactions. */
export async function handleMessage(message, store) {
  if (message.type === MessageType.Reply && message.member) {
    const key = editKey(message.author, message.reference.messageId);
    const pending = pendingEdits.get(key);
    if (pending) {
      await editByReply(message, store, key, pending);
      return;
    }
  }
  await Promise.all([answerMention(message), react(message), mock(message)]);
}

/** Replaces a message with the text of a reply to it. */
async function editByReply(reply, store, key, pending) {
  try {
    await applyEdit(reply, store, pending);
    pendingEdits.delete(key);
  } catch (error) {
    // The reply is left in place, so the text is not lost.
    const known = describeError(error);
    if (!known) console.error(error);
    await notify(reply, known ?? t('genericError'));
    return;
  }

  try {
    await reply.delete();
  } catch (error) {
    if (error.code === 10008) return; // already deleted
    console.error(error);
    await notify(reply, t('replyNotDeleted'));
  }
}

async function applyEdit(reply, store, pending) {
  const messageId = reply.reference.messageId;
  if (Date.now() > pending.expiresAt) {
    pendingEdits.delete(editKey(reply.author, messageId));
    throw new UserError(t('editExpired'));
  }
  if (!canEdit(reply.member, store.getRoles(messageId))) {
    throw new UserError(t('cannotEdit'));
  }
  // The mention shows that the reply is meant for the bot, not for the other members.
  if (!reply.mentions.users.has(reply.client.user.id)) {
    throw new UserError(t('editWithoutMention'));
  }
  // The reply gets deleted, so its files would be lost.
  if (reply.attachments.size || reply.stickers.size) {
    throw new UserError(t('editWithFiles'));
  }
  if (!reply.content.trim()) throw new UserError(t('emptyMessage'));
  if (reply.content.length > MAX_LENGTH) {
    throw new UserError(t('editTooLong', { max: MAX_LENGTH }));
  }

  const target = await reply.channel.messages.fetch({ message: messageId, force: true });
  const current = fingerprint(target.content);
  if (pending.before !== current) {
    pending.before = current; // now warned, so sending again overwrites
    throw new UserError(t('editConflict'));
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
  // "create" is the only subcommand.
  [MESSAGE]: (interaction, { store }) => create(interaction, store),
  [EDIT]: (interaction, { store }) => showText(interaction, store),
  [ROLES]: (interaction, { store }) => chooseRoles(interaction, store),
  [WATCHLIST]: handleWatchlist,
  [EVENT]: handleEvent,
  [SETTING]: (interaction, { settings }) => handleSetting(interaction, settings),
};

export async function handleInteraction(interaction, stores) {
  const { store, watchlist, polls, events } = stores;
  if (!interaction.inCachedGuild()) return;
  if (interaction.isAutocomplete()) {
    // Autocomplete cannot show an error, so a failure is only logged.
    if (interaction.commandName === WATCHLIST) {
      await suggestNames(interaction, watchlist.items).catch(console.error);
    } else if (interaction.commandName === EVENT) {
      await suggestNames(interaction, events.items).catch(console.error);
    } else if (interaction.commandName === POLL) {
      await suggestPolls(interaction, polls).catch(console.error);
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
        await openBallot(interaction, polls, args);
      } else if (action === 'vote') {
        await interaction.deferUpdate();
        await vote(interaction, polls, args);
      }
    } else if (interaction.isModalSubmit()) {
      if (interaction.customId !== 'poll') return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await submitPoll(interaction, polls);
    } else if (interaction.isCommand() && interaction.commandName === POLL) {
      await handlePoll(interaction, polls);
    } else if (interaction.isCommand() && Object.hasOwn(commandHandlers, interaction.commandName)) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await commandHandlers[interaction.commandName](interaction, stores);
    }
  } catch (error) {
    await reportError(interaction, error);
  }
}

async function reportError(interaction, error) {
  const known = describeError(error);
  if (!known) console.error(error);
  const reply = { content: known ?? t('genericError') };
  // The error replaces the ballot, whose buttons may no longer match the saved votes.
  if (interaction.isButton()) reply.components = [];

  // The submitted text is returned as an attachment so nobody ever loses their work.
  let text = null;
  if (interaction.isChatInputCommand()) text = interaction.options.getString('text');
  else if (interaction.isModalSubmit()) text = submittedText(interaction);
  if (text?.trim()) {
    reply.content += `\n${t('textAttached')}`;
    reply.files = [new AttachmentBuilder(Buffer.from(text), { name: t('textFile') })];
  }

  try {
    if (interaction.deferred) await interaction.editReply(reply);
    else if (!interaction.replied)
      await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
  } catch (replyError) {
    console.error(replyError);
  }
}

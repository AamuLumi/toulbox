import { createHash } from 'node:crypto';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  MessageFlags,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
} from 'discord.js';
import { CREATE, EDIT, MAX_LENGTH, PREPARE_EDIT, ROLES } from './commands.js';

const MAX_ROLES = 25; // Discord's limit for a select menu
const CONFIRMATION_MS = 10_000; // how long an edit confirmation stays visible
const NO_PINGS = { parse: [] }; // the bot must not be a way around mention permissions

/** Error whose text is meant for the user. */
class UserError extends Error {}

const DISCORD_ERRORS = {
  10003: 'This channel no longer exists.',
  10008: 'This message no longer exists.',
  50001: "I don't have access to this channel.",
  50013: "I'm missing permissions in this channel.",
};

const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function canEdit(member, roleIds) {
  return (
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    roleIds.some((id) => member.roles.cache.has(id))
  );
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

// The fingerprint of the text being edited lets us detect a concurrent edit.
const formatReference = (message) =>
  `${message.channelId}-${message.id}-${fingerprint(message.content)}`;

function readReference(interaction) {
  const input = interaction.options.getString('message').trim();
  const match = /^(\d+)-(\d+)-([0-9a-f]{16})$/.exec(input);
  if (!match) {
    throw new UserError(
      `Invalid message reference: right-click the message > Apps > **${PREPARE_EDIT}** to get it.`,
    );
  }
  return match.slice(1);
}

const formatRoles = (ids) =>
  ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : 'none (only members with "Manage Server")';

const log = (interaction, action, messageId) =>
  console.log(
    `${new Date().toISOString()} ${action} message=${messageId} by=${interaction.user.tag} (${interaction.user.id})`,
  );

// --- Commands ---------------------------------------------------------------

async function create(interaction, store) {
  const text = readText(interaction);
  const roles = readRoles(interaction);
  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  if (!channel?.isSendable()) throw new UserError("I can't send messages in this channel.");

  const needed = [
    PermissionFlagsBits.ViewChannel,
    channel.isThread()
      ? PermissionFlagsBits.SendMessagesInThreads
      : PermissionFlagsBits.SendMessages,
  ];
  if (!channel.permissionsFor(interaction.member)?.has(needed)) {
    throw new UserError("You don't have permission to send messages in this channel.");
  }

  const message = await channel.send({ content: text, allowedMentions: NO_PINGS });
  log(interaction, 'create', message.id);
  await store.setRoles(message.id, roles);
  await interaction.editReply(
    `Message published: ${message.url}\nEditor roles: ${formatRoles(roles)}`,
  );
}

/** Bots cannot fill in the user's input box, so we give them a command to copy. */
async function prepareEdit(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);
  assertCanEdit(interaction, store, message.id);

  const reference = formatReference(message);
  const command = `/${EDIT} message:${reference} text:${message.content}`;
  const content = `Copy this command, paste it in the message box, then change the text:\n\`\`\`\n${command}\n\`\`\``;
  if (content.length <= MAX_LENGTH && !message.content.includes('```')) {
    await interaction.editReply(content);
    return;
  }

  // Too long for one message, or the text would close the code block early.
  await interaction.editReply({
    content: `This text can't be shown as a ready-made command. Type \`/${EDIT}\`, then fill in:\n- \`message\`: \`${reference}\`\n- \`text\`: the attached text, with your changes`,
    files: [new AttachmentBuilder(Buffer.from(message.content), { name: 'current-text.txt' })],
  });
}

async function edit(interaction, store) {
  const [channelId, messageId, before] = readReference(interaction);
  assertCanEdit(interaction, store, messageId);
  const text = readText(interaction);
  const message = await fetchMessage(interaction, channelId, messageId);
  if (fingerprint(message.content) !== before) {
    throw new UserError(
      `This message has changed since you got this command. Use **${PREPARE_EDIT}** again to start from the latest version.`,
    );
  }
  await message.edit({ content: text, allowedMentions: NO_PINGS });
  log(interaction, 'edit', messageId);
  await interaction.editReply(`Message edited: ${message.url}`);
  // Deleting fails if the user already dismissed the confirmation, which is fine.
  setTimeout(() => interaction.deleteReply().catch(() => {}), CONFIRMATION_MS).unref();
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
  log(interaction, `roles=[${roles}]`, messageId);
  await interaction.editReply({
    content: `Editor roles for ${message.url}: ${formatRoles(roles)}`,
    components: [],
  });
}

// --- Dispatch ---------------------------------------------------------------

const commandHandlers = {
  [CREATE]: create,
  [EDIT]: edit,
  [PREPARE_EDIT]: prepareEdit,
  [ROLES]: chooseRoles,
};

export async function handleInteraction(interaction, store) {
  if (!interaction.inCachedGuild()) return;
  try {
    if (interaction.isRoleSelectMenu()) {
      const [action, ...args] = interaction.customId.split(':');
      if (action !== 'roles') return;
      await interaction.deferUpdate();
      await saveRoles(interaction, store, args);
    } else if (interaction.isCommand() && Object.hasOwn(commandHandlers, interaction.commandName)) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await commandHandlers[interaction.commandName](interaction, store);
    }
  } catch (error) {
    await reportError(interaction, error);
  }
}

async function reportError(interaction, error) {
  const known = error instanceof UserError ? error.message : DISCORD_ERRORS[error.code];
  if (!known) console.error(error);
  const reply = { content: known ?? 'Something went wrong, check the bot logs.' };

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

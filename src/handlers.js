import { createHash } from 'node:crypto';
import {
  AttachmentBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { EDIT, PUBLISH, ROLES } from './commands.js';

const MAX_LENGTH = 2000; // Discord's limit for a bot message
const MAX_ROLES = 25; // Discord's limit for a select menu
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

function contentField(value) {
  const input = new TextInputBuilder()
    .setCustomId('content')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(MAX_LENGTH)
    .setRequired(true);
  if (value) input.setValue(value);
  return new LabelBuilder()
    .setLabel('Content')
    .setDescription('Discord Markdown is supported.')
    .setTextInputComponent(input);
}

function rolesField(selected = []) {
  const menu = new RoleSelectMenuBuilder()
    .setCustomId('roles')
    .setPlaceholder('No roles')
    .setMinValues(0)
    .setMaxValues(MAX_ROLES)
    .setRequired(false);
  if (selected.length) menu.setDefaultRoles(selected);
  return new LabelBuilder()
    .setLabel('Editor roles')
    .setDescription('Members with "Manage Server" can always edit.')
    .setRoleSelectMenuComponent(menu);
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

function readContent(interaction) {
  const content = interaction.fields.getTextInputValue('content');
  if (!content.trim()) throw new UserError('The message cannot be empty.');
  return content;
}

const readRoles = (interaction) => [
  ...(interaction.fields.getSelectedRoles('roles')?.keys() ?? []),
];

const formatRoles = (ids) =>
  ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : 'none (only members with "Manage Server")';

const log = (interaction, action, messageId) =>
  console.log(
    `${new Date().toISOString()} ${action} message=${messageId} by=${interaction.user.tag} (${interaction.user.id})`,
  );

// --- Opening forms ---------------------------------------------

async function openPublish(interaction) {
  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  if (!channel?.isSendable()) throw new UserError("I can't send messages in this channel.");

  const needed = [
    PermissionFlagsBits.ViewChannel,
    channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages,
  ];

  if (!channel.permissionsFor(interaction.member)?.has(needed)) {
    throw new UserError("You don't have permission to send messages in this channel.");
  }

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`publish:${channel.id}`)
      .setTitle('New message')
      .addLabelComponents(contentField(), rolesField()),
  );
}

async function openEdit(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);
  assertCanEdit(interaction, store, message.id);

  // The fingerprint of the displayed text lets us detect a concurrent edit on submit.
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`edit:${message.channelId}:${message.id}:${fingerprint(message.content)}`)
      .setTitle('Edit message')
      .addLabelComponents(contentField(message.content)),
  );
}

async function openRoles(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);

  // Discord would reject the form if it contained a role deleted since.
  const selected = store
    .getRoles(message.id)
    .filter((id) => interaction.guild.roles.cache.has(id));

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`roles:${message.channelId}:${message.id}`)
      .setTitle('Who can edit this message?')
      .addLabelComponents(rolesField(selected)),
  );
}

// --- Submitting forms --------------------------------------------------

async function submitPublish(interaction, store, [channelId]) {
  const content = readContent(interaction);
  const roles = readRoles(interaction);
  const channel = await interaction.guild.channels.fetch(channelId);
  const message = await channel.send({ content, allowedMentions: NO_PINGS });
  log(interaction, 'publish', message.id);
  await store.setRoles(message.id, roles);
  await interaction.editReply(`Message published: ${message.url}\nEditor roles: ${formatRoles(roles)}`);
}

async function submitEdit(interaction, store, [channelId, messageId, before]) {
  // Checked again here: the role may have been removed while the form was open.
  assertCanEdit(interaction, store, messageId);
  const content = readContent(interaction);
  const message = await fetchMessage(interaction, channelId, messageId);
  if (fingerprint(message.content) !== before) {
    throw new UserError(
      'Someone changed this message while you were editing it. Reopen it to start from the latest version.',
    );
  }
  await message.edit({ content, allowedMentions: NO_PINGS });
  log(interaction, 'edit', messageId);
  await interaction.editReply(`Message edited: ${message.url}`);
}

async function submitRoles(interaction, store, [channelId, messageId]) {
  const roles = readRoles(interaction);
  const message = await fetchMessage(interaction, channelId, messageId);
  await store.setRoles(messageId, roles);
  log(interaction, `roles=[${roles}]`, messageId);
  await interaction.editReply(`Editor roles for ${message.url}: ${formatRoles(roles)}`);
}

// --- Dispatch ---------------------------------------------------------------

const openers = { [PUBLISH]: openPublish, [EDIT]: openEdit, [ROLES]: openRoles };
const submitters = { publish: submitPublish, edit: submitEdit, roles: submitRoles };

export async function handleInteraction(interaction, store) {
  if (!interaction.inCachedGuild()) return;
  try {
    if (interaction.isModalSubmit()) {
      const [action, ...args] = interaction.customId.split(':');
      if (!Object.hasOwn(submitters, action)) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await submitters[action](interaction, store, args);
    } else if (interaction.isCommand() && Object.hasOwn(openers, interaction.commandName)) {
      await openers[interaction.commandName](interaction, store);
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
  if (interaction.isModalSubmit() && interaction.fields.fields.has('content')) {
    const text = interaction.fields.getTextInputValue('content');
    if (text.trim()) {
      reply.content += '\nYour text is attached.';
      reply.files = [new AttachmentBuilder(Buffer.from(text), { name: 'my-text.txt' })];
    }
  }

  try {
    if (interaction.deferred) await interaction.editReply(reply);
    else if (!interaction.replied) await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
  } catch (replyError) {
    console.error(replyError);
  }
}

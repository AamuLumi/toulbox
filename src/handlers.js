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

const MAX_LENGTH = 2000; // limite Discord pour le message d'un bot
const MAX_ROLES = 25; // limite Discord pour un menu de sélection
const NO_PINGS = { parse: [] }; // le bot ne doit pas servir à contourner les droits de mention

/** Erreur dont le texte est destiné à l'utilisateur. */
class UserError extends Error {}

const DISCORD_ERRORS = {
  10003: "Ce salon n'existe plus.",
  10008: "Ce message n'existe plus.",
  50001: "Je n'ai pas accès à ce salon.",
  50013: 'Il me manque des permissions dans ce salon.',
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
    .setCustomId('contenu')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(MAX_LENGTH)
    .setRequired(true);
  if (value) input.setValue(value);
  return new LabelBuilder()
    .setLabel('Contenu')
    .setDescription('Le Markdown de Discord fonctionne.')
    .setTextInputComponent(input);
}

function rolesField(selected = []) {
  const menu = new RoleSelectMenuBuilder()
    .setCustomId('roles')
    .setPlaceholder('Aucun rôle')
    .setMinValues(0)
    .setMaxValues(MAX_ROLES)
    .setRequired(false);
  if (selected.length) menu.setDefaultRoles(selected);
  return new LabelBuilder()
    .setLabel('Rôles éditeurs')
    .setDescription('Les membres avec « Gérer le serveur » peuvent toujours éditer.')
    .setRoleSelectMenuComponent(menu);
}

function assertOwnMessage(message, client) {
  if (message.author.id !== client.user.id) {
    throw new UserError(
      'Je ne peux agir que sur mes propres messages : Discord interdit de modifier ceux des autres.',
    );
  }
}

function assertCanEdit(interaction, store, messageId) {
  if (!canEdit(interaction.member, store.getRoles(messageId))) {
    throw new UserError("Aucun de tes rôles ne permet d'éditer ce message.");
  }
}

async function fetchMessage(interaction, channelId, messageId) {
  const channel = await interaction.guild.channels.fetch(channelId);
  const message = await channel.messages.fetch({ message: messageId, force: true });
  assertOwnMessage(message, interaction.client);
  return message;
}

function readContent(interaction) {
  const content = interaction.fields.getTextInputValue('contenu');
  if (!content.trim()) throw new UserError('Le message ne peut pas être vide.');
  return content;
}

const readRoles = (interaction) => [
  ...(interaction.fields.getSelectedRoles('roles')?.keys() ?? []),
];

const formatRoles = (ids) =>
  ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : 'aucun (administrateurs seulement)';

const log = (interaction, action, messageId) =>
  console.log(
    `${new Date().toISOString()} ${action} message=${messageId} par=${interaction.user.tag} (${interaction.user.id})`,
  );

// --- Ouverture des formulaires ---------------------------------------------

async function openPublish(interaction) {
  const channel = interaction.options.getChannel('salon') ?? interaction.channel;
  if (!channel?.isSendable()) throw new UserError('Je ne peux pas écrire dans ce salon.');

  const needed = [
    PermissionFlagsBits.ViewChannel,
    channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages,
  ];

  if (!channel.permissionsFor(interaction.member)?.has(needed)) {
    throw new UserError("Tu n'as pas le droit d'écrire dans ce salon.");
  }

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`publier:${channel.id}`)
      .setTitle('Nouveau message')
      .addLabelComponents(contentField(), rolesField()),
  );
}

async function openEdit(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);
  assertCanEdit(interaction, store, message.id);

  // L'empreinte du texte affiché permet de détecter une édition concurrente à l'envoi.
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`modifier:${message.channelId}:${message.id}:${fingerprint(message.content)}`)
      .setTitle('Modifier le message')
      .addLabelComponents(contentField(message.content)),
  );
}

async function openRoles(interaction, store) {
  const message = interaction.targetMessage;
  assertOwnMessage(message, interaction.client);

  // Un rôle supprimé depuis ferait rejeter le formulaire par Discord.
  const selected = store
    .getRoles(message.id)
    .filter((id) => interaction.guild.roles.cache.has(id));

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`roles:${message.channelId}:${message.id}`)
      .setTitle('Qui peut éditer ce message ?')
      .addLabelComponents(rolesField(selected)),
  );
}

// --- Envoi des formulaires --------------------------------------------------

async function submitPublish(interaction, store, [channelId]) {
  const content = readContent(interaction);
  const roles = readRoles(interaction);
  const channel = await interaction.guild.channels.fetch(channelId);
  const message = await channel.send({ content, allowedMentions: NO_PINGS });
  log(interaction, 'publication', message.id);
  await store.setRoles(message.id, roles);
  await interaction.editReply(`Message publié : ${message.url}\nRôles éditeurs : ${formatRoles(roles)}`);
}

async function submitEdit(interaction, store, [channelId, messageId, before]) {
  // Revérifié ici : le rôle a pu être retiré pendant que le formulaire était ouvert.
  assertCanEdit(interaction, store, messageId);
  const content = readContent(interaction);
  const message = await fetchMessage(interaction, channelId, messageId);
  if (fingerprint(message.content) !== before) {
    throw new UserError(
      "Quelqu'un a modifié ce message pendant que tu l'éditais. Rouvre-le pour partir de la dernière version.",
    );
  }
  await message.edit({ content, allowedMentions: NO_PINGS });
  log(interaction, 'édition', messageId);
  await interaction.editReply(`Message modifié : ${message.url}`);
}

async function submitRoles(interaction, store, [channelId, messageId]) {
  const roles = readRoles(interaction);
  const message = await fetchMessage(interaction, channelId, messageId);
  await store.setRoles(messageId, roles);
  log(interaction, `rôles=[${roles}]`, messageId);
  await interaction.editReply(`Rôles éditeurs de ${message.url} : ${formatRoles(roles)}`);
}

// --- Aiguillage ---------------------------------------------------------------

const openers = { [PUBLISH]: openPublish, [EDIT]: openEdit, [ROLES]: openRoles };
const submitters = { publier: submitPublish, modifier: submitEdit, roles: submitRoles };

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
  const reply = { content: known ?? 'Une erreur est survenue, regarde les logs du bot.' };

  // Le texte saisi est rendu en pièce jointe pour ne jamais perdre le travail de la personne.
  if (interaction.isModalSubmit() && interaction.fields.fields.has('contenu')) {
    const text = interaction.fields.getTextInputValue('contenu');
    if (text.trim()) {
      reply.content += '\nTon texte est en pièce jointe.';
      reply.files = [new AttachmentBuilder(Buffer.from(text), { name: 'mon-texte.txt' })];
    }
  }

  try {
    if (interaction.deferred) await interaction.editReply(reply);
    else if (!interaction.replied) await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
  } catch (replyError) {
    console.error(replyError);
  }
}

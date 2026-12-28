import {
  ApplicationCommandType,
  ChannelType,
  ContextMenuCommandBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

export const CREATE = 'create';
export const EDIT = 'edit';
export const PREPARE_EDIT = 'Edit message';
export const ROLES = 'Editor roles';

export const MAX_LENGTH = 2000; // Discord's limit for a bot message

export const commands = [
  new SlashCommandBuilder()
    .setName(CREATE)
    .setDescription('Publish a message editable by the roles you choose')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((option) =>
      option
        .setName('text')
        .setDescription('Message text (Discord Markdown is supported)')
        .setMaxLength(MAX_LENGTH)
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('roles')
        .setDescription('Roles that can edit the message, e.g. @Mods @Writers'),
    )
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Destination channel (default: the current channel)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  // The next two are visible to everyone: the bot checks edit rights itself, message by message.
  new SlashCommandBuilder()
    .setName(EDIT)
    .setDescription(`Edit a message: right-click it > Apps > ${PREPARE_EDIT} to get this command`)
    .addStringOption((option) =>
      option
        .setName('message')
        .setDescription(`Reference given by "${PREPARE_EDIT}"`)
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('text')
        .setDescription('New text, replacing the current one')
        .setMaxLength(MAX_LENGTH)
        .setRequired(true),
    ),

  new ContextMenuCommandBuilder().setName(PREPARE_EDIT).setType(ApplicationCommandType.Message),

  new ContextMenuCommandBuilder()
    .setName(ROLES)
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];

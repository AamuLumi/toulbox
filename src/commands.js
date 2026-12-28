import {
  ApplicationCommandType,
  ChannelType,
  ContextMenuCommandBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

export const PUBLISH = 'publish';
export const EDIT = 'Edit message';
export const ROLES = 'Editor roles';

export const commands = [
  new SlashCommandBuilder()
    .setName(PUBLISH)
    .setDescription('Publish a message editable by the roles you choose')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Destination channel (default: the current channel)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  // Visible to everyone: the bot checks edit rights itself, message by message.
  new ContextMenuCommandBuilder().setName(EDIT).setType(ApplicationCommandType.Message),

  new ContextMenuCommandBuilder()
    .setName(ROLES)
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];

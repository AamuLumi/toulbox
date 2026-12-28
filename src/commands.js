import {
  ApplicationCommandType,
  ChannelType,
  ContextMenuCommandBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

export const PUBLISH = 'publier';
export const EDIT = 'Modifier le message';
export const ROLES = 'Rôles éditeurs';

export const commands = [
  new SlashCommandBuilder()
    .setName(PUBLISH)
    .setDescription('Publie un message éditable par les rôles de ton choix')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((option) =>
      option
        .setName('salon')
        .setDescription('Salon de destination (par défaut : le salon actuel)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  // Visible par tout le monde : le droit d'éditer est vérifié par le bot, message par message.
  new ContextMenuCommandBuilder().setName(EDIT).setType(ApplicationCommandType.Message),

  new ContextMenuCommandBuilder()
    .setName(ROLES)
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];

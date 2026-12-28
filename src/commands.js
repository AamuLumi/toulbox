import {
  ApplicationCommandType,
  ChannelType,
  ContextMenuCommandBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

export const CREATE = 'create';
export const EDIT = 'Edit message';
export const ROLES = 'Editor roles';
export const WATCHLIST = 'watchlist';

export const MAX_LENGTH = 2000; // Discord's limit for a bot message

// Low enough for a poll of 15 items to fit in an embed (6000 characters), even with escaped names.
const MAX_NAME_LENGTH = 80; // also Discord's limit for a button label
const MAX_ACCESS_LENGTH = 200;
const MAX_POLL_MINUTES = 7 * 24 * 60;

const nameOption = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_NAME_LENGTH);
const accessOption = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_ACCESS_LENGTH);
const existingName = (option) =>
  nameOption(
    'name',
    'Current name of the item: start typing to get suggestions',
  )(option)
    .setRequired(true)
    .setAutocomplete(true);

export const commands = [
  new SlashCommandBuilder()
    .setName(CREATE)
    .setDescription('Publish a message editable by the roles you choose')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((option) =>
      option
        .setName('text')
        .setDescription(
          `Message text, up to ${MAX_LENGTH} characters (Discord Markdown is supported)`,
        )
        .setMaxLength(MAX_LENGTH)
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('roles')
        .setDescription(
          'Optional: roles that can edit the message. Type @ and pick each one, e.g. @Mods @Writers',
        ),
    )
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Optional: channel to publish in (default: the current channel)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  // Visible to everyone: the bot checks edit rights itself, message by message.
  new ContextMenuCommandBuilder().setName(EDIT).setType(ApplicationCommandType.Message),

  new ContextMenuCommandBuilder()
    .setName(ROLES)
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  // Open to everyone: the bot itself checks who can change an item or end a poll.
  new SlashCommandBuilder()
    .setName(WATCHLIST)
    .setDescription('Manage the community watchlist')
    .addSubcommand((command) =>
      command
        .setName('add')
        .setDescription('Add an item to the watchlist')
        .addStringOption((option) =>
          nameOption(
            'name',
            `Name of the movie, series, etc., up to ${MAX_NAME_LENGTH} characters`,
          )(option).setRequired(true),
        )
        .addStringOption((option) =>
          accessOption(
            'access',
            `Where to watch it: URL or platform name, up to ${MAX_ACCESS_LENGTH} characters`,
          )(option).setRequired(true),
        ),
    )
    .addSubcommand((command) =>
      command
        .setName('remove')
        .setDescription('Remove an item that you added')
        .addStringOption(existingName),
    )
    .addSubcommand((command) =>
      command
        .setName('edit')
        .setDescription('Change the name or access of an item that you added')
        .addStringOption(existingName)
        .addStringOption(
          nameOption('new_name', 'Optional: new name (leave out to keep the current one)'),
        )
        .addStringOption(
          accessOption(
            'new_access',
            'Optional: new URL or platform name (leave out to keep the current one)',
          ),
        ),
    )
    .addSubcommand((command) => command.setName('list').setDescription('Show the watchlist'))
    .addSubcommand((command) =>
      command
        .setName('poll')
        .setDescription('Start a poll on up to 15 random items from the watchlist')
        .addIntegerOption((option) =>
          option
            .setName('duration')
            .setDescription(`Poll duration in minutes, from 1 to ${MAX_POLL_MINUTES} (7 days)`)
            .setMinValue(1)
            .setMaxValue(MAX_POLL_MINUTES)
            .setRequired(true),
        ),
    )
    .addSubcommand((command) =>
      command
        .setName('poll-close')
        .setDescription('End the poll that you started and show its results'),
    ),
];

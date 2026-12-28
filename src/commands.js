import {
  ApplicationCommandType,
  ChannelType,
  ContextMenuCommandBuilder,
  Locale,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { EVENT_TYPES, MAX_EVENT_DESCRIPTION, MAX_EVENT_NAME, MAX_EVENTS } from './events.js';
import { locales, t } from './i18n.js';
import { MAX_POLL_MINUTES } from './polls.js';

export const MESSAGE = 'message';
export const EDIT = 'Edit message';
export const ROLES = 'Editor roles';
export const WATCHLIST = 'watchlist';
export const POLL = 'poll';
export const EVENT = 'event';
export const SETTING = 'setting';

export const MAX_LENGTH = 2000; // Discord's limit for a bot message

// Low enough for a poll of 15 items to fit in an embed (6000 characters), even with escaped names.
const MAX_NAME_LENGTH = 80; // also Discord's limit for a button label
const MAX_ACCESS_LENGTH = 200;

const nameOption = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_NAME_LENGTH);
const accessOption = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_ACCESS_LENGTH);
const existingName = (option) =>
  nameOption('name', t('existingName'))(option).setRequired(true).setAutocomplete(true);

const eventName = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_EVENT_NAME);
const eventType = (name, description) => (option) =>
  option
    .setName(name)
    .setDescription(description)
    .addChoices(Object.entries(EVENT_TYPES).map(([value, key]) => ({ name: t(key), value })));
const eventDescription = (name, description) => (option) =>
  option.setName(name).setDescription(description).setMaxLength(MAX_EVENT_DESCRIPTION);
const eventImage = (name, description) => (option) =>
  option.setName(name).setDescription(description);

const pollId = (option) =>
  option.setName('id').setDescription(t('pollId')).setRequired(true).setAutocomplete(true);

/**
 * Shows a context menu command under a translated name. The real name never changes: the bot
 * recognizes commands by it, and Discord would drop the permissions set by admins on a renamed one.
 * Every locale gets the same name, as the bot's language does not depend on the user's.
 */
const displayName = (name) =>
  Object.fromEntries(Object.values(Locale).map((locale) => [locale, name]));

/** Command definitions in the bot's current language. */
export const buildCommands = () => [
  new SlashCommandBuilder()
    .setName(MESSAGE)
    .setDescription(t('messageDescription'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((command) =>
      command
        .setName('create')
        .setDescription(t('createDescription'))
        .addStringOption((option) =>
          option
            .setName('text')
            .setDescription(t('createText', { max: MAX_LENGTH }))
            .setMaxLength(MAX_LENGTH)
            .setRequired(true),
        )
        .addStringOption((option) => option.setName('roles').setDescription(t('createRoles')))
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription(t('createChannel'))
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        ),
    ),

  // Visible to everyone: the bot checks edit rights itself, message by message.
  new ContextMenuCommandBuilder()
    .setName(EDIT)
    .setNameLocalizations(displayName(t('editCommand')))
    .setType(ApplicationCommandType.Message),

  new ContextMenuCommandBuilder()
    .setName(ROLES)
    .setNameLocalizations(displayName(t('rolesCommand')))
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  // Open to everyone: the bot itself checks who can change an item or end a poll.
  new SlashCommandBuilder()
    .setName(WATCHLIST)
    .setDescription(t('watchlistDescription'))
    .addSubcommand((command) =>
      command
        .setName('add')
        .setDescription(t('addDescription'))
        .addStringOption((option) =>
          nameOption('name', t('addName', { max: MAX_NAME_LENGTH }))(option).setRequired(true),
        )
        .addStringOption((option) =>
          accessOption(
            'access',
            t('addAccess', { max: MAX_ACCESS_LENGTH }),
          )(option).setRequired(true),
        ),
    )
    .addSubcommand((command) =>
      command
        .setName('remove')
        .setDescription(t('removeDescription'))
        .addStringOption(existingName),
    )
    .addSubcommand((command) =>
      command
        .setName('edit')
        .setDescription(t('editDescription'))
        .addStringOption(existingName)
        .addStringOption(nameOption('new_name', t('editNewName')))
        .addStringOption(accessOption('new_access', t('editNewAccess'))),
    )
    .addSubcommand((command) => command.setName('list').setDescription(t('listDescription')))
    .addSubcommand((command) =>
      command
        .setName('poll')
        .setDescription(t('pollDescription'))
        .addIntegerOption((option) =>
          option
            .setName('duration')
            .setDescription(t('pollDuration', { max: MAX_POLL_MINUTES }))
            .setMinValue(1)
            .setMaxValue(MAX_POLL_MINUTES)
            .setRequired(true),
        ),
    )
    .addSubcommand((command) =>
      command.setName('poll-close').setDescription(t('pollCloseDescription')),
    ),

  // Open to everyone who can write in the channel. The bot itself checks who can close a poll.
  new SlashCommandBuilder()
    .setName(POLL)
    .setDescription(t('pollCommandDescription'))
    .addSubcommand((command) =>
      command.setName('create').setDescription(t('pollCreateDescription')),
    )
    .addSubcommand((command) =>
      command.setName('close').setDescription(t('pollCloseDescription')).addIntegerOption(pollId),
    )
    .addSubcommand((command) =>
      command.setName('clone').setDescription(t('pollCloneDescription')).addIntegerOption(pollId),
    ),

  // Visible to everyone, for the list: the bot itself checks who can change it.
  new SlashCommandBuilder()
    .setName(EVENT)
    .setDescription(t('eventCommandDescription'))
    .addSubcommand((command) =>
      command
        .setName('add')
        .setDescription(t('eventAddDescription', { max: MAX_EVENTS }))
        .addStringOption((option) =>
          eventName('name', t('eventName', { max: MAX_EVENT_NAME }))(option).setRequired(true),
        )
        .addStringOption((option) => eventType('type', t('eventType'))(option).setRequired(true))
        .addStringOption((option) =>
          eventDescription(
            'description',
            t('eventDescription', { max: MAX_EVENT_DESCRIPTION }),
          )(option).setRequired(true),
        )
        .addAttachmentOption((option) =>
          eventImage('image', t('eventImage'))(option).setRequired(true),
        ),
    )
    .addSubcommand((command) =>
      command
        .setName('remove')
        .setDescription(t('eventRemoveDescription'))
        .addStringOption(existingName),
    )
    .addSubcommand((command) =>
      command
        .setName('edit')
        .setDescription(t('eventEditDescription'))
        .addStringOption(existingName)
        .addStringOption(eventName('new_name', t('editNewName')))
        .addStringOption(eventType('new_type', t('eventNewType')))
        .addStringOption(eventDescription('new_description', t('eventNewDescription')))
        .addAttachmentOption(eventImage('new_image', t('eventNewImage'))),
    )
    .addSubcommand((command) => command.setName('list').setDescription(t('eventListDescription'))),

  new SlashCommandBuilder()
    .setName(SETTING)
    .setDescription(t('settingDescription'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((command) =>
      command
        .setName('lang')
        .setDescription(t('settingLangDescription'))
        .addStringOption((option) =>
          option
            .setName('language')
            .setDescription(t('settingLangLanguage'))
            .setRequired(true)
            .addChoices(
              Object.keys(locales).map((value) => ({ name: value.toUpperCase(), value })),
            ),
        ),
    )
    .addSubcommand((command) =>
      command
        .setName('events')
        .setDescription(t('settingEventsDescription'))
        .addRoleOption((option) => option.setName('role').setDescription(t('settingEventsRole')))
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription(t('settingEventsChannel'))
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addChannelOption((option) =>
          option
            .setName('voice')
            .setDescription(t('settingEventsVoice'))
            .addChannelTypes(ChannelType.GuildVoice),
        ),
    ),
];

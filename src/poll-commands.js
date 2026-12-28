import {
  ChannelType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputStyle,
} from 'discord.js';
import { t } from './i18n.js';
import {
  canClose,
  closePoll,
  MAX_ITEM_LENGTH,
  MAX_ITEMS,
  MAX_POLL_MINUTES,
  startPoll,
} from './polls.js';
import { assertCanPublish, isAdmin, MAX_ROLES, UserError } from './shared.js';

const MAX_TITLE = 120; // up to 240 once escaped, in an embed title of 256
const MAX_POLL_DESCRIPTION = 1000;
const MAX_ITEMS_TEXT = 2000; // enough for the longest valid list, with some blank lines
const MAX_SETTINGS_TEXT = 200;
const MAX_CHOICES = 25; // Discord's limit for autocomplete
const MAX_CHOICE_LENGTH = 100;

const EMPTY_POLL = {
  title: '',
  description: '',
  items: [],
  roleIds: [],
  showVotes: false,
  showVoters: false,
  maxVotes: 1,
  duration: 0,
};

// --- Create and clone -------------------------------------------------------

// Polls saved before `showVoters` existed don't have it.
const formatSettings = ({ showVotes, showVoters = false, duration, maxVotes }) =>
  `votesDisplayedDuringVote:${showVotes} votersDisplayedAtEnd:${showVoters} duration:${duration} votes:${maxVotes}`;

/** Leaves out empty values, which mean nothing to prefill. */
const prefill = (input, value) => (value ? input.setValue(value) : input);

/** Discord allows 5 fields in a modal, so four settings share one text field. */
function pollModal(interaction, source) {
  // Discord would reject the modal if it contained a role deleted since.
  const roleIds = source.roleIds.filter((id) => interaction.guild.roles.cache.has(id));

  return new ModalBuilder()
    .setCustomId('poll')
    .setTitle(t('pollModalTitle'))
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(t('pollModalName'))
        .setTextInputComponent((input) =>
          prefill(input, source.title)
            .setCustomId('title')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(MAX_TITLE)
            .setRequired(true),
        ),
      new LabelBuilder()
        .setLabel(t('pollModalDescription'))
        .setTextInputComponent((input) =>
          prefill(input, source.description)
            .setCustomId('description')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(MAX_POLL_DESCRIPTION)
            .setRequired(false),
        ),
      new LabelBuilder()
        .setLabel(t('pollModalItems'))
        .setDescription(t('pollModalItemsHelp', { max: MAX_ITEMS, length: MAX_ITEM_LENGTH }))
        .setTextInputComponent((input) =>
          prefill(input, source.items.map(({ name }) => name).join('\n'))
            .setCustomId('items')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(MAX_ITEMS_TEXT)
            .setRequired(true),
        ),
      new LabelBuilder()
        .setLabel(t('pollModalRoles'))
        .setDescription(t('pollModalRolesHelp'))
        .setRoleSelectMenuComponent((menu) => {
          menu.setCustomId('roles').setMinValues(0).setMaxValues(MAX_ROLES).setRequired(false);
          return roleIds.length ? menu.setDefaultRoles(roleIds) : menu;
        }),
      new LabelBuilder()
        .setLabel(t('pollModalSettings'))
        .setDescription(t('pollModalSettingsHelp'))
        .setTextInputComponent((input) =>
          input
            .setCustomId('settings')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(MAX_SETTINGS_TEXT)
            .setValue(formatSettings(source))
            .setRequired(false),
        ),
    );
}

async function openModal(interaction, source) {
  // Checked again on submission. Failing now avoids filling in the modal for nothing.
  assertCanPublish(interaction.member, interaction.channel);
  await interaction.showModal(pollModal(interaction, source));
}

const create = (interaction) => openModal(interaction, EMPTY_POLL);

/** A clone would otherwise reveal polls from private channels. */
function canSee(interaction, poll) {
  if (canClose(interaction, poll)) return true;
  const channel = interaction.guild.channels.cache.get(poll.channelId);
  return (
    channel !== undefined &&
    channel.type !== ChannelType.PrivateThread &&
    Boolean(channel.permissionsFor(interaction.member)?.has(PermissionFlagsBits.ViewChannel))
  );
}

async function clone(interaction, polls) {
  const poll = polls.find(interaction.options.getInteger('id'));
  if (!poll || !canSee(interaction, poll)) throw new UserError(t('pollNotFound'));
  await openModal(interaction, poll);
}

/** One item per line. Blank lines and duplicates are ignored. */
function readItems(text) {
  const names = new Map();
  for (const line of text.split('\n')) {
    const name = line.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  const items = [...names.values()].map((name) => ({ name }));
  if (items.length < 2) throw new UserError(t('tooFewItems'));
  if (items.length > MAX_ITEMS) {
    throw new UserError(t('tooManyItems', { max: MAX_ITEMS, count: items.length }));
  }
  const long = items.find(({ name }) => name.length > MAX_ITEM_LENGTH);
  if (long) {
    throw new UserError(
      t('itemTooLong', { max: MAX_ITEM_LENGTH, start: `${long.name.slice(0, 40)}…` }),
    );
  }
  return items;
}

const readBoolean = (value) => {
  if (value === 'true') return true;
  return value === 'false' ? false : undefined;
};
const readInteger = (min, max) => (value) => {
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  return number >= min && number <= max ? number : undefined;
};

/** Names typed by the user, in lowercase, with the poll property and a reader for each. */
const SETTINGS = {
  votesdisplayedduringvote: ['showVotes', readBoolean],
  votersdisplayedatend: ['showVoters', readBoolean],
  duration: ['duration', readInteger(0, MAX_POLL_MINUTES)],
  votes: ['maxVotes', readInteger(1, MAX_ITEMS)],
};

/** Reads `name:value` pairs. Settings left out keep their default value. */
function readSettings(text) {
  const { showVotes, showVoters, duration, maxVotes } = EMPTY_POLL;
  const settings = { showVotes, showVoters, duration, maxVotes };
  const pairs = text
    .toLowerCase()
    .replace(/\s*:\s*/g, ':')
    .split(/[\s,]+/)
    .filter(Boolean);
  for (const pair of pairs) {
    const [name, ...rest] = pair.split(':');
    const [property, read] = Object.hasOwn(SETTINGS, name) ? SETTINGS[name] : [];
    const value = read?.(rest.join(':'));
    // Ignoring a typo would publish a poll with the wrong settings.
    if (value === undefined) {
      throw new UserError(
        t('invalidSetting', { setting: pair, maxDuration: MAX_POLL_MINUTES, maxVotes: MAX_ITEMS }),
      );
    }
    settings[property] = value;
  }
  return settings;
}

export async function submitPoll(interaction, polls) {
  const { fields } = interaction;
  const title = fields.getTextInputValue('title').trim();
  if (!title) throw new UserError(t('emptyTitle'));
  await startPoll(interaction, polls, {
    kind: 'poll',
    title,
    description: fields.getTextInputValue('description').trim(),
    items: readItems(fields.getTextInputValue('items')),
    roleIds: [...(fields.getSelectedRoles('roles')?.keys() ?? [])],
    ...readSettings(fields.getTextInputValue('settings')),
  });
}

/** What the user typed in the modal, to give it back after an error. */
export const submittedText = ({ fields }) =>
  ['title', 'description', 'items', 'settings']
    .map((field) => fields.getTextInputValue(field))
    .join('\n\n');

// --- Close ------------------------------------------------------------------

async function close(interaction, polls) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const poll = polls.find(interaction.options.getInteger('id'));
  if (!poll || !canSee(interaction, poll)) throw new UserError(t('pollNotFound'));
  if (poll.closed) throw new UserError(t('pollOver'));
  await closePoll(interaction, polls, poll);
}

// --- Dispatch ---------------------------------------------------------------

/** Suggests polls by ID or title, most recent first. */
export async function suggestPolls(interaction, polls) {
  const typed = interaction.options.getFocused().trim().toLowerCase();
  const candidates =
    interaction.options.getSubcommand() === 'close'
      ? polls.open.filter((poll) => canClose(interaction, poll))
      : polls.all.filter((poll) => canSee(interaction, poll));
  await interaction.respond(
    candidates
      .map(({ id, title }) => ({ name: `#${id} ${title}`, value: id }))
      .filter(({ name }) => name.toLowerCase().includes(typed))
      .reverse()
      .slice(0, MAX_CHOICES)
      .map(({ name, value }) => ({ name: name.slice(0, MAX_CHOICE_LENGTH), value })),
  );
}

const subcommands = { create, clone, close };

/** Unlike other commands, it is not deferred by the caller: a modal must be the first response. */
export const handlePoll = (interaction, polls) =>
  subcommands[interaction.options.getSubcommand()](interaction, polls);

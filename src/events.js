import { escapeMarkdown } from 'discord.js';
import { t } from './i18n.js';
import { confirm, isAdmin, log, readOption, showList, UserError } from './shared.js';

/** Types with the key of their text. Their usual days are in `event-planner.js`. */
export const EVENT_TYPES = { chill: 'typeChill', farm: 'typeFarm', special: 'typeSpecial' };

export const MAX_EVENTS = 25; // Discord's limit for the buttons of a ballot
export const MAX_EVENT_NAME = 60; // low enough for a poll of 25 events to fit in an embed
export const MAX_EVENT_DESCRIPTION = 1000; // Discord's limit for a scheduled event
const MAX_IMAGE_MB = 8;
const IMAGE_EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg' };
const DOWNLOAD_TIMEOUT_MS = 30_000;

function assertCanManage({ member }, settings) {
  const { roleId } = settings.events;
  if (!isAdmin(member) && !(roleId && member.roles.cache.has(roleId))) {
    throw new UserError(t('cannotManageEvents'));
  }
}

function findEvent(interaction, events) {
  const name = readOption(interaction, 'name');
  const event = events.find(name);
  if (!event) throw new UserError(t('eventNotFound', { name: escapeMarkdown(name) }));
  return event;
}

function assertNameIsFree(events, name, except) {
  const existing = events.find(name);
  if (existing && existing !== except) {
    throw new UserError(t('eventExists', { name: escapeMarkdown(existing.name) }));
  }
}

function assertCanAdd(events, name) {
  assertNameIsFree(events, name);
  if (events.items.length >= MAX_EVENTS) {
    throw new UserError(t('tooManyEvents', { max: MAX_EVENTS }));
  }
}

async function readImage(interaction, option) {
  const attachment = interaction.options.getAttachment(option);
  if (!attachment) return null;
  const extension = IMAGE_EXTENSIONS[attachment.contentType];
  if (!extension || attachment.size > MAX_IMAGE_MB * 1024 * 1024) {
    throw new UserError(t('invalidImage', { max: MAX_IMAGE_MB }));
  }
  try {
    const response = await fetch(attachment.url, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { data: Buffer.from(await response.arrayBuffer()), extension };
  } catch (error) {
    console.error('Could not download an image:', error);
    throw new UserError(t('imageNotDownloaded'));
  }
}

const describe = ({ name, type }) => ({ name: escapeMarkdown(name), type: t(EVENT_TYPES[type]) });

async function add(interaction, events, settings) {
  assertCanManage(interaction, settings);
  const event = {
    name: readOption(interaction, 'name'),
    type: interaction.options.getString('type'),
    description: readOption(interaction, 'description'),
    addedBy: interaction.user.id,
  };
  assertCanAdd(events, event.name);
  const image = await readImage(interaction, 'image');
  assertCanAdd(events, event.name); // the list may have changed during the download
  await events.add(event, image);
  log(interaction.user, `event-add name=${JSON.stringify(event.name)}`);
  await confirm(interaction, t('eventAdded', describe(event)));
}

async function remove(interaction, events, settings) {
  assertCanManage(interaction, settings);
  const event = findEvent(interaction, events);
  await events.remove(event);
  log(interaction.user, `event-remove name=${JSON.stringify(event.name)}`);
  await confirm(interaction, t('eventRemoved', describe(event)));
}

async function edit(interaction, events, settings) {
  assertCanManage(interaction, settings);
  const event = findEvent(interaction, events);
  const changes = Object.fromEntries(
    Object.entries({
      name: readOption(interaction, 'new_name'),
      type: interaction.options.getString('new_type'),
      description: readOption(interaction, 'new_description'),
    }).filter(([, value]) => value !== null),
  );
  if (changes.name) assertNameIsFree(events, changes.name, event);
  const image = await readImage(interaction, 'new_image');
  if (!image && !Object.keys(changes).length) throw new UserError(t('eventUnchanged'));
  if (changes.name) assertNameIsFree(events, changes.name, event);

  const before = JSON.stringify(event.name);
  await events.update(event, changes, image);
  log(interaction.user, `event-edit name=${before} new_name=${JSON.stringify(event.name)}`);
  await confirm(interaction, t('eventUpdated', describe(event)));
}

async function list(interaction, events) {
  if (!events.items.length) throw new UserError(t('noEventsInList'));
  await showList(
    interaction,
    t('eventListTitle', { count: events.items.length }),
    events.items.map((event) =>
      t('eventListItem', { ...describe(event), description: event.description }),
    ),
  );
}

const subcommands = { add, remove, edit, list };

export const handleEvent = (interaction, { events, settings }) =>
  subcommands[interaction.options.getSubcommand()](interaction, events, settings);

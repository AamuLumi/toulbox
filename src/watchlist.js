import { randomInt } from 'node:crypto';
import { EmbedBuilder, escapeMarkdown, MessageFlags } from 'discord.js';
import { t } from './i18n.js';
import { closePoll, startPoll } from './polls.js';
import { confirm, isAdmin, log, NO_PINGS, UserError } from './shared.js';

const WATCHLIST_POLL = 'watchlist';
const MAX_POLL_ITEMS = 15;
const MAX_CHOICES = 25; // Discord's limit for autocomplete
const MAX_DESCRIPTION = 4096; // Discord's limit for an embed description

// --- List -------------------------------------------------------------------

function readOption(interaction, option) {
  const value = interaction.options.getString(option);
  if (value === null) return null;
  if (!value.trim()) throw new UserError(t('emptyOption', { option }));
  return value.trim();
}

function findItem(interaction, watchlist) {
  const name = readOption(interaction, 'name');
  const item = watchlist.find(name);
  if (!item) throw new UserError(t('itemNotFound', { name: escapeMarkdown(name) }));
  return item;
}

function assertNameIsFree(watchlist, name, except) {
  const existing = watchlist.find(name);
  if (existing && existing !== except) {
    throw new UserError(t('itemExists', { name: escapeMarkdown(existing.name) }));
  }
}

function assertOwnItem(interaction, item) {
  if (item.addedBy !== interaction.user.id && !isAdmin(interaction.member)) {
    throw new UserError(t('notOwnItem'));
  }
}

async function add(interaction, watchlist) {
  const name = readOption(interaction, 'name');
  const access = readOption(interaction, 'access');
  assertNameIsFree(watchlist, name);
  await watchlist.add({ name, access, addedBy: interaction.user.id });
  log(interaction.user, `watchlist-add name=${JSON.stringify(name)}`);
  await confirm(interaction, t('itemAdded', { name: escapeMarkdown(name), access }));
}

async function remove(interaction, watchlist) {
  const item = findItem(interaction, watchlist);
  assertOwnItem(interaction, item);
  await watchlist.remove(item);
  log(interaction.user, `watchlist-remove name=${JSON.stringify(item.name)}`);
  await confirm(interaction, t('itemRemoved', { name: escapeMarkdown(item.name) }));
}

async function edit(interaction, watchlist) {
  const item = findItem(interaction, watchlist);
  assertOwnItem(interaction, item);
  const name = readOption(interaction, 'new_name');
  const access = readOption(interaction, 'new_access');
  if (name === null && access === null) {
    throw new UserError(t('nothingToChange'));
  }
  if (name !== null) assertNameIsFree(watchlist, name, item);

  const before = JSON.stringify(item.name);
  item.name = name ?? item.name;
  item.access = access ?? item.access;
  await watchlist.save();
  log(interaction.user, `watchlist-edit name=${before} new_name=${JSON.stringify(item.name)}`);
  await confirm(
    interaction,
    t('itemUpdated', { name: escapeMarkdown(item.name), access: item.access }),
  );
}

/** Shows the whole list, privately, in as many messages as needed. */
async function list(interaction, watchlist) {
  if (!watchlist.items.length) {
    throw new UserError(t('emptyWatchlist'));
  }
  const pages = [''];
  for (const { name, access, addedBy } of watchlist.items) {
    const line = `- ${t('listItem', { name: escapeMarkdown(name), access, member: `<@${addedBy}>` })}\n`;
    if (pages.at(-1).length + line.length > MAX_DESCRIPTION) pages.push('');
    pages[pages.length - 1] += line;
  }

  const title = t('listTitle', { count: watchlist.items.length });
  const [first, ...rest] = pages.map((page) => new EmbedBuilder().setDescription(page));
  await interaction.editReply({ embeds: [first.setTitle(title)], allowedMentions: NO_PINGS });
  for (const embed of rest) {
    await interaction.followUp({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
      allowedMentions: NO_PINGS,
    });
  }
}

/** Suggests existing names for `/watchlist remove` and `/watchlist edit`. */
export async function suggestNames(interaction, watchlist) {
  const typed = interaction.options.getFocused().trim().toLowerCase();
  await interaction.respond(
    watchlist.items
      .filter(({ name }) => name.toLowerCase().includes(typed))
      .slice(0, MAX_CHOICES)
      .map(({ name }) => ({ name, value: name })),
  );
}

// --- Poll -------------------------------------------------------------------

const currentPoll = (polls) => polls.open.find(({ kind }) => kind === WATCHLIST_POLL);

function pickRandom(items, count) {
  const pool = [...items];
  const picked = [];
  while (pool.length && picked.length < count) {
    picked.push(...pool.splice(randomInt(pool.length), 1));
  }
  return picked;
}

async function poll(interaction, watchlist, polls) {
  if (currentPoll(polls)) throw new UserError(t('pollInProgress'));
  if (!watchlist.items.length) throw new UserError(t('emptyWatchlist'));
  // Copies, so that changes to the list don't affect a poll in progress.
  const items = pickRandom(watchlist.items, MAX_POLL_ITEMS).map(({ name, access }) => ({
    name,
    detail: access,
  }));
  await startPoll(interaction, polls, {
    kind: WATCHLIST_POLL,
    title: t('watchlistPollTitle'),
    items,
    maxVotes: items.length,
    duration: interaction.options.getInteger('duration'),
  });
}

async function pollClose(interaction, watchlist, polls) {
  const current = currentPoll(polls);
  if (!current) throw new UserError(t('noPoll'));
  await closePoll(interaction, polls, current);
}

// --- Dispatch ---------------------------------------------------------------

const subcommands = { add, remove, edit, list, poll, 'poll-close': pollClose };

export const handleWatchlist = (interaction, { watchlist, polls }) =>
  subcommands[interaction.options.getSubcommand()](interaction, watchlist, polls);

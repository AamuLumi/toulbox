import { randomInt } from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  escapeMarkdown,
  MessageFlags,
  time,
  TimestampStyles,
} from 'discord.js';
import { assertCanPublish, confirm, isAdmin, log, NO_PINGS, UserError } from './shared.js';

const MAX_POLL_ITEMS = 15;
const BUTTONS_PER_ROW = 5; // Discord's limit
const MAX_CHOICES = 25; // Discord's limit for autocomplete
const MAX_DESCRIPTION = 4096; // Discord's limit for an embed description

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// --- List -------------------------------------------------------------------

function readOption(interaction, option) {
  const value = interaction.options.getString(option);
  if (value === null) return null;
  if (!value.trim()) throw new UserError(`\`${option}\` cannot be empty.`);
  return value.trim();
}

function findItem(interaction, watchlist) {
  const name = readOption(interaction, 'name');
  const item = watchlist.find(name);
  if (!item) throw new UserError(`**${escapeMarkdown(name)}** is not in the watchlist.`);
  return item;
}

function assertNameIsFree(watchlist, name, except) {
  const existing = watchlist.find(name);
  if (existing && existing !== except) {
    throw new UserError(`**${escapeMarkdown(existing.name)}** is already in the watchlist.`);
  }
}

function assertOwnItem(interaction, item) {
  if (item.addedBy !== interaction.user.id && !isAdmin(interaction.member)) {
    throw new UserError(
      'Only the member who added this item, or a member with "Manage Server", can change or remove it.',
    );
  }
}

async function add(interaction, watchlist) {
  const name = readOption(interaction, 'name');
  const access = readOption(interaction, 'access');
  assertNameIsFree(watchlist, name);
  await watchlist.add({ name, access, addedBy: interaction.user.id });
  log(interaction.user, `watchlist-add name=${JSON.stringify(name)}`);
  await confirm(interaction, `**${escapeMarkdown(name)}** added to the watchlist: ${access}`);
}

async function remove(interaction, watchlist) {
  const item = findItem(interaction, watchlist);
  assertOwnItem(interaction, item);
  await watchlist.remove(item);
  log(interaction.user, `watchlist-remove name=${JSON.stringify(item.name)}`);
  await confirm(interaction, `**${escapeMarkdown(item.name)}** removed from the watchlist.`);
}

async function edit(interaction, watchlist) {
  const item = findItem(interaction, watchlist);
  assertOwnItem(interaction, item);
  const name = readOption(interaction, 'new_name');
  const access = readOption(interaction, 'new_access');
  if (name === null && access === null) {
    throw new UserError('Nothing to change: fill in `new_name`, `new_access` or both.');
  }
  if (name !== null) assertNameIsFree(watchlist, name, item);

  const before = JSON.stringify(item.name);
  item.name = name ?? item.name;
  item.access = access ?? item.access;
  await watchlist.save();
  log(interaction.user, `watchlist-edit name=${before} new_name=${JSON.stringify(item.name)}`);
  await confirm(interaction, `Updated: **${escapeMarkdown(item.name)}**, ${item.access}`);
}

/** Shows the whole list, privately, in as many messages as needed. */
async function list(interaction, watchlist) {
  if (!watchlist.items.length) {
    throw new UserError('The watchlist is empty: add something with `/watchlist add`.');
  }
  const pages = [''];
  for (const { name, access, addedBy } of watchlist.items) {
    const line = `- **${escapeMarkdown(name)}**: ${access} (<@${addedBy}>)\n`;
    if (pages.at(-1).length + line.length > MAX_DESCRIPTION) pages.push('');
    pages[pages.length - 1] += line;
  }

  const title = `Watchlist (${plural(watchlist.items.length, 'item')})`;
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

// Polls whose results are being published, so that two closings cannot publish them twice.
const closings = new Map();

function pickRandom(items, count) {
  const pool = [...items];
  const picked = [];
  while (pool.length && picked.length < count) {
    picked.push(...pool.splice(randomInt(pool.length), 1));
  }
  return picked;
}

function pollMessage(poll) {
  const end = time(Math.floor(poll.endsAt / 1000), TimestampStyles.RelativeTime);
  const names = poll.items.map(({ name }) => `- ${escapeMarkdown(name)}`).join('\n');
  const embed = new EmbedBuilder()
    .setTitle('What should we watch?')
    .setDescription(`${names}\n\nVotes stay hidden until the poll ends: ${end}`);
  const button = new ButtonBuilder()
    .setCustomId(`ballot:${poll.id}`)
    .setLabel('Vote')
    .setStyle(ButtonStyle.Primary);
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(button)],
    allowedMentions: NO_PINGS,
  };
}

/**
 * A member's private buttons, blue for their votes. They cannot be on the poll itself: a public
 * message looks the same to everyone.
 */
function ballotMessage(poll, userId) {
  const buttons = poll.items.map(({ name, voters }, index) =>
    new ButtonBuilder()
      .setCustomId(`vote:${poll.id}:${index}`)
      .setLabel(name)
      .setStyle(voters.includes(userId) ? ButtonStyle.Primary : ButtonStyle.Secondary),
  );
  const rows = [];
  while (buttons.length) {
    rows.push(new ActionRowBuilder().addComponents(buttons.splice(0, BUTTONS_PER_ROW)));
  }
  return {
    content: 'Choose as many as you like. Your votes are in blue: click again to remove one.',
    components: rows,
  };
}

function resultsMessage(poll) {
  const ranking = poll.items.toSorted((a, b) => b.voters.length - a.voters.length);
  const best = ranking[0].voters.length;
  const voters = new Set(poll.items.flatMap((item) => item.voters)).size;
  const embed = new EmbedBuilder()
    .setTitle('Poll results')
    .setDescription(voters ? `${plural(voters, 'member')} voted.` : 'Nobody voted.')
    .addFields(
      ranking.map(({ name, access, voters: { length } }) => ({
        name: `${best && length === best ? '🏆 ' : ''}${escapeMarkdown(name)}: ${plural(length, 'vote')}`,
        value: access,
      })),
    );
  return { embeds: [embed], allowedMentions: NO_PINGS };
}

async function startPoll(interaction, watchlist) {
  const { channel } = interaction;
  assertCanPublish(interaction.member, channel);
  if (watchlist.poll) {
    throw new UserError(
      'A poll is already in progress. The member who started it, or a member with "Manage Server", can end it with `/watchlist poll-close`.',
    );
  }
  if (!watchlist.items.length) {
    throw new UserError('The watchlist is empty: add something with `/watchlist add`.');
  }

  const poll = {
    id: interaction.id,
    channelId: channel.id,
    messageId: null,
    startedBy: interaction.user.id,
    endsAt: Date.now() + interaction.options.getInteger('duration') * 60_000,
    // A copy, so that changes to the list don't affect a poll in progress.
    items: pickRandom(watchlist.items, MAX_POLL_ITEMS).map(({ name, access }) => ({
      name,
      access,
      voters: [],
    })),
  };
  // Saved before publishing, so two simultaneous commands cannot both start a poll.
  await watchlist.setPoll(poll);
  let message;
  try {
    message = await channel.send(pollMessage(poll));
  } catch (error) {
    await watchlist.setPoll(null);
    throw error;
  }
  poll.messageId = message.id;
  schedulePollEnd(interaction.client, watchlist);
  await watchlist.save();
  log(interaction.user, `poll-start message=${message.id}`);
  await confirm(interaction, `Poll started: ${message.url}`);
}

/** Ends the current poll on time. Also called at startup, to resume a poll after a restart. */
export function schedulePollEnd(client, watchlist) {
  const { poll } = watchlist;
  if (!poll) return;
  const end = async () => {
    if (watchlist.poll !== poll) return; // closed early
    try {
      await publishResults(client, watchlist, poll);
    } catch (error) {
      // The poll and its votes are kept: `/watchlist poll-close` tries again.
      console.error('Could not publish the poll results:', error);
    }
  };
  setTimeout(end, Math.max(0, poll.endsAt - Date.now())).unref();
}

function publishResults(client, watchlist, poll) {
  if (!closings.has(poll.id)) {
    const closing = doPublishResults(client, watchlist, poll);
    closings.set(
      poll.id,
      closing.finally(() => closings.delete(poll.id)),
    );
  }
  return closings.get(poll.id);
}

async function doPublishResults(client, watchlist, poll) {
  let channel;
  try {
    channel = await client.channels.fetch(poll.channelId);
  } catch (error) {
    if (error.code !== 10003) throw error;
    // Nowhere left to publish: keeping the poll would block all future ones.
    await watchlist.setPoll(null);
    throw new UserError("The poll's channel no longer exists, so the poll was cancelled.");
  }

  // A new message rather than an edit, which would go unnoticed in a busy channel.
  const payload = resultsMessage(poll);
  if (poll.messageId) {
    payload.reply = { messageReference: poll.messageId, failIfNotExists: false };
  }
  const results = await channel.send(payload);
  await watchlist.setPoll(null);

  if (poll.messageId) {
    try {
      await channel.messages.edit(poll.messageId, { components: [], allowedMentions: NO_PINGS });
    } catch (error) {
      // A leftover button is harmless: votes on a closed poll are refused.
      if (error.code !== 10008) console.error(error);
    }
  }
  return results;
}

async function closePoll(interaction, watchlist) {
  const { poll } = watchlist;
  if (!poll) throw new UserError('No poll is in progress.');
  if (poll.startedBy !== interaction.user.id && !isAdmin(interaction.member)) {
    throw new UserError(
      'Only the member who started this poll, or a member with "Manage Server", can end it early.',
    );
  }
  const results = await publishResults(interaction.client, watchlist, poll);
  log(interaction.user, `poll-close message=${poll.messageId}`);
  await confirm(interaction, `Poll closed: ${results.url}`);
}

function getOpenPoll(watchlist, pollId) {
  const { poll } = watchlist;
  if (poll?.id !== pollId || Date.now() >= poll.endsAt || closings.has(pollId)) {
    throw new UserError('This poll is over.');
  }
  return poll;
}

export async function openBallot(interaction, watchlist, [pollId]) {
  const poll = getOpenPoll(watchlist, pollId);
  await interaction.editReply(ballotMessage(poll, interaction.user.id));
}

/** Adds or removes a vote, then updates the member's ballot. */
export async function vote(interaction, watchlist, [pollId, index]) {
  const poll = getOpenPoll(watchlist, pollId);
  const userId = interaction.user.id;
  const item = poll.items[index];
  if (item.voters.includes(userId)) item.voters = item.voters.filter((id) => id !== userId);
  else item.voters.push(userId);
  await watchlist.save();
  await interaction.editReply(ballotMessage(poll, userId));
}

// --- Dispatch ---------------------------------------------------------------

const subcommands = { add, remove, edit, list, poll: startPoll, 'poll-close': closePoll };

export const handleWatchlist = (interaction, watchlist) =>
  subcommands[interaction.options.getSubcommand()](interaction, watchlist);

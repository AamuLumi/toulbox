import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  escapeMarkdown,
  time,
  TimestampStyles,
} from 'discord.js';
import { t } from './i18n.js';
import { assertCanPublish, confirm, isAdmin, log, NO_PINGS, UserError } from './shared.js';

// Discord's limits: 5 rows of 5 buttons, 80 characters per label, and for an embed, 4096 characters
// in the description and 6000 in total.
export const MAX_ITEMS = 20;
export const MAX_ITEM_LENGTH = 80;
export const MAX_POLL_MINUTES = 7 * 24 * 60;
const BUTTONS_PER_ROW = 5;
const MAX_DESCRIPTION = 4096;
const MAX_VOTERS_LENGTH = 800;
const MORE_LENGTH = 30;

// --- Messages ---------------------------------------------------------------

/** Mentions as many members as fit, then counts the others, which can take up to MORE_LENGTH. */
function formatMembers(userIds, maxLength) {
  let text = '';
  for (const [index, userId] of userIds.entries()) {
    const mention = `${index ? ', ' : ''}<@${userId}>`;
    if (text.length + mention.length > maxLength) {
      return `${text} ${t('moreVoters', { count: userIds.length - index })}`.trim();
    }
    text += mention;
  }
  return text;
}

const countVotes = (poll) =>
  poll.items.map((_, index) => poll.votes.filter(({ choices }) => choices.includes(index)).length);

function describePoll(poll, isOver) {
  const counts = countVotes(poll);
  const lines = poll.items.map((item, index) => {
    const name = escapeMarkdown(item.name);
    return `- ${poll.showVotes ? t('resultsItem', { name, count: counts[index] }) : name}`;
  });
  const status = [t('pollVotes', { max: poll.maxVotes, total: poll.items.length })];
  if (!isOver) {
    if (!poll.showVotes) status.push(t('pollHidden'));
    // Members must know before they vote.
    if (poll.showVoters) status.push(t('pollVotersShown'));
    status.push(
      poll.endsAt
        ? t('pollEnd', { end: time(Math.floor(poll.endsAt / 1000), TimestampStyles.RelativeTime) })
        : t('pollNoEnd'),
    );
  }
  if (isOver) status.push(t('pollOver'));
  return [poll.description, lines.join('\n'), status.join('\n')].filter(Boolean).join('\n\n');
}

/** The public message. It must not reveal hidden votes, only who has voted. */
function pollMessage(poll, isOver = false) {
  const embed = new EmbedBuilder()
    .setTitle(escapeMarkdown(poll.title))
    .setDescription(describePoll(poll, isOver))
    .setFooter({ text: t('pollFooter', { id: poll.id }) });
  if (poll.roleIds.length) {
    embed.addFields({
      name: t('pollRoles'),
      value: poll.roleIds.map((id) => `<@&${id}>`).join(', '),
    });
  }
  if (poll.votes.length) {
    embed.addFields({
      name: t('pollVoters', { count: poll.votes.length }),
      value: formatMembers(
        poll.votes.map(({ userId }) => userId),
        MAX_VOTERS_LENGTH,
      ),
    });
  }
  const button = new ButtonBuilder()
    .setCustomId(`ballot:${poll.id}`)
    .setLabel(t('voteButton'))
    .setStyle(ButtonStyle.Primary);
  return {
    embeds: [embed],
    components: isOver ? [] : [new ActionRowBuilder().addComponents(button)],
    allowedMentions: NO_PINGS,
  };
}

const choicesOf = (poll, userId) =>
  poll.votes.find((vote) => vote.userId === userId)?.choices ?? [];

/**
 * A member's private buttons, blue for their votes. They cannot be on the poll itself: a public
 * message looks the same to everyone.
 */
function ballotMessage(poll, userId) {
  const choices = choicesOf(poll, userId);
  // With a single vote, another choice replaces the first one, so nothing is ever blocked.
  const isFull = poll.maxVotes > 1 && choices.length >= poll.maxVotes;
  const buttons = poll.items.map(({ name }, index) => {
    const chosen = choices.includes(index);
    return new ButtonBuilder()
      .setCustomId(`vote:${poll.id}:${index}`)
      .setLabel(name)
      .setStyle(chosen ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(isFull && !chosen);
  });
  const rows = [];
  while (buttons.length) {
    rows.push(new ActionRowBuilder().addComponents(buttons.splice(0, BUTTONS_PER_ROW)));
  }
  return {
    content: t('ballot', { max: poll.maxVotes, total: poll.items.length }),
    components: rows,
  };
}

/** Result lines with the voters of each item, sharing the space left in the description. */
function addVoters(ranking, usedLength) {
  const indent = '\n  ';
  const lines = ranking.map(({ text }) => `- ${text}`);
  const voted = ranking
    .map(({ voters }, index) => ({ voters, index }))
    .filter(({ voters }) => voters.length)
    .sort((a, b) => a.voters.length - b.voters.length);
  let free =
    MAX_DESCRIPTION -
    usedLength -
    lines.join('\n').length -
    voted.length * (indent.length + MORE_LENGTH);
  if (free < 0) return lines; // only with names full of escaped Markdown

  // Shortest lists first, so the space they don't need goes to the longest ones.
  for (const [position, { voters, index }] of voted.entries()) {
    const members = formatMembers(voters, Math.floor(free / (voted.length - position)));
    free -= members.length;
    lines[index] += `${indent}${members}`;
  }
  return lines;
}

function resultsMessage(poll) {
  const counts = countVotes(poll);
  const best = Math.max(...counts);
  const ranking = poll.items
    .map(({ name, detail }, index) => {
      const count = counts[index];
      const text = t('resultsItem', { name: escapeMarkdown(name), count });
      const voters = poll.votes
        .filter(({ choices }) => choices.includes(index))
        .map(({ userId }) => userId);
      return { count, detail, voters, text: `${best && count === best ? '🏆 ' : ''}${text}` };
    })
    .sort((a, b) => b.count - a.count);
  const voters = t('resultsVoters', { count: poll.votes.length });

  const embed = new EmbedBuilder()
    .setTitle(t('resultsTitle', { title: escapeMarkdown(poll.title) }))
    .setFooter({ text: t('pollFooter', { id: poll.id }) });
  if (ranking.every(({ detail }) => detail)) {
    embed
      .setDescription(voters)
      .addFields(ranking.map(({ text, detail }) => ({ name: text, value: detail })));
  } else {
    const intro = `${voters}\n\n`;
    const lines = poll.showVoters
      ? addVoters(ranking, intro.length)
      : ranking.map(({ text }) => `- ${text}`);
    embed.setDescription(`${intro}${lines.join('\n')}`);
  }
  return { embeds: [embed], allowedMentions: NO_PINGS };
}

// --- Start ------------------------------------------------------------------

/** Publishes a member's poll in the current channel. The caller has validated its definition. */
export async function startPoll(interaction, polls, definition) {
  const { channel, client, user } = interaction;
  assertCanPublish(interaction.member, channel);
  const { poll, message } = await launchPoll({ client, channel, user }, polls, definition);
  await confirm(interaction, t('pollStarted', { id: poll.id, url: message.url }));
}

/** Publishes a poll on behalf of `user`. `endsAt` can be given to end it at an exact time. */
export async function launchPoll({ client, channel, user }, polls, definition) {
  const { duration, items } = definition;
  const draft = {
    description: '',
    roleIds: [],
    showVotes: false,
    showVoters: false,
    endsAt: duration ? Date.now() + duration * 60_000 : null,
    ...definition,
    maxVotes: Math.min(definition.maxVotes, items.length),
    channelId: channel.id,
    messageId: null,
    startedBy: user.id,
  };
  // Only reachable with names full of escaped Markdown. The margin is for vote counts.
  if (describePoll({ ...draft, votes: [] }, false).length > MAX_DESCRIPTION - 200) {
    throw new UserError(t('pollTooLong'));
  }

  // Saved before publishing, so that votes and simultaneous commands find it.
  const poll = await polls.add(draft);
  let message;
  try {
    message = await channel.send(pollMessage(poll));
  } catch (error) {
    await polls.remove(poll);
    throw error;
  }
  poll.messageId = message.id;
  schedulePollEnd(client, polls, poll);
  await polls.save();
  log(user, `poll-start id=${poll.id} message=${message.id}`);
  return { poll, message };
}

// --- End --------------------------------------------------------------------

// Polls whose results are being published, so that two closings cannot publish them twice.
const closings = new Map();

function schedulePollEnd(client, polls, poll) {
  if (!poll.endsAt) return;
  const end = async () => {
    if (poll.closed) return; // closed early
    try {
      await publishResults(client, polls, poll);
    } catch (error) {
      // The poll and its votes are kept: closing it manually tries again.
      console.error(`Could not publish the results of poll ${poll.id}:`, error);
    }
  };
  setTimeout(end, Math.max(0, poll.endsAt - Date.now())).unref();
}

/** Call at startup: polls that ended while the bot was offline are closed right away. */
export function resumePolls(client, polls) {
  for (const poll of polls.open) schedulePollEnd(client, polls, poll);
}

function publishResults(client, polls, poll) {
  if (!closings.has(poll)) {
    const closing = doPublishResults(client, polls, poll);
    closings.set(
      poll,
      closing.finally(() => closings.delete(poll)),
    );
  }
  return closings.get(poll);
}

async function doPublishResults(client, polls, poll) {
  let channel;
  try {
    channel = await client.channels.fetch(poll.channelId);
  } catch (error) {
    if (error.code !== 10003) throw error;
    // Nowhere left to publish: the poll could never be closed.
    await polls.close(poll);
    throw new UserError(t('pollChannelGone'));
  }

  // A new message rather than an edit, which would go unnoticed in a busy channel.
  const payload = resultsMessage(poll);
  if (poll.messageId) {
    payload.reply = { messageReference: poll.messageId, failIfNotExists: false };
  }
  const results = await channel.send(payload);
  const finalMessage = pollMessage(poll, true); // before the votes are erased
  await polls.close(poll);

  if (poll.messageId) {
    // An update in progress would put the button back.
    await refreshes.get(poll)?.done;
    try {
      await channel.messages.edit(poll.messageId, finalMessage);
    } catch (error) {
      // A leftover button is harmless: votes on a closed poll are refused.
      if (error.code !== 10008) console.error(error);
    }
  }
  return results;
}

export const canClose = (interaction, poll) =>
  poll.startedBy === interaction.user.id || isAdmin(interaction.member);

export async function closePoll(interaction, polls, poll) {
  if (!canClose(interaction, poll)) throw new UserError(t('notOwnPoll'));
  const results = await publishResults(interaction.client, polls, poll);
  log(interaction.user, `poll-close id=${poll.id}`);
  await confirm(interaction, t('pollClosed', { url: results.url }));
}

// --- Votes ------------------------------------------------------------------

/** Checked at each click, since roles can change while a ballot is open. */
function getVotablePoll(interaction, polls, pollId) {
  const poll = polls.find(Number(pollId));
  const isOver = !poll || poll.closed || (poll.endsAt && Date.now() >= poll.endsAt);
  if (isOver || closings.has(poll)) throw new UserError(t('pollOver'));
  if (poll.roleIds.length && !poll.roleIds.some((id) => interaction.member.roles.cache.has(id))) {
    throw new UserError(t('cannotVote'));
  }
  return poll;
}

export async function openBallot(interaction, polls, [pollId]) {
  const poll = getVotablePoll(interaction, polls, pollId);
  await interaction.editReply(ballotMessage(poll, interaction.user.id));
}

/** Adds or removes a vote, then updates the member's ballot and the public message. */
export async function vote(interaction, polls, [pollId, itemIndex]) {
  const poll = getVotablePoll(interaction, polls, pollId);
  const userId = interaction.user.id;
  const index = Number(itemIndex);
  const before = choicesOf(poll, userId);

  let choices = before;
  if (before.includes(index)) choices = before.filter((choice) => choice !== index);
  else if (poll.maxVotes === 1) choices = [index];
  else if (before.length < poll.maxVotes) choices = [...before, index];

  if (!choices.length) poll.votes = poll.votes.filter((entry) => entry.userId !== userId);
  else if (!before.length) poll.votes.push({ userId, choices });
  else poll.votes.find((entry) => entry.userId === userId).choices = choices;
  await polls.save();

  if (poll.showVotes || !before.length !== !choices.length) {
    refreshPoll(interaction.client, poll);
  }
  await interaction.editReply(ballotMessage(poll, userId));
}

// Public messages being updated. Votes cast meanwhile share one more update, as Discord limits how
// often a message can be edited.
const refreshes = new Map();

function refreshPoll(client, poll) {
  const current = refreshes.get(poll);
  if (current) {
    current.again = true;
    return;
  }
  const refresh = { again: false };
  refreshes.set(poll, refresh);
  refresh.done = (async () => {
    try {
      do {
        refresh.again = false;
        // The end of the poll updates the message itself.
        if (!poll.messageId || poll.closed || closings.has(poll)) return;
        const channel = await client.channels.fetch(poll.channelId);
        await channel.messages.edit(poll.messageId, pollMessage(poll));
      } while (refresh.again);
    } catch (error) {
      // The votes are saved, so the next update will catch up.
      if (error.code !== 10008) console.error(error);
    } finally {
      refreshes.delete(poll);
    }
  })();
}

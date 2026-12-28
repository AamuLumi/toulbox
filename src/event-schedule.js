import {
  EmbedBuilder,
  escapeMarkdown,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  time,
  TimestampStyles,
} from 'discord.js';
import { planWeek } from './event-planner.js';
import { t } from './i18n.js';
import { launchPoll } from './polls.js';
import { log, NO_PINGS } from './shared.js';

const DATES_POLL = 'event-dates';
const EVENTS_POLL = 'event-choices';

const MINUTE_MS = 60_000;
// Polls end on a timer of their own: this leaves them time to publish their results first.
const RESULTS_DELAY_MS = MINUTE_MS;
// Discord requires an end time for events outside a voice channel.
const EVENT_DURATION_MS = 2 * 60 * MINUTE_MS;

// --- Calendar ---------------------------------------------------------------

/**
 * Times of the week that contains `now`, in local time. Days count from its Monday (0), so 7 is the
 * next Monday. Going through calendar dates keeps the hours right when the clocks change.
 */
export function calendar(now) {
  const date = new Date(now);
  const monday = date.getDate() - ((date.getDay() + 6) % 7);
  const at = (day, hour) =>
    new Date(date.getFullYear(), date.getMonth(), monday + day, hour).getTime();

  const slots = [];
  for (let day = 7; day < 14; day++) {
    const isWeekend = day >= 12;
    for (const hour of isWeekend ? [15, 21] : [21]) slots.push(at(day, hour));
  }
  const next = new Date(at(7, 0));
  const pad = (number) => String(number).padStart(2, '0');
  return {
    // The week being planned, named after its Monday.
    week: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`,
    slots,
    // Monday 19:00 to Thursday midnight, then Friday 9:00 to Sunday midnight.
    dates: { start: at(0, 19), reminder: at(3, 19), end: at(4, 0) },
    events: { start: at(4, 9), reminder: at(6, 19), end: at(7, 0) },
  };
}

// --- Polls ------------------------------------------------------------------

const findPoll = (polls, kind, week) =>
  polls.all.find((poll) => poll.kind === kind && poll.week === week);

async function fetchChannel(client, settings) {
  const channel = await client.channels.fetch(settings.events.channelId);
  if (!channel?.isSendable()) throw new Error('The event channel is not available');
  return channel;
}

/**
 * Starts the weekly poll of this kind if it is time to. A bot that was offline still starts it
 * late, but not after the reminder: too few members would see it.
 */
async function startWeeklyPoll({ client, polls, settings }, { kind, week, period, title, items }) {
  const now = Date.now();
  if (now < period.start || now >= period.reminder) return;
  if (!items.length || findPoll(polls, kind, week)) return;
  const channel = await fetchChannel(client, settings);
  await launchPoll({ client, channel, user: client.user }, polls, {
    kind,
    week,
    title,
    items,
    maxVotes: items.length,
    duration: Math.round((period.end - now) / MINUTE_MS), // only used by `/poll clone`
    endsAt: period.end,
    keepVotes: true,
    reminded: false,
  });
}

async function startDatesPoll(context) {
  const { week, slots, dates } = calendar(Date.now());
  await startWeeklyPoll(context, {
    kind: DATES_POLL,
    week,
    period: dates,
    title: t('datesPollTitle'),
    items: slots.map((at) => ({ name: t('slotName', { date: new Date(at) }), at })),
  });
}

async function startEventsPoll(context) {
  const { week, events } = calendar(Date.now());
  // Without dates, nothing could be scheduled.
  if (!findPoll(context.polls, DATES_POLL, week)) return;
  await startWeeklyPoll(context, {
    kind: EVENTS_POLL,
    week,
    period: events,
    title: t('eventsPollTitle'),
    items: context.events.items.map(({ id, name }) => ({ name, eventId: id })),
  });
}

async function sendReminders({ client, polls }) {
  const now = Date.now();
  const { week, dates, events } = calendar(now);
  for (const [kind, { reminder, end }] of [
    [DATES_POLL, dates],
    [EVENTS_POLL, events],
  ]) {
    const poll = findPoll(polls, kind, week);
    if (!poll || poll.closed || poll.reminded || now < reminder || now >= end) continue;
    const channel = await client.channels.fetch(poll.channelId);
    await channel.send({
      content: t('eventsReminder', { end: time(end / 1000, TimestampStyles.RelativeTime) }),
      reply: { messageReference: poll.messageId, failIfNotExists: false },
      allowedMentions: NO_PINGS,
    });
    poll.reminded = true;
    await polls.save();
  }
}

// --- Planning ---------------------------------------------------------------

const isOver = (poll) => poll.closed || Date.now() >= poll.endsAt + RESULTS_DELAY_MS;

const withVoters = (poll) =>
  poll.items.map((item, index) => ({
    ...item,
    voters: poll.votes.filter(({ choices }) => choices.includes(index)).map(({ userId }) => userId),
  }));

/** Turns the votes of finished polls into plans. The votes are erased once the plan is saved. */
async function makePlans({ polls, events }) {
  const now = Date.now();
  for (const datesPoll of polls.all.filter((poll) => poll.kind === DATES_POLL && poll.keepVotes)) {
    const { week, items } = datesPoll;
    const eventsPoll = findPoll(polls, EVENTS_POLL, week);
    if (!isOver(datesPoll)) continue;
    // There is no second poll if the list of events stayed empty.
    if (eventsPoll ? !isOver(eventsPoll) : now < items[0].at) continue;

    if (eventsPoll && !events.plans.some((plan) => plan.week === week)) {
      const slots = withVoters(datesPoll).filter(({ at }) => at > now);
      // The list may have changed since the poll started.
      const candidates = withVoters(eventsPoll).flatMap(({ eventId, voters }) => {
        const event = events.get(eventId);
        return event ? [{ eventId, name: event.name, type: event.type, voters }] : [];
      });
      const entries = planWeek(slots, candidates).map(({ slot, event, count }) => ({
        at: slot.at,
        eventId: event.eventId,
        name: event.name,
        count,
        url: null,
      }));
      await events.addPlan({ week, expiresAt: items.at(-1).at, entries });
    }
    // The dates poll goes last: it is what makes an interrupted planning resume.
    if (eventsPoll) await polls.releaseVotes(eventsPoll);
    await polls.releaseVotes(datesPoll);
  }
}

async function createScheduledEvent({ events, settings }, guild, entry) {
  const event = events.get(entry.eventId);
  const voice = guild.channels.cache.get(settings.events.voiceChannelId);
  const place = voice
    ? { entityType: GuildScheduledEventEntityType.Voice, channel: voice }
    : {
        entityType: GuildScheduledEventEntityType.External,
        entityMetadata: { location: guild.name.slice(0, 100) },
        scheduledEndTime: entry.at + EVENT_DURATION_MS,
      };
  const options = {
    name: event.name,
    description: event.description,
    privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
    scheduledStartTime: entry.at,
    ...place,
  };
  try {
    return await guild.scheduledEvents.create({ ...options, image: events.imagePath(event) });
  } catch (error) {
    // A lost or refused image must not cost the event. 50035: invalid data.
    if (error.code !== 'ENOENT' && error.code !== 50035) throw error;
    console.error(`Could not use the image of ${JSON.stringify(event.name)}:`, error);
    return guild.scheduledEvents.create(options);
  }
}

function scheduleMessage(entries) {
  const lines = entries.map(({ name, at, url, count }) => {
    const date = time(at / 1000, TimestampStyles.LongDateTime);
    return `- ${t('scheduleItem', { name: escapeMarkdown(name), date, url, count })}`;
  });
  const embed = new EmbedBuilder()
    .setTitle(t('scheduleTitle'))
    .setDescription(lines.join('\n') || t('scheduleEmpty'));
  return { embeds: [embed], allowedMentions: NO_PINGS };
}

/** Creates the events on the server, then announces them. What fails is tried again later. */
async function applyPlans(context) {
  const { client, events, settings } = context;
  for (const plan of [...events.plans]) {
    if (Date.now() >= plan.expiresAt) {
      console.error(`Gave up scheduling the week of ${plan.week}.`);
      await events.removePlan(plan);
      continue;
    }
    const channel = await fetchChannel(client, settings);
    let failure = null;
    for (const entry of plan.entries) {
      if (entry.url || entry.at <= Date.now() || !events.get(entry.eventId)) continue;
      try {
        const created = await createScheduledEvent(context, channel.guild, entry);
        entry.url = created.url;
        await events.save(); // at once, so that no event is ever created twice
        log(client.user, `event-schedule event=${created.id} week=${plan.week}`);
      } catch (error) {
        failure = error;
      }
    }
    if (failure) throw failure;
    await channel.send(scheduleMessage(plan.entries.filter(({ url }) => url)));
    await events.removePlan(plan);
  }
}

// --- Schedule ---------------------------------------------------------------

const steps = { startDatesPoll, startEventsPoll, sendReminders, makePlans, applyPlans };

// Last error of each step, to log it once and not every minute until it is fixed.
const lastErrors = new Map();

/**
 * Does whatever is due. All progress is in the stores, so it can run at any time, as often as
 * needed, and it catches up after a restart.
 */
export async function runEventSchedule(context) {
  if (!context.settings.events.channelId) return;
  for (const [name, step] of Object.entries(steps)) {
    try {
      await step(context);
      lastErrors.delete(name);
    } catch (error) {
      if (lastErrors.get(name) !== error.message) {
        console.error(`Weekly events, ${name} failed and will be tried again:`, error);
      }
      lastErrors.set(name, error.message);
    }
  }
}

/** Call at startup. Runs now, then at the start of every minute. */
export async function startEventSchedule(client, stores) {
  await runEventSchedule({ client, ...stores });
  const delay = MINUTE_MS - (Date.now() % MINUTE_MS);
  setTimeout(() => startEventSchedule(client, stores), delay).unref();
}

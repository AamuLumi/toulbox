import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { GuildScheduledEventEntityType, PermissionFlagsBits } from 'discord.js';
import { EVENT, SETTING } from '../src/commands.js';
import { chooseDates, planWeek } from '../src/event-planner.js';
import { calendar, runEventSchedule } from '../src/event-schedule.js';
import { EventStore } from '../src/event-store.js';
import { handleInteraction } from '../src/handlers.js';
import { DEFAULT_LANGUAGE, setLanguage } from '../src/i18n.js';
import { PollStore } from '../src/poll-store.js';
import { SettingsStore } from '../src/settings-store.js';

process.env.TZ = 'Europe/Paris';
const MINUTE = 60_000;
const local = (month, day, hour, minute = 0) =>
  new Date(2027, month - 1, day, hour, minute).getTime();
// Monday January 4, 2027 is the start of the cycle that plans the week of the 11th.

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

async function setup(context) {
  context.mock.method(console, 'log', () => {});
  const dir = await mkdtemp(join(tmpdir(), 'bot-'));
  const files = Object.fromEntries(
    ['events', 'polls', 'settings'].map((name) => [name, join(dir, `${name}.json`)]),
  );
  const open = async () => ({
    events: await EventStore.open(files.events),
    polls: await PollStore.open(files.polls),
    settings: await SettingsStore.open(files.settings),
  });
  const stores = await open();
  const denied = new Set();
  const can = (needed) => [needed].flat().every((permission) => !denied.has(permission));
  const created = [];
  const guild = {
    id: '1',
    name: 'Guild',
    channels: { cache: new Map() },
    members: { me: { permissions: { has: can } } },
    scheduledEvents: {
      async create(options) {
        created.push(options);
        return { id: String(created.length), url: `https://discord.test/e${created.length}` };
      },
    },
  };
  const channel = {
    id: '10',
    guild,
    sent: [],
    isSendable: () => true,
    permissionsFor: () => ({ has: can }),
    messages: { edit: async () => {} },
    async send(payload) {
      this.sent.push(payload);
      return { id: String(100 + this.sent.length), url: 'https://discord.test/m' };
    },
  };
  const client = {
    user: { id: 'bot', tag: 'bot' },
    channels: { fetch: async () => channel },
  };

  const run = async (user, extra) => {
    const interaction = {
      client,
      channel,
      guild,
      user: { id: user, tag: user },
      member: {
        permissions: { has: () => user === 'admin' },
        roles: { cache: new Map(user === 'manager' ? [['55', {}]] : []) },
      },
      inCachedGuild: () => true,
      isAutocomplete: () => false,
      isRoleSelectMenu: () => false,
      isButton: () => false,
      isModalSubmit: () => false,
      isCommand: () => false,
      isChatInputCommand: () => false,
      async deferReply() {},
      async deferUpdate() {},
      async deleteReply() {},
      async editReply(payload) {
        this.answer = payload.content ?? payload;
      },
      ...extra,
    };
    interaction.deferred = true;
    await handleInteraction(interaction, stores);
    return interaction.answer;
  };
  const command = (user, commandName, subcommand, options = {}) => {
    const get = (name) => options[name] ?? null;
    return run(user, {
      commandName,
      isCommand: () => true,
      isChatInputCommand: () => true,
      options: {
        getSubcommand: () => subcommand,
        getString: get,
        getAttachment: get,
        getRole: get,
        getChannel: get,
      },
    });
  };
  const vote = (user, poll, index) =>
    run(user, { customId: `vote:${poll.id}:${index}`, isButton: () => true });
  const addEvent = (name, type) =>
    stores.events.add(
      { name, type, description: `About ${name}`, addedBy: 'admin' },
      { data: Buffer.from('png'), extension: 'png' },
    );
  const schedule = () => runEventSchedule({ client, ...stores });
  return {
    dir,
    open,
    stores,
    denied,
    created,
    guild,
    channel,
    client,
    command,
    vote,
    addEvent,
    schedule,
  };
}

const PNG = { contentType: 'image/png', size: 3, url: 'https://cdn.test/a.png' };
const embedOf = (message) => message.embeds[0].toJSON();

async function waitFor(condition) {
  for (let i = 0; i < 1000 && !condition(); i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.ok(condition());
}

// --- List -------------------------------------------------------------------

test('only the event role and admins can change the list, which everyone can see', async (context) => {
  const { stores, command } = await setup(context);
  context.mock.method(globalThis, 'fetch', async () => new Response('one'));
  const raid = { name: 'Raid', type: 'farm', description: 'Bring potions', image: PNG };

  assert.match(await command('manager', EVENT, 'add', raid), /Only members with the event role/);
  await command('admin', SETTING, 'events', { role: { id: '55' } });
  assert.match(await command('manager', EVENT, 'add', raid), /\*\*Raid\*\* \(Farm\) added/);
  for (const subcommand of ['add', 'edit', 'remove']) {
    assert.match(await command('bob', EVENT, subcommand, raid), /Only members with the event role/);
  }
  assert.match(await command('admin', EVENT, 'add', { ...raid, name: 'RAID' }), /already in/);

  const list = embedOf(await command('bob', EVENT, 'list'));
  assert.equal(list.title, 'Events (1 event)');
  assert.equal(list.description.trim(), '- **Raid** (Farm): Bring potions');
  assert.equal(stores.events.items.length, 1);
});

test('images are saved, replaced and deleted with their event', async (context) => {
  const { dir, stores, open, command } = await setup(context);
  context.mock.method(console, 'error', () => {});
  const images = () => readdir(join(dir, 'event-images'));
  let response = () => new Response('one');
  context.mock.method(globalThis, 'fetch', async () => response());
  const add = (image) =>
    command('admin', EVENT, 'add', { name: 'Raid', type: 'farm', description: 'x', image });

  assert.match(await add({ ...PNG, contentType: 'text/html' }), /PNG or JPEG/);
  assert.match(await add({ ...PNG, size: 9 * 1024 * 1024 }), /PNG or JPEG/);
  response = () => new Response('', { status: 404 });
  assert.match(await add(PNG), /could not download/);
  assert.equal(stores.events.items.length, 0);

  response = () => new Response('one');
  await add(PNG);
  const edit = (options) => command('admin', EVENT, 'edit', { name: 'raid', ...options });
  assert.match(await edit({}), /Nothing to change/);
  await edit({ new_type: 'chill' });
  response = () => new Response('two');
  await edit({ new_image: { ...PNG, contentType: 'image/jpeg' } });

  const { events } = await open();
  const [event] = events.items;
  assert.deepEqual([event.name, event.type, event.description], ['Raid', 'chill', 'x']);
  assert.equal(await readFile(events.imagePath(event), 'utf8'), 'two');
  assert.deepEqual(await images(), [event.image]);
  await command('admin', EVENT, 'remove', { name: 'Raid' });
  assert.deepEqual(await images(), []);
});

test('the list holds at most 25 events', async (context) => {
  const { command, addEvent } = await setup(context);
  for (let i = 0; i < 25; i++) await addEvent(`Event ${i}`, 'chill');
  const options = { name: 'One more', type: 'farm', description: 'x', image: PNG };
  assert.match(await command('admin', EVENT, 'add', options), /list is full/);
});

test('/setting events checks the permissions of the bot and keeps the other settings', async (context) => {
  const { stores, open, denied, channel, command } = await setup(context);
  assert.match(await command('admin', SETTING, 'events'), /Nothing to change/);
  denied.add(PermissionFlagsBits.CreateEvents);
  assert.match(await command('admin', SETTING, 'events', { channel }), /"Create Events"/);
  assert.match(await command('admin', SETTING, 'events', { voice: channel }), /voice channel, I/);
  assert.deepEqual(stores.settings.events, {});
  denied.clear();
  await command('admin', SETTING, 'events', { channel });
  await command('admin', SETTING, 'events', { role: { id: '55' } });
  assert.deepEqual((await open()).settings.events, { channelId: '10', roleId: '55' });
});

// --- Planner ----------------------------------------------------------------

const members = (count) => Array.from({ length: count }, (_, i) => `m${i}`);
/** Slots of the week of January 11, from `[day, hour, votes or voters]`, where Monday is 0. */
const slotsOf = (...list) =>
  list.map(([day, hour, voters]) => ({
    at: local(1, 11 + day, hour),
    voters: Array.isArray(voters) ? voters : members(voters),
  }));
const daysOf = (slots) => slots.map(({ at }) => new Date(at).getDate() - 11);

test('a third date is kept unless it is far behind the second one', () => {
  const days = (...votes) => daysOf(chooseDates(slotsOf(...votes.map((v, i) => [i * 2, 21, v]))));
  assert.deepEqual(days(9, 6, 4, 1), [0, 2, 4]);
  assert.deepEqual(days(9, 6, 3, 1), [0, 2]);
  assert.deepEqual(days(9, 0, 0, 0), [0]);
  assert.deepEqual(days(0, 0, 0, 0), []);
});

test('tied dates leave a day off between events, but never beat more votes', () => {
  const week = (...votes) => daysOf(chooseDates(slotsOf(...votes.map((v, i) => [i, 21, v]))));
  assert.deepEqual(week(3, 3, 3, 3, 3), [0, 2, 4]);
  assert.deepEqual(week(2, 5, 2, 2), [0, 1, 3]);
  assert.deepEqual(week(5, 5, 5, 3), [0, 1, 2]);
  assert.deepEqual(week(5, 5, 4, 0), [0, 1, 2]);
  assert.deepEqual(
    daysOf(chooseDates(slotsOf([4, 21, 3], [5, 15, 2], [5, 21, 2], [6, 21, 2]))),
    [4, 5, 6],
  );
});

const event = (type, voters) => ({
  type,
  voters: Array.isArray(voters) ? voters : members(voters),
});
const summary = (plan) => plan.map((p) => [daysOf([p.slot])[0], p.event.type, p.count]);

test('events go around the usual day of their type', () => {
  const plan = planWeek(slotsOf([1, 21, 3], [4, 21, 3], [6, 21, 3]), [
    event('farm', 3),
    event('special', 2),
    event('chill', 1),
  ]);
  assert.deepEqual(summary(plan), [
    [1, 'chill', 1],
    [4, 'special', 2],
    [6, 'farm', 3],
  ]);
});

test('between equivalent days, events go where their voters are available', () => {
  const slots = slotsOf([0, 21, ['a', 'b']], [2, 21, ['c', 'd']]);
  const [first, second] = [event('chill', ['c', 'd']), event('chill', ['a', 'b'])];
  const plan = planWeek(slots, [first, second]);
  assert.deepEqual(summary(plan), [
    [0, 'chill', 2],
    [2, 'chill', 2],
  ]);
  assert.equal(plan[0].event, second);
});

test('there are as many events as dates, the most voted ones, and never one without votes', () => {
  const slots = slotsOf([1, 21, 3], [4, 21, 3]);
  const events = [event('farm', 1), event('special', 2), event('chill', 3)];
  assert.deepEqual(
    summary(planWeek(slots, events)).map(([, type]) => type),
    ['chill', 'special'],
  );
  assert.equal(planWeek(slots, [event('farm', 1), event('chill', 0)]).length, 1);
  assert.deepEqual(planWeek([], events), []);
  assert.deepEqual(planWeek(slots, []), []);
});

// --- Schedule ---------------------------------------------------------------

test('the calendar keeps local hours when the clocks change', () => {
  // Clocks go forward on Sunday March 28, 2027.
  const { week, slots, dates, events } = calendar(local(3, 24, 12));
  assert.equal(week, '2027-03-29');
  assert.equal(slots.length, 9);
  assert.equal(slots[0], local(3, 29, 21));
  assert.deepEqual(slots.slice(-2), [local(4, 4, 15), local(4, 4, 21)]);
  assert.deepEqual(dates, {
    start: local(3, 22, 19),
    reminder: local(3, 25, 19),
    end: local(3, 26, 0),
  });
  assert.deepEqual(events, {
    start: local(3, 26, 9),
    reminder: local(3, 28, 19),
    end: local(3, 29, 0),
  });
  assert.equal(calendar(local(3, 28, 23, 59)).week, '2027-03-29'); // Sunday is the last day
});

test('a full week goes from the polls to the scheduled events', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: local(1, 4, 18, 59) });
  const { stores, created, channel, guild, vote, addEvent, schedule, command } =
    await setup(context);
  const { polls, events } = stores;
  const goTo = async (time) => {
    context.mock.timers.tick(time - Date.now());
    await schedule();
  };
  guild.channels.cache.set('20', { id: '20' });
  await addEvent('Raid', 'farm');
  await addEvent('Quiz', 'chill');
  await addEvent('Gala', 'special');
  await goTo(local(1, 4, 19));
  assert.equal(channel.sent.length, 0); // off until a channel is set
  await command('admin', SETTING, 'events', { channel, voice: { ...channel, id: '20' } });

  await schedule();
  await schedule();
  assert.equal(channel.sent.length, 1);
  const [dates] = polls.all;
  assert.equal(dates.items.length, 9);
  assert.equal(dates.items[0].name, 'Monday, January 11, 9 PM');
  assert.equal(dates.endsAt, local(1, 8, 0));
  // Tuesday, Friday and Sunday evening.
  for (const user of ['a', 'b']) for (const index of [1, 4, 8]) await vote(user, dates, index);

  await goTo(local(1, 7, 18, 59));
  assert.equal(channel.sent.length, 1);
  await goTo(local(1, 7, 19));
  await schedule();
  assert.equal(channel.sent.length, 2);
  assert.match(channel.sent[1].content, /forget to vote/);
  assert.equal(channel.sent[1].reply.messageReference, '101');

  await goTo(local(1, 8, 0));
  await waitFor(() => dates.closed);
  assert.equal(dates.votes.length, 2); // still needed

  await goTo(local(1, 8, 9));
  const choices = polls.all[1];
  assert.deepEqual(
    choices.items.map(({ name }) => name),
    ['Raid', 'Quiz', 'Gala'],
  );
  assert.equal(choices.endsAt, local(1, 11, 0));
  for (const index of [0, 1, 2]) await vote('a', choices, index);
  await goTo(local(1, 10, 19));
  assert.match(channel.sent.at(-1).content, /forget to vote/);

  await goTo(local(1, 11, 0));
  await waitFor(() => choices.closed);
  await goTo(local(1, 11, 0, 1));
  assert.deepEqual(
    created.map(({ name, scheduledStartTime }) => [name, scheduledStartTime]),
    [
      ['Quiz', local(1, 12, 21)],
      ['Gala', local(1, 15, 21)],
      ['Raid', local(1, 17, 21)],
    ],
  );
  assert.equal(created[0].description, 'About Quiz');
  assert.equal(created[0].entityType, GuildScheduledEventEntityType.Voice);
  assert.equal(await readFile(created[0].image, 'utf8'), 'png');
  const { description } = embedOf(channel.sent.at(-1));
  assert.match(description, /\[Quiz\]\(https:\/\/discord.test\/e1\) \(1 interested member avail/);
  assert.deepEqual([dates.votes, choices.votes, events.plans], [[], [], []]);

  const { length } = channel.sent;
  await goTo(local(1, 11, 0, 5));
  assert.equal(created.length, 3);
  assert.equal(channel.sent.length, length);
  await goTo(local(1, 11, 19)); // and the next week starts
  assert.equal(polls.all.at(-1).week, '2027-01-18');
});

/** Goes to the end of both polls, with one vote for a date and one for an event. */
async function finishPolls(context, { stores, channel, vote, addEvent, schedule }) {
  await addEvent('Raid', 'farm');
  await stores.settings.setEvents({ channelId: channel.id });
  await schedule();
  await vote('a', stores.polls.all[0], 8);
  context.mock.timers.tick(local(1, 8, 9) - Date.now());
  await schedule();
  await vote('a', stores.polls.all[1], 0);
  context.mock.timers.tick(local(1, 11, 0, 1) - Date.now());
  await waitFor(() => stores.polls.open.length === 0);
}

test('a failed creation is tried again without creating or announcing twice', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: local(1, 4, 19) });
  const errors = context.mock.method(console, 'error', () => {});
  const bot = await setup(context);
  const { stores, open, created, guild, channel, client, schedule } = bot;
  await finishPolls(context, bot);
  const { create } = guild.scheduledEvents;
  guild.scheduledEvents.create = async () => {
    throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
  };
  const { length } = channel.sent;
  await schedule();
  await schedule();
  assert.equal(errors.mock.callCount(), 1); // not logged every minute
  assert.equal(channel.sent.length, length);

  // The plan survives a restart, even though the votes are gone.
  assert.deepEqual(stores.polls.all[0].votes, []);
  guild.scheduledEvents.create = create;
  const reopened = await open();
  await runEventSchedule({ client, ...reopened });
  await runEventSchedule({ client, ...reopened });
  assert.equal(created.length, 1);
  assert.equal(channel.sent.length, length + 1);
  // Without a voice channel, Discord requires a location and an end.
  assert.equal(created[0].entityType, GuildScheduledEventEntityType.External);
  assert.equal(created[0].entityMetadata.location, 'Guild');
  assert.equal(created[0].scheduledEndTime, local(1, 17, 23));
});

test('an event is scheduled without its image if Discord refuses it', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: local(1, 4, 19) });
  context.mock.method(console, 'error', () => {});
  const bot = await setup(context);
  await finishPolls(context, bot);
  const { create } = bot.guild.scheduledEvents;
  bot.guild.scheduledEvents.create = async (options) => {
    if (options.image) throw Object.assign(new Error('Invalid Form Body'), { code: 50035 });
    return create(options);
  };
  await bot.schedule();
  assert.deepEqual(
    bot.created.map(({ name }) => name),
    ['Raid'],
  );
});

test('late starts are limited, and no votes means no events', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: local(1, 7, 20) });
  const { stores, created, channel, addEvent, schedule } = await setup(context);
  await stores.settings.setEvents({ channelId: '10' });
  const goTo = async (time) => {
    context.mock.timers.tick(time - Date.now());
    await schedule();
  };
  await schedule(); // too late for the first poll of this week
  await goTo(local(1, 8, 10)); // so there is no second one either
  assert.equal(channel.sent.length, 0);

  await goTo(local(1, 13, 12)); // late, but in time
  assert.equal(stores.polls.all.length, 1);
  assert.equal(stores.polls.all[0].endsAt, local(1, 15, 0));
  await goTo(local(1, 15, 9)); // the list is empty
  assert.equal(stores.polls.all.length, 1);
  await addEvent('Raid', 'farm');
  await goTo(local(1, 16, 9));
  assert.equal(stores.polls.all.length, 2);
  await goTo(local(1, 18, 0));
  await waitFor(() => stores.polls.open.length === 0);
  await goTo(local(1, 18, 0, 1));
  assert.equal(created.length, 0);
  assert.match(embedOf(channel.sent.at(-1)).description, /No event could be scheduled/);
});

test('the largest polls fit in Discord limits, in French too', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: local(1, 4, 19) });
  const { stores, channel, addEvent, schedule } = await setup(context);
  await stores.settings.setLanguage('fr');
  await stores.settings.setEvents({ channelId: '10' });
  for (let i = 10; i < 35; i++) await addEvent(`${i}${'*'.repeat(58)}`, 'chill');
  await schedule();
  assert.equal(stores.polls.all[0].items[5].name, 'samedi 16 janvier, 15h');
  context.mock.timers.tick(local(1, 8, 9) - Date.now());
  await schedule();
  assert.equal(stores.polls.all[1].items.length, 25);
  context.mock.timers.tick(local(1, 11, 0) - Date.now() + MINUTE);
  await waitFor(() => stores.polls.open.length === 0);
  for (const { embeds } of channel.sent.filter((message) => message.embeds)) {
    assert.ok(embeds[0].toJSON().description.length <= 4096);
  }
});

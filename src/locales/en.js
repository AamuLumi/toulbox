const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const EDIT = 'Edit message';
const ROLES = 'Editor roles';

export default {
  // Command names and descriptions
  editCommand: EDIT,
  rolesCommand: ROLES,
  messageDescription: 'Publish messages under the name of the bot',
  createDescription: 'Publish a message editable by the roles you choose',
  createText: ({ max }) => `Message text, up to ${max} characters (Discord Markdown is supported)`,
  createRoles:
    'Optional: roles that can edit the message. Type @ and pick each one, e.g. @Mods @Writers',
  createChannel: 'Optional: channel to publish in (default: the current channel)',
  watchlistDescription: 'Manage the community watchlist',
  addDescription: 'Add an item to the watchlist',
  addName: ({ max }) => `Name of the movie, series, etc., up to ${max} characters`,
  addAccess: ({ max }) => `Where to watch it: URL or platform name, up to ${max} characters`,
  existingName: 'Current name of the item: start typing to get suggestions',
  removeDescription: 'Remove an item that you added',
  editDescription: 'Change the name or access of an item that you added',
  editNewName: 'Optional: new name (leave out to keep the current one)',
  editNewAccess: 'Optional: new URL or platform name (leave out to keep the current one)',
  listDescription: 'Show the watchlist',
  pollDescription: 'Start a poll on up to 15 random items from the watchlist',
  pollDuration: ({ max }) => `Poll duration in minutes, from 1 to ${max} (7 days)`,
  pollCloseDescription: 'End the poll that you started and show its results',
  pollCommandDescription: 'Create and manage polls',
  pollCreateDescription: 'Create a poll in this channel, with up to 20 items',
  pollCloneDescription: 'Create a poll from an existing one, open or closed',
  pollId: 'ID of the poll: start typing its ID or title to get suggestions',
  eventCommandDescription: 'Manage the events offered in the weekly polls',
  eventAddDescription: ({ max }) => `Add an event to the list (${max} at most)`,
  eventName: ({ max }) => `Name of the event, up to ${max} characters`,
  eventType: 'Type of event, used to choose its day',
  eventDescription: ({ max }) => `Description of the event, up to ${max} characters`,
  eventImage: 'Cover image of the event (PNG or JPEG)',
  eventRemoveDescription: 'Remove an event from the list',
  eventEditDescription: 'Change an event of the list',
  eventNewType: 'Optional: new type (leave out to keep the current one)',
  eventNewDescription: 'Optional: new description (leave out to keep the current one)',
  eventNewImage: 'Optional: new image, PNG or JPEG (leave out to keep the current one)',
  eventListDescription: 'Show the list of events',
  settingDescription: 'Change the settings of the bot',
  settingLangDescription: 'Change the language of the bot, for the whole server',
  settingLangLanguage: 'New language: FR (French) or EN (English)',
  settingEventsDescription: 'Set up the weekly events',
  settingEventsRole: 'Role that can change the list of events',
  settingEventsChannel: 'Channel for the weekly polls and the schedule (this turns them on)',
  settingEventsVoice: 'Voice channel where the events take place',

  // Errors
  genericError: 'Something went wrong, check the bot logs.',
  unknownChannel: 'This channel no longer exists.',
  unknownMessage: 'This message no longer exists.',
  missingAccess: "I don't have access to this channel.",
  missingPermissions: "I'm missing permissions in this channel.",
  botCannotSend: "I can't send messages in this channel.",
  memberCannotSend: "You don't have permission to send messages in this channel.",
  textAttached: 'Your text is attached.',
  textFile: 'my-text.txt',

  // Messages editable by role
  notOwnMessage: "I can only act on my own messages: Discord doesn't allow editing other people's.",
  cannotEdit: 'None of your roles allow you to edit this message.',
  emptyMessage: 'The message cannot be empty.',
  unreadableRoles:
    'I could not read `roles`: type @ and pick each role from the list, separated by spaces.',
  tooManyRoles: ({ max }) => `You can choose at most ${max} roles.`,
  noEditorRoles: 'none (only members with "Manage Server")',
  messagePublished: ({ url, roles }) => `Message published: ${url}\nEditor roles: ${roles}`,
  editIntro:
    'Within 30 minutes, **reply** to the message with its new text, keeping the mention on. Your reply will replace the message, then be deleted. Current text:',
  currentTextFile: 'current-text.txt',
  rolesPlaceholder: 'No roles',
  rolesPrompt: 'Who can edit this message? Members with "Manage Server" always can.',
  rolesSaved: ({ url, roles }) => `Editor roles for ${url}: ${roles}`,
  replyNotDeleted:
    'Message edited, but I could not delete your reply: I need the "Manage Messages" permission.',
  editExpired: `Message not edited: too much time has passed, use **${EDIT}** again.`,
  editWithoutMention:
    'Message not edited: I can only read your reply if its mention is on (the @ button).',
  editWithFiles: 'Message not edited: I can only use text, not files or stickers.',
  editTooLong: ({ max }) => `Message not edited: the text is over ${max} characters.`,
  editConflict: `Message not edited: it has changed since you used **${EDIT}**. Use it again to get the latest version, or send your reply again to overwrite it.`,

  // Watchlist
  emptyOption: ({ option }) => `\`${option}\` cannot be empty.`,
  itemNotFound: ({ name }) => `**${name}** is not in the watchlist.`,
  itemExists: ({ name }) => `**${name}** is already in the watchlist.`,
  notOwnItem:
    'Only the member who added this item, or a member with "Manage Server", can change or remove it.',
  itemAdded: ({ name, access }) => `**${name}** added to the watchlist: ${access}`,
  itemRemoved: ({ name }) => `**${name}** removed from the watchlist.`,
  nothingToChange: 'Nothing to change: fill in `new_name`, `new_access` or both.',
  itemUpdated: ({ name, access }) => `Updated: **${name}**, ${access}`,
  emptyWatchlist: 'The watchlist is empty: add something with `/watchlist add`.',
  listTitle: ({ count }) => `Watchlist (${plural(count, 'item')})`,
  listItem: ({ name, access, member }) => `**${name}**: ${access} (${member})`,

  // Polls
  watchlistPollTitle: 'What should we watch?',
  pollModalTitle: 'New poll',
  pollModalName: 'Title',
  pollModalDescription: 'Description (optional)',
  pollModalItems: 'Items',
  pollModalItemsHelp: ({ max, length }) =>
    `One per line, ${max} at most, up to ${length} characters each`,
  pollModalRoles: 'Roles that can vote (optional)',
  pollModalRolesHelp: 'Leave empty to let everyone vote',
  pollModalSettings: 'Settings',
  pollModalSettingsHelp:
    'votesDisplayedDuringVote, votersDisplayedAtEnd: true/false, duration: min (0 = ∞), votes: max',
  pollVotes: ({ max, total }) => {
    if (max >= total) return 'Vote for as many items as you like.';
    return `${plural(max, 'vote')} per member.`;
  },
  pollHidden: 'Votes stay hidden until the poll ends.',
  pollVotersShown: 'The results will show who voted for what.',
  pollEnd: ({ end }) => `End of the poll: ${end}`,
  pollNoEnd: 'The poll stays open until someone closes it.',
  pollRoles: 'Who can vote',
  pollVoters: ({ count }) => `Already voted (${count})`,
  moreVoters: ({ count }) => `and ${count} more`,
  pollFooter: ({ id }) => `Poll #${id}`,
  voteButton: 'Vote',
  ballot: ({ max, total }) => {
    if (max >= total) {
      return 'Choose as many as you like. Your votes are in blue: click again to remove one.';
    }
    if (max === 1) {
      return 'Choose one. Your vote is in blue: click another item to change it, or click again to remove it.';
    }
    return `Choose up to ${max}. Your votes are in blue: click again to remove one.`;
  },
  resultsTitle: ({ title }) => `Results: ${title}`,
  resultsVoters: ({ count }) => (count ? `${plural(count, 'member')} voted.` : 'Nobody voted.'),
  resultsItem: ({ name, count }) => `${name}: ${plural(count, 'vote')}`,
  pollInProgress:
    'A poll is already in progress. The member who started it, or a member with "Manage Server", can end it with `/watchlist poll-close`.',
  pollStarted: ({ id, url }) => `Poll #${id} started: ${url}`,
  pollChannelGone: "The poll's channel no longer exists, so the poll was cancelled.",
  noPoll: 'No poll is in progress.',
  notOwnPoll:
    'Only the member who started this poll, or a member with "Manage Server", can end it early.',
  pollClosed: ({ url }) => `Poll closed: ${url}`,
  pollNotFound: 'I could not find this poll: pick one from the suggestions.',
  cannotVote: 'None of your roles allow you to vote in this poll.',
  emptyTitle: 'The title cannot be empty.',
  tooFewItems: 'A poll needs at least 2 different items, one per line.',
  tooManyItems: ({ max, count }) => `A poll can have at most ${max} items, and yours has ${count}.`,
  itemTooLong: ({ max, start }) => `An item is over ${max} characters: "${start}"`,
  invalidSetting: ({ setting, maxDuration, maxVotes }) =>
    `I could not read \`${setting}\` in the settings. Expected format: \`votesDisplayedDuringVote:true duration:10 votes:3\`
- \`votesDisplayedDuringVote\`: \`true\` to show votes during the poll, or \`false\` (default)
- \`votersDisplayedAtEnd\`: \`true\` to show who voted for what in the results, or \`false\` (default)
- \`duration\`: in minutes, from 0 to ${maxDuration}. With 0 (default), the poll stays open until someone closes it
- \`votes\`: number of votes per member, from 1 (default) to ${maxVotes}`,
  pollTooLong: 'This poll is too long for a Discord message: shorten its description or its items.',
  pollOver: 'This poll is over.',

  // Events
  typeChill: 'Chill',
  typeFarm: 'Farm',
  typeSpecial: 'Special',
  cannotManageEvents:
    'Only members with the event role, or with "Manage Server", can change the list of events.',
  eventNotFound: ({ name }) => `**${name}** is not in the list of events.`,
  eventExists: ({ name }) => `**${name}** is already in the list of events.`,
  tooManyEvents: ({ max }) => `The list is full (${max} events): remove one first.`,
  invalidImage: ({ max }) => `The image must be a PNG or JPEG file of at most ${max} MB.`,
  imageNotDownloaded: 'I could not download the image: try again.',
  eventAdded: ({ name, type }) => `**${name}** (${type}) added to the list of events.`,
  eventRemoved: ({ name }) => `**${name}** removed from the list of events.`,
  eventUnchanged:
    'Nothing to change: fill in at least one of `new_name`, `new_type`, `new_description` and `new_image`.',
  eventUpdated: ({ name, type }) => `Updated: **${name}** (${type})`,
  noEventsInList: 'The list of events is empty: add one with `/event add`.',
  eventListTitle: ({ count }) => `Events (${plural(count, 'event')})`,
  eventListItem: ({ name, type, description }) => `**${name}** (${type}): ${description}`,
  slotName: ({ date }) => {
    const day = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' });
    const hour = new Intl.DateTimeFormat('en', { hour: 'numeric' });
    return `${day.format(date)}, ${hour.format(date)}`;
  },
  datesPollTitle: 'When are you available next week?',
  eventsPollTitle: 'What do you want to do this coming week?',
  eventsReminder: ({ end }) => `⏰ Don't forget to vote! The poll ends ${end}.`,
  scheduleTitle: "This week's events",
  scheduleItem: ({ name, date, url, count }) =>
    `${date}: [${name}](${url}) (${plural(count, 'interested member')} available)`,
  scheduleEmpty: 'No event could be scheduled this week.',

  // Mentions
  mentionAnswers: ['Yes', 'No', "I don't know", 'I have my doubts', "I'm not sure"],
  mentionInsults: [
    'I already answered you, you numbskull.',
    'Are you deaf or just an idiot?',
    'Leave me alone, you soggy waffle.',
    'You have the brain of an oyster, and I apologize to oysters.',
    'Get lost, you absolute muppet.',
    'Even a toaster would have understood the first time, dimwit.',
    'Buzz off, you walking typo.',
    "If stupidity could fly, you'd be a squadron leader.",
  ],

  // Settings
  noEventSetting: 'Nothing to change: fill in at least one of `role`, `channel` and `voice`.',
  botCannotCreateEvents: 'I need the "Create Events" permission on this server.',
  botCannotUseVoice:
    'In this voice channel, I need the "View Channel", "Connect" and "Create Events" permissions.',
  eventSettingsSaved: ({ role, channel, voice }) =>
    `Weekly events:
- List managed by: ${role ?? 'members with "Manage Server"'}
- Polls and schedule: ${channel ?? 'no channel, so no polls'}
- Voice channel: ${voice ?? 'none'}`,
  languageChanged: 'The bot now speaks English.',
  commandsNotUpdated:
    'The bot now speaks English, but I could not update the commands: their descriptions will change when the bot restarts.',
};

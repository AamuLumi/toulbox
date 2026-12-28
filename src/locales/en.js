const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const EDIT = 'Edit message';
const ROLES = 'Editor roles';

export default {
  // Command names and descriptions
  editCommand: EDIT,
  rolesCommand: ROLES,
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
  settingDescription: 'Change the settings of the bot',
  settingLangDescription: 'Change the language of the bot, for the whole server',
  settingLangLanguage: 'New language: FR (French) or EN (English)',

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
  pollTitle: 'What should we watch?',
  pollEnd: ({ end }) => `Votes stay hidden until the poll ends: ${end}`,
  voteButton: 'Vote',
  ballot: 'Choose as many as you like. Your votes are in blue: click again to remove one.',
  resultsTitle: 'Poll results',
  resultsVoters: ({ count }) => (count ? `${plural(count, 'member')} voted.` : 'Nobody voted.'),
  resultsItem: ({ name, count }) => `${name}: ${plural(count, 'vote')}`,
  pollInProgress:
    'A poll is already in progress. The member who started it, or a member with "Manage Server", can end it with `/watchlist poll-close`.',
  pollStarted: ({ url }) => `Poll started: ${url}`,
  pollChannelGone: "The poll's channel no longer exists, so the poll was cancelled.",
  noPoll: 'No poll is in progress.',
  notOwnPoll:
    'Only the member who started this poll, or a member with "Manage Server", can end it early.',
  pollClosed: ({ url }) => `Poll closed: ${url}`,
  pollOver: 'This poll is over.',

  // Settings
  languageChanged: 'The bot now speaks English.',
  commandsNotUpdated:
    'The bot now speaks English, but I could not update the commands: their descriptions will change when the bot restarts.',
};

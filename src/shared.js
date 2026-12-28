import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { t } from './i18n.js';

export const NO_PINGS = { parse: [] }; // the bot must not be a way around mention permissions

export const MAX_ROLES = 25; // Discord's limit for a select menu

const MAX_CHOICES = 25; // Discord's limit for autocomplete
const MAX_DESCRIPTION = 4096; // Discord's limit for an embed description

export const NOTICE_MS = 10_000; // how long confirmations and public notices stay visible

/** Error whose text is meant for the user. */
export class UserError extends Error {}

export const isAdmin = (member) => member.permissions.has(PermissionFlagsBits.ManageGuild);

/** The bot must not let members publish where they could not write themselves. */
export function assertCanPublish(member, channel) {
  if (!channel?.isSendable()) throw new UserError(t('botCannotSend'));
  const needed = [
    PermissionFlagsBits.ViewChannel,
    channel.isThread()
      ? PermissionFlagsBits.SendMessagesInThreads
      : PermissionFlagsBits.SendMessages,
  ];
  if (!channel.permissionsFor(member)?.has(needed)) {
    throw new UserError(t('memberCannotSend'));
  }
}

export const log = (user, action) =>
  console.log(`${new Date().toISOString()} ${action} by=${user.tag} (${user.id})`);

/** Answers a successful interaction with a message that disappears by itself. */
export async function confirm(interaction, payload) {
  await interaction.editReply(payload);
  // The user may have dismissed the message already.
  setTimeout(() => interaction.deleteReply().catch(() => {}), NOTICE_MS).unref();
}

/** Value of a text option, or null if it was left out. */
export function readOption(interaction, option) {
  const value = interaction.options.getString(option);
  if (value === null) return null;
  if (!value.trim()) throw new UserError(t('emptyOption', { option }));
  return value.trim();
}

/** Shows a whole list, privately, in as many messages as needed. */
export async function showList(interaction, title, lines) {
  const pages = [''];
  for (const text of lines) {
    const line = `- ${text}\n`;
    if (pages.at(-1).length + line.length > MAX_DESCRIPTION) pages.push('');
    pages[pages.length - 1] += line;
  }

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

/** Suggests the names of existing items as the user types. */
export async function suggestNames(interaction, items) {
  const typed = interaction.options.getFocused().trim().toLowerCase();
  await interaction.respond(
    items
      .filter(({ name }) => name.toLowerCase().includes(typed))
      .slice(0, MAX_CHOICES)
      .map(({ name }) => ({ name, value: name })),
  );
}

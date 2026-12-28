import { PermissionFlagsBits } from 'discord.js';
import { t } from './i18n.js';

export const NO_PINGS = { parse: [] }; // the bot must not be a way around mention permissions

export const MAX_ROLES = 25; // Discord's limit for a select menu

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

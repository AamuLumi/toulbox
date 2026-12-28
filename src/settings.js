import { PermissionFlagsBits } from 'discord.js';
import { buildCommands } from './commands.js';
import { t } from './i18n.js';
import { confirm, log, NO_PINGS, UserError } from './shared.js';

async function lang(interaction, settings) {
  const language = interaction.options.getString('language');
  await settings.setLanguage(language);
  log(interaction.user, `setting language=${language}`);
  try {
    // Discord stores the command descriptions, so they must be sent again.
    await interaction.client.application.commands.set(buildCommands(), interaction.guild.id);
  } catch (error) {
    console.error('Could not update the commands:', error);
    throw new UserError(t('commandsNotUpdated'));
  }
  await confirm(interaction, t('languageChanged'));
}

/** Problems are reported now rather than when the bot runs its weekly schedule, unattended. */
function assertBotCan(interaction, channel, permissions, error) {
  if (!channel.permissionsFor(interaction.guild.members.me)?.has(permissions)) {
    throw new UserError(t(error));
  }
}

async function events(interaction, settings) {
  const { guild, options, user } = interaction;
  const role = options.getRole('role');
  const channel = options.getChannel('channel');
  const voice = options.getChannel('voice');
  if (!role && !channel && !voice) throw new UserError(t('noEventSetting'));

  const { ViewChannel, SendMessages, EmbedLinks, Connect, CreateEvents } = PermissionFlagsBits;
  if (channel) {
    assertBotCan(interaction, channel, [ViewChannel, SendMessages, EmbedLinks], 'botCannotSend');
    if (!guild.members.me.permissions.has(CreateEvents)) {
      throw new UserError(t('botCannotCreateEvents'));
    }
  }
  if (voice) {
    assertBotCan(interaction, voice, [ViewChannel, Connect, CreateEvents], 'botCannotUseVoice');
  }

  const changes = {};
  if (role) changes.roleId = role.id;
  if (channel) changes.channelId = channel.id;
  if (voice) changes.voiceChannelId = voice.id;
  await settings.setEvents(changes);
  log(user, `setting events=${JSON.stringify(changes)}`);

  const { roleId, channelId, voiceChannelId } = settings.events;
  await confirm(interaction, {
    content: t('eventSettingsSaved', {
      role: roleId && `<@&${roleId}>`,
      channel: channelId && `<#${channelId}>`,
      voice: voiceChannelId && `<#${voiceChannelId}>`,
    }),
    allowedMentions: NO_PINGS,
  });
}

const subcommands = { lang, events };

export const handleSetting = (interaction, settings) =>
  subcommands[interaction.options.getSubcommand()](interaction, settings);

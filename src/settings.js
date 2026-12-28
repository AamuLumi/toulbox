import { buildCommands } from './commands.js';
import { t } from './i18n.js';
import { confirm, log, UserError } from './shared.js';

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

const subcommands = { lang };

export const handleSetting = (interaction, settings) =>
  subcommands[interaction.options.getSubcommand()](interaction, settings);

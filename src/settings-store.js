import { DEFAULT_LANGUAGE, setLanguage } from './i18n.js';
import { JsonFile } from './json-file.js';

/** The bot's settings, in a JSON file: `{ language, events }`. Keeps `t` in the saved language. */
export class SettingsStore {
  #json;

  constructor(json) {
    this.#json = json;
    setLanguage(this.language);
  }

  static async open(file) {
    return new SettingsStore(await JsonFile.open(file, { language: DEFAULT_LANGUAGE }));
  }

  get language() {
    return this.#json.data.language;
  }

  /** `{ roleId, channelId, voiceChannelId }`, each missing until it is set. */
  get events() {
    return this.#json.data.events ?? {};
  }

  async setEvents(changes) {
    this.#json.data.events = { ...this.events, ...changes };
    await this.#json.save();
  }

  async setLanguage(language) {
    setLanguage(language);
    this.#json.data.language = language;
    await this.#json.save();
  }
}

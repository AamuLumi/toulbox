import { JsonFile } from './json-file.js';

/** Maps a message ID to the roles that can edit it, in a JSON file. */
export class Store {
  #json;

  constructor(json) {
    this.#json = json;
  }

  static async open(file) {
    return new Store(await JsonFile.open(file, {}));
  }

  getRoles(messageId) {
    return this.#json.data[messageId] ?? [];
  }

  async setRoles(messageId, roleIds) {
    this.#json.data[messageId] = [...roleIds];
    await this.#json.save();
  }
}

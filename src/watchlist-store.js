import { JsonFile } from './json-file.js';

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * The watchlist and its current poll, in a JSON file.
 * - items: `{ name, access, addedBy }`, with names unique regardless of case
 * - poll: null or `{ id, channelId, messageId, startedBy, endsAt, items: [{ name, access, voters }] }`
 */
export class WatchlistStore {
  #json;

  constructor(json) {
    this.#json = json;
  }

  static async open(file) {
    return new WatchlistStore(await JsonFile.open(file, { items: [], poll: null }));
  }

  get items() {
    return this.#json.data.items;
  }

  get poll() {
    return this.#json.data.poll;
  }

  find(name) {
    return this.items.find((item) => sameName(item.name, name));
  }

  async add(item) {
    this.items.push(item);
    await this.save();
  }

  async remove(item) {
    this.#json.data.items = this.items.filter((other) => other !== item);
    await this.save();
  }

  async setPoll(poll) {
    this.#json.data.poll = poll;
    await this.save();
  }

  /** Call after changing an item or the poll in place. */
  save() {
    return this.#json.save();
  }
}

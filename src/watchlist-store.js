import { JsonFile } from './json-file.js';

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The watchlist, in a JSON file. Items are `{ name, access, addedBy }`, with unique names. */
export class WatchlistStore {
  #json;

  constructor(json) {
    this.#json = json;
  }

  static async open(file) {
    return new WatchlistStore(await JsonFile.open(file, { items: [] }));
  }

  get items() {
    return this.#json.data.items;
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

  /** Call after changing an item in place. */
  save() {
    return this.#json.save();
  }
}

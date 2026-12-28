import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Maps a message ID to the roles that can edit it, in a JSON file. */
export class Store {
  #file;
  #data;
  #queue = Promise.resolve();

  constructor(file, data = {}) {
    this.#file = file;
    this.#data = new Map(Object.entries(data));
  }

  static async open(file) {
    await mkdir(dirname(file), { recursive: true });
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return new Store(file);
      throw error;
    }
    // Corrupt JSON must prevent startup rather than be overwritten.
    return new Store(file, JSON.parse(raw));
  }

  getRoles(messageId) {
    return this.#data.get(messageId) ?? [];
  }

  async setRoles(messageId, roleIds) {
    this.#data.set(messageId, [...roleIds]);
    await this.#save();
  }

  /** Queued writes followed by a rename: the file is never left half-written. */
  #save() {
    const write = async () => {
      const tmp = `${this.#file}.tmp`;
      await writeFile(tmp, JSON.stringify(Object.fromEntries(this.#data), null, 2));
      await rename(tmp, this.#file);
    };
    const result = this.#queue.then(write);
    this.#queue = result.catch(() => {});
    return result;
  }
}

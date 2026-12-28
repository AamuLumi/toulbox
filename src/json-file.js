import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** JSON file kept in memory and written back in full. */
export class JsonFile {
  #file;
  #queue = Promise.resolve();

  constructor(file, data) {
    this.#file = file;
    this.data = data;
  }

  static async open(file, initial) {
    await mkdir(dirname(file), { recursive: true });
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return new JsonFile(file, initial);
      throw error;
    }
    // Corrupt JSON must prevent startup rather than be overwritten.
    return new JsonFile(file, JSON.parse(raw));
  }

  /** Queued writes followed by a rename: the file is never left half-written. */
  save() {
    const write = async () => {
      const tmp = `${this.#file}.tmp`;
      await writeFile(tmp, JSON.stringify(this.data, null, 2));
      await rename(tmp, this.#file);
    };
    const result = this.#queue.then(write);
    this.#queue = result.catch(() => {});
    return result;
  }
}

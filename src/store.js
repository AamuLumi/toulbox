import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Associe l'ID d'un message aux rôles qui peuvent l'éditer, dans un fichier JSON. */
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
    // Un JSON corrompu doit empêcher le démarrage plutôt qu'être écrasé.
    return new Store(file, JSON.parse(raw));
  }

  getRoles(messageId) {
    return this.#data.get(messageId) ?? [];
  }

  async setRoles(messageId, roleIds) {
    this.#data.set(messageId, [...roleIds]);
    await this.#save();
  }

  /** Écritures en file d'attente, puis renommage : le fichier n'est jamais à moitié écrit. */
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

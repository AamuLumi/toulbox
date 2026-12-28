import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { JsonFile } from './json-file.js';

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * The events and the weeks being scheduled, in a JSON file, with the images in a folder next to it:
 * Discord's links to uploaded files expire.
 * - items: `{ id, name, type, description, image, addedBy }`, with unique names, where the image is
 *   a file name
 * - plans: `{ week, expiresAt, entries }`, removed once announced. An entry is
 *   `{ at, eventId, name, count, url }`, where the URL is null until Discord has the event.
 */
export class EventStore {
  #json;
  #images;

  constructor(json, images) {
    this.#json = json;
    this.#images = images;
  }

  static async open(file) {
    const images = join(dirname(file), 'event-images');
    await mkdir(images, { recursive: true });
    return new EventStore(await JsonFile.open(file, { nextId: 1, items: [], plans: [] }), images);
  }

  get items() {
    return this.#json.data.items;
  }

  get plans() {
    return this.#json.data.plans;
  }

  find(name) {
    return this.items.find((item) => sameName(item.name, name));
  }

  get(id) {
    return this.items.find((item) => item.id === id);
  }

  imagePath(item) {
    return join(this.#images, item.image);
  }

  /** `image` is `{ data, extension }`. The item is in the store before the first await. */
  async add(fields, image) {
    const id = this.#json.data.nextId++;
    const item = { id, ...fields, image: `${id}-${Date.now()}.${image.extension}` };
    this.items.push(item);
    try {
      await writeFile(this.imagePath(item), image.data);
    } catch (error) {
      await this.remove(item);
      throw error;
    }
    await this.save();
  }

  async update(item, fields, image) {
    const before = this.imagePath(item);
    if (image) {
      // Another name, so that the current image stays intact until the change is saved.
      const name = `${item.id}-${Date.now()}.${image.extension}`;
      await writeFile(join(this.#images, name), image.data);
      fields = { ...fields, image: name };
    }
    Object.assign(item, fields);
    await this.save();
    if (this.imagePath(item) !== before) await rm(before, { force: true });
  }

  async remove(item) {
    this.#json.data.items = this.items.filter((other) => other !== item);
    await this.save();
    await rm(this.imagePath(item), { force: true });
  }

  async addPlan(plan) {
    this.plans.push(plan);
    await this.save();
  }

  async removePlan(plan) {
    this.#json.data.plans = this.plans.filter((other) => other !== plan);
    await this.save();
  }

  /** Call after changing a plan in place. */
  save() {
    return this.#json.save();
  }
}

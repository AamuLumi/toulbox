import { JsonFile } from './json-file.js';

/**
 * All polls, in a JSON file. Closed ones are kept without their votes, so they can be cloned.
 * A poll is `{ id, kind, title, description, items, roleIds, showVotes, showVoters, maxVotes, duration,
 * channelId, messageId, startedBy, endsAt, closed, votes }`, with:
 * - items: `{ name, detail? }`, where the detail is only shown in the results. Event polls also
 *   store what each item stands for: `at` (a time slot) or `eventId`.
 * - duration in minutes, 0 (and `endsAt` null) if the poll is only closed manually
 * - votes: `{ userId, choices }`, where choices are item indexes, in order of first vote. They are
 *   grouped by member, as listing voters item by item would reveal hidden votes.
 * Weekly event polls also have `week`, `reminded`, and `keepVotes`: true until the week is planned,
 * as their votes are needed after they close.
 */
export class PollStore {
  #json;

  constructor(json) {
    this.#json = json;
  }

  static async open(file) {
    return new PollStore(await JsonFile.open(file, { nextId: 1, polls: [] }));
  }

  get all() {
    return this.#json.data.polls;
  }

  get open() {
    return this.all.filter((poll) => !poll.closed);
  }

  find(id) {
    return this.all.find((poll) => poll.id === id);
  }

  /** Gives the poll its ID and returns it. The poll is in the store before the first await. */
  async add(definition) {
    const poll = { id: this.#json.data.nextId++, ...definition, closed: false, votes: [] };
    this.all.push(poll);
    await this.save();
    return poll;
  }

  async remove(poll) {
    this.#json.data.polls = this.all.filter((other) => other !== poll);
    await this.save();
  }

  async close(poll) {
    poll.closed = true;
    if (!poll.keepVotes) poll.votes = [];
    await this.save();
  }

  /** Erases the votes kept after closing, or lets closing erase them if it is still to come. */
  async releaseVotes(poll) {
    poll.keepVotes = false;
    if (poll.closed) poll.votes = [];
    await this.save();
  }

  /** Call after changing a poll in place. */
  save() {
    return this.#json.save();
  }
}

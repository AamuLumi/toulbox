// Chooses the dates and events of a week from the votes. Nothing here depends on Discord.
// Slots are `{ at, voters }` and events `{ type, voters }`, where voters are user IDs.

const MAX_DATES = 3;
const MIN_DATES = 2;
// The third date is dropped if it has less than this share of the votes of the second one.
const THIRD_DATE_SHARE = 2 / 3;
// Days from Monday (0) to Sunday (6).
const USUAL_DAYS = { chill: 1, special: 4, farm: 6 };
const NEARBY_DAYS = 1; // how far from its usual day an event is still "around" it

const dayOf = ({ at }) => (new Date(at).getDay() + 6) % 7;
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** All ways to choose `size` elements, in their original order. */
function combinations(list, size) {
  if (size === 0) return [[]];
  return list.flatMap((first, index) =>
    combinations(list.slice(index + 1), size - 1).map((rest) => [first, ...rest]),
  );
}

/** All ways to choose `size` elements, in every order. */
function arrangements(list, size) {
  if (size === 0) return [[]];
  return list.flatMap((first) =>
    arrangements(
      list.filter((other) => other !== first),
      size - 1,
    ).map((rest) => [first, ...rest]),
  );
}

/** All sets of the `size` most voted candidates: there are several if the last places are tied. */
function mostVoted(candidates, size) {
  if (size === 0) return [[]];
  const last = candidates.map(({ voters }) => voters.length).sort((a, b) => b - a)[size - 1];
  const sure = candidates.filter(({ voters }) => voters.length > last);
  const tied = candidates.filter(({ voters }) => voters.length === last);
  return combinations(tied, size - sure.length).map((rest) => [...sure, ...rest]);
}

/** The first option with the highest score, where scores are lists compared number by number. */
function best(options, score) {
  let winner;
  for (const option of options) {
    const candidate = { option, score: score(option) };
    const difference =
      winner && candidate.score.map((value, i) => value - winner.score[i]).find(Boolean);
    if (!winner || difference > 0) winner = candidate;
  }
  return winner.option;
}

/** The 2 or 3 most voted slots. Ties go to the dates that leave a day off between events. */
export function chooseDates(slots) {
  const voted = slots.filter(({ voters }) => voters.length);
  const counts = voted.map(({ voters }) => voters.length).sort((a, b) => b - a);
  const keepThird = counts[2] >= counts[1] * THIRD_DATE_SHARE;
  const size = Math.min(voted.length, keepThird ? MAX_DATES : MIN_DATES);

  return best(mostVoted(voted, size), (dates) => {
    const days = dates.map(dayOf).sort((a, b) => a - b);
    // Two days apart is enough: a longer break is not better.
    const spacing = sum(days.slice(1).map((day, index) => Math.min(day - days[index], 2)));
    const members = new Set(dates.flatMap(({ voters }) => voters));
    return [spacing, members.size];
  }).sort((a, b) => a.at - b.at);
}

/**
 * Gives a date to the most voted events, one each. Events first go around the usual day of their
 * type. Among the equivalent choices, as many voters of an event as possible are available, then
 * events are as close as possible to their usual day.
 * Returns `{ slot, event, count }`, where the count is the voters of both, in order of date.
 */
export function planWeek(slots, events) {
  const dates = chooseDates(slots);
  const voted = events.filter(({ voters }) => voters.length);
  const size = Math.min(dates.length, voted.length);
  const options = mostVoted(voted, size).flatMap((chosen) =>
    arrangements(dates, size).map((order) =>
      order.map((slot, index) => {
        const event = chosen[index];
        const available = new Set(slot.voters);
        return { slot, event, count: event.voters.filter((id) => available.has(id)).length };
      }),
    ),
  );
  return best(options, (plan) => {
    const distances = plan.map(({ slot, event }) => Math.abs(dayOf(slot) - USUAL_DAYS[event.type]));
    return [
      -sum(distances.map((distance) => Math.max(0, distance - NEARBY_DAYS))),
      sum(plan.map(({ count }) => count)),
      -sum(distances),
    ];
  }).sort((a, b) => a.slot.at - b.slot.at);
}

/**
 * Unit tests for js/utils/date.js — schedule matching and date handling.
 *
 * Node's built-in runner: `npm run test:unit`. No devDependency, no build step
 * (ADR-002). date.js imports nothing and touches no DOM, so it loads in Node
 * unchanged.
 *
 * Why this module: schedule matching IS the product. A regression here sends
 * someone to a bar on the wrong night, and the e2e suite cannot reach branches
 * like `fifth` or the fourth-vs-last distinction unless data.json happens to
 * contain such an entry inside the rendered window.
 *
 * Dates are constructed with `new Date(y, m, d)` (local midnight) so these
 * assertions hold in any timezone.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  holidayOn,
  getDayName,
  scheduleMatchesDate,
  hasEnded,
  isEndedNight,
  isEndedOn,
  ENDED_GRACE_DAYS,
  PRUNE_AFTER_DAYS,
  finalShow,
  firstMissedNight,
  pruneDueFrom,
  listedEntries,
  getScheduleExclusion,
  getVenueExclusionForDate,
  isPastOnceEvent,
  parseLocalDate,
  isDateInRange,
  formatTime12,
  formatTime24,
  formatTimeRange,
  getWeekRange,
  getWeekStart,
  getNextWeekRange,
  getThisMonthRange,
  getNextMonthRange,
  startOfToday,
  displayToday,
  isToday,
  isPastDay,
  isCurrentWeek,
  NIGHT_ROLLOVER_HOUR,
  formatDateMonthDay,
  daysSince,
  freshnessOf,
  VERIFIED_WINDOW_DAYS,
  toLocalISO,
  isAnnouncedOn,
  nextOccurrence,
  lastOccurrenceOnOrBefore,
  isActiveOn,
  activeEntries,
  getUpcomingExclusions,
  UPCOMING_CLOSURE_DAYS,
} from '../js/utils/date.js';

// January 2026 has five Fridays: 2, 9, 16, 23, 30.
// February 2026 has four:        6, 13, 20, 27.
// That pair is what separates "fourth" from "last".
const JAN = (d) => new Date(2026, 0, d);
const FEB = (d) => new Date(2026, 1, d);

describe('date fixtures are what the tests assume', () => {
  it('January 2026 Fridays are 2, 9, 16, 23, 30', () => {
    for (const d of [2, 9, 16, 23, 30]) {
      assert.equal(getDayName(JAN(d)), 'friday', `Jan ${d} should be a Friday`);
    }
    // and Jan has no sixth Friday
    assert.notEqual(getDayName(JAN(31)), 'friday');
  });

  it('February 2026 Fridays are 6, 13, 20, 27 — only four', () => {
    for (const d of [6, 13, 20, 27]) {
      assert.equal(getDayName(FEB(d)), 'friday', `Feb ${d} should be a Friday`);
    }
    assert.equal(FEB(28).getDate(), 28);
    assert.notEqual(getDayName(FEB(28)), 'friday');
  });
});

describe('getWeekRange / startOfToday — the map date filter spans (#215)', () => {
  // Jan 2026: the 4th is a Sunday, the 10th the Saturday that closes that week.
  it('spans Sunday 00:00 to Saturday 23:59 around a midweek date', () => {
    const { start, end } = getWeekRange(new Date(2026, 0, 7, 15, 30));
    assert.equal(getDayName(start), 'sunday');
    assert.equal(start.getDate(), 4);
    assert.equal(getDayName(end), 'saturday');
    assert.equal(end.getDate(), 10);
    assert.equal(start.getHours(), 0);
    assert.equal(end.getHours(), 23);
  });

  it('includes days already past — a week is the whole week', () => {
    // Asked on Thursday, Sunday is still in range. This is the behaviour the
    // "This Week" button promises, as opposed to "the next seven days".
    const { start } = getWeekRange(JAN(8));
    assert.equal(start.getDate(), 4);
  });

  it('a Sunday is its own week start; a Saturday closes its own week', () => {
    assert.equal(getWeekRange(JAN(4)).start.getDate(), 4);
    assert.equal(getWeekRange(JAN(10)).end.getDate(), 10);
    assert.equal(getWeekRange(JAN(11)).start.getDate(), 11);
  });

  it('startOfToday strips the time of day', () => {
    const d = startOfToday();
    assert.equal(d.getHours(), 0);
    assert.equal(d.getMinutes(), 0);
    assert.equal(d.getSeconds(), 0);
    assert.equal(d.getMilliseconds(), 0);
    assert.equal(d.toDateString(), new Date().toDateString());
  });
});

describe('displayToday — the night under way stays Today until 1 AM (#401)', () => {
  // Jan 2026: Fri 9, Sat 10, Sun 11. Sat 10 closes the week of Sun 4.
  const at = (d, h, m = 0) => new Date(2026, 0, d, h, m);

  it('the rollover hour is 1 AM, by the owner\'s decision', () => {
    assert.equal(NIGHT_ROLLOVER_HOUR, 1);
  });

  it('at 12:45 AM Saturday, Friday is still Today and not past', () => {
    const now = at(10, 0, 45);
    assert.equal(displayToday(now).toDateString(), JAN(9).toDateString());
    assert.equal(isToday(JAN(9), now), true);
    assert.equal(isToday(JAN(10), now), false);
    assert.equal(isPastDay(JAN(9), now), false);
    assert.equal(isPastDay(JAN(8), now), true);
  });

  it('at 1:00 AM it rolls over: Saturday is Today and Friday is past', () => {
    const now = at(10, 1, 0);
    assert.equal(displayToday(now).toDateString(), JAN(10).toDateString());
    assert.equal(isToday(JAN(10), now), true);
    assert.equal(isPastDay(JAN(9), now), true);
  });

  it('an evening reads as its own date', () => {
    const now = at(9, 23, 59);
    assert.equal(isToday(JAN(9), now), true);
    assert.equal(isPastDay(JAN(9), now), false);
  });

  it('returns local midnight of the night\'s date', () => {
    const d = displayToday(at(10, 0, 30));
    assert.equal(d.getHours(), 0);
    assert.equal(d.getMinutes(), 0);
  });

  it('early Sunday belongs to the week that ends Saturday', () => {
    const now = at(11, 0, 30);
    assert.equal(isToday(JAN(10), now), true);
    assert.equal(isCurrentWeek(JAN(4), now), true, 'the week holding Saturday night');
    assert.equal(isCurrentWeek(JAN(11), now), false);
    // From 1 AM the new week is current.
    assert.equal(isCurrentWeek(JAN(11), at(11, 1, 0)), true);
  });

  it('schedule matching is untouched: it still reads calendar dates', () => {
    // A Saturday show matches Saturday's date, whatever the time of night.
    const sat = { frequency: 'every', day: 'Saturday', startTime: '21:00', endTime: '02:00' };
    assert.equal(scheduleMatchesDate(sat, JAN(10)), true);
    assert.equal(scheduleMatchesDate(sat, JAN(9)), false);
  });
});

describe('scheduleMatchesDate — recurring frequencies', () => {
  const every = { frequency: 'every', day: 'Friday' };
  const fourth = { frequency: 'fourth', day: 'Friday' };
  const fifth = { frequency: 'fifth', day: 'Friday' };
  const last = { frequency: 'last', day: 'Friday' };

  it('"every" matches every occurrence of the weekday', () => {
    for (const d of [2, 9, 16, 23, 30]) {
      assert.equal(scheduleMatchesDate(every, JAN(d)), true, `Jan ${d}`);
    }
  });

  it('never matches a different weekday', () => {
    assert.equal(scheduleMatchesDate(every, JAN(3)), false); // Saturday
  });

  it('day name matching is case-insensitive', () => {
    assert.equal(scheduleMatchesDate({ frequency: 'every', day: 'FRIDAY' }, JAN(2)), true);
    assert.equal(scheduleMatchesDate({ frequency: 'every', day: 'friday' }, JAN(2)), true);
  });

  it('"fourth" is the 4th occurrence, not the final one', () => {
    assert.equal(scheduleMatchesDate(fourth, JAN(23)), true);
    assert.equal(scheduleMatchesDate(fourth, JAN(30)), false);
  });

  it('"last" is the final occurrence — Jan 30, not Jan 23', () => {
    assert.equal(scheduleMatchesDate(last, JAN(30)), true);
    assert.equal(scheduleMatchesDate(last, JAN(23)), false);
  });

  it('"fourth" and "last" COINCIDE in a four-Friday month', () => {
    // The whole reason both frequencies exist. Feb 27 is both.
    assert.equal(scheduleMatchesDate(fourth, FEB(27)), true);
    assert.equal(scheduleMatchesDate(last, FEB(27)), true);
  });

  it('"fifth" matches only in a five-Friday month', () => {
    assert.equal(scheduleMatchesDate(fifth, JAN(30)), true);
    // February has no fifth Friday, so nothing in the month matches
    for (const d of [6, 13, 20, 27]) {
      assert.equal(scheduleMatchesDate(fifth, FEB(d)), false, `Feb ${d}`);
    }
  });

  it('"fifth" and "last" coincide when a fifth occurrence exists', () => {
    assert.equal(scheduleMatchesDate(fifth, JAN(30)), true);
    assert.equal(scheduleMatchesDate(last, JAN(30)), true);
  });

  it('an unknown frequency matches nothing rather than throwing', () => {
    assert.equal(scheduleMatchesDate({ frequency: 'sixth', day: 'Friday' }, JAN(30)), false);
  });
});

describe('scheduleMatchesDate — one-time events', () => {
  it('matches the exact calendar date', () => {
    const entry = { frequency: 'once', date: '2026-01-30' };
    assert.equal(scheduleMatchesDate(entry, JAN(30)), true);
    assert.equal(scheduleMatchesDate(entry, JAN(29)), false);
    assert.equal(scheduleMatchesDate(entry, JAN(31)), false);
  });

  it('single-digit months and days are zero-padded when compared', () => {
    // Guards the padStart logic: 2026-02-06, not 2026-2-6
    assert.equal(scheduleMatchesDate({ frequency: 'once', date: '2026-02-06' }, FEB(6)), true);
    assert.equal(scheduleMatchesDate({ frequency: 'once', date: '2026-2-6' }, FEB(6)), false);
  });

  it('ignores `day` entirely for one-time entries', () => {
    // A "once" entry with a contradictory weekday still matches its date
    const entry = { frequency: 'once', date: '2026-01-30', day: 'Monday' };
    assert.equal(scheduleMatchesDate(entry, JAN(30)), true);
  });
});

describe('isPastOnceEvent', () => {
  // "One-time" means the date is not on a predictable cadence, not that it
  // happens only once — a venue may hold many. Each is still spent the day
  // after it happens, which is what this reports (#169).
  it('retires an entry the day after it happens', () => {
    const e = { frequency: 'once', date: '2026-01-09' };
    assert.equal(isPastOnceEvent(e, JAN(10)), true);
    assert.equal(isPastOnceEvent(e, JAN(9)), false, 'the day itself is not past');
  });

  it("says nothing about a venue's other one-time entries", () => {
    // Several `once` rows on one venue is the normal shape for an irregular
    // night, not a data smell. Each is judged on its own date.
    const past = { frequency: 'once', date: '2026-01-09' };
    const future = { frequency: 'once', date: '2026-02-06' };
    assert.equal(isPastOnceEvent(past, JAN(10)), true);
    assert.equal(isPastOnceEvent(future, JAN(10)), false);
  });

  it('never retires a weekday-recurring entry', () => {
    assert.equal(isPastOnceEvent({ frequency: 'every', day: 'friday' }, JAN(30)), false);
  });
});

describe('getScheduleExclusion', () => {
  const base = { frequency: 'every', day: 'Friday' };

  it('returns null when there are no exclusions', () => {
    assert.equal(getScheduleExclusion(base, JAN(2)), null);
    assert.equal(getScheduleExclusion({ ...base, exclusions: [] }, JAN(2)), null);
  });

  it('matches the object form and carries the reason through', () => {
    const s = { ...base, exclusions: [{ date: '2026-01-02', reason: 'Holiday' }] };
    assert.deepEqual(getScheduleExclusion(s, JAN(2)), { date: '2026-01-02', reason: 'Holiday' });
  });

  it('defaults a missing reason to null rather than undefined', () => {
    const s = { ...base, exclusions: [{ date: '2026-01-02' }] };
    assert.deepEqual(getScheduleExclusion(s, JAN(2)), { date: '2026-01-02', reason: null });
  });

  it('ignores the bare-string shorthand — the schema rejects it', () => {
    // This test used to assert the opposite, recording that the runtime took a
    // form CLAUDE.md documented and the schema refused. That combination meant
    // following the documentation failed CI (`exclusions/0 — must be object`).
    // The shorthand is gone from the code and both documents (#169), so a bare
    // string now matches nothing rather than quietly working in one layer.
    const s = { ...base, exclusions: ['2026-01-02'] };
    assert.equal(getScheduleExclusion(s, JAN(2)), null);
  });

  it('returns null on a non-excluded date', () => {
    const s = { ...base, exclusions: [{ date: '2026-01-02' }] };
    assert.equal(getScheduleExclusion(s, JAN(9)), null);
  });

  it('an exclusion does not stop the schedule from matching', () => {
    // Deliberate: the card still renders, with a "closed" indicator
    const s = { ...base, exclusions: [{ date: '2026-01-02' }] };
    assert.equal(scheduleMatchesDate(s, JAN(2)), true);
    assert.notEqual(getScheduleExclusion(s, JAN(2)), null);
  });
});

describe('getVenueExclusionForDate', () => {
  it('finds an exclusion on whichever entry matches the date', () => {
    const venue = {
      schedule: [
        { frequency: 'every', day: 'Monday' },
        { frequency: 'every', day: 'Friday', exclusions: [{ date: '2026-01-02', reason: 'Private event' }] },
      ],
    };
    assert.deepEqual(getVenueExclusionForDate(venue, JAN(2)), { date: '2026-01-02', reason: 'Private event' });
  });

  it('returns null when the excluded entry does not match that date', () => {
    const venue = {
      schedule: [{ frequency: 'every', day: 'Monday', exclusions: [{ date: '2026-01-02' }] }],
    };
    // Jan 2 is a Friday, so the Monday entry never matches
    assert.equal(getVenueExclusionForDate(venue, JAN(2)), null);
  });

  it('tolerates a venue with no schedule', () => {
    assert.equal(getVenueExclusionForDate({}, JAN(2)), null);
    assert.equal(getVenueExclusionForDate(null, JAN(2)), null);
  });
});

describe('parseLocalDate', () => {
  it('parses as local midnight, not UTC', () => {
    // `new Date("2026-05-23")` is UTC midnight, which is the 22nd anywhere
    // west of UTC. This is the bug from #60.
    const d = parseLocalDate('2026-05-23');
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 4);
    assert.equal(d.getDate(), 23);
    assert.equal(d.getHours(), 0);
  });
});

describe('isDateInRange', () => {
  it('is inclusive of both endpoints', () => {
    assert.equal(isDateInRange(JAN(1), '2026-01-01', '2026-01-31'), true);
    assert.equal(isDateInRange(JAN(31), '2026-01-01', '2026-01-31'), true);
  });

  it('excludes dates outside the range', () => {
    assert.equal(isDateInRange(new Date(2025, 11, 31), '2026-01-01', '2026-01-31'), false);
    assert.equal(isDateInRange(FEB(1), '2026-01-01', '2026-01-31'), false);
  });

  it('treats a null bound as open-ended', () => {
    assert.equal(isDateInRange(JAN(1), null, '2026-01-31'), true);
    assert.equal(isDateInRange(JAN(1), '2026-01-01', null), true);
    assert.equal(isDateInRange(JAN(1), null, null), true);
  });

  it('a single-day window containing only that day matches it', () => {
    // The #60 repro: activePeriod.start === end === the day being checked.
    // Under the old UTC parsing this returned false in any timezone west of
    // UTC, hiding a venue on the one day it was supposed to appear.
    assert.equal(isDateInRange(JAN(15), '2026-01-15', '2026-01-15'), true);
    assert.equal(isDateInRange(JAN(14), '2026-01-15', '2026-01-15'), false);
    assert.equal(isDateInRange(JAN(16), '2026-01-15', '2026-01-15'), false);
  });

  it('ignores the time of day on the date being checked', () => {
    const lateEvening = new Date(2026, 0, 31, 23, 45);
    assert.equal(isDateInRange(lateEvening, '2026-01-01', '2026-01-31'), true);
  });
});

describe('isPastOnceEvent', () => {
  const asOf = JAN(15);

  it('is true for a one-time event before the reference date', () => {
    assert.equal(isPastOnceEvent({ frequency: 'once', date: '2026-01-14' }, asOf), true);
  });

  it('is false on the day itself — an event today has not passed', () => {
    assert.equal(isPastOnceEvent({ frequency: 'once', date: '2026-01-15' }, asOf), false);
  });

  it('is false for a future one-time event', () => {
    assert.equal(isPastOnceEvent({ frequency: 'once', date: '2026-01-16' }, asOf), false);
  });

  it('is false for recurring entries regardless of date', () => {
    assert.equal(isPastOnceEvent({ frequency: 'every', day: 'Friday' }, asOf), false);
  });

  it('is false for a "once" entry with no date, and for junk input', () => {
    assert.equal(isPastOnceEvent({ frequency: 'once' }, asOf), false);
    assert.equal(isPastOnceEvent(null, asOf), false);
    assert.equal(isPastOnceEvent(undefined, asOf), false);
  });
});

describe('time formatting', () => {
  it('formatTime12 converts 24-hour to 12-hour', () => {
    assert.equal(formatTime12('21:00'), '9:00 PM');
    assert.equal(formatTime12('01:00'), '1:00 AM');
    assert.equal(formatTime12('00:00'), '12:00 AM');
    assert.equal(formatTime12('12:00'), '12:00 PM');
    assert.equal(formatTime12('12:30'), '12:30 PM');
    assert.equal(formatTime12('09:05'), '9:05 AM');
  });

  it('formatTime12 returns empty string for missing input', () => {
    assert.equal(formatTime12(''), '');
    assert.equal(formatTime12(null), '');
    assert.equal(formatTime12(undefined), '');
  });

  it('formatTime24 round-trips with formatTime12', () => {
    for (const t of ['21:00', '01:00', '00:00', '12:00', '09:05']) {
      assert.equal(formatTime24(formatTime12(t)), t, `round trip ${t}`);
    }
  });

  it('formatTimeRange renders a range that crosses midnight', () => {
    // 21:00 -> 01:00 is the single most common shape in data.json
    assert.equal(formatTimeRange('21:00', '01:00'), '9:00 PM - 1:00 AM');
  });

  it('formatTimeRange shows "Close" when there is no end time', () => {
    assert.equal(formatTimeRange('21:00', null), '9:00 PM - Close');
    assert.equal(formatTimeRange('21:00', undefined), '9:00 PM - Close');
  });
});

// ---- Freshness (#246, #259) -------------------------------------------------
// `now` is injected everywhere so these hold on any day the suite runs.
describe('freshness helpers', () => {
  const SEP = (d) => new Date(2026, 8, d);   // September 2026

  it('formatDateMonthDay drops the year inside the current year and keeps it otherwise', () => {
    assert.equal(formatDateMonthDay('2026-08-28', { now: SEP(6) }), 'Aug 28');
    assert.equal(formatDateMonthDay('2025-08-28', { now: SEP(6) }), 'Aug 28, 2025');
  });

  it('daysSince counts whole days at local midnight, negative for the future', () => {
    assert.equal(daysSince('2026-09-06', SEP(6)), 0);
    assert.equal(daysSince('2026-08-28', SEP(6)), 9);
    assert.equal(daysSince('2026-09-07', SEP(6)), -1);
    // A span crossing the March DST change still counts calendar days.
    assert.equal(daysSince('2026-03-01', new Date(2026, 2, 15)), 14);
  });

  it('freshnessOf: absent is "never", inside the horizon is fresh, past it is overdue', () => {
    assert.equal(VERIFIED_WINDOW_DAYS, 30);
    assert.deepEqual(freshnessOf({}, SEP(6)), { state: 'never', days: null, iso: '' });
    assert.deepEqual(freshnessOf({ lastVerified: '2026-08-28' }, SEP(6)), { state: 'fresh', days: 9, iso: '2026-08-28' });
    // One clock (#330): 29 days ago is fresh, 30 days ago is out. Sep 6 minus 30 is Aug 7.
    assert.equal(freshnessOf({ lastVerified: '2026-08-08' }, SEP(6)).state, 'fresh');
    assert.equal(freshnessOf({ lastVerified: '2026-08-07' }, SEP(6)).state, 'overdue');
  });

  it('freshnessOf: a night that has not arrived is "upcoming", not fresh (ADR-015)', () => {
    // The date is a SHOW date now, so the future is normal rather than a typo:
    // nothing has decayed, the night simply has not happened.
    assert.deepEqual(freshnessOf({ lastVerified: '2026-10-01' }, SEP(6)), { state: 'upcoming', days: -25, iso: '2026-10-01' });
    // The boundary: today is fresh, tomorrow is upcoming.
    assert.equal(freshnessOf({ lastVerified: '2026-09-06' }, SEP(6)).state, 'fresh');
    assert.equal(freshnessOf({ lastVerified: '2026-09-07' }, SEP(6)).state, 'upcoming');
  });

  it('toLocalISO is the local calendar day and round-trips parseLocalDate', () => {
    assert.equal(toLocalISO(SEP(6)), '2026-09-06');
    assert.equal(toLocalISO(new Date(2026, 0, 1)), '2026-01-01');
    // Late evening stays on the same local day (toISOString would already be tomorrow in UTC+ zones, or yesterday west of UTC).
    assert.equal(toLocalISO(new Date(2026, 8, 6, 23, 30)), '2026-09-06');
    assert.equal(toLocalISO(parseLocalDate('2026-12-31')), '2026-12-31');
  });
});

// ---- Announced nights (ADR-015, #275) -------------------------------------
// `lastVerified` IS the confirmed night, so the marker is a date equality.
// There is no evidence level and no separate field for recurring shows: a
// poster and a phone call say the same thing about the same night.
describe('isAnnouncedOn', () => {
  const SUN = new Date(2026, 8, 6);   // 2026-09-06 is a Sunday
  const recurring = (over = {}) => ({ frequency: 'every', day: 'Sunday', startTime: '20:00', endTime: '00:00', ...over });
  const once = (over = {}) => ({ frequency: 'once', date: '2026-09-06', startTime: '20:00', endTime: '23:00', ...over });

  it('marks the confirmed night and no other', () => {
    const e = recurring({ lastVerified: '2026-09-06' });
    assert.equal(isAnnouncedOn(e, SUN), true);
    assert.equal(isAnnouncedOn(e, new Date(2026, 8, 13)), false);   // next Sunday: same show, unconfirmed
  });

  it('treats a one-time show the same way - no special case for its own date', () => {
    assert.equal(isAnnouncedOn(once({ lastVerified: '2026-09-06' }), SUN), true);
    // Confirmed for a different night than the event: the marker follows the
    // confirmation, and the validator warns that it will never render.
    assert.equal(isAnnouncedOn(once({ lastVerified: '2026-09-07' }), SUN), false);
  });

  it('marks a future night once the calendar reaches it', () => {
    const e = recurring({ lastVerified: '2026-10-04' });
    assert.equal(isAnnouncedOn(e, SUN), false);
    assert.equal(isAnnouncedOn(e, new Date(2026, 9, 4)), true);
  });

  it('is false for nothing to compare', () => {
    assert.equal(isAnnouncedOn(null, SUN), false);
    assert.equal(isAnnouncedOn(recurring(), SUN), false);          // no date recorded
    assert.equal(isAnnouncedOn(recurring({ lastVerified: '2026-09-06' }), null), false);
  });
});

// ---- Occurrence walks (ADR-015, #275) -------------------------------------
// The curator imports these rather than carrying its own copy of the schedule
// rules: `nextOccurrence` is the night a confirmation stamps, and
// `lastOccurrenceOnOrBefore` is the migration rule for dates recorded under
// the old "day I saw it" meaning.
describe('nextOccurrence / lastOccurrenceOnOrBefore', () => {
  const FRI = parseLocalDate('2026-09-11');   // a Friday
  const every = (day, over = {}) => ({ frequency: 'every', day, ...over });

  it('returns the day itself when the show runs that day', () => {
    assert.equal(nextOccurrence(every('Friday'), { from: FRI }), '2026-09-11');
  });

  it('walks forward to the next matching night', () => {
    assert.equal(nextOccurrence(every('Sunday'), { from: FRI }), '2026-09-13');
    assert.equal(nextOccurrence({ frequency: 'first', day: 'Monday' }, { from: FRI }), '2026-10-05');
    assert.equal(nextOccurrence({ frequency: 'last', day: 'Saturday' }, { from: FRI }), '2026-09-26');
  });

  it('skips an excluded night', () => {
    const e = every('Friday', { exclusions: [{ date: '2026-09-11', reason: 'Closed' }] });
    assert.equal(nextOccurrence(e, { from: FRI }), '2026-09-18');
  });

  it('handles one-time events: its own date ahead, null once spent', () => {
    assert.equal(nextOccurrence({ frequency: 'once', date: '2026-12-01' }, { from: FRI }), '2026-12-01');
    assert.equal(nextOccurrence({ frequency: 'once', date: '2026-01-01' }, { from: FRI }), null);
  });

  it('returns null past the horizon, and is null-safe', () => {
    assert.equal(nextOccurrence(every('Friday'), { from: FRI, horizonDays: 0 }), '2026-09-11');
    assert.equal(nextOccurrence(every('Sunday'), { from: FRI, horizonDays: 1 }), null);
    assert.equal(nextOccurrence(null), null);
  });

  it('lastOccurrenceOnOrBefore walks back - the migration rule', () => {
    // A Friday show stamped on a Thursday: the real night is the Friday before.
    assert.equal(lastOccurrenceOnOrBefore(every('Friday'), '2026-09-10'), '2026-09-04');
    assert.equal(lastOccurrenceOnOrBefore(every('Sunday'), '2026-09-10'), '2026-09-06');
    // A date that already is a real night stays put.
    assert.equal(lastOccurrenceOnOrBefore(every('Thursday'), '2026-09-10'), '2026-09-10');
    assert.equal(lastOccurrenceOnOrBefore(every('Friday'), null), null);
  });
});

describe('show lifespan — activePeriod on a schedule entry (ADR-016)', () => {
  const friday = (activePeriod) => ({ frequency: 'every', day: 'Friday', startTime: '21:00', activePeriod });

  it('isActiveOn: no activePeriod, or a missing bound, is open', () => {
    assert.equal(isActiveOn({}, JAN(9)), true);
    assert.equal(isActiveOn(friday({ start: '2026-01-16' }), JAN(30)), true);
    assert.equal(isActiveOn(friday({ end: '2026-01-16' }), JAN(2)), true);
    assert.equal(isActiveOn(null, JAN(9)), true);
  });

  it('isActiveOn: both bounds are inclusive', () => {
    const p = friday({ start: '2026-01-09', end: '2026-01-23' });
    assert.equal(isActiveOn(p, JAN(8)), false);
    assert.equal(isActiveOn(p, JAN(9)), true);
    assert.equal(isActiveOn(p, JAN(23)), true);
    assert.equal(isActiveOn(p, JAN(24)), false);
  });

  it('isActiveOn is the same question at the venue level', () => {
    const venue = { activePeriod: { start: '2026-06-01', end: '2026-08-31' } };
    assert.equal(isActiveOn(venue, new Date(2026, 5, 1)), true);
    assert.equal(isActiveOn(venue, new Date(2026, 8, 1)), false);
  });

  it('a show stops matching after its end — the end date itself still runs', () => {
    const e = friday({ end: '2026-01-16' });
    assert.equal(scheduleMatchesDate(e, JAN(9)), true);
    assert.equal(scheduleMatchesDate(e, JAN(16)), true);
    assert.equal(scheduleMatchesDate(e, JAN(23)), false);
  });

  it('a show does not match before its start — the first night runs', () => {
    const e = friday({ start: '2026-01-16' });
    assert.equal(scheduleMatchesDate(e, JAN(9)), false);
    assert.equal(scheduleMatchesDate(e, JAN(16)), true);
    assert.equal(scheduleMatchesDate(e, JAN(30)), true);
  });

  it('a change is an end plus a start: exactly one of the two runs on any night', () => {
    const before = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-01-14' } };
    const after = { frequency: 'every', day: 'Thursday', activePeriod: { start: '2026-01-15' } };
    const nights = (e) => [6, 8, 13, 15, 20, 22].filter(d => scheduleMatchesDate(e, JAN(d)));
    assert.deepEqual(nights(before), [6, 13]);
    assert.deepEqual(nights(after), [15, 22]);
  });

  it('an ordinal show inside a window still obeys its ordinal', () => {
    const e = { frequency: 'last', day: 'Friday', activePeriod: { start: '2026-01-20' } };
    assert.equal(scheduleMatchesDate(e, JAN(23)), false, 'in the window, but the fourth, not the last');
    assert.equal(scheduleMatchesDate(e, JAN(30)), true);
  });

  it('an exclusion outside the lifespan finds nothing — the show is not running', () => {
    const e = { ...friday({ end: '2026-01-16' }), exclusions: [{ date: '2026-01-23', reason: 'Holiday' }] };
    assert.equal(getVenueExclusionForDate({ schedule: [e] }, JAN(23)), null);
  });

  it('activeEntries keeps the shows running on the reference date', () => {
    const ended = friday({ end: '2026-01-09' });
    const running = friday();
    const later = friday({ start: '2026-02-01' });
    const once = { frequency: 'once', date: '2026-01-02' };
    assert.deepEqual(activeEntries([ended, running, later, once], JAN(16)), [running, once],
      'one-time entries carry no window, so they always pass');
    assert.deepEqual(activeEntries(undefined, JAN(16)), []);
  });

  it('nextOccurrence waits for the start and stops at the end', () => {
    assert.equal(nextOccurrence(friday({ start: '2026-01-16' }), { from: JAN(1) }), '2026-01-16');
    assert.equal(nextOccurrence(friday({ end: '2026-01-09' }), { from: JAN(10) }), null);
  });

  it('lastOccurrenceOnOrBefore never reaches back past the start', () => {
    assert.equal(lastOccurrenceOnOrBefore(friday({ start: '2026-01-16' }), '2026-01-20'), '2026-01-16');
    assert.equal(lastOccurrenceOnOrBefore(friday({ start: '2026-01-16' }), '2026-01-12'), null);
  });

  it('getUpcomingExclusions skips an exclusion that falls after the show ends', () => {
    // Relative to the real today: the function has no injectable clock.
    const iso = (days) => {
      const d = startOfToday();
      d.setDate(d.getDate() + days);
      return toLocalISO(d);
    };
    const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
      new Date(`${iso(7)}T12:00:00`).getDay()];
    const show = (activePeriod) => ({
      frequency: 'every', day: weekday, activePeriod,
      exclusions: [{ date: iso(7), reason: 'Holiday' }],
    });
    assert.equal(getUpcomingExclusions({ schedule: [show()] }).length, 1);
    assert.equal(getUpcomingExclusions({ schedule: [show({ end: iso(3) })] }).length, 0);
  });
});

describe('getUpcomingExclusions — the next 30 days, nights the show runs (#380 §6)', () => {
  // Thu Dec 3 2026. Thursdays ahead: Dec 10, 17, 24, 31; Jan 7.
  const NOW = new Date(2026, 11, 3);
  const thu = (exclusions, over = {}) => ({ frequency: 'every', day: 'Thursday', exclusions, ...over });
  const dates = (schedule) => getUpcomingExclusions({ schedule }, undefined, NOW).map((e) => e.date);

  it('looks 30 days ahead: day 29 is in, day 30 is out, like the other windows', () => {
    assert.equal(UPCOMING_CLOSURE_DAYS, 30);
    // Day 29 is Fri Jan 1, day 30 Sat Jan 2: a show on each.
    const fri = { frequency: 'every', day: 'Friday', exclusions: [{ date: '2027-01-01' }] };
    const sat = { frequency: 'every', day: 'Saturday', exclusions: [{ date: '2027-01-02' }] };
    assert.deepEqual(dates([fri, sat]), ['2027-01-01']);
  });
  it('leaves out today, which is the "Closed today" notice', () => {
    assert.deepEqual(dates([thu([{ date: '2026-12-03' }, { date: '2026-12-24', reason: 'Holiday' }])]), ['2026-12-24']);
  });
  it('a closure on a night the show does not run closes nothing', () => {
    assert.deepEqual(dates([thu([{ date: '2026-12-25' }])]), [], 'Dec 25 is a Friday');
  });
  it('a closure after the final show closes nothing', () => {
    assert.deepEqual(dates([thu([{ date: '2026-12-24' }], { activePeriod: { end: '2026-12-18' } })]), []);
  });
  it('de-duplicates across shows and sorts by date', () => {
    const fri = { frequency: 'every', day: 'Friday', exclusions: [{ date: '2026-12-11', reason: 'Repairs' }] };
    assert.deepEqual(dates([thu([{ date: '2026-12-24' }, { date: '2026-12-10' }]), fri, thu([{ date: '2026-12-10' }])]),
      ['2026-12-10', '2026-12-11', '2026-12-24']);
  });
});

describe('ended shows — counted from the final show (#373, #378, #380)', () => {
    // Wildflower's shape: every Thursday, ended as of Thu Oct 29 2026 — a show
    // night, so the final show is the end itself.
    const TODAY = new Date(2026, 10, 5); // Thu Nov 5
    const thu = { frequency: 'every', day: 'Thursday', startTime: '19:00', activePeriod: { end: '2026-10-29' } };

    it('an end on a show night: that night is the final show', () => {
        assert.equal(finalShow(thu, [thu]), '2026-10-29');
    });
    it('an end on another day: the final show is the last night it ran before it', () => {
        // Alcove's shape: a Tuesday show, ended as of Thu Nov 5.
        const tue = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
        assert.equal(finalShow(tue, [tue]), '2026-11-03');
    });
    it('a show past its final show has ended', () => {
        assert.equal(hasEnded(thu, [thu], TODAY), true);
    });
    it('a final show tonight still reads normally; it has ended from the next day (#380 rule 2)', () => {
        assert.equal(hasEnded(thu, [thu], new Date(2026, 9, 29)), false);
        assert.equal(hasEnded(thu, [thu], new Date(2026, 9, 30)), true);
        assert.equal(hasEnded(thu, [thu], new Date(2026, 9, 1)), false);
    });
    it('no end, or a one-time event, never ends this way', () => {
        assert.equal(hasEnded({ frequency: 'every', day: 'Thursday' }, [], TODAY), false);
        assert.equal(hasEnded({ frequency: 'once', date: '2026-10-01' }, [], TODAY), false);
        assert.equal(finalShow({ frequency: 'once', date: '2026-10-01' }, []), null);
    });
    it('the old half of a Split has not ended: a successor starts the day after', () => {
        const next = { frequency: 'every', day: 'Friday', activePeriod: { start: '2026-10-30' } };
        assert.equal(finalShow(thu, [thu, next]), null);
        assert.equal(hasEnded(thu, [thu, next], TODAY), false);
        assert.equal(isEndedNight(thu, [thu, next], new Date(2026, 10, 5)), false);
        assert.equal(isEndedOn(thu, [thu, next], new Date(2026, 9, 22), TODAY), false);
        const later = { frequency: 'every', day: 'Friday', activePeriod: { start: '2026-11-15' } };
        assert.equal(hasEnded(thu, [thu, later], TODAY), true);
    });
    it('appears on its nights for ENDED_GRACE_DAYS after the final show, and not after', () => {
        assert.equal(ENDED_GRACE_DAYS, 14);
        assert.equal(isEndedNight(thu, [thu], new Date(2026, 10, 5)), true);  // +7
        assert.equal(isEndedNight(thu, [thu], new Date(2026, 10, 12)), true); // +14
        assert.equal(isEndedNight(thu, [thu], new Date(2026, 10, 19)), false); // +21
        assert.equal(isEndedNight(thu, [thu], new Date(2026, 10, 6)), false); // a Friday
    });
    it('its own nights are not ended nights — the matcher covers those', () => {
        assert.equal(isEndedNight(thu, [thu], new Date(2026, 9, 29)), false);
        assert.equal(scheduleMatchesDate(thu, new Date(2026, 9, 29)), true);
        assert.equal(scheduleMatchesDate(thu, new Date(2026, 10, 5)), false);
    });

    // Alcove's shape (#378): Tue shows, ended as of Thu Nov 5 → final show Tue Nov 3.
    const tue = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
    it('the grace counts from the final show, not the end', () => {
        assert.equal(isEndedNight(tue, [tue], new Date(2026, 10, 10)), true);  // final +7
        assert.equal(isEndedNight(tue, [tue], new Date(2026, 10, 17)), true);  // final +14
        assert.equal(isEndedNight(tue, [tue], new Date(2026, 10, 24)), false); // final +21
    });
    it('an end still ahead: the nights after the final show read Ended at once', () => {
        const before = new Date(2026, 10, 2); // Mon Nov 2
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 10), before), true);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 24), before), false); // past the grace
    });
    it('an end still ahead: its own nights read normally, the final show included', () => {
        const before = new Date(2026, 10, 2);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 9, 27), before), false);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 3), before), false);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 3), new Date(2026, 10, 3)), false); // tonight
    });
    it('once the current date is past the final show, every card reads Ended, the past included', () => {
        const wed = new Date(2026, 10, 4); // the day after the final show, before the end
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 9, 27), wed), true);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 3), wed), true);
        assert.equal(isEndedOn(tue, [tue], new Date(2026, 10, 10), wed), true);
    });
    it('a show with no end never reads Ended', () => {
        const open = { frequency: 'every', day: 'Tuesday' };
        assert.equal(isEndedOn(open, [open], new Date(2026, 10, 10), TODAY), false);
    });

    it('a monthly show still gets one Ended card: the first missed night, past the 14 days', () => {
        // First Friday, ended as of Thu Nov 5 → final show Fri Oct 2; the next
        // first Friday, Nov 6, is 35 days on and still reads Ended. Dec 4 does not.
        const monthly = { frequency: 'first', day: 'Friday', activePeriod: { end: '2026-11-05' } };
        assert.equal(finalShow(monthly, [monthly]), '2026-10-02');
        assert.equal(firstMissedNight(monthly, '2026-10-02'), '2026-11-06');
        assert.equal(isEndedNight(monthly, [monthly], new Date(2026, 10, 6)), true);
        assert.equal(isEndedNight(monthly, [monthly], new Date(2026, 11, 4)), false);
    });
    it('an ending entered late goes quiet: its grace is already in the past', () => {
        // Ended as of Sep 30 (final show Thu Sep 24), entered in December.
        const late = { frequency: 'every', day: 'Thursday', activePeriod: { end: '2026-09-30' } };
        const dec3 = new Date(2026, 11, 3);
        assert.equal(finalShow(late, [late]), '2026-09-24');
        assert.equal(isEndedOn(late, [late], new Date(2026, 11, 10), dec3), false);
        assert.equal(isEndedNight(late, [late], new Date(2026, 9, 1)), true); // a past card, still labelled
    });
    it('a night off on the end date: the final show is the night it last ran before it', () => {
        const xmas = {
            frequency: 'every', day: 'Thursday',
            activePeriod: { end: '2026-12-24' },
            exclusions: [{ date: '2026-12-24', reason: 'Holiday' }],
        };
        assert.equal(finalShow(xmas, [xmas]), '2026-12-17');
        assert.equal(isEndedOn(xmas, [xmas], new Date(2026, 11, 24), new Date(2026, 11, 20)), true);
        assert.equal(isEndedOn(xmas, [xmas], new Date(2026, 11, 17), new Date(2026, 11, 17)), false);
    });
    it('an end before the show ever ran falls back to the end itself', () => {
        const never = { frequency: 'every', day: 'Monday', activePeriod: { start: '2026-11-03', end: '2026-11-05' } };
        assert.equal(finalShow(never, [never]), '2026-11-05');
    });
});

describe('pruneDueFrom — the To prune timer (ADR-016 §5, #380)', () => {
    it('counts from the final show, not the end', () => {
        assert.equal(PRUNE_AFTER_DAYS, 30);
        const tue = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
        assert.equal(pruneDueFrom(tue), '2026-11-03');
    });
    it('the old half of a Split counts from the last night it ran too', () => {
        const old = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
        const next = { frequency: 'every', day: 'Wednesday', activePeriod: { start: '2026-11-06' } };
        assert.equal(finalShow(old, [old, next]), null);
        assert.equal(pruneDueFrom(old), '2026-11-03');
    });
    it('a one-time event counts from its date; a show with no end has none', () => {
        assert.equal(pruneDueFrom({ frequency: 'once', date: '2026-10-01' }), '2026-10-01');
        assert.equal(pruneDueFrom({ frequency: 'every', day: 'Monday' }), null);
    });
});

describe('listedEntries — what a view with no card date lists (#380 §5)', () => {
    const D = (s) => parseLocalDate(s);
    const states = (schedule, day) => listedEntries(schedule, D(day)).map((l) => [l.entry.day ?? l.entry.date, l.state, l.finalShow]);
    const tue = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };

    it('a known ending reads ending up to and on its final show, then ended', () => {
        assert.deepEqual(states([tue], '2026-11-02'), [['Tuesday', 'ending', '2026-11-03']]);
        assert.deepEqual(states([tue], '2026-11-03'), [['Tuesday', 'ending', '2026-11-03']], 'the final show itself still reads normally');
        assert.deepEqual(states([tue], '2026-11-04'), [['Tuesday', 'ended', '2026-11-03']]);
    });
    it('an ended show is listed for 14 days after its final show, then dropped', () => {
        assert.deepEqual(states([tue], '2026-11-17'), [['Tuesday', 'ended', '2026-11-03']]);
        assert.deepEqual(states([tue], '2026-11-18'), []);
    });
    it('a monthly show is listed until its first missed night', () => {
        const monthly = { frequency: 'first', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
        assert.deepEqual(states([monthly], '2026-12-01'), [['Tuesday', 'ended', '2026-11-03']]);
        assert.deepEqual(states([monthly], '2026-12-02'), []);
    });
    it('a running show carries no state; one not started is not announced', () => {
        const running = { frequency: 'every', day: 'Monday' };
        const later = { frequency: 'every', day: 'Friday', activePeriod: { start: '2026-11-20' } };
        assert.deepEqual(states([running, later], '2026-11-04'), [['Monday', 'running', null]]);
    });
    it('the old half of a Split is running until its end and never labelled', () => {
        const old = { frequency: 'every', day: 'Tuesday', activePeriod: { end: '2026-11-05' } };
        const next = { frequency: 'every', day: 'Wednesday', activePeriod: { start: '2026-11-06' } };
        assert.deepEqual(states([old, next], '2026-11-02'), [['Tuesday', 'running', null]]);
        assert.deepEqual(states([old, next], '2026-11-06'), [['Wednesday', 'running', null]]);
    });
    it('a one-time entry passes as running', () => {
        assert.deepEqual(states([{ frequency: 'once', date: '2026-10-01' }], '2026-11-04'), [['2026-10-01', 'running', null]]);
    });
});

describe('extended section ranges — anchored on the viewed week (#380)', () => {
  // The three ranges as WeeklyView chains them: Next Week from the viewed week,
  // "Later in" after it, the third month after that. Only the cap uses the
  // current date.
  const iso = (d) => toLocalISO(d);
  function sections(viewed, currentDate) {
    const nextWeek = getNextWeekRange(getWeekStart(viewed));
    const laterIn = getThisMonthRange(nextWeek.end);
    const third = getNextMonthRange(laterIn ? laterIn.start : nextWeek.end, { currentDate });
    return {
      nextWeek: [iso(nextWeek.start), iso(nextWeek.end)],
      laterIn: laterIn && [iso(laterIn.start), iso(laterIn.end)],
      third: third && [iso(third.start), iso(third.end)],
    };
  }
  const NOV_5 = new Date(2026, 10, 5);

  it('the current week reads Next Week, rest of the month, next month', () => {
    assert.deepEqual(sections(NOV_5, NOV_5), {
      nextWeek: ['2026-11-08', '2026-11-14'],
      laterIn: ['2026-11-15', '2026-11-30'],
      third: ['2026-12-01', '2026-12-31'],
    });
  });

  it('never repeats the "Later in" month (it used to: December twice)', () => {
    const s = sections(new Date(2026, 10, 22), NOV_5);
    assert.deepEqual(s.laterIn, ['2026-12-06', '2026-12-31']);
    // January, capped at 60 days from the current date (Nov 5 + 60 = Jan 4)
    assert.deepEqual(s.third, ['2027-01-01', '2027-01-04']);
  });

  it('the same holds in the current week late in a month', () => {
    const nov25 = new Date(2026, 10, 25);
    const s = sections(nov25, nov25);
    assert.equal(s.laterIn[0].slice(0, 7), '2026-12');
    assert.equal(s.third[0], '2027-01-01');
  });

  it('never puts a month out of order (it used to: December after January)', () => {
    const s = sections(new Date(2026, 11, 27), NOV_5);
    assert.deepEqual(s.laterIn, ['2027-01-10', '2027-01-31']);
    // February starts beyond the 60-day cap from the current date
    assert.equal(s.third, null);
  });

  it('the cap counts from the current date, not the viewed week', () => {
    const viewed = new Date(2026, 10, 22);
    assert.equal(sections(viewed, new Date(2026, 9, 1)).third, null);   // Oct 1 + 60 = Nov 30
    assert.deepEqual(sections(viewed, new Date(2026, 11, 1)).third, ['2027-01-01', '2027-01-30']); // Dec 1 + 60
    assert.deepEqual(sections(viewed, new Date(2026, 11, 5)).third, ['2027-01-01', '2027-01-31']); // whole month
  });
});

describe('holidayOn — the major holidays, derived from the date (#491)', () => {
    const on = (y, m, d) => holidayOn(new Date(y, m - 1, d));

    it('names the fixed-date holidays', () => {
        assert.equal(on(2026, 12, 24), 'Christmas Eve');
        assert.equal(on(2026, 12, 25), 'Christmas Day');
        assert.equal(on(2026, 12, 31), "New Year's Eve");
        assert.equal(on(2027, 1, 1), "New Year's Day");
        assert.equal(on(2027, 7, 4), 'Independence Day');
    });

    it('finds the floating ones in different years', () => {
        assert.equal(on(2026, 11, 26), 'Thanksgiving');
        assert.equal(on(2027, 11, 25), 'Thanksgiving');
        assert.equal(on(2028, 11, 23), 'Thanksgiving');
        assert.equal(on(2027, 5, 31), 'Memorial Day');
        assert.equal(on(2026, 5, 25), 'Memorial Day');
        assert.equal(on(2027, 9, 6), 'Labor Day');
        assert.equal(on(2026, 9, 7), 'Labor Day');
    });

    it('is null on ordinary days and on near misses', () => {
        assert.equal(on(2026, 12, 23), null);
        assert.equal(on(2026, 12, 26), null);
        assert.equal(on(2026, 11, 19), null);   // third Thursday
        assert.equal(on(2026, 11, 27), null);   // the Friday after
        assert.equal(on(2026, 5, 18), null);    // a Monday in May, not the last
        assert.equal(on(2026, 9, 14), null);    // second Monday of September
    });
});

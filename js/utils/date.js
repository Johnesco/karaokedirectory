/**
 * Date manipulation utilities
 */

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'last'];

/**
 * Get day name from date
 * @param {Date} date - Date object
 * @returns {string} Lowercase day name
 */
export function getDayName(date) {
    return WEEKDAYS[date.getDay()];
}

/**
 * Get display day name (capitalized)
 * @param {Date} date - Date object
 * @returns {string} Capitalized day name
 */
export function getDayDisplayName(date) {
    return WEEKDAY_NAMES[date.getDay()];
}

/**
 * The hour the calendar's "Today" moves to the next date (#401, owner's
 * decision: 1 AM). Karaoke runs past midnight, so at 12:45 AM the reader is
 * still out on Friday night: Friday stays Today and its cards stay open.
 */
export const NIGHT_ROLLOVER_HOUR = 1;

/**
 * The date the calendar calls Today: the night still under way, which until
 * NIGHT_ROLLOVER_HOUR is yesterday's date. Local midnight of that date.
 *
 * Only for what the calendar *presents* as today: the Today card and badge,
 * which days are past, the current week, the scroll target and the FAB, and
 * the date `?print=today` names (#463).
 * Schedule matching, Ended and the 30-day clocks stay on calendar dates.
 *
 * @param {Date} [now] - The moment to read (defaults to now)
 * @returns {Date} 00:00:00.000 local on the night's date
 */
export function displayToday(now = new Date()) {
    const d = new Date(now);
    d.setHours(d.getHours() - NIGHT_ROLLOVER_HOUR);
    d.setHours(0, 0, 0, 0);
    return d;
}

/**
 * Whether a date is the calendar's Today: the night under way (displayToday).
 * @param {Date} date - Date to check
 * @param {Date} [now] - The moment to read (defaults to now)
 * @returns {boolean}
 */
export function isToday(date, now = new Date()) {
    return date.toDateString() === displayToday(now).toDateString();
}

/**
 * Whether a date is a past night on the calendar: before displayToday, so
 * between midnight and NIGHT_ROLLOVER_HOUR yesterday is not past yet.
 * @param {Date} date - Date to check
 * @param {Date} [now] - The moment to read (defaults to now)
 * @returns {boolean}
 */
export function isPastDay(date, now = new Date()) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d < displayToday(now);
}

/**
 * Format date as short string (Mon 12/25)
 * @param {Date} date - Date to format
 * @returns {string} Formatted date
 */
export function formatDateShort(date) {
    const day = WEEKDAY_NAMES[date.getDay()].slice(0, 3);
    const month = date.getMonth() + 1;
    const dayNum = date.getDate();
    return `${day} ${month}/${dayNum}`;
}

/**
 * Format date as full string (Monday, December 25, 2025)
 * @param {Date} date - Date to format
 * @returns {string} Formatted date
 */
export function formatDateFull(date) {
    return date.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
}

/**
 * Format week range (Dec 23 - Dec 29, 2025)
 * @param {Date} startDate - Start of week
 * @returns {string} Formatted range
 */
export function formatWeekRange(startDate) {
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 6);

    const startMonth = startDate.toLocaleDateString('en-US', { month: 'short' });
    const endMonth = endDate.toLocaleDateString('en-US', { month: 'short' });
    const year = endDate.getFullYear();

    if (startMonth === endMonth) {
        return `${startMonth} ${startDate.getDate()} - ${endDate.getDate()}, ${year}`;
    }
    return `${startMonth} ${startDate.getDate()} - ${endMonth} ${endDate.getDate()}, ${year}`;
}

/**
 * Get dates for a week starting from given date
 * @param {Date} startDate - Start date
 * @returns {Date[]} Array of 7 dates
 */
export function getWeekDates(startDate) {
    const dates = [];
    for (let i = 0; i < 7; i++) {
        const date = new Date(startDate);
        date.setDate(date.getDate() + i);
        dates.push(date);
    }
    return dates;
}

/**
 * Get start of week (Sunday) for a date
 * @param {Date} date - Any date
 * @returns {Date} Sunday of that week
 */
export function getWeekStart(date) {
    const result = new Date(date);
    const day = result.getDay();
    result.setDate(result.getDate() - day);
    result.setHours(0, 0, 0, 0);
    return result;
}

/**
 * Today at local midnight — the reference point for anything that asks
 * "from now on". Written out rather than inlined because `new Date()` carries a
 * time of day, and comparing that against a date-only schedule value silently
 * drops today's own shows.
 * @returns {Date} Today, 00:00:00.000 local
 */
export function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

/**
 * The Sunday–Saturday span containing a date.
 *
 * The whole calendar week, not the rest of it: a week that started on Sunday is
 * still "this week" on Thursday, and the map's This Week filter says so.
 *
 * @param {Date} [date] - Any date within the week (defaults to today)
 * @returns {{ start: Date, end: Date }} Sunday 00:00 through Saturday 23:59:59.999
 */
export function getWeekRange(date = new Date()) {
    const start = getWeekStart(date);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { start, end };
}

/**
 * Whether a given week is the one containing today.
 *
 * Previously implemented twice with two different algorithms — Navigation
 * compared `getWeekStart(...).toDateString()`, while app.js hand-rolled the
 * week start with `setDate(getDate() - getDay())` and compared `getTime()`.
 * They agreed, but only by coincidence of both being correct.
 *
 * "Today" here is displayToday (#401): early on a Sunday morning the night
 * under way is Saturday's, so the current week is still the one that ends.
 *
 * @param {Date} weekStart - Any date within the week being examined
 * @param {Date} [now] - The moment to read (defaults to now)
 * @returns {boolean}
 */
export function isCurrentWeek(weekStart, now = new Date()) {
    if (!weekStart) return false;
    return getWeekStart(displayToday(now)).getTime() === getWeekStart(weekStart).getTime();
}

/**
 * Whether a date falls inside something's `activePeriod` — a venue's or a
 * schedule entry's. One concept at two levels (ADR-016): the window during
 * which the thing exists. No `activePeriod`, or a missing bound, is open.
 * @param {Object} thing - Venue or schedule entry
 * @param {Date} date - Date to check
 * @returns {boolean}
 */
export function isActiveOn(thing, date) {
    const period = thing?.activePeriod;
    if (!period) return true;
    return isDateInRange(date, period.start, period.end);
}

/**
 * The entries a surface with no date of its own lists: those whose lifespan
 * includes today (ADR-016). The detail schedule table, the host section, search
 * and the KJ views ask this; the calendar asks `scheduleMatchesDate` for its
 * own date instead. A show that has not started yet is left out rather than
 * labelled — "Every Thursday" with no date reads as now, and the switch is not
 * announced. One-time entries carry no window and always pass; surfaces that
 * drop spent ones still do so with `isPastOnceEvent`.
 * @param {Object[]} schedule - A venue's schedule
 * @param {Date} [currentDate] - The current date (defaults to today)
 * @returns {Object[]}
 */
export function activeEntries(schedule, currentDate = startOfToday()) {
    return (schedule || []).filter(entry => isActiveOn(entry, currentDate));
}

/**
 * Check if a schedule matches a specific date
 * Handles "every", "first", "second", etc. patterns
 * @param {Object} schedule - Schedule object with frequency and day
 * @param {Date} date - Date to check
 * @returns {boolean} True if schedule applies to date
 */
export function scheduleMatchesDate(schedule, date) {
    // A show's lifespan (ADR-016): outside its own activePeriod it does not
    // run, whatever its pattern says. Checked here, the single matcher, so the
    // calendar, the extended sections, the map filter, the closure banner and
    // next/lastOccurrence all inherit it.
    if (!isActiveOn(schedule, date)) return false;
    return patternMatchesDate(schedule, date);
}

/**
 * How long an ended show keeps appearing, bannered "Ended", on the nights it
 * would have run (#373). Counted from the day after its last night.
 */
export const ENDED_GRACE_DAYS = 14;

/**
 * Whether a show has a last night that is an ending (#373): a recurring entry
 * with `activePeriod.end`, and no entry at the same venue starting the day
 * after. That second entry is the signature of a Split (ADR-016 §3) — a change
 * on a date, not an ending — so the old half of a Split is never labelled.
 * @param {Object} entry - Schedule entry
 * @param {Object[]} [schedule] - The venue's whole schedule
 * @returns {boolean}
 */
function endsForGood(entry, schedule = []) {
    const end = entry?.activePeriod?.end;
    if (!end || entry.frequency === 'once') return false;
    const dayAfter = parseLocalDate(end);
    dayAfter.setDate(dayAfter.getDate() + 1);
    const successorStart = toLocalISO(dayAfter);
    return !(schedule || []).some(other =>
        other !== entry && other?.activePeriod?.start === successorStart
    );
}

/**
 * Whether a show's last night has arrived (#373, #378): it ends for good and
 * its `activePeriod.end` is today or earlier. From that day every card for it
 * is bannered "Ended", its past nights included.
 * @param {Object} entry - Schedule entry
 * @param {Object[]} [schedule] - The venue's whole schedule (for the Split check)
 * @param {Date} [currentDate] - The current date
 * @returns {boolean}
 */
export function hasEnded(entry, schedule = [], currentDate = startOfToday()) {
    if (!endsForGood(entry, schedule)) return false;
    const today = new Date(currentDate);
    today.setHours(0, 0, 0, 0);
    return parseLocalDate(entry.activePeriod.end) <= today;
}

/**
 * A night a show would have run, inside the grace after its last night
 * (#373). The calendar lists the show on these nights, bannered "Ended", so a
 * regular looking for it learns it ended rather than finding nothing.
 * Decided by the night alone, not by today (#378): a last night entered ahead
 * of time banners the nights after it at once.
 * `scheduleMatchesDate` stays false for them: the show does not run.
 * @param {Object} entry - Schedule entry
 * @param {Object[]} schedule - The venue's whole schedule
 * @param {Date} cardDate - The night the card represents
 * @returns {boolean}
 */
export function isEndedNight(entry, schedule, cardDate) {
    if (!endsForGood(entry, schedule)) return false;
    const day = new Date(cardDate);
    day.setHours(0, 0, 0, 0);
    const daysAfter = Math.round((day - parseLocalDate(entry.activePeriod.end)) / 86400000);
    if (daysAfter < 1 || daysAfter > ENDED_GRACE_DAYS) return false;
    return patternMatchesDate(entry, day);
}

/**
 * Whether one card — a show on one night — reads "Ended" (#378). A night after
 * the last night always does (see isEndedNight); a night up to and including
 * the last night does once the last night has arrived (see hasEnded). So a
 * future ending reads normally on the show's own nights and "Ended" after them.
 * @param {Object} entry - Schedule entry
 * @param {Object[]} schedule - The venue's whole schedule
 * @param {Date} cardDate - The night the card represents
 * @param {Date} [currentDate] - The current date
 * @returns {boolean}
 */
export function isEndedOn(entry, schedule, cardDate, currentDate = startOfToday()) {
    if (!endsForGood(entry, schedule)) return false;
    const day = new Date(cardDate);
    day.setHours(0, 0, 0, 0);
    if (day > parseLocalDate(entry.activePeriod.end)) return isEndedNight(entry, schedule, day);
    return hasEnded(entry, schedule, currentDate);
}

/**
 * The recurrence pattern alone, ignoring the lifespan.
 * @param {Object} schedule - Schedule entry
 * @param {Date} date
 * @returns {boolean}
 */
function patternMatchesDate(schedule, date) {
    const { frequency, day } = schedule;

    // One-time special event: compare exact date string.
    //
    // "One-time" means the date is not on a predictable cadence, not that it
    // happens only once. A venue or KJ may hold many of these — The Highball's
    // Xpider nights are the standing example — and each is listed explicitly
    // because nothing can generate them. They keep the star for the same
    // reason: an irregular date is genuinely a departure from the recurring
    // baseline, which is what Display Philosophy §4 marks.
    if (frequency === 'once') {
        return schedule.date === toLocalISO(date);
    }

    // Check if day of week matches
    if (getDayName(date) !== day.toLowerCase()) {
        return false;
    }

    // "every" matches all occurrences
    if (frequency === 'every') {
        return true;
    }

    // Calculate which occurrence of this day in the month
    const dayOfMonth = date.getDate();
    const occurrence = Math.ceil(dayOfMonth / 7);

    // Handle "last" specially
    if (frequency === 'last') {
        const nextWeek = new Date(date);
        nextWeek.setDate(nextWeek.getDate() + 7);
        return nextWeek.getMonth() !== date.getMonth();
    }

    // Check ordinal occurrence (first, second, third, fourth, fifth)
    const ordinalIndex = ORDINALS.indexOf(frequency);
    if (ordinalIndex >= 0 && ordinalIndex < 5) {
        return occurrence === ordinalIndex + 1;
    }

    return false;
}

/**
 * Get the exclusion entry (if any) for a schedule on a given date.
 *
 * An exclusion suppresses a recurring schedule entry on a specific date —
 * useful for holidays, private events, or one-off cancellations. The schedule
 * still "matches" the date (so the venue can be rendered with a closed
 * indicator); call this alongside `scheduleMatchesDate()` to know whether to
 * dim/banner the card.
 *
 * `schedule.exclusions` holds objects: `{date, reason?}`. A bare date string is
 * NOT accepted — the schema forbids it (#169).
 *
 * @param {Object} schedule - Schedule entry, possibly with `exclusions`
 * @param {Date} date - Date to check
 * @returns {{date: string, reason: string|null}|null} Exclusion object or null
 */
export function getScheduleExclusion(schedule, date) {
    if (!schedule?.exclusions?.length) return null;

    const dateStr = toLocalISO(date);

    // Objects only. A bare `"2026-12-25"` string used to be accepted here and
    // was documented in CLAUDE.md as valid — but the schema requires an object
    // with additionalProperties:false, so following the documentation failed
    // CI. Reading the shorthand made the code agree with the docs and disagree
    // with the gate; it is gone from both (#169).
    for (const ex of schedule.exclusions) {
        if (ex?.date === dateStr) {
            return { date: ex.date, reason: ex.reason || null };
        }
    }
    return null;
}

/**
 * Whether a venue is closed on a given date — a recurring show that matches the
 * date but is suppressed by an exclusion. Walks every schedule entry; returns
 * the first matching exclusion, or null.
 * @param {Object} venue - Venue object (needs .schedule)
 * @param {Date} date - Date to check
 * @returns {{date: string, reason: string|null}|null}
 */
export function getVenueExclusionForDate(venue, date) {
    for (const entry of venue?.schedule || []) {
        if (scheduleMatchesDate(entry, date)) {
            const exclusion = getScheduleExclusion(entry, date);
            if (exclusion) return exclusion;
        }
    }
    return null;
}

/**
 * Collect a venue's exclusion dates strictly after today, within `days` from
 * today, de-duplicated across schedule entries and sorted chronologically.
 * Today is excluded — a closure today is surfaced separately as a "Closed today"
 * notice (see getVenueExclusionForDate), so it shouldn't repeat in this list.
 * @param {Object} venue - Venue object (needs .schedule)
 * @param {number} [days=60] - Look-ahead window in days
 * @returns {Array<{date: string, reason: string|null}>}
 */
export function getUpcomingExclusions(venue, days = 60) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const horizon = new Date(today);
    horizon.setDate(horizon.getDate() + days);

    const seen = new Set();
    const upcoming = [];
    for (const entry of venue?.schedule || []) {
        for (const ex of entry.exclusions || []) {
            const dateStr = ex?.date;
            if (!dateStr || seen.has(dateStr)) continue;
            const d = parseLocalDate(dateStr);
            // Outside the show's lifespan the exclusion can never apply
            // (ADR-016) — the show is not running that night anyway.
            if (!isActiveOn(entry, d)) continue;
            if (d > today && d <= horizon) {
                seen.add(dateStr);
                upcoming.push({ date: dateStr, reason: ex.reason || null });
            }
        }
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date));
    return upcoming;
}

/**
 * Is this schedule entry a one-time event whose date has already passed?
 * Recurring entries (`every`, `first`, …) always return `false` — they have
 * no fixed date to compare. Uses `parseLocalDate` so the YYYY-MM-DD string
 * is interpreted in the viewer's timezone (matches how the rest of the app
 * treats schedule dates).
 *
 * @param {Object} entry - Schedule entry (may be any frequency)
 * @param {Date} [currentDate] - The current date; defaults to today at local midnight
 * @returns {boolean} True if entry is a past one-time event
 */
export function isPastOnceEvent(entry, currentDate) {
    if (entry?.frequency !== 'once' || !entry.date) return false;
    const today = currentDate ? new Date(currentDate) : new Date();
    today.setHours(0, 0, 0, 0);
    const entryDate = parseLocalDate(entry.date);
    entryDate.setHours(0, 0, 0, 0);
    return entryDate < today;
}

/**
 * Convert 24-hour time to 12-hour format
 * @param {string} time24 - Time in 24-hour format (e.g., "21:00")
 * @returns {string} Time in 12-hour format (e.g., "9:00 PM")
 */
export function formatTime12(time24) {
    if (!time24) return '';
    const [hours, minutes] = time24.split(':').map(Number);
    const period = hours >= 12 ? 'PM' : 'AM';
    const hour12 = hours % 12 || 12;
    return `${hour12}:${minutes.toString().padStart(2, '0')} ${period}`;
}

/**
 * Convert 12-hour time to 24-hour format
 * @param {string} time12 - Time in 12-hour format (e.g., "9:00 PM")
 * @returns {string} Time in 24-hour format (e.g., "21:00")
 */
export function formatTime24(time12) {
    if (!time12) return '';
    const match = time12.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!match) return time12;

    let [, hours, minutes, period] = match;
    hours = parseInt(hours, 10);

    if (period.toUpperCase() === 'PM' && hours !== 12) {
        hours += 12;
    } else if (period.toUpperCase() === 'AM' && hours === 12) {
        hours = 0;
    }

    return `${hours.toString().padStart(2, '0')}:${minutes}`;
}

/**
 * Format schedule time range for display
 * @param {string} startTime - Start time in 24-hour format
 * @param {string|null} endTime - End time in 24-hour format (null = "Close")
 * @returns {string} Formatted time range
 */
export function formatTimeRange(startTime, endTime) {
    const start = formatTime12(startTime);
    const end = endTime ? formatTime12(endTime) : 'Close';
    return `${start} - ${end}`;
}

/**
 * Parse a YYYY-MM-DD string as a local-time Date.
 * `new Date("2026-05-23")` treats the string as ISO/UTC midnight, which
 * lands at the prior calendar day in any timezone west of UTC (e.g.
 * 2026-05-22 19:00 in America/Chicago, UTC-5). Use this anywhere a
 * date-only string is parsed for comparison against local dates.
 * @param {string} s - YYYY-MM-DD string
 * @returns {Date} Date at midnight local time on that calendar day
 */
export function parseLocalDate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
}

/**
 * The inverse of parseLocalDate: a Date's LOCAL calendar day as YYYY-MM-DD.
 * `toISOString().slice(0, 10)` is the UTC day, which is yesterday's date every
 * evening west of UTC — the same trap parseLocalDate guards on the way in.
 * @param {Date} date
 * @returns {string} YYYY-MM-DD
 */
export function toLocalISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * Check if a date is within a range
 * @param {Date} date - Date to check
 * @param {string|null} startDate - Start date as YYYY-MM-DD
 * @param {string|null} endDate - End date as YYYY-MM-DD
 * @returns {boolean} True if date is in range (inclusive)
 */
export function isDateInRange(date, startDate, endDate) {
    const checkDate = new Date(date).setHours(0, 0, 0, 0);

    if (startDate) {
        const start = parseLocalDate(startDate).setHours(0, 0, 0, 0);
        if (checkDate < start) return false;
    }

    if (endDate) {
        const end = parseLocalDate(endDate).setHours(23, 59, 59, 999);
        if (checkDate > end) return false;
    }

    return true;
}

/**
 * Format a schedule entry for display
 * Returns an object with formatted day, frequency prefix, and time
 * @param {Object} entry - Schedule entry with day, frequency, startTime, endTime
 * @param {Object} options - Formatting options
 * @param {boolean} options.showEvery - Whether to show "Every" prefix (default: true)
 * @param {boolean} [options.weekday] - Include the weekday in one-time date labels (default: false)
 * @returns {Object} Formatted schedule parts { day, frequencyPrefix, time, fullText }
 */
export function formatScheduleEntry(entry, options = {}) {
    const { showEvery = true, weekday = false } = options;

    // One-time special event
    if (entry.frequency === 'once') {
        const dateObj = parseLocalDate(entry.date);
        const dateStr = dateObj.toLocaleDateString('en-US', {
            ...(weekday ? { weekday: 'short' } : {}),
            month: 'short', day: 'numeric', year: 'numeric'
        });
        const time = formatTimeRange(entry.startTime, entry.endTime);
        const label = entry.eventName ? `${entry.eventName} — ${dateStr}` : `Special Event — ${dateStr}`;
        return { day: dateStr, frequencyPrefix: entry.eventName || 'Special Event', time, fullText: `${label}: ${time}` };
    }

    // Capitalize day name
    const day = entry.day.charAt(0).toUpperCase() + entry.day.slice(1);

    // Format frequency prefix
    let frequencyPrefix = '';
    if (entry.frequency === 'every') {
        frequencyPrefix = showEvery ? 'Every ' : '';
    } else {
        frequencyPrefix = entry.frequency.charAt(0).toUpperCase() + entry.frequency.slice(1) + ' ';
    }

    // Format time range
    const time = formatTimeRange(entry.startTime, entry.endTime);

    // Build full display text
    const fullText = `${frequencyPrefix}${day}: ${time}`;

    return { day, frequencyPrefix, time, fullText };
}

/**
 * Format an active period for display
 * @param {Object} activePeriod - Object with start and/or end date strings
 * @returns {string} Formatted active period text, or empty string if no period
 */
export function formatActivePeriodText(activePeriod) {
    if (!activePeriod) return '';

    const { start, end } = activePeriod;

    if (start && end) {
        return `Active ${start} to ${end}`;
    } else if (start) {
        return `Active from ${start}`;
    } else if (end) {
        return `Active until ${end}`;
    }

    return '';
}

/**
 * "Aug 28", or "Aug 28, 2025" when the year is not the current one — the
 * short form every dated label on the site uses (upcoming closures, the
 * "Also …" list, the freshness lens). Absolute on purpose: a relative
 * "3 weeks ago" reads as a judgment, and rots on anything rendered once.
 * @param {string} iso - YYYY-MM-DD
 * @param {Object} [options]
 * @param {Date} [options.now] - Reference date for the year check (injectable for tests)
 * @returns {string}
 */
export function formatDateMonthDay(iso, { now = new Date() } = {}) {
    const d = parseLocalDate(iso);
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-US', opts);
}

/**
 * Whole days from a YYYY-MM-DD date to `currentDate`, both taken at local
 * midnight. Negative when the date is still ahead. Rounded rather than floored
 * so a DST change inside the span cannot shave a day off.
 * @param {string} iso - YYYY-MM-DD
 * @param {Date} [currentDate] - The current date (defaults to today)
 * @returns {number}
 */
export function daysSince(iso, currentDate = startOfToday()) {
    const from = parseLocalDate(iso);
    const to = new Date(currentDate);
    to.setHours(0, 0, 0, 0);
    return Math.round((to - from) / 86400000);
}

/**
 * The one verification clock (#330). A show whose confirmed night was FEWER
 * than this many days ago is fresh: it sits in the site's Verified section
 * (ADR-017), the `?fresh=1` lens calls it fresh, and the validator leaves it
 * alone. Day 30 is outside on all three. The day-card sections read it, the
 * curator imports this module, and `scripts/validate-data.js` (CommonJS, so
 * it cannot import this file) mirrors the number — a unit test keeps the two
 * equal. It replaced a 60-day horizon that let a show leave the public
 * Verified section a month before anything called it overdue.
 */
export const VERIFIED_WINDOW_DAYS = 30;

/**
 * How fresh a show's `lastVerified` is (ADR-015, #275). The date is a SHOW
 * date — the night the latest evidence confirms — so it can sit in the
 * future, which is its own state: nothing has decayed yet, the night simply
 * has not arrived. "never" is an absent date — unrecorded, not wrong — which
 * is why it too is a state rather than a very large number of days.
 * @param {Object} entry - Schedule entry
 * @param {Date} [currentDate] - The current date (defaults to today)
 * @returns {{ state: 'never'|'upcoming'|'fresh'|'overdue', days: number|null, iso: string }}
 */
export function freshnessOf(entry, currentDate = startOfToday()) {
    const iso = entry?.lastVerified;
    if (!iso) return { state: 'never', days: null, iso: '' };
    const days = daysSince(iso, currentDate);
    if (days < 0) return { state: 'upcoming', days, iso };
    return { state: days >= VERIFIED_WINDOW_DAYS ? 'overdue' : 'fresh', days, iso };
}

/**
 * Whether this night is the one the latest evidence confirms (ADR-015, #275),
 * so its calendar card carries the Announced marker.
 *
 * `lastVerified` IS the confirmed night, so this is a date equality and nothing
 * more — no evidence level to consult, no separate field for recurring shows,
 * no special case for one-time ones. The marker stays per occurrence rather
 * than per entry: the same derive-don't-store move as the special-event star.
 *
 * @param {Object} entry - Schedule entry
 * @param {Date} date - The calendar day being rendered
 * @returns {boolean}
 */
export function isAnnouncedOn(entry, date) {
    if (!entry?.lastVerified || !date) return false;
    return entry.lastVerified === toLocalISO(date);
}

/**
 * The first date on or after `from` that this show runs — its next night.
 * Walks forward one day at a time with the real matcher, so every frequency,
 * and any exclusion, is honoured by construction rather than re-implemented.
 *
 * This is what the curator stamps when a poster or a phone call confirms a
 * show: it imports this module rather than carrying its own copy of the
 * schedule rules (#276).
 *
 * @param {Object} entry - Schedule entry
 * @param {Object} [options]
 * @param {Date} [options.from] - Earliest date to consider (defaults to today)
 * @param {number} [options.horizonDays=366] - How far forward to look
 * @returns {string|null} YYYY-MM-DD, or null if it does not run inside the horizon
 */
export function nextOccurrence(entry, { from = startOfToday(), horizonDays = 366 } = {}) {
    if (!entry) return null;
    const cursor = new Date(from);
    cursor.setHours(0, 0, 0, 0);
    for (let i = 0; i <= horizonDays; i += 1) {
        if (scheduleMatchesDate(entry, cursor) && !getScheduleExclusion(entry, cursor)) {
            return toLocalISO(cursor);
        }
        cursor.setDate(cursor.getDate() + 1);
    }
    return null;
}

/**
 * The latest date on or before `iso` that this show runs. The mirror of
 * `nextOccurrence`, and the migration rule for dates recorded under the old
 * model (#275): a stamp used to mean "the day I saw the evidence", which is
 * often not a night the show runs, so it moves BACK to the last real night.
 * Backwards and never forwards — moving it forward would put a public
 * Announced line on a night nothing has confirmed yet.
 *
 * @param {Object} entry - Schedule entry
 * @param {string} iso - YYYY-MM-DD to search back from (inclusive)
 * @param {number} [horizonDays=366] - How far back to look
 * @returns {string|null} YYYY-MM-DD, or null if it does not run inside the horizon
 */
export function lastOccurrenceOnOrBefore(entry, iso, horizonDays = 366) {
    if (!entry || !iso) return null;
    const cursor = parseLocalDate(iso);
    for (let i = 0; i <= horizonDays; i += 1) {
        if (scheduleMatchesDate(entry, cursor) && !getScheduleExclusion(entry, cursor)) {
            return toLocalISO(cursor);
        }
        cursor.setDate(cursor.getDate() - 1);
    }
    return null;
}

/**
 * Get date range for next week (7 days after current week ends)
 * @param {Date} weekStart - Start of current week (Sunday)
 * @returns {{ start: Date, end: Date }} Start and end dates for next week
 */
export function getNextWeekRange(weekStart) {
    const start = new Date(weekStart);
    start.setDate(start.getDate() + 7); // Start of next week
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setDate(end.getDate() + 6); // End of next week
    end.setHours(23, 59, 59, 999);

    return { start, end };
}

/**
 * Get date range for remaining days in current month after a given date
 * @param {Date} afterDate - Start searching after this date
 * @returns {{ start: Date, end: Date } | null} Start and end dates, or null if no days remaining
 */
export function getThisMonthRange(afterDate) {
    const start = new Date(afterDate);
    start.setDate(start.getDate() + 1); // Day after the given date
    start.setHours(0, 0, 0, 0);

    // End of current month
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);

    // If start is past end of month, no days remaining
    if (start > end) {
        return null;
    }

    return { start, end };
}

/**
 * The extended sections' third range: the calendar month after the one
 * "Later in [Month]" covers, capped at maxDays from the current date.
 *
 * Two dates, on purpose (#380). Which month follows from the VIEWED week, via
 * the "Later in" section before it, so the three sections always run in order.
 * It used to follow the current date instead, so navigating forward repeated a
 * month ("Later in December", then "December") or put one out of order
 * ("Later in January", then "December"). The cap stays on the current date: it
 * is about how far ahead the data can be trusted (Display Philosophy #3), not
 * about which week is on screen.
 *
 * @param {Date} laterInMonthStart - First day of the "Later in [Month]" range
 * @param {Object} [options]
 * @param {Date} [options.currentDate] - The viewing day (defaults to today)
 * @param {number} [options.maxDays=60] - Lookahead cap from the current date
 * @returns {{ start: Date, end: Date } | null} The range, or null if it starts beyond the cap
 */
export function getNextMonthRange(laterInMonthStart, { currentDate = startOfToday(), maxDays = 60 } = {}) {
    const after = laterInMonthStart;

    // Start of the month after
    const start = new Date(after.getFullYear(), after.getMonth() + 1, 1);
    start.setHours(0, 0, 0, 0);

    // End of that month
    const end = new Date(after.getFullYear(), after.getMonth() + 2, 0);
    end.setHours(23, 59, 59, 999);

    // The cap, counted from the current date
    const maxDate = new Date(currentDate);
    maxDate.setDate(maxDate.getDate() + maxDays);
    maxDate.setHours(23, 59, 59, 999);

    // If start is beyond maxDays, skip this section
    if (start > maxDate) {
        return null;
    }

    // Cap end date at maxDays
    if (end > maxDate) {
        return { start, end: maxDate };
    }

    return { start, end };
}

/**
 * Get array of dates between start and end (inclusive)
 * @param {Date} startDate - Start date
 * @param {Date} endDate - End date
 * @returns {Date[]} Array of dates
 */
export function getDateRange(startDate, endDate) {
    const dates = [];
    const current = new Date(startDate);
    current.setHours(0, 0, 0, 0);

    const end = new Date(endDate);
    end.setHours(0, 0, 0, 0);

    while (current <= end) {
        dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }

    return dates;
}

/**
 * Format month name from date
 * @param {Date} date - Date to format
 * @returns {string} Month name (e.g., "February")
 */
export function getMonthName(date) {
    return date.toLocaleDateString('en-US', { month: 'long' });
}

export { WEEKDAYS, WEEKDAY_NAMES, ORDINALS };

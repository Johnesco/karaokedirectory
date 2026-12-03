/**
 * Day-card sections (ADR-017, #324; prototyped in spike #320).
 *
 * Every day card groups its shows into sections instead of one flat list:
 *
 *   (specials)  `frequency: "once"` — pinned on top, as today; no heading
 *   New         the show or its venue was added within the last 30 days
 *   Updated     an existing show's details changed within the last 30 days (#335)
 *   Featured    an owner-set flag on the show (test placements only for now)
 *   Verified    the show's `lastVerified` is within the last 30 days
 *   (the rest)  everything else; no heading
 *   (closed)    a night off on this card's date (#465); no heading, after the
 *               rest and before ended — the card carries its "Closed" banner
 *   (ended)     a show past its final show (#373, #380); no heading, always last —
 *               each card carries its own "Ended" banner
 *
 * A show sits in exactly one section — the first it qualifies for, in the
 * order above — so the footer's venue count needs no change. Inside a section
 * the input order is kept, and `getVenueEventsForDate()` already sorts A–Z:
 * position within a section is never a rank.
 *
 * Two dates (#380): the CARD DATE is the night a card represents; the CURRENT
 * DATE is the day someone is viewing. The 30-day windows (New, Updated,
 * Verified) count back from the current date, not the card date (owner
 * decision), so every card — the week and the extended sections alike — shows
 * the same split. Featured and Closed are facts about particular nights, so
 * they are tested against the card date. Ended uses both (see isEndedOn).
 *
 * Pure: every helper takes its reference dates as arguments, so the rules are
 * unit-tested without a DOM (test/sections.test.mjs).
 */

import { hasEnded, isEndedOn, finalShow, getScheduleExclusion, daysSince, parseLocalDate, startOfToday, VERIFIED_WINDOW_DAYS, formatDateMonthDay } from './date.js';

/**
 * Both windows — New and Verified — are the one 30-day clock (#330). New uses
 * the same length by the owner's decision, not because it must.
 */
export const SECTION_WINDOW_DAYS = VERIFIED_WINDOW_DAYS;

/** Render order. `special` and `rest` carry no heading. */
export const SECTIONS = [
    { key: 'special', label: null },
    { key: 'new', label: 'New' },
    { key: 'updated', label: 'Updated' },
    { key: 'featured', label: 'Featured' },
    { key: 'verified', label: 'Verified' },
    { key: 'rest', label: null },
    { key: 'closed', label: null },
    { key: 'ended', label: null },
];

/**
 * The date a record's "new" window starts: the later of when it was created
 * and its first night (`activePeriod.start`). Either alone is enough; neither
 * means the record can never read as new — no backfill (ADR-015, ADR-016).
 *
 * An entry carrying `changed` (#329) is a changed show, not a new one: a
 * Split's new entry starts on the change date, and that start is the change,
 * not a first night. So its `activePeriod.start` is ignored here and only its
 * own `created` can make it New (#335) — otherwise it goes to Updated.
 * @param {Object} record - A venue or a schedule entry
 * @returns {string|null} YYYY-MM-DD
 */
export function newSince(record) {
    const start = record?.changed ? null : record?.activePeriod?.start;
    const dates = [record?.created, start].filter(Boolean);
    if (dates.length === 0) return null;
    return dates.sort().at(-1);
}

/**
 * Inside a rolling window counted back from `currentDate`. A date still ahead counts:
 * a first night or a confirmed night that hasn't arrived is the newest kind.
 * @param {string|null} iso
 * @param {Date} currentDate
 * @returns {boolean}
 */
function withinWindow(iso, currentDate) {
    return !!iso && daysSince(iso, currentDate) < SECTION_WINDOW_DAYS;
}

/**
 * New: the show is new, or its venue is. A new show at an established venue
 * qualifies on its own, and only that show's rows do.
 * @param {Object} venue
 * @param {Object} entry
 * @param {Date} [currentDate]
 * @returns {boolean}
 */
export function isNewShow(venue, entry, currentDate = startOfToday()) {
    return withinWindow(newSince(entry), currentDate) || withinWindow(newSince(venue), currentDate);
}

/**
 * Updated (#335): an existing show's details changed inside the window — any
 * detail change to a show that isn't new, a Split or a correction (owner
 * decision, 2026-10-15). `changed` (#329) records when.
 * @param {Object} entry
 * @param {Date} [currentDate]
 * @returns {boolean}
 */
export function isUpdatedShow(entry, currentDate = startOfToday()) {
    return withinWindow(entry?.changed, currentDate);
}

/**
 * Verified: the night the latest evidence confirms (ADR-015) is inside the
 * window. An announcement for a night still ahead always counts.
 * @param {Object} entry
 * @param {Date} [currentDate]
 * @returns {boolean}
 */
export function isVerifiedShow(entry, currentDate = startOfToday()) {
    return withinWindow(entry?.lastVerified, currentDate);
}

/**
 * Featured on this night: the schedule entry's `featured` (#322) is `true`,
 * or a placement window `{start?, end?}` — inclusive, either bound open —
 * that covers the card's date.
 * @param {Object} venue - Unused today; kept so every predicate has the
 *   same (venue, entry, …) shape
 * @param {Object} entry
 * @param {Date} cardDate - The night the card represents
 * @returns {boolean}
 */
export function isFeaturedShow(venue, entry, cardDate) {
    const f = entry?.featured;
    if (f === true) return true;
    if (!f || typeof f !== 'object') return false;
    const day = new Date(cardDate);
    day.setHours(0, 0, 0, 0);
    if (f.start && day < parseLocalDate(f.start)) return false;
    if (f.end && day > parseLocalDate(f.end)) return false;
    return true;
}

/**
 * Which section one show belongs in — the first it qualifies for.
 * @param {Object} venue
 * @param {Object} entry
 * @param {Object} options
 * @param {Date} [options.cardDate] - The night the card represents (Ended,
 *   Closed, Featured). Absent on a surface with no card date.
 * @param {Date} [options.currentDate] - The current date (Ended, New, Updated,
 *   Verified)
 * @returns {'special'|'new'|'updated'|'featured'|'verified'|'rest'|'closed'|'ended'}
 */
export function sectionOf(venue, entry, { cardDate, currentDate = startOfToday() }) {
    // Ended first (#373): a show that no longer runs is not New, Verified or
    // anything else, whatever its dates say. Decided for this card's night
    // (#378), so a final show still ahead reads normally until it has passed (#380).
    const ended = cardDate
        ? isEndedOn(entry, venue?.schedule, cardDate, currentDate)
        : hasEnded(entry, venue?.schedule, currentDate);
    if (ended) return 'ended';
    // Closed (#465): a night off on this card's date. Not happening tonight,
    // so it sinks below everything that is, whatever else it qualifies for —
    // only on that night. Ended still wins: a show that is over reads "Ended".
    if (cardDate && getScheduleExclusion(entry, cardDate)) return 'closed';
    if (entry?.frequency === 'once') return 'special';
    if (isNewShow(venue, entry, currentDate)) return 'new';
    if (isUpdatedShow(entry, currentDate)) return 'updated';
    if (isFeaturedShow(venue, entry, cardDate)) return 'featured';
    if (isVerifiedShow(entry, currentDate)) return 'verified';
    return 'rest';
}

/**
 * Why a show is in its section, in words (#325, debug mode only): the date
 * that decided it, and which record it came from. Pure, so it is unit-tested;
 * `getDebugHtml()` renders it and nothing calls it outside debug mode.
 *
 * Which record decided New mirrors `isNewShow()`: the show is checked first,
 * then its venue; within a record, the later of `created` and first night.
 *
 * @param {Object} venue
 * @param {Object} entry
 * @param {Object} options - As for sectionOf
 * @returns {{key: string, text: string}}
 */
export function sectionReason(venue, entry, { cardDate, currentDate = startOfToday() }) {
    const key = sectionOf(venue, entry, { cardDate, currentDate });
    const md = (iso) => formatDateMonthDay(iso, { now: currentDate });

    if (key === 'special') return { key, text: 'Special: one-time event' };

    // The derived final show (#380), not the stored end: that is "ended as of".
    if (key === 'ended') return { key, text: `Ended: final show ${md(finalShow(entry, venue?.schedule))}` };

    if (key === 'closed') {
        const { reason } = getScheduleExclusion(entry, cardDate);
        return { key, text: reason ? `Closed: ${reason} (night off)` : 'Closed: night off' };
    }

    if (key === 'new') {
        const fromShow = withinWindow(newSince(entry), currentDate);
        const record = fromShow ? entry : venue;
        const since = newSince(record);
        // created wins when it is the later date; otherwise the first night decided.
        const who = fromShow ? 'show' : 'venue';
        const how = since === record.created ? `${who} added` : `${who}'s first night`;
        return { key, text: `New since ${md(since)} (${how})` };
    }

    if (key === 'updated') return { key, text: `Updated ${md(entry.changed)} (show details changed)` };

    if (key === 'featured') {
        const f = entry.featured;
        if (f === true) return { key, text: 'Featured (every night it runs)' };
        if (f.start && f.end) return { key, text: `Featured ${md(f.start)} – ${md(f.end)}` };
        return { key, text: f.start ? `Featured from ${md(f.start)}` : `Featured until ${md(f.end)}` };
    }

    if (key === 'verified') return { key, text: `Verified for ${md(entry.lastVerified)}` };

    return {
        key,
        text: entry?.lastVerified
            ? `Not verified in ${SECTION_WINDOW_DAYS} days (last for ${md(entry.lastVerified)})`
            : 'Never verified',
    };
}

/**
 * Group a day's shows into sections, in render order, dropping empty ones.
 * @param {Array<{venue: Object, schedule: Object}>} events - Already sorted
 * @param {Object} options - As for sectionOf
 * @returns {Array<{key: string, label: string|null, events: Array}>}
 */
export function groupShows(events, options) {
    const buckets = new Map(SECTIONS.map(s => [s.key, []]));
    for (const event of events) {
        buckets.get(sectionOf(event.venue, event.schedule, options)).push(event);
    }
    return SECTIONS
        .map(s => ({ ...s, events: buckets.get(s.key) }))
        .filter(s => s.events.length > 0);
}

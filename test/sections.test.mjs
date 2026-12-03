/**
 * Unit tests for day-card sections (spike #320 prototype, js/utils/sections.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    newSince, isNewShow, isUpdatedShow, isVerifiedShow, isFeaturedShow, sectionOf, sectionReason, groupShows,
    SECTION_WINDOW_DAYS,
} from '../js/utils/sections.js';

const TODAY = new Date(2026, 9, 12); // Mon Oct 12, 2026
const show = (over = {}) => ({ frequency: 'every', day: 'Monday', startTime: '21:00', ...over });
const venue = (over = {}) => ({ id: 'v', name: 'V', schedule: [], ...over });


describe('newSince', () => {
    it('is null when neither date is recorded', () => {
        assert.equal(newSince(show()), null);
    });
    it('takes whichever date exists', () => {
        assert.equal(newSince(show({ created: '2026-10-01' })), '2026-10-01');
        assert.equal(newSince(show({ activePeriod: { start: '2026-10-05' } })), '2026-10-05');
    });
    it('takes the later of created and first night', () => {
        assert.equal(newSince(show({ created: '2026-10-01', activePeriod: { start: '2026-10-20' } })), '2026-10-20');
        assert.equal(newSince(show({ created: '2026-10-09', activePeriod: { start: '2026-09-01' } })), '2026-10-09');
    });
});

describe('isNewShow', () => {
    it('counts a show inside the rolling 30 days, from today', () => {
        assert.equal(isNewShow(venue(), show({ created: '2026-09-13' }), TODAY), true);  // 29 days
        assert.equal(isNewShow(venue(), show({ created: '2026-09-12' }), TODAY), false); // 30 days
        assert.equal(SECTION_WINDOW_DAYS, 30);
    });
    it('counts a first night still ahead', () => {
        assert.equal(isNewShow(venue(), show({ activePeriod: { start: '2026-11-02' } }), TODAY), true);
    });
    it('a new venue makes its shows new', () => {
        assert.equal(isNewShow(venue({ created: '2026-10-10' }), show(), TODAY), true);
    });
    it('a new show at an old venue is new on its own', () => {
        const old = venue({ created: '2024-01-01' });
        assert.equal(isNewShow(old, show({ created: '2026-10-10' }), TODAY), true);
        assert.equal(isNewShow(old, show(), TODAY), false);
    });
    it('an undated show is never new', () => {
        assert.equal(isNewShow(venue(), show(), TODAY), false);
    });
});

describe('isVerifiedShow', () => {
    it('counts a confirmation inside the window, and one still ahead', () => {
        assert.equal(isVerifiedShow(show({ lastVerified: '2026-09-13' }), TODAY), true);
        assert.equal(isVerifiedShow(show({ lastVerified: '2026-10-30' }), TODAY), true);
    });
    it('drops a confirmation 30 or more days old, and an absent one', () => {
        assert.equal(isVerifiedShow(show({ lastVerified: '2026-09-12' }), TODAY), false);
        assert.equal(isVerifiedShow(show(), TODAY), false);
    });
});

describe('isFeaturedShow', () => {
    const night = new Date(2026, 9, 19);
    it('honours a placement window, inclusive, against the card date', () => {
        assert.equal(isFeaturedShow(venue(), show({ featured: { start: '2026-10-19', end: '2026-10-19' } }), night), true);
        assert.equal(isFeaturedShow(venue(), show({ featured: { start: '2026-10-20' } }), night), false);
        assert.equal(isFeaturedShow(venue(), show({ featured: { end: '2026-10-18' } }), night), false);
    });
    it('honours featured: true, and nothing without the field', () => {
        assert.equal(isFeaturedShow(venue(), show({ featured: true }), night), true);
        assert.equal(isFeaturedShow(venue(), show(), night), false);
    });
});

describe('Updated (#335)', () => {
    it('a recent change is Updated; one 30 or more days old is not', () => {
        assert.equal(isUpdatedShow(show({ changed: '2026-09-13' }), TODAY), true);   // 29 days
        assert.equal(isUpdatedShow(show({ changed: '2026-09-12' }), TODAY), false);  // 30 days
        assert.equal(isUpdatedShow(show(), TODAY), false);
    });
    it("a Split's new entry is Updated, not New: its start is the change, not a first night", () => {
        const split = show({ created: '2025-01-01', changed: '2026-10-08', activePeriod: { start: '2026-10-08' } });
        assert.equal(newSince(split), '2025-01-01');
        assert.equal(isNewShow(venue(), split, TODAY), false);
        assert.equal(sectionOf(venue(), split, { cardDate: TODAY, currentDate: TODAY }), 'updated');
    });
    it('a correction (no new start) on an old show is Updated', () => {
        const fixed = show({ created: '2025-01-01', changed: '2026-10-12' });
        assert.equal(sectionOf(venue(), fixed, { cardDate: TODAY, currentDate: TODAY }), 'updated');
    });
    it('something added recently stays New even if it also changed', () => {
        const both = show({ created: '2026-10-01', changed: '2026-10-10' });
        assert.equal(sectionOf(venue(), both, { cardDate: TODAY, currentDate: TODAY }), 'new');
        // …and so does a show at a venue added recently.
        assert.equal(sectionOf(venue({ created: '2026-10-05' }), show({ changed: '2026-10-10' }), { cardDate: TODAY, currentDate: TODAY }), 'new');
    });
    it('Updated outranks Featured and Verified', () => {
        const s = show({ changed: '2026-10-10', featured: true, lastVerified: '2026-10-12' });
        assert.equal(sectionOf(venue(), s, { cardDate: TODAY, currentDate: TODAY }), 'updated');
    });
});

describe('sectionOf', () => {
    const opts = { cardDate: TODAY, currentDate: TODAY };
    it('pins specials above everything, even when new', () => {
        assert.equal(sectionOf(venue({ created: '2026-10-10' }), show({ frequency: 'once', date: '2026-10-12' }), opts), 'special');
    });
    it('puts a show in the first section it qualifies for', () => {
        const all = show({ created: '2026-10-10', featured: true, lastVerified: '2026-10-12' });
        assert.equal(sectionOf(venue(), all, opts), 'new');
        assert.equal(sectionOf(venue(), show({ featured: true, lastVerified: '2026-10-12' }), opts), 'featured');
        assert.equal(sectionOf(venue(), show({ lastVerified: '2026-10-12' }), opts), 'verified');
        assert.equal(sectionOf(venue(), show(), opts), 'rest');
    });
});

describe('groupShows', () => {
    it('keeps input order inside a section and drops empty sections', () => {
        const ev = (name, s) => ({ venue: venue({ id: name, name }), schedule: s });
        const groups = groupShows([
            ev('A', show()),
            ev('B', show({ lastVerified: '2026-10-12' })),
            ev('C', show()),
            ev('D', show({ frequency: 'once', date: '2026-10-12' })),
        ], { cardDate: TODAY, currentDate: TODAY });
        assert.deepEqual(groups.map(g => g.key), ['special', 'verified', 'rest']);
        assert.deepEqual(groups.find(g => g.key === 'rest').events.map(e => e.venue.name), ['A', 'C']);
        assert.deepEqual(groups.map(g => g.label), [null, 'Verified', null]);
    });
});

describe('sectionReason (#325)', () => {
    const opts = { cardDate: TODAY, currentDate: TODAY };
    it('names the record and the date that decided New', () => {
        assert.deepEqual(sectionReason(venue(), show({ created: '2026-10-01' }), opts), { key: 'new', text: 'New since Oct 1 (show added)' });
        assert.deepEqual(sectionReason(venue(), show({ created: '2026-09-20', activePeriod: { start: '2026-10-05' } }), opts), { key: 'new', text: "New since Oct 5 (show's first night)" });
        assert.deepEqual(sectionReason(venue({ created: '2026-10-09' }), show(), opts), { key: 'new', text: 'New since Oct 9 (venue added)' });
    });
    it('says when a show was updated, featured or verified', () => {
        assert.equal(sectionReason(venue(), show({ changed: '2026-10-10' }), opts).text, 'Updated Oct 10 (show details changed)');
        assert.equal(sectionReason(venue(), show({ featured: true }), opts).text, 'Featured (every night it runs)');
        assert.equal(sectionReason(venue(), show({ featured: { start: '2026-10-01', end: '2026-10-31' } }), opts).text, 'Featured Oct 1 – Oct 31');
        assert.equal(sectionReason(venue(), show({ featured: { end: '2026-10-31' } }), opts).text, 'Featured until Oct 31');
        assert.equal(sectionReason(venue(), show({ lastVerified: '2026-10-15' }), opts).text, 'Verified for Oct 15');
    });
    it('explains the rest, and specials', () => {
        assert.equal(sectionReason(venue(), show(), opts).text, 'Never verified');
        assert.equal(sectionReason(venue(), show({ lastVerified: '2026-08-01' }), opts).text, 'Not verified in 30 days (last for Aug 1)');
        assert.equal(sectionReason(venue(), show({ frequency: 'once', date: '2026-10-12' }), opts).key, 'special');
    });
});

describe('ended shows sort last (#373)', () => {
    const NOV5 = new Date(2026, 10, 5);
    const ended = show({ day: 'Thursday', activePeriod: { end: '2026-10-29' }, lastVerified: '2026-10-22', featured: true });
    const live = show({ day: 'Thursday' });

    it('an ended show is in the ended section, whatever else it qualifies for', () => {
        assert.equal(sectionOf(venue({ schedule: [ended] }), ended, { cardDate: NOV5, currentDate: NOV5 }), 'ended');
    });
    it('the ended group comes after the rest, with no heading', () => {
        const groups = groupShows([
            { venue: venue({ name: 'A', schedule: [ended] }), schedule: ended },
            { venue: venue({ name: 'B', schedule: [live] }), schedule: live },
        ], { cardDate: NOV5, currentDate: NOV5 });
        assert.deepEqual(groups.map(g => g.key), ['rest', 'ended']);
        assert.equal(groups[1].label, null);
    });
    it('debug mode names the final show (#380)', () => {
        assert.match(sectionReason(venue({ schedule: [ended] }), ended, { cardDate: NOV5, currentDate: NOV5 }).text, /^Ended: final show Oct 29/);
    });
    it('the final show, not the end, when the end is not a show night', () => {
        const offNight = show({ day: 'Thursday', activePeriod: { end: '2026-11-02' } }); // a Monday
        assert.match(sectionReason(venue({ schedule: [offNight] }), offNight, { cardDate: NOV5, currentDate: NOV5 }).text, /^Ended: final show Oct 29/);
    });
    it('a final show still ahead (#378, #380): its own nights are not ended, the nights after it are', () => {
        const ending = show({ day: 'Thursday', activePeriod: { end: '2026-11-12' } });
        const v = venue({ schedule: [ending] });
        assert.equal(sectionOf(v, ending, { cardDate: NOV5, currentDate: NOV5 }), 'rest');
        assert.equal(sectionOf(v, ending, { cardDate: new Date(2026, 10, 19), currentDate: NOV5 }), 'ended');
    });
});

describe('a night off sorts to the bottom, before ended (#465)', () => {
    const NOV18 = new Date(2026, 10, 18);
    const NOV25 = new Date(2026, 10, 25);
    const off = show({ day: 'Wednesday', lastVerified: '2026-11-18', exclusions: [{ date: '2026-11-25', reason: 'Holiday' }] });

    it('on its night off a show is closed, whatever else it qualifies for', () => {
        const fresh = show({ ...off, created: '2026-11-20', featured: true });
        assert.equal(sectionOf(venue({ schedule: [fresh] }), fresh, { cardDate: NOV25, currentDate: NOV18 }), 'closed');
        assert.equal(sectionOf(venue({ schedule: [off] }), off, { cardDate: NOV25, currentDate: NOV18 }), 'closed');
    });
    it('only that night: its other nights keep their section', () => {
        assert.equal(sectionOf(venue({ schedule: [off] }), off, { cardDate: NOV18, currentDate: NOV18 }), 'verified');
    });
    it('the closed group sits after the rest and before ended, with no heading', () => {
        const live = show({ day: 'Wednesday' });
        const ended = show({ day: 'Wednesday', activePeriod: { end: '2026-11-18' } });
        const groups = groupShows([
            { venue: venue({ name: 'A', schedule: [ended] }), schedule: ended },
            { venue: venue({ name: 'B', schedule: [off] }), schedule: off },
            { venue: venue({ name: 'C', schedule: [live] }), schedule: live },
        ], { cardDate: NOV25, currentDate: NOV18 });
        assert.deepEqual(groups.map(g => g.key), ['rest', 'closed', 'ended']);
        assert.equal(groups[1].label, null);
    });
    it('ended wins over a night off', () => {
        const both = show({ day: 'Wednesday', activePeriod: { end: '2026-11-18' }, exclusions: [{ date: '2026-11-25' }] });
        assert.equal(sectionOf(venue({ schedule: [both] }), both, { cardDate: NOV25, currentDate: NOV18 }), 'ended');
    });
    it('debug mode gives the reason, when there is one', () => {
        assert.equal(sectionReason(venue({ schedule: [off] }), off, { cardDate: NOV25, currentDate: NOV18 }).text, 'Closed: Holiday (night off)');
        const bare = show({ day: 'Wednesday', exclusions: [{ date: '2026-11-25' }] });
        assert.equal(sectionReason(venue({ schedule: [bare] }), bare, { cardDate: NOV25, currentDate: NOV18 }).text, 'Closed: night off');
    });
});

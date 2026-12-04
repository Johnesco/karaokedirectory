/**
 * Unit tests for host resolution in the shared render layer.
 *
 * `js/utils/render.js` is Node-safe — `escapeHtml` uses string replacement
 * rather than a detached div (#147), so these pure functions load without a DOM.
 * The views that consume them are covered by e2e, per CLAUDE.md.
 *
 * The case that matters most here cannot be reached from the real data: no
 * venue today has both a venue-level host AND a per-show override, so a card
 * reading `venue.host` looked correct by accident. These fixtures construct it.
 */

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { resolveHostFor, getVenueHosts, renderHostSection, renderScheduleTable, getScheduleContext, renderEventLink, renderScheduleCompact, renderTonightLine } from '../js/utils/render.js';
import { initFreshLens } from '../js/utils/freshness.js';
import { hydrateVenues } from '../js/utils/hosts.js';

const KJ_A = { name: 'KJ Alpha', website: 'https://alpha.example' };
const KJ_B = { name: 'KJ Beta' };

const friday = (over = {}) => ({ frequency: 'every', day: 'Friday', startTime: '21:00', endTime: '01:00', ...over });
const once = (date, over = {}) => ({ frequency: 'once', date, startTime: '20:00', endTime: '23:00', ...over });

describe('resolveHostFor', () => {
  it('uses the venue host when the entry has none', () => {
    const v = { host: KJ_A, schedule: [friday()] };
    assert.equal(resolveHostFor(v, v.schedule[0]), KJ_A);
  });

  it('prefers the per-show host over the venue host', () => {
    // The masked case: with both present, reading venue.host yields the WRONG
    // host rather than none, which is why #223 was invisible in the live data.
    const v = { host: KJ_A, schedule: [friday({ host: KJ_B })] };
    assert.equal(resolveHostFor(v, v.schedule[0]), KJ_B);
  });

  it('returns null when neither level names a host', () => {
    const v = { schedule: [friday()] };
    assert.equal(resolveHostFor(v, v.schedule[0]), null);
  });
});

describe('getVenueHosts', () => {
  it('reports both scopes', () => {
    const v = { host: KJ_A, schedule: [friday(), friday({ host: KJ_B })] };
    const scopes = getVenueHosts(v).map((h) => h.scope);
    assert.deepEqual(scopes, ['venue', 'show']);
  });
});

describe('renderHostSection', () => {
  it('renders nothing when the venue has no host at all', () => {
    assert.equal(renderHostSection({ schedule: [friday()] }), '');
  });

  it('renders a venue-level host with no show attribution', () => {
    const html = renderHostSection({ host: KJ_A, schedule: [friday()] });
    assert.match(html, /Presented By/);
    assert.match(html, /KJ Alpha/);
    // A lone host covers everything; naming shows would be noise.
    assert.doesNotMatch(html, /venue-detail__host-shows/);
  });

  it('renders a host that exists only on schedule entries', () => {
    // The Highball's shape: no venue-level host, hosts on the entries. This
    // produced no section at all before #223.
    const v = { schedule: [once('2026-08-22', { host: KJ_A })] };
    const html = renderHostSection(v);
    assert.match(html, /Presented By/);
    assert.match(html, /KJ Alpha/);
  });

  it('carries a per-show host website through to the page', () => {
    const v = { schedule: [once('2026-08-22', { host: KJ_A })] };
    assert.match(renderHostSection(v), /https:\/\/alpha\.example/);
  });

  it('deduplicates one host named on several entries', () => {
    // hydrateVenues builds a fresh object per entry from the registry refs, so
    // dedup has to key on identity, not object equality.
    const v = {
      schedule: [
        once('2026-08-01', { host: { ...KJ_A } }),
        once('2026-08-07', { host: { ...KJ_A } }),
        once('2026-08-22', { host: { ...KJ_A } }),
      ],
    };
    const html = renderHostSection(v);
    assert.equal(html.match(/venue-detail__host-name/g).length, 1);
  });

  it('attributes shows when a venue has more than one host', () => {
    const v = {
      host: KJ_A,
      schedule: [friday(), friday({ day: 'Saturday', host: KJ_B })],
    };
    const html = renderHostSection(v);
    assert.match(html, /KJ Alpha/);
    assert.match(html, /KJ Beta/);
    assert.match(html, /venue-detail__host-shows/);
    // The venue host covers whatever the overrides do not.
    assert.match(html, /All other nights/);
    assert.match(html, /Every Saturday/);
  });

  it('escapes host names', () => {
    const v = { host: { name: '<script>x</script>' }, schedule: [friday()] };
    const html = renderHostSection(v);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;/);
  });
});

// Every host shape the data can hold, through the real registry path (#318).
// The A–Z e2e test went red on Alcove Cantina, whose shows each named a company
// and no KJ — valid data (ADR-007) that hydrates to `affiliation` with no
// `name`. These pin what the page shows for each shape, so a test that expects
// a KJ's name can't again mistake "a company presents it" for "nobody does".
describe('host combinations, from registry refs (#318)', () => {
  const registries = {
    kjs: { 'kj-alpha': { name: 'KJ Alpha' }, 'kj-beta': { name: 'KJ Beta' } },
    companies: { 'acme-karaoke': { name: 'Acme Karaoke' } },
  };
  const hydrate = (venue) => hydrateVenues({ ...registries, listings: [{ id: 'v', name: 'V', ...venue }] })[0];
  const section = (venue) => renderHostSection(hydrate(venue));
  const hasHostColumn = (venue) => /<th>Host<\/th>/.test(renderScheduleTable(hydrate(venue)));
  const count = (html, cls) => (html.match(new RegExp(cls, 'g')) || []).length;
  const KJ = { kjId: 'kj-alpha' };
  const CO = { companyId: 'acme-karaoke' };
  const BOTH = { kjId: 'kj-alpha', companyId: 'acme-karaoke' };

  it('no host anywhere: no section, no Host column', () => {
    const v = { schedule: [friday()] };
    assert.equal(section(v), '');
    assert.equal(hasHostColumn(v), false);
  });

  it('venue KJ + company: one block with both lines, no Host column', () => {
    const v = { host: BOTH, schedule: [friday()] };
    const html = section(v);
    assert.equal(count(html, 'venue-detail__host-name'), 1);
    assert.equal(count(html, 'venue-detail__host-affiliation'), 1);
    assert.equal(hasHostColumn(v), false);
  });

  it('venue KJ only: a name line and no company line', () => {
    const html = section({ host: KJ, schedule: [friday()] });
    assert.equal(count(html, 'venue-detail__host-name'), 1);
    assert.equal(count(html, 'venue-detail__host-affiliation'), 0);
  });

  it('venue company only: presented by the company, with no name line', () => {
    const html = section({ host: CO, schedule: [friday()] });
    assert.match(html, /Presented By/);
    assert.match(html, /Acme Karaoke/);
    assert.equal(count(html, 'venue-detail__host-name'), 0);
    assert.equal(count(html, 'venue-detail__host-affiliation'), 1);
  });

  it('every show company-only (Alcove Cantina as added): Host column, and the company presents it', () => {
    const v = { schedule: [friday({ day: 'Tuesday', host: CO }), friday({ day: 'Wednesday', host: CO })] };
    const html = section(v);
    assert.equal(hasHostColumn(v), true);
    assert.match(html, /Acme Karaoke/);
    assert.equal(count(html, 'venue-detail__host"'), 1, 'one host, deduplicated');
    assert.equal(count(html, 'venue-detail__host-name'), 0, 'no KJ, so no name line — not a missing host');
    assert.doesNotMatch(html, /venue-detail__host-shows/, 'a lone host needs no attribution');
  });

  it('every show the same KJ: Host column, one unattributed block', () => {
    const v = { schedule: [friday({ host: KJ }), friday({ day: 'Saturday', host: KJ })] };
    const html = section(v);
    assert.equal(hasHostColumn(v), true);
    assert.equal(count(html, 'venue-detail__host-name'), 1);
    assert.doesNotMatch(html, /venue-detail__host-shows/);
  });

  it('shows with different hosts: one block each, each naming its shows', () => {
    const v = { schedule: [friday({ host: KJ }), friday({ day: 'Saturday', host: CO })] };
    const html = section(v);
    assert.equal(count(html, 'venue-detail__host"'), 2);
    assert.match(html, /KJ Alpha/);
    assert.match(html, /Acme Karaoke/);
    assert.equal(count(html, 'venue-detail__host-shows'), 2);
  });

  it('venue company with one show overridden by a KJ: the company covers all other nights', () => {
    const v = { host: CO, schedule: [friday(), friday({ day: 'Saturday', host: KJ })] };
    const html = section(v);
    assert.equal(hasHostColumn(v), true);
    assert.match(html, /Acme Karaoke/);
    assert.match(html, /All other nights/);
    assert.match(html, /KJ Alpha/);
    assert.match(html, /Every Saturday/);
  });
});

describe('renderScheduleTable under the freshness lens (#259)', () => {
  afterEach(() => initFreshLens(false));

  it('has no Verified column by default, even when a date is stored', () => {
    initFreshLens(false);
    const html = renderScheduleTable({ schedule: [friday({ lastVerified: '2026-08-28' })] });
    assert.doesNotMatch(html, /Verified/);
  });

  it('adds a Verified column when the lens is on and some show is verified; unverified rows stay empty (#267)', () => {
    initFreshLens(true);
    const html = renderScheduleTable({ schedule: [friday({ lastVerified: '2026-08-28' }), friday({ day: 'Saturday' })] });
    assert.match(html, /<th>Verified<\/th>/);
    // Any state: this asserts the column, not the date's age. The fixed date
    // ages against the real clock, so pinning "fresh" broke once it passed the
    // window (#330). Freshness states are covered in freshness.test.mjs.
    assert.match(html, /venue-detail__verified venue-detail__verified--\w+/);
    assert.doesNotMatch(html, /Not verified/);
    // The unverified row's cell is empty, so the <480px stacked layout hides it.
    assert.match(html, /<td data-label="Verified"><\/td>/);
  });

  it('adds no column at all when nothing at the venue is verified (#267)', () => {
    initFreshLens(true);
    const html = renderScheduleTable({ schedule: [friday(), friday({ day: 'Saturday' })] });
    assert.doesNotMatch(html, /Verified/);
  });
});

describe('show lifespan on date-less surfaces (ADR-016, #380 §5)', () => {
  // These surfaces answer for today, so the fixtures are relative to the real
  // clock: a show ended yesterday (final show within the last week, so still
  // listed as Ended), a running one, one still to come, and one long gone.
  const iso = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const ended = friday({ day: 'Tuesday', host: KJ_A, activePeriod: { end: iso(-1) } });
  const running = friday({ day: 'Thursday' });
  const upcoming = friday({ day: 'Saturday', host: KJ_B, activePeriod: { start: iso(10) } });
  const longGone = friday({ day: 'Monday', host: KJ_B, activePeriod: { end: iso(-40) } });
  const ending = friday({ day: 'Wednesday', activePeriod: { end: iso(20) } });
  const venue = { schedule: [ended, running, upcoming] };

  it('the schedule table lists the running show, labels a recent ending, and does not announce what is to come', () => {
    const html = renderScheduleTable(venue);
    assert.match(html, /Thursday/);
    assert.match(html, /Tuesday[\s\S]*?<span class="schedule-state schedule-state--ended">Ended<\/span>/, 'a recent ending is listed as Ended');
    assert.doesNotMatch(html, /Saturday/, 'a show still to come is not announced');
  });

  it('a known ending still ahead reads "Ending on" its final show', () => {
    const html = renderScheduleTable({ schedule: [ending] });
    assert.match(html, /schedule-state--ending">Ending on [A-Z][a-z]{2} \d{1,2}/);
    assert.doesNotMatch(renderScheduleTable({ schedule: [running] }), /schedule-state/, 'a running show carries no label');
  });

  it('the table says there is nothing to list when nothing is running or recently ended', () => {
    assert.match(renderScheduleTable({ schedule: [longGone, upcoming] }), /No schedule information available/);
  });

  it('getVenueHosts keeps the hosts of listed shows and drops the rest', () => {
    assert.deepEqual(getVenueHosts(venue).map((h) => h.host), [KJ_A], 'a recently ended show is still listed');
    assert.deepEqual(getVenueHosts({ schedule: [longGone, running, upcoming] }), []);
    const later = new Date();
    later.setDate(later.getDate() + 11);
    assert.ok(getVenueHosts(venue, later).map((h) => h.host).includes(KJ_B), 'a show that has started is listed');
  });

  it('the "Also" list reads other shows as of the card\'s own date', () => {
    // Both card dates are Mondays, so neither lands on a night one of the
    // fixture's shows runs — that would drop it from "Also" for a different
    // reason (a show on the card's own night) and make the test weekday-bound.
    const monday = (from, step) => {
      const d = new Date();
      d.setDate(d.getDate() + from);
      while (d.getDay() !== 1) d.setDate(d.getDate() + step);
      return d;
    };
    const before = monday(-1, -1);   // inside the ended show's life
    const after = monday(10, 1);     // inside the upcoming show's life
    // A card before the switch mentions the show that was running then, not the one to come.
    assert.match(getScheduleContext(venue, running, before).moreText, /Tue/);
    assert.doesNotMatch(getScheduleContext(venue, running, before).moreText, /Sat/);
    // A card after it mentions the new show, not the ended one.
    assert.match(getScheduleContext(venue, running, after).moreText, /Sat/);
    assert.doesNotMatch(getScheduleContext(venue, running, after).moreText, /Tue/);
  });
});

describe('renderEventLink — a ticketed show reads as tickets (#390)', () => {
  const url = 'https://example.com/show';

  it('is an "Event page" link for an ordinary show, and nothing without a link', () => {
    const html = renderEventLink({ eventUrl: url });
    assert.match(html, /title="Event page"/);
    assert.match(html, /fa-arrow-up-right-from-square/);
    assert.equal(renderEventLink({}), '');
  });

  it('is a "Tickets" link with the ticket icon when the show is ticketed', () => {
    const html = renderEventLink({ eventUrl: url, ticketed: true });
    assert.ok(html.includes(`href="${url}"`));
    assert.match(html, /title="Tickets"/);
    assert.match(html, /fa-ticket/);
    assert.doesNotMatch(html, /fa-arrow-up-right-from-square/);
  });

  it('still marks a ticketed show that has no link', () => {
    const html = renderEventLink({ ticketed: true });
    assert.doesNotMatch(html, /<a /);
    assert.match(html, /title="Ticketed"/);
  });

  it('reaches the detail schedule table', () => {
    const html = renderScheduleTable({ schedule: [{ frequency: 'every', day: 'Friday', startTime: '21:00', endTime: '01:00', eventUrl: url, ticketed: true }] });
    assert.match(html, /title="Tickets"/);
  });
});

describe('the map card: Tonight line and the nightly fold (#403)', () => {
    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const FRIDAY = new Date(2026, 11, 4);   // Dec 4 2026, a Friday
    const nightly = (over = {}) => DAYS.map(day => ({ frequency: 'every', day, startTime: '21:00', endTime: '02:00', ...over }));

    it('leads with tonight\'s show, earliest first', () => {
        const venue = { schedule: [
            { frequency: 'every', day: 'Friday', startTime: '21:00', endTime: '01:00' },
            { frequency: 'once', date: '2026-12-04', startTime: '18:00', endTime: '20:00', eventName: 'Kids <Hour>' },
            { frequency: 'every', day: 'Saturday', startTime: '19:30', endTime: '23:00' },
        ] };
        const html = renderTonightLine(venue, FRIDAY);
        assert.equal((html.match(/map-venue-card__tonight"/g) || []).length, 2);
        assert.ok(html.indexOf('6:00 PM') < html.indexOf('9:00 PM'));
        assert.match(html, /Kids &lt;Hour&gt;, 6:00 PM/);
        assert.doesNotMatch(html, /7:30 PM/);
    });

    it('says nothing when no show runs tonight: no "Next", no highlight', () => {
        const venue = { schedule: [{ frequency: 'every', day: 'Saturday', startTime: '20:00', endTime: '23:00' }] };
        assert.equal(renderTonightLine(venue, FRIDAY), '');
    });

    it('says nothing on a night off, before a first night, or after an end', () => {
        const fri = (over) => ({ schedule: [{ frequency: 'every', day: 'Friday', startTime: '21:00', endTime: '01:00', ...over }] });
        assert.equal(renderTonightLine(fri({ exclusions: [{ date: '2026-12-04' }] }), FRIDAY), '');
        assert.equal(renderTonightLine(fri({ activePeriod: { start: '2026-12-11' } }), FRIDAY), '');
        assert.equal(renderTonightLine(fri({ activePeriod: { end: '2026-11-30' } }), FRIDAY), '');
    });

    it('folds seven identical nights into one line, only when asked', () => {
        const folded = renderScheduleCompact(nightly(), { collapseNightly: true });
        assert.equal((folded.match(/<div>/g) || []).length, 1);
        assert.match(folded, /Every night: 9:00 PM/);
        assert.equal((renderScheduleCompact(nightly()).match(/<div>/g) || []).length, 7);
    });

    it('keeps other shows beside the folded line', () => {
        const schedule = [...nightly(), { frequency: 'first', day: 'Sunday', startTime: '14:00', endTime: '16:00' }];
        const html = renderScheduleCompact(schedule, { collapseNightly: true });
        assert.equal((html.match(/<div>/g) || []).length, 2);
        assert.match(html, /First Sunday/);
    });

    it('does not fold when one night differs, or one is ending', () => {
        const odd = nightly(); odd[3] = { ...odd[3], startTime: '20:00' };
        assert.equal((renderScheduleCompact(odd, { collapseNightly: true }).match(/<div>/g) || []).length, 7);
        const ending = nightly(); ending[2] = { ...ending[2], activePeriod: { end: '2099-01-01' } };
        assert.equal((renderScheduleCompact(ending, { collapseNightly: true }).match(/<div>/g) || []).length, 7);
        const six = nightly().slice(1);
        assert.equal((renderScheduleCompact(six, { collapseNightly: true }).match(/<div>/g) || []).length, 6);
    });
});

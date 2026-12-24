// @ts-check
const { test, expect } = require('@playwright/test');
const { pinToNoon } = require('./helpers/clock');

/**
 * Day-card sections (ADR-017, #324, #335): every day card groups its shows as
 * specials (no heading) → New → Updated → Featured → Verified → the rest (no heading),
 * each show in exactly one section, empty sections not rendered.
 *
 * Which shows are new, featured or confirmed changes with the data, so the
 * fixture is shaped in flight, as in announced-badge.spec.js: the served
 * data.json is fetched, five of today's shows are stamped, and the page is
 * fulfilled with that. Every other show is first stripped of the signals
 * so the expected placement is exact.
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = ['special', 'new', 'updated', 'featured', 'verified', 'rest'];

function isoOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Strip the section signals everywhere, then stamp one show per section on today's card. */
function shape(data) {
  const today = new Date();
  const iso = isoOf(today);
  const weekday = WEEKDAYS[today.getDay()];
  const old = isoOf(new Date(today.getFullYear() - 1, today.getMonth(), 1));

  for (const v of data.listings) {
    // Shows whose final show has passed (#373, #378, #380) would add an Ended section;
    // ended-show.spec.js covers those, so this fixture drops them.
    v.schedule = (v.schedule || []).filter(e => !(e.activePeriod?.end && e.activePeriod.end <= iso));
    delete v.created;
    // A venue opened in the last 30 days would make all its shows New.
    if (v.activePeriod?.start) v.activePeriod.start = v.activePeriod.start < old ? v.activePeriod.start : old;
    for (const e of v.schedule || []) {
      delete e.created; delete e.lastVerified; delete e.featured; delete e.changed;
      // Same for a show whose first night is recent; push it back a year.
      if (e.activePeriod?.start && e.activePeriod.start > old) e.activePeriod.start = old;
    }
  }

  // Five different venues, each with a plain weekly show tonight.
  const picks = [];
  for (const v of data.listings) {
    if (v.active === false || picks.length === 5) continue;
    if (v.activePeriod && ((v.activePeriod.end && v.activePeriod.end < iso))) continue;
    const idx = (v.schedule || []).findIndex(e => e.frequency === 'every' && e.day === weekday
      && !(e.activePeriod?.end && e.activePeriod.end < iso)
      && !(e.exclusions || []).some(x => x.date === iso));
    if (idx !== -1) picks.push({ venue: v, entry: v.schedule[idx] });
  }
  if (picks.length < 5) return null;

  const [isNew, isFeatured, isVerified, special, isUpdated] = picks;
  isNew.entry.created = iso;
  isUpdated.entry.changed = iso;   // a correction made today (#335)
  isFeatured.entry.featured = true;
  isVerified.entry.lastVerified = iso;
  special.venue.schedule.push({ frequency: 'once', date: iso, startTime: '20:00', endTime: '23:00', eventName: 'Sections test special' });

  return {
    new: isNew.venue.id,
    updated: isUpdated.venue.id,
    featured: isFeatured.venue.id,
    verified: isVerified.venue.id,
    special: special.venue.id,
    verifiedName: isVerified.venue.name,
  };
}

async function load(page) {
  let picked = null;
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    picked = shape(data);
    await route.fulfill({ response, json: data });
  });
  await page.goto('/');
  await expect(page.locator('.day-card--today')).toBeVisible({ timeout: 15000 });
  return picked;
}

test.describe('Day-card sections (ADR-017, #324)', () => {
  // Today in Node and Today on the page must agree, even after midnight (#401).
  test.beforeEach(({ page }) => pinToNoon(page));


  test('today\'s card renders the sections in order, each show in the right one', async ({ page }) => {
    const picked = await load(page);
    test.skip(!picked, 'fewer than five venues have a weekly show today');
    const card = page.locator('.day-card--today');

    const keys = await card.locator('.day-card__section').evaluateAll(els => els.map(e => e.dataset.section));
    // The real data can add a Closed or Ended section on a given day (a night
    // off tonight did, on 2026-12-24, #491): those are not what this checks.
    expect(keys.filter(k => ORDER.includes(k))).toEqual(ORDER);   // all present, in order

    for (const key of ['special', 'new', 'updated', 'featured', 'verified']) {
      await expect(card.locator(`.day-card__section--${key} .venue-card[data-venue-id="${picked[key]}"]`).first()).toBeVisible();
    }

    // Headings: the three named sections only, in their own words.
    await expect(card.locator('.day-card__section-title')).toHaveText(['New', 'Updated', 'Featured', 'Verified']);
    await expect(card.locator('.day-card__section--special .day-card__section-title')).toHaveCount(0);
    await expect(card.locator('.day-card__section--rest .day-card__section-title')).toHaveCount(0);
  });

  test('a show sits in exactly one section', async ({ page }) => {
    const picked = await load(page);
    test.skip(!picked, 'fewer than five venues have a weekly show today');
    const card = page.locator('.day-card--today');
    // The New venue's only show tonight appears once, in New, and nowhere else.
    await expect(card.locator(`.venue-card[data-venue-id="${picked.new}"]`)).toHaveCount(1);
    await expect(card.locator(`.day-card__section--new .venue-card[data-venue-id="${picked.new}"]`)).toHaveCount(1);
  });

  test('a section with nothing in it is not rendered', async ({ page }) => {
    const picked = await load(page);
    test.skip(!picked, 'fewer than five venues have a weekly show today');
    // Search for the Verified venue only: New and Featured empty out and go.
    await page.locator('[data-search="query"]').fill(picked.verifiedName);
    const card = page.locator('.day-card--today');
    await expect(card.locator(`.day-card__section--verified .venue-card[data-venue-id="${picked.verified}"]`)).toHaveCount(1);
    await expect(card.locator('.day-card__section--new')).toHaveCount(0);
    await expect(card.locator('.day-card__section--featured')).toHaveCount(0);
  });

  test('the footer counts unique venues across all sections', async ({ page }) => {
    const picked = await load(page);
    test.skip(!picked, 'fewer than five venues have a weekly show today');
    const card = page.locator('.day-card--today');
    const stated = parseInt(await card.locator('.day-card__count').textContent() || '0', 10);
    // Closed and ended cards are listed but not counted (#373, #376).
    const ids = await card.locator('.day-card__section .venue-card:not(.venue-card--excluded):not(.venue-card--ended)')
      .evaluateAll(els => els.map(e => e.dataset.venueId));
    expect(stated).toBe(new Set(ids).size);
  });
});

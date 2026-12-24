// @ts-check
const { test, expect } = require('@playwright/test');
const { pinToNoon } = require('./helpers/clock');

/**
 * "Ending on" / "Ended" on the views with no card date (#380 §5). The detail
 * popup, the map's compact card and the KJ dossier answer for the current
 * date, so a show with a known ending is labelled rather than silently
 * dropped: "Ending on <final show>" while its final show is ahead (or
 * tonight), "Ended" for the calendar's listing window after it (14 days, or
 * the first missed night if later), then gone.
 *
 * One venue is added in flight, the only one on the map, with four shows on
 * four different weekdays and four different start times:
 *   - RUNNING  6:00 PM — no ending, no label
 *   - ENDING   7:00 PM — ended as of 10 days out, so its final show is 9 days out
 *   - ENDED    8:00 PM — ended as of 3 days ago, a show night
 *   - LONG     9:30 PM — ended 40 days ago, past the window, so not listed
 */

const VENUE_ID = 'zz-ending-labels-e2e';
const KJ_ID = 'kj-e2e-ending-labels';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function dayOffset(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

function localISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const weekday = (offset) => WEEKDAYS[dayOffset(offset).getDay()];
// The site adds the year when the date is not in the current one, so a run in
// the last days of December reads "Jan 2, 2027" (found on 2026-12-24, #491).
const FINAL = dayOffset(9).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric',
  ...(dayOffset(9).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
});

async function serveWithEndingVenue(page) {
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    // The only venue with a marker, so the test can click it without hunting.
    for (const v of data.listings) delete v.coordinates;
    data.kjs[KJ_ID] = { name: 'Ending Labels Test KJ' };
    const city = Object.values(data.cities)[0].name;
    const show = (offset, start, end, over = {}) =>
      ({ frequency: 'every', day: weekday(offset), startTime: start, endTime: end, ...over });
    data.listings.push({
      id: VENUE_ID,
      name: 'Ending Labels Test Bar',
      address: { street: '1 Test St', city, state: 'TX', zip: '78701' },
      coordinates: { lat: 30.2672, lng: -97.7431 },
      host: { kjId: KJ_ID },
      schedule: [
        show(1, '18:00', '20:00'),
        show(2, '19:00', '21:00', { activePeriod: { end: localISO(dayOffset(10)) } }),
        show(-3, '20:00', '22:00', { activePeriod: { end: localISO(dayOffset(-3)) } }),
        show(-4, '21:30', '23:30', { activePeriod: { end: localISO(dayOffset(-40)) } }),
      ],
    });
    await route.fulfill({ response, json: data });
  });
}

/** Checks a list of rows: one per listed show, each labelled as it should be. */
async function expectLabelled(rows) {
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: '6:00 PM' }).locator('.schedule-state')).toHaveCount(0);
  await expect(rows.filter({ hasText: '7:00 PM' }).locator('.schedule-state--ending')).toHaveText(`Ending on ${FINAL}`);
  await expect(rows.filter({ hasText: '8:00 PM' }).locator('.schedule-state--ended')).toHaveText('Ended');
  await expect(rows.filter({ hasText: '9:30 PM' })).toHaveCount(0);
}

test.describe('"Ending on" / "Ended" on date-less views (#380 §5)', () => {
  // Today in Node and Today on the page must agree, even after midnight (#401).
  test.beforeEach(({ page }) => pinToNoon(page));
  test.beforeEach(({ page }) => serveWithEndingVenue(page));

  test('the detail popup labels a known ending and a recent one', async ({ page }) => {
    await page.goto(`/#view=weekly&venue=${VENUE_ID}`);
    const table = page.locator('.venue-modal__content .venue-detail__schedule-table');
    await expect(table).toBeVisible({ timeout: 15000 });
    await expectLabelled(table.locator('tbody tr'));
  });

  test('the map compact card labels them too', async ({ page }) => {
    await page.goto('/?view=map');
    await expect(page.locator('.map-view')).toBeVisible({ timeout: 15000 });
    await page.locator('.leaflet-marker-icon').first().click();
    const schedule = page.locator('.map-venue-card--visible .map-venue-card__schedule');
    await expect(schedule).toBeVisible({ timeout: 5000 });
    await expectLabelled(schedule.locator(':scope > div'));
  });

  test('the KJ dossier keeps the host on an ending show, labelled', async ({ page }) => {
    await page.goto(`/?kj=${KJ_ID}`);
    const venue = page.locator('.kj-dossier__venue', { hasText: 'Ending Labels Test Bar' });
    await expect(venue).toBeVisible({ timeout: 15000 });
    await expectLabelled(venue.locator('.kj-dossier__show--recurring'));
  });
});

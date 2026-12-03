// @ts-check
const { test, expect } = require('@playwright/test');
const { pinToNoon } = require('./helpers/clock');

/**
 * "Upcoming closures" (#380 §6): a venue's closures less than 30 days ahead
 * (`UPCOMING_CLOSURE_DAYS`), on nights its show would actually run, listed in
 * the detail popup and on the map's compact card.
 *
 * One venue is added in flight, the only one on the map, with one weekly show
 * on the weekday a week from today and three closures on it:
 *   - a week out, "Holiday" — listed
 *   - five weeks out (35 days) — past the window, not listed
 *   - the day after the first, a night the show does not run — not listed
 */

const VENUE_ID = 'zz-upcoming-closures-e2e';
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

const label = (offset) => dayOffset(offset).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const EXPECTED = `Upcoming closures: ${label(7)} (Holiday)`;

async function serveWithClosures(page) {
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const v of data.listings) delete v.coordinates;
    const city = Object.values(data.cities)[0].name;
    data.listings.push({
      id: VENUE_ID,
      name: 'Upcoming Closures Test Bar',
      address: { street: '1 Test St', city, state: 'TX', zip: '78701' },
      coordinates: { lat: 30.2672, lng: -97.7431 },
      schedule: [{
        frequency: 'every', day: WEEKDAYS[dayOffset(7).getDay()], startTime: '20:00', endTime: '23:00',
        exclusions: [
          { date: localISO(dayOffset(7)), reason: 'Holiday' },
          { date: localISO(dayOffset(35)), reason: 'Too far' },
          { date: localISO(dayOffset(8)), reason: 'Not a show night' },
        ],
      }],
    });
    await route.fulfill({ response, json: data });
  });
}

test.describe('Upcoming closures (#380 §6)', () => {
  // Today in Node and Today on the page must agree, even after midnight (#401).
  test.beforeEach(({ page }) => pinToNoon(page));
  test.beforeEach(({ page }) => serveWithClosures(page));

  test('the detail popup lists only the closure within 30 days on a show night', async ({ page }) => {
    await page.goto(`/#view=weekly&venue=${VENUE_ID}`);
    const line = page.locator('.venue-modal__content .venue-detail__upcoming-closures');
    await expect(line).toBeVisible({ timeout: 15000 });
    await expect(line).toHaveText(EXPECTED);
  });

  test('the map compact card carries the same line', async ({ page }) => {
    await page.goto('/?view=map');
    await expect(page.locator('.map-view')).toBeVisible({ timeout: 15000 });
    await page.locator('.leaflet-marker-icon').first().click();
    const line = page.locator('.map-venue-card--visible .venue-detail__upcoming-closures');
    await expect(line).toBeVisible({ timeout: 5000 });
    await expect(line).toHaveText(EXPECTED);
  });
});

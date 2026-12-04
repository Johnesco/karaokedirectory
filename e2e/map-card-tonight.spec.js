// @ts-check
const { test, expect } = require('@playwright/test');
const { pinToNoon } = require('./helpers/clock');

/**
 * The map's floating card (#403, owner 2026-12-03): a show tonight leads the
 * card as "Tonight: <times>", and seven identical nightly lines fold into one
 * "Every night" line. A venue with nothing tonight gets its plain schedule:
 * no lead line and no "Next".
 *
 * One venue is added in flight per test, the only one on the map.
 */

const VENUE_ID = 'zz-map-card-tonight-e2e';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const today = new Date().getDay();

async function serveWith(page, schedule) {
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    // The only venue with a marker, so the test can click it without hunting.
    for (const v of data.listings) delete v.coordinates;
    const city = Object.values(data.cities)[0].name;
    data.listings.push({
      id: VENUE_ID,
      name: 'Map Card Tonight Test Bar',
      address: { street: '1 Test St', city, state: 'TX', zip: '78701' },
      coordinates: { lat: 30.2672, lng: -97.7431 },
      schedule,
    });
    await route.fulfill({ response, json: data });
  });
}

async function openCard(page) {
  await page.goto('/?view=map');
  await expect(page.locator('.map-view')).toBeVisible({ timeout: 15000 });
  await page.locator('.leaflet-marker-icon').first().click();
  const card = page.locator('.map-venue-card--visible');
  await expect(card.locator('.map-venue-card__schedule')).toBeVisible({ timeout: 5000 });
  return card;
}

test.describe('Map card: Tonight line and the nightly fold (#403)', () => {
  // Today in Node and Today on the page must agree, even after midnight (#401).
  test.beforeEach(({ page }) => pinToNoon(page));

  test('a nightly venue leads with Tonight and lists one "Every night" line', async ({ page }) => {
    await serveWith(page, WEEKDAYS.map(day => ({ frequency: 'every', day, startTime: '21:00', endTime: '02:00' })));
    const card = await openCard(page);
    await expect(card.locator('.map-venue-card__tonight')).toHaveText('Tonight: 9:00 PM - 2:00 AM');
    const rows = card.locator('.map-venue-card__schedule > div');
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveText('Every night: 9:00 PM - 2:00 AM');
  });

  test('a venue with nothing tonight shows its plain schedule, no lead line', async ({ page }) => {
    await serveWith(page, [
      { frequency: 'every', day: WEEKDAYS[(today + 2) % 7], startTime: '20:00', endTime: '23:00' },
      { frequency: 'every', day: WEEKDAYS[(today + 4) % 7], startTime: '21:00', endTime: '01:00' },
    ]);
    const card = await openCard(page);
    await expect(card.locator('.map-venue-card__schedule > div')).toHaveCount(2);
    await expect(card.locator('.map-venue-card__tonight')).toHaveCount(0);
    await expect(card).not.toContainText('Next:');
  });
});

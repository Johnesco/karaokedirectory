// @ts-check
const { test, expect } = require('@playwright/test');
const { pinToNoon } = require('./helpers/clock');

/**
 * Search is per show (#380 §7). A host matches only the shows that host runs,
 * so searching one KJ no longer lists another KJ's nights at the same venue
 * (Wicked Wings: Tuesday with one KJ, the weekend with another). A venue fact
 * (its name) still matches every show there.
 *
 * One venue is added in flight with two shows tonight, at different times:
 *   - 7:00 PM, its own host "Searchable Alpha"
 *   - 9:00 PM, no host of its own, so the venue's "Searchable Beta"
 */

const VENUE_ID = 'zz-show-search-e2e';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const todayName = WEEKDAYS[new Date().getDay()];

async function serveWithTwoHostVenue(page) {
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const city = Object.values(data.cities)[0].name;
    data.listings.push({
      id: VENUE_ID,
      name: 'Per Show Search Test Bar',
      address: { street: '1 Test St', city, state: 'TX', zip: '78701' },
      host: { name: 'KJ Searchable Beta' },
      schedule: [
        { frequency: 'every', day: todayName, startTime: '19:00', endTime: '21:00', host: { name: 'KJ Searchable Alpha' } },
        { frequency: 'every', day: todayName, startTime: '21:00', endTime: '23:00' },
      ],
    });
    await route.fulfill({ response, json: data });
  });
}

const tonight = `.weekly-view > .weekly-view__grid .day-card--today .venue-card[data-venue-id="${VENUE_ID}"]`;

test.describe('Search is per show (#380 §7)', () => {
  // Today in Node and Today on the page must agree, even after midnight (#401).
  test.beforeEach(({ page }) => pinToNoon(page));
  test.beforeEach(({ page }) => serveWithTwoHostVenue(page));

  test.describe('calendar', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await expect(page.locator(tonight)).toHaveCount(2, { timeout: 15000 });
    });

    test('a KJ search lists only that KJ\'s show, not the other night at the venue', async ({ page }) => {
      await page.locator('[data-search="query"]').fill('searchable alpha');
      await expect(page.locator(tonight)).toHaveCount(1);
      await expect(page.locator(tonight)).toContainText('7:00 PM');

      await page.locator('[data-search="query"]').fill('searchable beta');
      await expect(page.locator(tonight)).toHaveCount(1);
      await expect(page.locator(tonight)).toContainText('9:00 PM');
    });

    test('the venue name still matches every show there', async ({ page }) => {
      await page.locator('[data-search="query"]').fill('per show search test');
      await expect(page.locator(tonight)).toHaveCount(2);
    });
  });

  test('A–Z lists the venue for either KJ', async ({ page }) => {
    await page.goto('/?view=alphabetical');
    const card = page.locator(`.alphabetical-view .venue-card[data-venue-id="${VENUE_ID}"]`);
    await expect(card).toHaveCount(1, { timeout: 15000 });
    for (const q of ['searchable alpha', 'searchable beta']) {
      await page.locator('[data-search="query"]').fill(q);
      await expect(card).toHaveCount(1);
    }
    await page.locator('[data-search="query"]').fill('searchable gamma');
    await expect(card).toHaveCount(0);
  });
});

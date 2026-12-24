// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * Holiday notice (#491, owner 2026-12-24): a major holiday's day card says
 * hours and openings may not be as posted. The page clock is fixed to a week
 * that holds Christmas Eve and Christmas Day, and one nightly venue is added
 * in flight so every card that week has a show.
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 23, 12, 0, 0));   // Wed Dec 23 2026, noon
  await page.route('**/js/data.json', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const city = Object.values(data.cities)[0].name;
    data.listings.push({
      id: 'zz-holiday-notice-e2e',
      name: 'Holiday Notice Test Bar',
      address: { street: '1 Test St', city, state: 'TX', zip: '78701' },
      schedule: WEEKDAYS.map(day => ({ frequency: 'every', day, startTime: '21:00', endTime: '01:00' })),
    });
    await route.fulfill({ response, json: data });
  });
});

test('holiday cards carry the notice, ordinary days do not (#491)', async ({ page }) => {
  await page.goto('/');
  const week = page.locator('.weekly-view > .weekly-view__grid');
  await expect(week.locator('.day-card')).toHaveCount(7, { timeout: 15000 });

  const eve = week.locator('.day-card--thursday .day-card__holiday');
  await expect(eve).toHaveText('Christmas Eve: hours and openings may not be as posted. Contact the venue before you go.');
  await expect(week.locator('.day-card--friday .day-card__holiday')).toContainText('Christmas Day:');
  await expect(week.locator('.day-card__holiday')).toHaveCount(2);
  await expect(week.locator('.day-card--today .day-card__holiday')).toHaveCount(0);
});

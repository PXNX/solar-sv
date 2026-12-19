import { expect, test } from './fixtures';

/** What a page must never do on a phone: push the layout wider than the screen. */
async function overflow(page: import('@playwright/test').Page) {
	return page.evaluate(() => {
		const offenders = [...document.querySelectorAll('body *')]
			.filter((element) => {
				// Leaflet keeps spare tiles around the viewport on purpose.
				if (element.closest('.leaflet-container')) return false;
				const rect = element.getBoundingClientRect();
				return rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1);
			})
			.slice(0, 5)
			.map((element) => `${element.tagName}.${String(element.className).slice(0, 60)}`);
		return {
			page: document.documentElement.scrollWidth - window.innerWidth,
			offenders
		};
	});
}

test.describe('narrow phone (320 px)', () => {
	test.use({ viewport: { width: 320, height: 700 } });

	for (const path of ['/', '/settings', '/history', '/privacy', '/diagnostics']) {
		test(`${path} fits without horizontal scrolling`, async ({ page }) => {
			await page.goto(path);
			await expect(page.locator('h1').first()).toBeVisible();
			const result = await overflow(page);
			expect(result.page).toBeLessThanOrEqual(0);
			expect(result.offenders).toEqual([]);
		});
	}

	test('the settings header stays one line and hides the saved hint', async ({ page }) => {
		await page.goto('/settings');
		await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
		await expect(page.getByText('Saved automatically')).toBeHidden();
		const height = await page
			.locator('header > div')
			.evaluate((element) => element.getBoundingClientRect().height);
		expect(height).toBeLessThanOrEqual(60);
	});

	test('a long history entry wraps instead of overflowing', async ({ page }) => {
		await page.goto('/');
		await page.evaluate(() => {
			const now = Date.now();
			localStorage.setItem(
				'solar-history',
				JSON.stringify([
					{
						id: 'a',
						customer: {
							name: 'Anna Beispiel mit einem außergewöhnlich langen Kundennamen',
							address: 'Königstraße 123456, 70173 Stuttgart mit einer sehr langen Adresse',
							location: null
						},
						roofs: [],
						economics: {},
						createdAt: now,
						updatedAt: now
					}
				])
			);
		});
		await page.goto('/history');
		await expect(page.getByRole('listitem')).toBeVisible();
		expect((await overflow(page)).page).toBeLessThanOrEqual(0);
	});
});

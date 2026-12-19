import { CUSTOMER, expect, startWithCustomer, test } from './fixtures';

test.describe('customer onboarding', () => {
	test('first visit asks for the customer and flies to the geocoded address', async ({
		page,
		requests
	}) => {
		await startWithCustomer(page);

		expect(requests.nominatim).toContain(CUSTOMER.query);
		const sidebar = page.locator('aside');
		await expect(sidebar.getByLabel('Customer name')).toHaveValue(CUSTOMER.name);
		await expect(sidebar.getByPlaceholder('Street, number, town')).toHaveValue(CUSTOMER.address);
		await expect(page.locator('.customer-pin-content')).toBeVisible();
		await expect(page).toHaveTitle(`${CUSTOMER.name} · Solar Planner`);
	});

	test('customer details survive a reload and the dialog stays closed', async ({ page }) => {
		await startWithCustomer(page);
		await page.reload();

		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.locator('aside').getByLabel('Customer name')).toHaveValue(CUSTOMER.name);
		const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('solar-project')!));
		expect(stored.customer).toMatchObject({
			name: CUSTOMER.name,
			address: CUSTOMER.address,
			location: [CUSTOMER.lat, CUSTOMER.lon]
		});
	});

	test('unknown addresses show a hint instead of moving the map', async ({ page }) => {
		await page.goto('/');
		const dialog = page.getByRole('dialog', { name: 'New customer' });
		const address = dialog.getByPlaceholder('Street, number, town');
		await address.fill('Nowhere 999');
		await address.press('Enter');
		await expect(dialog.getByText('Address not found')).toBeVisible();
	});

	test('suggestions can be picked from the dropdown', async ({ page }) => {
		await page.goto('/');
		const dialog = page.getByRole('dialog', { name: 'New customer' });
		await dialog.getByPlaceholder('Street, number, town').fill('Schlossplatz');
		await dialog.getByRole('option', { name: /Schlossplatz 4, 70173 Stuttgart/ }).click();
		await expect(dialog.getByPlaceholder('Street, number, town')).toHaveValue(CUSTOMER.address);
	});

	test('skipping keeps the planner usable without a customer', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Skip' }).click();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Draw roof face' })).toBeEnabled();
		await expect(page.getByText('No roofs yet')).toBeVisible();
	});

	test('address lookups use the interface language', async ({ page }) => {
		const lookup = page.waitForRequest(/nominatim\.openstreetmap\.org\/search/);
		await page.goto('/');
		const address = page.getByRole('dialog').getByPlaceholder('Street, number, town');
		await address.fill(CUSTOMER.query);
		await address.press('Enter');
		expect(new URL((await lookup).url()).searchParams.get('accept-language')).toBe('en');
	});

	test('Escape closes the onboarding dialog', async ({ page }) => {
		await page.goto('/');
		const dialog = page.getByRole('dialog', { name: 'New customer' });
		await expect(dialog).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	});

	test('suggestions can be picked with the keyboard', async ({ page }) => {
		await page.goto('/');
		const dialog = page.getByRole('dialog', { name: 'New customer' });
		const address = dialog.getByPlaceholder('Street, number, town');
		await address.fill('Schlossplatz');
		const listbox = dialog.getByRole('listbox', { name: 'Address' });
		await expect(listbox).toBeVisible();
		await address.press('ArrowDown');
		await expect(listbox.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
		await address.press('Enter');
		await expect(address).toHaveValue(CUSTOMER.address);
		await expect(listbox).toBeHidden();
	});

	test('Escape closes the suggestion list', async ({ page }) => {
		await page.goto('/');
		const dialog = page.getByRole('dialog', { name: 'New customer' });
		const address = dialog.getByPlaceholder('Street, number, town');
		await address.fill('Schlossplatz');
		const listbox = dialog.getByRole('listbox', { name: 'Address' });
		await expect(listbox).toBeVisible();
		await address.press('Escape');
		await expect(listbox).toBeHidden();
	});

	test('the locate button brings the map back to the customer', async ({ page }) => {
		await startWithCustomer(page);
		const box = (await page.locator('.leaflet-container').boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2 + 120, {
			steps: 8
		});
		await page.mouse.up();
		await expect
			.poll(async () =>
				page.evaluate(
					() => (JSON.parse(localStorage.getItem('solar-view')!) as { center: number[] }).center[0]
				)
			)
			.not.toBeCloseTo(CUSTOMER.lat, 5);
		await page.getByRole('button', { name: 'Show on map' }).click();
		await expect
			.poll(async () =>
				page.evaluate(() => {
					const { center } = JSON.parse(localStorage.getItem('solar-view')!) as {
						center: number[];
					};
					return [center[0].toFixed(6), center[1].toFixed(6)];
				})
			)
			.toEqual([CUSTOMER.lat.toFixed(6), CUSTOMER.lon.toFixed(6)]);
	});
});

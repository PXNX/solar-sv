import { CUSTOMER, drawRoof, expect, startWithCustomer, test, waitForMapIdle } from './fixtures';
import { downloadBytes } from './utils';

test.describe('local diagnostics', () => {
	test('are off by default and record nothing', async ({ page }) => {
		await startWithCustomer(page);
		await drawRoof(page);
		await page.goto('/diagnostics');
		await expect(page.getByRole('heading', { name: 'Usage diagnostics are off' })).toBeVisible();
		expect(await page.evaluate(() => localStorage.getItem('solar-diagnostics-log'))).toBeNull();
	});

	test('record anonymous events once enabled', async ({ page, requests }) => {
		await startWithCustomer(page);
		await page.goto('/diagnostics');
		await page.getByRole('button', { name: 'Enable diagnostics' }).click();
		await expect(page.getByText('Recording locally')).toBeVisible();

		await page.goto('/');
		await waitForMapIdle(page);
		await drawRoof(page);
		await expect.poll(() => requests.yield.length).toBeGreaterThan(0);
		await page.goto('/diagnostics');

		const roofs = Number((await page.getByTestId('diagnostics-roofs').innerText()).split('\n')[0]);
		const modules = Number(
			(await page.getByTestId('diagnostics-modules').innerText()).split('\n')[0]
		);
		expect(roofs).toBe(1);
		expect(modules).toBeGreaterThan(0);
		await expect(page.getByTestId('diagnostics-pvgis')).toContainText('%');
		await expect(page.getByText('roof.added')).toBeVisible();

		const log = await page.evaluate(() => localStorage.getItem('solar-diagnostics-log') ?? '');
		for (const privateText of [CUSTOMER.name, 'Schlossplatz', String(CUSTOMER.lat)]) {
			expect(log).not.toContain(privateText);
		}
	});

	test('turning it off stops recording but keeps the log', async ({ page }) => {
		await startWithCustomer(page);
		await page.goto('/diagnostics');
		await page.getByRole('button', { name: 'Enable diagnostics' }).click();
		await page.getByRole('button', { name: 'Turn off' }).click();
		await expect(page.getByRole('heading', { name: 'Usage diagnostics are off' })).toBeVisible();

		const before = await page.evaluate(
			() => JSON.parse(localStorage.getItem('solar-diagnostics-log') ?? '[]').length
		);
		expect(before).toBeGreaterThan(0);

		await page.goto('/');
		await waitForMapIdle(page);
		await drawRoof(page);
		const after = await page.evaluate(
			() => JSON.parse(localStorage.getItem('solar-diagnostics-log') ?? '[]').length
		);
		expect(after).toBe(before);
		// The log itself survives a reload; only the switch is off.
		await page.reload();
		expect(await page.evaluate(() => localStorage.getItem('solar-diagnostics-log'))).not.toBeNull();
	});

	test('can be exported as JSON and cleared', async ({ page }) => {
		await startWithCustomer(page);
		await page.goto('/diagnostics');
		await page.getByRole('button', { name: 'Enable diagnostics' }).click();

		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Export JSON' }).click();
		const file = await download;
		expect(file.suggestedFilename()).toMatch(/^solar-diagnostics-\d{4}-\d{2}-\d{2}\.json$/);
		const exported = JSON.parse((await downloadBytes(file)).toString());
		expect(exported.app).toBe('solar-planner');
		expect(exported.events.length).toBeGreaterThan(0);

		await page.getByRole('button', { name: 'Clear log' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Clear log' }).click();
		// The native dialog's close event is queued as a task, so the clear lands a tick later.
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem('solar-diagnostics-log')))
			.toBeNull();
		const events = Number(
			(await page.getByTestId('diagnostics-events').innerText()).split('\n')[0]
		);
		expect(events).toBe(0);
	});
});

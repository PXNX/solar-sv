import { describe, expect, test } from 'bun:test';
import { DEFAULT_BRANDING, normalizeBranding } from '../../src/lib/branding';

describe('normalizeBranding', () => {
	test('garbage falls back to the defaults', () => {
		for (const value of [null, undefined, 'logo', 42, [1, 2]]) {
			expect(normalizeBranding(value)).toEqual(DEFAULT_BRANDING);
		}
	});

	test('keeps valid strings and drops wrong types', () => {
		const branding = normalizeBranding({
			companyName: 'Sonnenwerk',
			email: 5,
			phone: null,
			logo: 42
		});
		expect(branding.companyName).toBe('Sonnenwerk');
		expect(branding.email).toBe(DEFAULT_BRANDING.email);
		expect(branding.phone).toBe(DEFAULT_BRANDING.phone);
		expect(branding.logo).toBeNull();
	});

	test('keeps a logo data URL', () => {
		const logo = 'data:image/png;base64,AAAA';
		expect(normalizeBranding({ logo }).logo).toBe(logo);
	});
});

import { getLocale } from '#lib/paraglide/runtime';
import { m } from '#lib/paraglide/messages';

// Intl constructors are surprisingly expensive and the UI formats numbers on every render,
// so one formatter per locale and option set is kept around instead of building new ones.

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
	const key = locale + JSON.stringify(options);
	let formatter = numberFormats.get(key);
	if (!formatter) {
		formatter = new Intl.NumberFormat(locale, options);
		numberFormats.set(key, formatter);
	}
	return formatter;
}

export function formatEuro(value: number, compact = true): string {
	return numberFormat(getLocale(), {
		style: 'currency',
		currency: 'EUR',
		notation: compact ? 'compact' : 'standard',
		maximumFractionDigits: compact ? 1 : 0
	}).format(value);
}

export function formatNumber(value: number, fractionDigits = 0): string {
	return numberFormat(getLocale(), {
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits
	}).format(value);
}

export function formatDate(date: Date): string {
	const locale = getLocale();
	let formatter = dateFormats.get(locale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
		dateFormats.set(locale, formatter);
	}
	return formatter.format(date);
}

/** Localised 8-point compass label for an azimuth in degrees. */
export function compassLabel(azimuth: number): string {
	return m.compass_points().split(',')[Math.round(azimuth / 45) % 8];
}

/** "5 minutes ago", "yesterday", ... in the interface language. */
export function formatRelative(at: number, now = Date.now()): string {
	const seconds = Math.round((at - now) / 1000);
	const abs = Math.abs(seconds);
	const units: [Intl.RelativeTimeFormatUnit, number][] = [
		['year', 365 * 24 * 3600],
		['month', 30 * 24 * 3600],
		['day', 24 * 3600],
		['hour', 3600],
		['minute', 60]
	];
	const locale = getLocale();
	let formatter = relativeFormats.get(locale);
	if (!formatter) {
		formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
		relativeFormats.set(locale, formatter);
	}
	for (const [unit, size] of units) {
		if (abs >= size) return formatter.format(Math.round(seconds / size), unit);
	}
	return formatter.format(0, 'second');
}

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
	DIAGNOSTICS_LOG_KEY,
	MAX_EVENTS,
	byteLength,
	clearDiagnostics,
	dayKey,
	diagnosticsEnabled,
	exportDiagnostics,
	isErrorEvent,
	readEvents,
	sanitizeProps,
	setDiagnosticsEnabled,
	share,
	storageUsage,
	summarizeEvents,
	track,
	type DiagnosticEvent
} from '../../src/lib/telemetry';
import { BrokenStorage, MemoryStorage, restoreStorage, useStorage } from './helpers';

let store: MemoryStorage;

beforeEach(() => {
	store = new MemoryStorage();
	useStorage(store);
});

afterEach(restoreStorage);

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

describe('sanitizeProps', () => {
	test('keeps anonymous counters and drops private-sounding keys', () => {
		const clean = sanitizeProps({
			modules: 42,
			kind: 'pdf',
			ok: false,
			name: 'Erika Muster',
			address: 'Schlossplatz 4',
			email: 'a@b.c',
			phone: '123',
			query: 'search text',
			title: 'Roof 1',
			customer: 'x',
			lat: 48.7,
			lon: 9.1,
			location: [1, 2],
			url: 'https://example.com',
			text: 'hello'
		});
		expect(clean).toEqual({ modules: 42, kind: 'pdf', ok: false });
	});

	test('bounds strings and numbers, drops non-finite values', () => {
		expect(sanitizeProps({ source: 'x'.repeat(49), short: 'x'.repeat(48) })).toEqual({
			short: 'x'.repeat(48)
		});
		expect(sanitizeProps({ ms: 123.456, bad: NaN, inf: Infinity, nil: null })).toEqual({
			ms: 123.46
		});
		expect(sanitizeProps({})).toBeUndefined();
		expect(sanitizeProps()).toBeUndefined();
	});
});

describe('recording', () => {
	test('is off by default and records nothing', () => {
		expect(diagnosticsEnabled()).toBe(false);
		track('roof.added', { modules: 10 });
		expect(store.getItem(DIAGNOSTICS_LOG_KEY)).toBeNull();
	});

	test('records events once enabled and keeps them in order', () => {
		setDiagnosticsEnabled(true);
		expect(diagnosticsEnabled()).toBe(true);
		track('roof.added', { modules: 12 });
		track('export.done', { kind: 'png', ms: 900 });
		const events = readEvents();
		expect(events.map((event) => event.name)).toEqual([
			'diagnostics.enabled',
			'roof.added',
			'export.done'
		]);
		expect(events[1].props).toEqual({ modules: 12 });
	});

	test('never stores customer data, even when a caller passes it', () => {
		setDiagnosticsEnabled(true);
		track('address.resolved', {
			name: 'Erika Muster',
			address: 'Schlossplatz 4, 70173 Stuttgart',
			results: 1
		});
		const raw = store.getItem(DIAGNOSTICS_LOG_KEY)!;
		expect(raw).not.toContain('Erika');
		expect(raw).not.toContain('Schlossplatz');
		expect(JSON.parse(raw).at(-1).props).toEqual({ results: 1 });
	});

	test('keeps only the newest MAX_EVENTS entries', () => {
		setDiagnosticsEnabled(true);
		for (let i = 0; i < MAX_EVENTS + 10; i++) track('tick', { i });
		const events = readEvents();
		expect(events).toHaveLength(MAX_EVENTS);
		// The switch-on event plus the oldest ticks fall out of the ring.
		expect(events[0].props).toEqual({ i: 10 });
		expect(events.at(-1)?.props).toEqual({ i: MAX_EVENTS + 9 });
	});

	test('disabling records the last event and stops recording', () => {
		setDiagnosticsEnabled(true);
		setDiagnosticsEnabled(false);
		expect(diagnosticsEnabled()).toBe(false);
		const names = readEvents().map((event) => event.name);
		expect(names).toEqual(['diagnostics.enabled', 'diagnostics.disabled']);
		track('roof.added');
		expect(readEvents()).toHaveLength(2);
	});

	test('a corrupt log reads as empty instead of throwing', () => {
		store.setItem(DIAGNOSTICS_LOG_KEY, '{not json');
		expect(readEvents()).toEqual([]);
		store.setItem(DIAGNOSTICS_LOG_KEY, JSON.stringify([{ nope: true }, null, 3]));
		expect(readEvents()).toEqual([]);
	});

	test('a blocked storage never breaks the app', () => {
		useStorage(new BrokenStorage());
		expect(diagnosticsEnabled()).toBe(false);
		expect(() => track('roof.added')).not.toThrow();
		expect(() => setDiagnosticsEnabled(true)).not.toThrow();
		expect(readEvents()).toEqual([]);
		expect(storageUsage()).toEqual([]);
		expect(() => clearDiagnostics()).not.toThrow();
	});

	test('clear removes the log but keeps the switch', () => {
		setDiagnosticsEnabled(true);
		track('roof.added');
		clearDiagnostics();
		expect(readEvents()).toEqual([]);
		expect(diagnosticsEnabled()).toBe(true);
	});

	test('export is a JSON document with the events', () => {
		setDiagnosticsEnabled(true);
		track('roof.added', { modules: 3 });
		const exported = JSON.parse(exportDiagnostics(at(19)));
		expect(exported.app).toBe('solar-planner');
		expect(exported.exportedAt).toBe(new Date(at(19)).toISOString());
		expect(exported.events).toHaveLength(2);
	});
});

describe('storage usage', () => {
	test('lists every key with its size, largest first', () => {
		store.setItem('small', 'a');
		store.setItem('big', 'x'.repeat(100));
		const usage = storageUsage(store);
		expect(usage.map((entry) => entry.key)).toEqual(['big', 'small']);
		expect(usage[0].bytes).toBe(byteLength('big') + 100);
		expect(byteLength('ä')).toBe(2);
	});

	test('is empty without a storage', () => {
		expect(storageUsage(null)).toEqual([]);
	});
});

describe('summarizeEvents', () => {
	const events: DiagnosticEvent[] = [
		{ name: 'page.view', at: at(12), props: { route: '/' } },
		{ name: 'roof.added', at: at(12), props: { modules: 20 } },
		{ name: 'yield.pvgis', at: at(15) },
		{ name: 'roof.added', at: at(18), props: { modules: 30 } },
		{ name: 'yield.estimate', at: at(19) },
		{ name: 'export.done', at: at(19), props: { kind: 'pdf', ms: 1500 } },
		{ name: 'export.failed', at: at(19), props: { kind: 'png' } }
	];

	test('counts events, active days, roofs, modules, exports and errors', () => {
		const summary = summarizeEvents(events, at(19));
		expect(summary.total).toBe(7);
		expect(summary.activeDays).toBe(4);
		expect(summary.counts['roof.added']).toBe(2);
		expect(summary.roofs).toBe(2);
		expect(summary.modules).toBe(50);
		expect(summary.exports).toBe(1);
		expect(summary.yieldPvgis).toBe(1);
		expect(summary.yieldEstimate).toBe(1);
		expect(summary.errors).toBe(1);
		expect(summary.firstAt).toBe(at(12));
		expect(summary.lastAt).toBe(at(19));
	});

	test('the day window has one entry per day, zeros included', () => {
		const summary = summarizeEvents(events, at(19), 5);
		expect(summary.byDay.map((day) => day.day)).toEqual([
			dayKey(at(15)),
			dayKey(at(16)),
			dayKey(at(17)),
			dayKey(at(18)),
			dayKey(at(19))
		]);
		expect(summary.byDay.map((day) => day.count)).toEqual([1, 0, 0, 1, 3]);
	});

	test('knows error events by name or by ok:false', () => {
		expect(isErrorEvent({ name: 'export.failed', at: 1 })).toBe(true);
		expect(isErrorEvent({ name: 'yield.error', at: 1 })).toBe(true);
		expect(isErrorEvent({ name: 'yield.pvgis', at: 1, props: { ok: false } })).toBe(true);
		expect(isErrorEvent({ name: 'yield.pvgis', at: 1, props: { ok: true } })).toBe(false);
	});

	test('empty log summarizes to nothing', () => {
		const summary = summarizeEvents([], at(19));
		expect(summary.total).toBe(0);
		expect(summary.activeDays).toBe(0);
		expect(summary.firstAt).toBeNull();
		expect(summary.byDay).toHaveLength(14);
	});

	test('share is safe for empty totals', () => {
		expect(share(2, 4)).toBe(0.5);
		expect(share(0, 0)).toBe(0);
	});
});

describe('dayKey', () => {
	test('pads month and day in local time', () => {
		expect(dayKey(new Date(2026, 0, 5, 8).getTime())).toBe('2026-01-05');
	});
});

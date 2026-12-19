import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fetchYield, parseYieldCache } from '../../src/lib/solar/yield';
import { MemoryStorage, restoreStorage, useStorage } from './helpers';

const CACHE_KEY = 'solar-yield-cache';
const originalFetch = globalThis.fetch;
let store: MemoryStorage;
let calls: string[];

const respond = (yearly: number) =>
	(async (input: RequestInfo | URL) => {
		calls.push(String(input));
		return new Response(JSON.stringify({ yearly }), { status: 200 });
	}) as typeof fetch;

beforeEach(() => {
	store = new MemoryStorage();
	useStorage(store);
	calls = [];
	globalThis.fetch = respond(1100);
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	restoreStorage();
});

describe('parseYieldCache', () => {
	test('ignores corrupt or foreign entries', () => {
		expect(parseYieldCache(null)).toEqual({});
		expect(parseYieldCache('{oops')).toEqual({});
		expect(parseYieldCache('null')).toEqual({});
		expect(parseYieldCache('[1,2]')).toEqual({});
		expect(parseYieldCache(JSON.stringify({ good: 1000, zero: 0, text: 'x', bad: null }))).toEqual({
			good: 1000
		});
	});
});

describe('fetchYield', () => {
	test('fetches through the proxy and caches the result', async () => {
		expect(await fetchYield('1.234,5.678,35,180')).toBe(1100);
		expect(calls).toEqual(['/api/yield?lat=1.234&lon=5.678&tilt=35&azimuth=180']);
		expect(JSON.parse(store.getItem(CACHE_KEY)!)).toEqual({ '1.234,5.678,35,180': 1100 });

		// A cached key never hits the network again.
		expect(await fetchYield('1.234,5.678,35,180')).toBe(1100);
		expect(calls).toHaveLength(1);
	});

	test('a failed request is not cached', async () => {
		globalThis.fetch = (async () => new Response('', { status: 502 })) as unknown as typeof fetch;
		expect(await fetchYield('2.0,5.678,35,180')).toBeNull();
		globalThis.fetch = respond(900);
		expect(await fetchYield('2.0,5.678,35,180')).toBe(900);
	});

	test('network errors resolve to null instead of throwing', async () => {
		globalThis.fetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
		expect(await fetchYield('3.0,5.678,35,180')).toBeNull();
	});

	test('a non-numeric upstream payload is treated as a failure', async () => {
		globalThis.fetch = (async () =>
			new Response(JSON.stringify({ yearly: 'much' }), { status: 200 })) as unknown as typeof fetch;
		expect(await fetchYield('4.0,5.678,35,180')).toBeNull();
	});

	test('parallel requests for the same key share one fetch', async () => {
		let resolve!: (response: Response) => void;
		globalThis.fetch = (() =>
			new Promise<Response>((done) => (resolve = done))) as unknown as typeof fetch;
		const first = fetchYield('5.0,5.678,35,180');
		const second = fetchYield('5.0,5.678,35,180');
		expect(first).toBe(second);
		resolve(new Response(JSON.stringify({ yearly: 800 }), { status: 200 }));
		expect(await first).toBe(800);
	});
});

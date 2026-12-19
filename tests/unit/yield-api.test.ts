import { describe, expect, test } from 'bun:test';
import { GET } from '../../src/routes/api/yield/+server';

const BASE = 'http://localhost/api/yield';

interface Captured {
	url?: string;
	init?: RequestInit;
	headers: Record<string, string>;
}

const PVGIS_BODY = {
	outputs: {
		totals: { fixed: { E_y: 1050 } },
		monthly: { fixed: Array.from({ length: 12 }, (_, i) => ({ E_m: 80 + i })) }
	}
};

const okFetch = (captured: Captured) =>
	(async (input: RequestInfo | URL, init?: RequestInit) => {
		captured.url = String(input);
		captured.init = init;
		return new Response(JSON.stringify(PVGIS_BODY), { status: 200 });
	}) as typeof fetch;

async function run(query: string, fetchImpl?: typeof fetch) {
	const captured: Captured = { headers: {} };
	const event = {
		url: new URL(BASE + query),
		fetch: fetchImpl ?? okFetch(captured),
		setHeaders: (headers: Record<string, string>) => Object.assign(captured.headers, headers)
	};
	const response = await GET(event as unknown as Parameters<typeof GET>[0]);
	return { response, captured };
}

/** Runs the handler and returns the SvelteKit error it throws, if any. */
async function failure(query: string, fetchImpl?: typeof fetch) {
	try {
		await run(query, fetchImpl);
		return null;
	} catch (error) {
		return error as { status?: number; body?: { message?: string } };
	}
}

describe('yield API', () => {
	test('rejects out-of-range and missing parameters', async () => {
		expect((await failure('?lat=200&lon=9&tilt=35&azimuth=180'))?.body?.message).toBe(
			'Invalid lat'
		);
		expect((await failure('?lat=48.7&lon=9&azimuth=180'))?.status).toBe(400);
		expect((await failure('?lat=48.7&lon=200&tilt=35&azimuth=180'))?.status).toBe(400);
		expect((await failure('?lat=48.7&lon=9&tilt=95&azimuth=180'))?.status).toBe(400);
		expect((await failure('?lat=48.7&lon=9&tilt=35&azimuth=400'))?.status).toBe(400);
	});

	test('sends rounded coordinates and fixed PVGIS parameters upstream', async () => {
		const { captured } = await run('?lat=48.77581&lon=9.18294&tilt=35&azimuth=180');
		const url = new URL(captured.url!);
		expect(url.origin + url.pathname).toBe('https://re.jrc.ec.europa.eu/api/v5_3/PVcalc');
		expect(url.searchParams.get('lat')).toBe('48.7758');
		expect(url.searchParams.get('lon')).toBe('9.1829');
		expect(url.searchParams.get('peakpower')).toBe('1');
		expect(url.searchParams.get('loss')).toBe('14');
		expect(url.searchParams.get('angle')).toBe('35');
		expect(url.searchParams.get('outputformat')).toBe('json');
		// An abort signal bounds a hung upstream.
		expect(captured.init?.signal).toBeInstanceOf(AbortSignal);
	});

	test('maps compass azimuth to PVGIS aspect (0 = south, negative = east)', async () => {
		const aspect = async (azimuth: number) =>
			new URL(
				(await run(`?lat=48&lon=9&tilt=35&azimuth=${azimuth}`)).captured.url!
			).searchParams.get('aspect');
		expect(await aspect(180)).toBe('0');
		expect(await aspect(90)).toBe('-90');
		expect(await aspect(270)).toBe('90');
		expect(await aspect(135)).toBe('-45');
	});

	test('returns the yearly and monthly yield with a CDN cache header', async () => {
		const { response, captured } = await run('?lat=48&lon=9&tilt=35&azimuth=180');
		const body = await response.json();
		expect(body.yearly).toBe(1050);
		expect(body.monthly).toHaveLength(12);
		expect(body.monthly[0]).toBe(80);
		expect(body.source).toBe('PVGIS');
		expect(captured.headers['cache-control']).toContain('s-maxage');
	});

	test('a failing upstream becomes a 502', async () => {
		const badStatus = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
		expect((await failure('?lat=48&lon=9&tilt=35&azimuth=180', badStatus))?.status).toBe(502);

		const networkError = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
		expect((await failure('?lat=48&lon=9&tilt=35&azimuth=180', networkError))?.status).toBe(502);
	});

	test('malformed upstream payloads become a 502', async () => {
		const html = (async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch;
		expect((await failure('?lat=48&lon=9&tilt=35&azimuth=180', html))?.status).toBe(502);

		const noYearly = (async () =>
			new Response(JSON.stringify({ outputs: { totals: { fixed: {} } } }), {
				status: 200
			})) as unknown as typeof fetch;
		expect((await failure('?lat=48&lon=9&tilt=35&azimuth=180', noYearly))?.status).toBe(502);
	});
});

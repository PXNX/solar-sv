/**
 * Local-only usage diagnostics for the operator ("admin telemetry").
 *
 * Nothing here ever leaves the device: events live in localStorage, collection is
 * off by default, and the operator can inspect, export or clear them on /diagnostics.
 * Customer data is never recorded - only anonymous counters and outcomes. Property
 * keys that could carry personal data are dropped even if a caller passes them.
 */

export const DIAGNOSTICS_ENABLED_KEY = 'solar-diagnostics';
export const DIAGNOSTICS_LOG_KEY = 'solar-diagnostics-log';
/** Ring buffer size: enough for months of normal use, small enough to stay cheap. */
export const MAX_EVENTS = 500;
const MAX_PROP_STRING = 48;

export type DiagnosticProp = string | number | boolean;

export interface DiagnosticEvent {
	/** Dotted event name, e.g. "roof.added". */
	name: string;
	/** Epoch milliseconds. */
	at: number;
	props?: Record<string, DiagnosticProp>;
}

/** Keys that could identify a person or a place are never recorded. */
const PRIVATE_KEY = /name|address|email|phone|query|title|customer|lat|lon|location|url|text/i;

/**
 * Keeps only anonymous, bounded properties: finite numbers (2 decimals), booleans and
 * short strings. Unknown types and private-sounding keys are dropped.
 */
export function sanitizeProps(
	props?: Record<string, unknown>
): Record<string, DiagnosticProp> | undefined {
	if (!props) return undefined;
	const clean: Record<string, DiagnosticProp> = {};
	for (const [key, value] of Object.entries(props)) {
		if (PRIVATE_KEY.test(key)) continue;
		if (typeof value === 'number' && Number.isFinite(value)) {
			clean[key] = Math.round(value * 100) / 100;
		} else if (typeof value === 'boolean') {
			clean[key] = value;
		} else if (typeof value === 'string' && value.length <= MAX_PROP_STRING) {
			clean[key] = value;
		}
	}
	return Object.keys(clean).length > 0 ? clean : undefined;
}

/** localStorage when it exists and is usable (not in SSR, not in private-mode errors). */
function storage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

// Some browsers throw on every storage call (blocked cookies, private mode), so never trust it.
function readItem(key: string): string | null {
	try {
		return storage()?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

function writeItem(key: string, value: string): void {
	try {
		storage()?.setItem(key, value);
	} catch {
		// Quota or private mode: diagnostics are best-effort and never break the app.
	}
}

function removeItem(key: string): void {
	try {
		storage()?.removeItem(key);
	} catch {
		// See writeItem.
	}
}

export function diagnosticsEnabled(): boolean {
	return readItem(DIAGNOSTICS_ENABLED_KEY) === '1';
}

/** Opt in or out. Switching on records one event, switching off records the last one. */
export function setDiagnosticsEnabled(enabled: boolean): void {
	if (!storage()) return;
	if (enabled) {
		writeItem(DIAGNOSTICS_ENABLED_KEY, '1');
		track('diagnostics.enabled');
	} else {
		track('diagnostics.disabled');
		removeItem(DIAGNOSTICS_ENABLED_KEY);
	}
}

/** Records one event. A no-op while diagnostics are disabled, so callers can stay inline. */
export function track(name: string, props?: Record<string, unknown>): void {
	if (!diagnosticsEnabled()) return;
	const events = readEvents();
	events.push({ name, at: Date.now(), props: sanitizeProps(props) });
	writeItem(DIAGNOSTICS_LOG_KEY, JSON.stringify(events.slice(-MAX_EVENTS)));
}

/** All recorded events, oldest first. Corrupt entries are skipped, never thrown. */
export function readEvents(): DiagnosticEvent[] {
	const raw = readItem(DIAGNOSTICS_LOG_KEY);
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter(
				(event): event is DiagnosticEvent =>
					typeof event === 'object' &&
					event !== null &&
					typeof (event as DiagnosticEvent).name === 'string' &&
					typeof (event as DiagnosticEvent).at === 'number' &&
					Number.isFinite((event as DiagnosticEvent).at)
			)
			.sort((a, b) => a.at - b.at);
	} catch {
		return [];
	}
}

export function clearDiagnostics(): void {
	removeItem(DIAGNOSTICS_LOG_KEY);
}

/** Pretty JSON snapshot for the operator to keep or hand to support. */
export function exportDiagnostics(now = Date.now()): string {
	return JSON.stringify(
		{ app: 'solar-planner', exportedAt: new Date(now).toISOString(), events: readEvents() },
		null,
		2
	);
}

export interface StorageEntry {
	key: string;
	bytes: number;
}

const encoder = new TextEncoder();

export function byteLength(value: string): number {
	return encoder.encode(value).length;
}

/** Size of every localStorage entry, largest first. Values are measured, never shown. */
export function storageUsage(store: Storage | null = storage()): StorageEntry[] {
	if (!store) return [];
	const entries: StorageEntry[] = [];
	try {
		for (let i = 0; i < store.length; i++) {
			const key = store.key(i);
			if (key === null) continue;
			entries.push({ key, bytes: byteLength(key) + byteLength(store.getItem(key) ?? '') });
		}
	} catch {
		// A blocked storage counts as empty; sizes are a convenience, not a feature.
		return entries;
	}
	return entries.sort((a, b) => b.bytes - a.bytes);
}

export interface DayCount {
	/** Local calendar day, YYYY-MM-DD. */
	day: string;
	count: number;
}

export interface DiagnosticsSummary {
	total: number;
	/** Distinct days with at least one event, over all events (not just the window). */
	activeDays: number;
	firstAt: number | null;
	lastAt: number | null;
	counts: Record<string, number>;
	lastSeen: Record<string, number>;
	/** One entry per day, oldest first, including days without events. */
	byDay: DayCount[];
	errors: number;
	roofs: number;
	modules: number;
	exports: number;
	yieldPvgis: number;
	yieldEstimate: number;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Local calendar day of a timestamp. */
export function dayKey(at: number): string {
	const date = new Date(at);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isErrorEvent(event: DiagnosticEvent): boolean {
	return event.props?.ok === false || /\.(failed|error)$/.test(event.name);
}

/** Aggregates the event log for the diagnostics screen. Pure, so it is easy to test. */
export function summarizeEvents(
	events: DiagnosticEvent[],
	now = Date.now(),
	days = 14
): DiagnosticsSummary {
	const counts: Record<string, number> = {};
	const lastSeen: Record<string, number> = {};
	const perDay = new Map<string, number>();
	let errors = 0;
	let roofs = 0;
	let modules = 0;
	let exports = 0;
	let yieldPvgis = 0;
	let yieldEstimate = 0;

	for (const event of events) {
		counts[event.name] = (counts[event.name] ?? 0) + 1;
		lastSeen[event.name] = Math.max(lastSeen[event.name] ?? 0, event.at);
		const day = dayKey(event.at);
		perDay.set(day, (perDay.get(day) ?? 0) + 1);
		if (isErrorEvent(event)) errors++;
		if (event.name === 'roof.added') {
			roofs++;
			if (typeof event.props?.modules === 'number') modules += event.props.modules;
		}
		if (event.name === 'export.done') exports++;
		if (event.name === 'yield.pvgis') yieldPvgis++;
		if (event.name === 'yield.estimate') yieldEstimate++;
	}

	const byDay: DayCount[] = [];
	for (let offset = days - 1; offset >= 0; offset--) {
		const date = new Date(now);
		date.setDate(date.getDate() - offset);
		const day = dayKey(date.getTime());
		byDay.push({ day, count: perDay.get(day) ?? 0 });
	}

	const times = events.map((event) => event.at).sort((a, b) => a - b);
	return {
		total: events.length,
		activeDays: perDay.size,
		firstAt: times[0] ?? null,
		lastAt: times.at(-1) ?? null,
		counts,
		lastSeen,
		byDay,
		errors,
		roofs,
		modules,
		exports,
		yieldPvgis,
		yieldEstimate
	};
}

/** Share of a part in the whole, 0 when there is nothing yet. */
export function share(part: number, total: number): number {
	return total > 0 ? part / total : 0;
}

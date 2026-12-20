import { normalizeSettings, type PanelSettings, type Roof } from '#lib/solar/layout';
import { DEFAULT_CUSTOMER, type Customer } from '#lib/branding';
import { DEFAULT_ECONOMICS, type Economics } from '#lib/solar/economics';
import { createPersistentState } from '#lib/utils/storeutils';

/** Everything that belongs to one customer: who, where, and the drawn roofs. */
export interface Project {
	id: string;
	customer: Customer;
	roofs: Roof[];
	economics: Economics;
	/** Module settings at the time the project was archived, restored when reopening it. */
	settings?: PanelSettings;
	createdAt: number;
	updatedAt: number;
}

const PROJECT_KEY = 'solar-project';
const HISTORY_KEY = 'solar-history';

/** Prices carry over from the previous customer; the household itself starts fresh. */
export function newProject(previous?: Economics): Project {
	const now = Date.now();
	const economics: Economics = previous
		? {
				...previous,
				consumption: DEFAULT_ECONOMICS.consumption,
				battery: { ...previous.battery, enabled: false }
			}
		: structuredClone(DEFAULT_ECONOMICS);
	return {
		id: crypto.randomUUID(),
		customer: { ...DEFAULT_CUSTOMER },
		roofs: [],
		economics,
		createdAt: now,
		updatedAt: now
	};
}

/** A project as it comes back from storage: nested objects may miss fields from older versions. */
export type StoredProject = Partial<Omit<Project, 'customer' | 'economics'>> & {
	customer?: Partial<Customer>;
	economics?: Partial<Omit<Economics, 'battery'>> & { battery?: Partial<Economics['battery']> };
};

/** A stored roof is only usable if its outline and pitch survived intact. */
function isRoof(value: unknown): value is Roof {
	const roof = value as Roof | null;
	return (
		!!roof &&
		typeof roof === 'object' &&
		typeof roof.id === 'string' &&
		typeof roof.pitch === 'number' &&
		Number.isFinite(roof.pitch) &&
		Array.isArray(roof.outline) &&
		roof.outline.length >= 3 &&
		roof.outline.every(
			(point) =>
				Array.isArray(point) &&
				point.length === 2 &&
				point.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
		)
	);
}

const objectOrEmpty = (value: unknown): Record<string, unknown> =>
	value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

/**
 * Fills in fields added after a project was saved and drops values of the wrong shape, so a
 * corrupt or foreign localStorage entry can never crash the planner.
 */
export function normalizeProject(stored: unknown): Project {
	const base = newProject();
	const value = stored as StoredProject;
	if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return base;
	const customer = objectOrEmpty(value.customer) as Partial<Customer>;
	const economics = objectOrEmpty(value.economics) as Partial<Economics>;
	const battery = objectOrEmpty(economics.battery) as Partial<Economics['battery']>;
	const text = (field: unknown, fallback: string) => (typeof field === 'string' ? field : fallback);
	const time = (field: unknown, fallback: number) =>
		typeof field === 'number' && Number.isFinite(field) ? field : fallback;
	const location =
		Array.isArray(customer.location) &&
		customer.location.length === 2 &&
		customer.location.every((n): n is number => typeof n === 'number' && Number.isFinite(n))
			? ([customer.location[0], customer.location[1]] as [number, number])
			: null;
	return {
		...base,
		...value,
		id: typeof value.id === 'string' && value.id ? value.id : base.id,
		roofs: Array.isArray(value.roofs) ? value.roofs.filter(isRoof) : [],
		customer: {
			name: text(customer.name, base.customer.name),
			address: text(customer.address, base.customer.address),
			location
		},
		economics: {
			...base.economics,
			...economics,
			battery: { ...base.economics.battery, ...battery }
		},
		settings:
			value.settings && typeof value.settings === 'object'
				? normalizeSettings(value.settings)
				: undefined,
		createdAt: time(value.createdAt, base.createdAt),
		updatedAt: time(value.updatedAt, base.updatedAt)
	};
}

export function isEmptyProject(project: Project): boolean {
	return (
		project.roofs.length === 0 && !project.customer.name.trim() && !project.customer.address.trim()
	);
}

export function persistedProject() {
	return createPersistentState<Project>(PROJECT_KEY, newProject(), JSON.stringify, (v) =>
		normalizeProject(JSON.parse(v))
	);
}

export function persistedHistory() {
	return createPersistentState<Project[]>(HISTORY_KEY, [], JSON.stringify, (v) => {
		const parsed: unknown = JSON.parse(v);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
			.map((entry) => normalizeProject(entry));
	});
}

/**
 * Moves `current` into the history (unless it is empty) and returns the updated history,
 * newest first.
 */
export function archive(history: Project[], current: Project, settings: PanelSettings): Project[] {
	if (isEmptyProject(current)) return history;
	const archived: Project = { ...current, settings, updatedAt: Date.now() };
	return [archived, ...history.filter((p) => p.id !== current.id)];
}

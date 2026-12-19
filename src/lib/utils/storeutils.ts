export function createPersistentState<T>(
	key: string,
	defaultValue: T,
	serialize: (value: T) => string = JSON.stringify,
	deserialize: (value: string) => T = JSON.parse
): [T, (value: T) => void] {
	let stored: T;
	try {
		const item = localStorage.getItem(key);
		stored = item ? deserialize(item) : defaultValue;
	} catch {
		stored = defaultValue;
	}

	const save = (value: T): void => {
		try {
			localStorage.setItem(key, serialize(value));
		} catch (error) {
			console.warn(`Could not save ${key} to localStorage:`, error);
		}
	};

	return [stored, save];
}

/** Null-safe plain object from JSON.parse output; arrays and primitives become {}. */
export function asObject(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

/** A stored number, or the fallback for anything that is not finite. */
export function asFiniteNumber(value: unknown, fallback = 0): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

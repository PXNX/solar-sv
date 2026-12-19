/** Shared test doubles for the browser storage APIs. */

export class MemoryStorage implements Storage {
	private map = new Map<string, string>();

	get length() {
		return this.map.size;
	}
	clear() {
		this.map.clear();
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	key(index: number) {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
	setItem(key: string, value: string) {
		this.map.set(key, String(value));
	}
}

/** Storage that fails on every operation, like a locked-down browser. */
export class BrokenStorage implements Storage {
	get length(): number {
		throw new Error('SecurityError');
	}
	clear() {
		throw new Error('SecurityError');
	}
	getItem(): string | null {
		throw new Error('SecurityError');
	}
	key(): string | null {
		throw new Error('SecurityError');
	}
	removeItem() {
		throw new Error('SecurityError');
	}
	setItem() {
		throw new Error('QuotaExceededError');
	}
}

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

export function useStorage(storage: Storage): void {
	Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}

export function restoreStorage(): void {
	if (original) Object.defineProperty(globalThis, 'localStorage', original);
	else Reflect.deleteProperty(globalThis, 'localStorage');
}

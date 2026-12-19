import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { asFiniteNumber, asObject, createPersistentState } from '../../src/lib/utils/storeutils';
import { MemoryStorage, restoreStorage, useStorage } from './helpers';

/** Storage that behaves like a full disk. */
class FullStorage extends MemoryStorage {
	override setItem(): void {
		throw new Error('QuotaExceededError');
	}
}

beforeEach(() => useStorage(new MemoryStorage()));

afterEach(restoreStorage);

describe('createPersistentState', () => {
	test('returns the default when nothing is stored', () => {
		const [value] = createPersistentState('key', { a: 1 });
		expect(value).toEqual({ a: 1 });
	});

	test('round-trips through localStorage', () => {
		const [, save] = createPersistentState('key', { a: 1 });
		save({ a: 2 });
		expect(JSON.parse(localStorage.getItem('key')!)).toEqual({ a: 2 });
		expect(createPersistentState('key', { a: 0 })[0]).toEqual({ a: 2 });
	});

	test('supports custom serializers', () => {
		const [value, save] = createPersistentState<number>(
			'key',
			0,
			(v) => `n:${v}`,
			(v) => Number(v.slice(2))
		);
		expect(value).toBe(0);
		save(7);
		expect(localStorage.getItem('key')).toBe('n:7');
		expect(createPersistentState('key', 0, String, (v) => Number(v.slice(2)))[0]).toBe(7);
	});

	test('falls back to the default for corrupt values', () => {
		localStorage.setItem('key', '{broken');
		expect(createPersistentState('key', { a: 1 })[0]).toEqual({ a: 1 });
	});

	test('a failed save is logged, not thrown', () => {
		useStorage(new FullStorage());
		const warn = spyOn(console, 'warn').mockImplementation(() => {});
		const [, save] = createPersistentState('key', 1);
		expect(() => save(2)).not.toThrow();
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});
});

describe('stored value guards', () => {
	test('asObject only accepts plain objects', () => {
		expect(asObject({ a: 1 })).toEqual({ a: 1 });
		expect(asObject(null)).toEqual({});
		expect(asObject([1, 2])).toEqual({});
		expect(asObject('x')).toEqual({});
		expect(asObject(3)).toEqual({});
	});

	test('asFiniteNumber rejects NaN, Infinity and wrong types', () => {
		expect(asFiniteNumber(4.5)).toBe(4.5);
		expect(asFiniteNumber(NaN, 7)).toBe(7);
		expect(asFiniteNumber(Infinity)).toBe(0);
		expect(asFiniteNumber('4')).toBe(0);
		expect(asFiniteNumber(null, 2)).toBe(2);
	});
});

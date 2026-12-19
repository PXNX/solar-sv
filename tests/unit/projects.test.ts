import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
	archive,
	isEmptyProject,
	newProject,
	normalizeProject,
	persistedHistory,
	persistedProject,
	type Project
} from '../../src/lib/projects';
import { DEFAULT_SETTINGS, type Roof } from '../../src/lib/solar/layout';
import { DEFAULT_ECONOMICS } from '../../src/lib/solar/economics';
import { MemoryStorage, restoreStorage, useStorage } from './helpers';

const roof = (id = 'r1'): Roof => ({
	id,
	name: 'Roof',
	outline: [
		[48.778, 9.181],
		[48.778, 9.182],
		[48.779, 9.182]
	],
	pitch: 35
});

describe('newProject', () => {
	test('starts empty with default economics', () => {
		const project = newProject();
		expect(project.customer).toEqual({ name: '', address: '', location: null });
		expect(project.roofs).toEqual([]);
		expect(project.economics).toEqual(DEFAULT_ECONOMICS);
		expect(project.id).toMatch(/[0-9a-f-]{36}/);
		expect(project.createdAt).toBeGreaterThan(0);
	});

	test('carries prices over but resets the household', () => {
		const previous = {
			...structuredClone(DEFAULT_ECONOMICS),
			consumption: 6100,
			electricityPrice: 0.42,
			feedInTariff: 0.1,
			otherCostsPerKwp: 950,
			battery: { enabled: true, capacity: 8, price: 5000 }
		};
		const project = newProject(previous);
		expect(project.economics.consumption).toBe(DEFAULT_ECONOMICS.consumption);
		expect(project.economics.battery.enabled).toBe(false);
		expect(project.economics.battery.capacity).toBe(8);
		expect(project.economics.battery.price).toBe(5000);
		expect(project.economics.electricityPrice).toBe(0.42);
		expect(project.economics.feedInTariff).toBe(0.1);
		expect(project.economics.otherCostsPerKwp).toBe(950);
		// The previous object is not mutated.
		expect(previous.battery.enabled).toBe(true);
	});

	test('two projects never share an id', () => {
		expect(newProject().id).not.toBe(newProject().id);
	});
});

describe('normalizeProject', () => {
	test('fills fields that were added after a project was saved', () => {
		const stored = { id: 'p1', customer: { name: 'Alt' } };
		const project = normalizeProject(stored);
		expect(project.id).toBe('p1');
		expect(project.customer.name).toBe('Alt');
		expect(project.customer.address).toBe('');
		expect(project.economics.battery).toEqual(DEFAULT_ECONOMICS.battery);
		expect(project.roofs).toEqual([]);
	});

	test('keeps stored nested values', () => {
		const project = normalizeProject({
			economics: { consumption: 9999, battery: { enabled: true } }
		});
		expect(project.economics.consumption).toBe(9999);
		expect(project.economics.battery.enabled).toBe(true);
		expect(project.economics.battery.capacity).toBe(DEFAULT_ECONOMICS.battery.capacity);
	});
});

describe('isEmptyProject', () => {
	test('is empty without roofs, name or address', () => {
		expect(isEmptyProject(newProject())).toBe(true);
		expect(
			isEmptyProject({ ...newProject(), customer: { name: '  ', address: ' ', location: null } })
		).toBe(true);
	});

	test('is not empty once there is something to keep', () => {
		const base = newProject();
		expect(isEmptyProject({ ...base, roofs: [roof()] })).toBe(false);
		expect(isEmptyProject({ ...base, customer: { ...base.customer, name: 'Erika' } })).toBe(false);
		expect(isEmptyProject({ ...base, customer: { ...base.customer, address: 'Stuttgart' } })).toBe(
			false
		);
	});
});

describe('archive', () => {
	const project = (id: string, name: string): Project => ({
		...newProject(),
		id,
		customer: { name, address: '', location: null }
	});

	test('does not archive an empty project', () => {
		const history = [project('a', 'Anna')];
		expect(archive(history, newProject(), DEFAULT_SETTINGS)).toBe(history);
	});

	test('puts the current project first and stores the settings', () => {
		const current = { ...project('b', 'Bernd'), roofs: [roof()] };
		const history = archive([project('a', 'Anna')], current, DEFAULT_SETTINGS);
		expect(history.map((entry) => entry.id)).toEqual(['b', 'a']);
		expect(history[0].settings).toEqual(DEFAULT_SETTINGS);
		expect(history[0].updatedAt).toBeGreaterThanOrEqual(current.updatedAt);
	});

	test('re-archiving the same project replaces its old entry', () => {
		const current = project('a', 'Anna');
		const history = archive(
			[project('a', 'Alt'), project('b', 'Bernd')],
			current,
			DEFAULT_SETTINGS
		);
		expect(history.map((entry) => entry.id)).toEqual(['a', 'b']);
		expect(history[0].customer.name).toBe('Anna');
	});
});

describe('persisted projects', () => {
	let store: MemoryStorage;

	beforeEach(() => {
		store = new MemoryStorage();
		useStorage(store);
	});

	afterEach(restoreStorage);

	test('history ignores corrupt entries and normalizes the rest', () => {
		store.setItem(
			'solar-history',
			JSON.stringify([
				null,
				'nope',
				[1, 2],
				{
					id: 'p1',
					customer: { name: 'Alt' },
					economics: { battery: { enabled: true } },
					roofs: [{ id: 'bad' }]
				},
				{
					id: 'p2',
					customer: { name: 'Gut', address: 'Weg 1' },
					roofs: [
						{
							id: 'r',
							name: 'R',
							pitch: 30,
							outline: [
								[48, 9],
								[48.001, 9],
								[48.001, 9.001]
							]
						}
					]
				}
			])
		);
		const [history] = persistedHistory();
		expect(history.map((entry) => entry.id)).toEqual(['p1', 'p2']);
		expect(history[0].customer.address).toBe('');
		expect(history[0].economics.battery.enabled).toBe(true);
		expect(history[0].roofs).toEqual([]);
		expect(history[1].roofs).toHaveLength(1);
	});

	test('a non-array history falls back to empty', () => {
		store.setItem('solar-history', JSON.stringify({ id: 'x' }));
		expect(persistedHistory()[0]).toEqual([]);
	});

	test('a corrupt current project is normalized', () => {
		store.setItem(
			'solar-project',
			JSON.stringify({ customer: 'x', roofs: 'nope', economics: [1] })
		);
		const [project] = persistedProject();
		expect(project.customer.name).toBe('');
		expect(project.roofs).toEqual([]);
		expect(project.economics.consumption).toBe(DEFAULT_ECONOMICS.consumption);
	});

	test('null project JSON falls back to a fresh project', () => {
		store.setItem('solar-project', 'null');
		expect(persistedProject()[0].customer.name).toBe('');
		expect(persistedProject()[0].roofs).toEqual([]);
	});

	test('stored module settings are clamped when the project is read', () => {
		store.setItem(
			'solar-project',
			JSON.stringify({ settings: { width: 0, gap: -5, orientation: 'landscape' } })
		);
		const [project] = persistedProject();
		expect(project.settings?.width).toBe(0.3);
		expect(project.settings?.gap).toBe(0);
		expect(project.settings?.orientation).toBe('landscape');
	});
});

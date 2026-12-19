<script lang="ts" module>
	export interface ResolvedAddress {
		address: string;
		location: [number, number];
	}
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import FluentLocation24Regular from '~icons/fluent/location-24-regular';
	import { getLocale } from '$lib/paraglide/runtime';
	import { m } from '$lib/paraglide/messages';
	import { track } from '$lib/telemetry';

	interface NominatimResult {
		display_name: string;
		lat: string;
		lon: string;
		address?: Record<string, string>;
	}

	interface Props {
		value: string;
		onresolve: (result: ResolvedAddress) => void;
		/** Notified when the suggestion list opens or closes (used to grow the mobile sheet). */
		onopenchange?: (open: boolean) => void;
		placeholder?: string;
		autofocus?: boolean;
	}

	let {
		value = $bindable(),
		onresolve,
		onopenchange,
		placeholder,
		autofocus = false
	}: Props = $props();

	// Unique per instance: the planner renders one in the sidebar and one in the onboarding dialog.
	const uid = $props.id();
	const listId = `${uid}-list`;

	let results = $state<NominatimResult[]>([]);
	let open = $state(false);
	let loading = $state(false);
	let notFound = $state(false);
	/** Keyboard-highlighted suggestion, -1 for none. */
	let active = $state(-1);
	let timer: ReturnType<typeof setTimeout>;

	onDestroy(() => clearTimeout(timer));

	function setOpen(value: boolean) {
		if (open === value) return;
		open = value;
		onopenchange?.(value);
	}

	/** "Königstraße 1, 70173 Stuttgart" instead of Nominatim's full administrative chain. */
	function formatAddress(result: NominatimResult): string {
		const a = result.address;
		if (!a) return result.display_name;
		const street = [a.road ?? a.pedestrian ?? a.hamlet, a.house_number].filter(Boolean).join(' ');
		const town = [a.postcode, a.city ?? a.town ?? a.village ?? a.municipality]
			.filter(Boolean)
			.join(' ');
		return [street, town].filter(Boolean).join(', ') || result.display_name;
	}

	async function search(query: string): Promise<NominatimResult[]> {
		if (!query.trim()) return [];
		loading = true;
		try {
			const params = new URLSearchParams({
				format: 'jsonv2',
				addressdetails: '1',
				limit: '5',
				'accept-language': getLocale(),
				q: query
			});
			const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
			return response.ok ? await response.json() : [];
		} catch (error) {
			console.error('Address lookup failed:', error);
			return [];
		} finally {
			loading = false;
		}
	}

	function handleInput() {
		notFound = false;
		active = -1;
		clearTimeout(timer);
		timer = setTimeout(async () => {
			results = await search(value);
			setOpen(results.length > 0);
			track('address.searched', { results: results.length });
		}, 350);
	}

	function choose(result: NominatimResult) {
		value = formatAddress(result);
		setOpen(false);
		active = -1;
		results = [];
		notFound = false;
		track('address.resolved');
		onresolve({ address: value, location: [parseFloat(result.lat), parseFloat(result.lon)] });
	}

	function moveActive(delta: number) {
		if (results.length === 0) return;
		if (!open) {
			setOpen(true);
			active = delta > 0 ? 0 : results.length - 1;
			return;
		}
		active = (active + delta + results.length) % results.length;
	}

	async function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			setOpen(false);
			active = -1;
			return;
		}
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			moveActive(e.key === 'ArrowDown' ? 1 : -1);
			return;
		}
		if (e.key !== 'Enter') return;
		e.preventDefault();
		clearTimeout(timer);
		if (open && results.length > 0) {
			choose(results[Math.max(active, 0)]);
			return;
		}
		const found = await search(value);
		if (found.length > 0) {
			choose(found[0]);
		} else {
			setOpen(false);
			notFound = true;
			track('address.not_found');
		}
	}
</script>

<div class="relative">
	<FluentLocation24Regular
		class="text-base-content/50 pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2"
	/>
	<!-- svelte-ignore a11y_autofocus -->
	<input
		type="text"
		{placeholder}
		{autofocus}
		autocomplete="street-address"
		class="field-control w-full rounded-full py-2 pr-10 pl-10 text-sm"
		bind:value
		aria-label={m.customer_address()}
		role="combobox"
		aria-autocomplete="list"
		aria-expanded={open}
		aria-controls={listId}
		aria-activedescendant={active >= 0 ? `${uid}-option-${active}` : undefined}
		oninput={handleInput}
		onkeydown={handleKeydown}
		onfocus={() => results.length > 0 && setOpen(true)}
		onblur={() => setTimeout(() => setOpen(false), 150)}
	/>
	{#if loading}
		<span
			class="loading loading-xs loading-spinner text-primary absolute top-1/2 right-3.5 -translate-y-1/2"
		></span>
	{/if}

	{#if open}
		<div
			id={listId}
			class="panel fade_in bg-base-100! absolute top-full z-50 mt-2 max-h-56 w-full overflow-y-auto p-1"
			role="listbox"
			aria-label={m.customer_address()}
		>
			{#each results as result, index (result.lat + result.lon)}
				<button
					type="button"
					id="{uid}-option-{index}"
					role="option"
					aria-selected={index === active}
					class="flinch w-full rounded-xl px-3 py-2 text-left text-xs {index === active
						? 'bg-primary/10 text-base-content'
						: 'text-base-content/80 hover:bg-primary/10 hover:text-base-content'}"
					onclick={() => choose(result)}
					onmouseenter={() => (active = index)}
				>
					<span class="text-base-content block font-medium">{formatAddress(result)}</span>
					<span class="text-base-content/55 block truncate">{result.display_name}</span>
				</button>
			{/each}
		</div>
	{/if}
	{#if notFound}
		<p class="field-hint text-red-300!">{m.address_not_found()}</p>
	{/if}
</div>

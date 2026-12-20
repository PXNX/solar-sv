<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui';
	import { m } from '$lib/paraglide/messages';

	interface Props {
		title: string;
		message: string;
		confirmLabel?: string;
		danger?: boolean;
		onconfirm: () => void;
		oncancel: () => void;
	}

	let {
		title,
		message,
		confirmLabel = m.delete(),
		danger = true,
		onconfirm,
		oncancel
	}: Props = $props();

	let dialog: HTMLDivElement;

	onMount(() => {
		// A destructive dialog opens on the safe choice; Escape cancels too.
		dialog.querySelector<HTMLElement>('button')?.focus();
	});

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Tab') return;
		const focusables = [
			...dialog.querySelectorAll<HTMLElement>(
				'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
			)
		];
		if (focusables.length === 0) return;
		const first = focusables[0];
		const last = focusables[focusables.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && oncancel()} />

<div
	bind:this={dialog}
	class="fade_in bg-neutral/70 fixed inset-0 z-[3000] grid place-items-center overflow-y-auto p-4 backdrop-blur-sm"
	role="dialog"
	tabindex="-1"
	aria-modal="true"
	aria-labelledby="confirm-title"
	aria-describedby="confirm-message"
	onkeydown={handleKeydown}
>
	<div class="panel bg-base-100! fade_in w-full max-w-sm p-5">
		<h2 id="confirm-title" class="editorial-title text-base-content text-lg">{title}</h2>
		<p id="confirm-message" class="text-base-content/65 mt-1.5 text-sm">{message}</p>
		<div class="mt-5 flex flex-wrap justify-end gap-2">
			<Button variant="ghost" onclick={oncancel}>{m.cancel()}</Button>
			<Button variant={danger ? 'danger' : 'primary'} onclick={onconfirm}>{confirmLabel}</Button>
		</div>
	</div>
</div>

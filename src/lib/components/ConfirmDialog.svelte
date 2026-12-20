<script lang="ts">
	import { Button } from '#lib/components/ui';
	import { m } from '#lib/paraglide/messages';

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

	let dialog: HTMLDialogElement;

	/** Attachment: opens the dialog as a modal as soon as it is in the DOM. */
	function openOnMount(node: HTMLDialogElement) {
		if (!node.open) node.showModal();
	}

	function handleClose() {
		// The form's method=dialog buttons set returnValue; Esc/back gesture leave it empty.
		if (dialog.returnValue === 'confirm') onconfirm();
		else oncancel();
		dialog.returnValue = '';
	}
</script>

<!-- Native modal: the browser provides focus containment, inert background and Esc handling. -->
<dialog
	bind:this={dialog}
	{@attach openOnMount}
	class="panel bg-base-100! fade_in m-auto w-[calc(100%-2rem)] max-w-sm p-5"
	aria-labelledby="confirm-title"
	aria-describedby="confirm-message"
	onclose={handleClose}
>
	<h2 id="confirm-title" class="editorial-title text-base-content text-lg">{title}</h2>
	<p id="confirm-message" class="text-base-content/65 mt-1.5 text-sm">{message}</p>
	<form method="dialog" class="mt-5 flex flex-wrap justify-end gap-2">
		<Button variant="ghost" value="cancel" autofocus>{m.cancel()}</Button>
		<Button variant={danger ? 'danger' : 'primary'} value="confirm">{confirmLabel}</Button>
	</form>
</dialog>

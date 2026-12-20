<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import FluentWarning24Regular from '~icons/fluent/warning-24-regular';
	import FluentHome24Regular from '~icons/fluent/home-24-regular';
	import { Button } from '#lib/components/ui';
	import { m } from '#lib/paraglide/messages';

	const notFound = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{notFound ? m.error_not_found() : m.error_title()} · {m.app_name()}</title>
</svelte:head>

<div class="ledger-grid grid min-h-svh place-items-center p-4">
	<div class="panel fade_in w-full max-w-md p-8 text-center">
		<div class="bg-primary/15 text-primary mx-auto grid size-12 place-items-center rounded-full">
			<FluentWarning24Regular class="size-6" />
		</div>
		<p class="text-base-content/40 mt-4 font-mono text-xs tabular-nums">{page.status}</p>
		<h1 class="text-base-content mt-1 text-2xl">
			{notFound ? m.error_not_found() : m.error_title()}
		</h1>
		<p class="text-base-content/60 mt-2 text-sm">{m.error_hint()}</p>
		<Button href={resolve('/')} class="mt-6" icon={FluentHome24Regular}>
			{m.back_to_planner()}
		</Button>
	</div>
</div>

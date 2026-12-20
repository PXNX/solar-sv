<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import FluentArrowLeft24Regular from '~icons/fluent/arrow-left-24-regular';
	import FluentSearch24Regular from '~icons/fluent/search-24-regular';
	import FluentFolderOpen24Regular from '~icons/fluent/folder-open-24-regular';
	import FluentDelete24Regular from '~icons/fluent/delete-24-regular';
	import FluentHistory24Regular from '~icons/fluent/history-24-regular';
	import FluentLocation24Regular from '~icons/fluent/location-24-regular';
	import { Badge, Button, IconButton } from '#lib/components/ui';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { archive, persistedHistory, persistedProject, type Project } from '#lib/projects';
	import {
		DEFAULT_SETTINGS,
		layoutRoof,
		normalizeSettings,
		type PanelSettings
	} from '#lib/solar/layout';
	import { createPersistentState } from '#lib/utils/storeutils';
	import { formatDate, formatEuro, formatNumber } from '#lib/utils/format';
	import { m } from '#lib/paraglide/messages';
	import { track } from '#lib/telemetry';
	import { onMount } from 'svelte';

	const [storedHistory, saveHistory] = persistedHistory();
	let history = $state(storedHistory);
	let query = $state('');
	/** Entry the operator is about to delete, shown in the confirm dialog. */
	let pendingDelete = $state<Project | null>(null);

	onMount(() => track('history.viewed', { entries: history.length }));

	const [currentSettings, saveSettings] = createPersistentState<PanelSettings>(
		'solar-settings',
		DEFAULT_SETTINGS,
		JSON.stringify,
		(value) => normalizeSettings(JSON.parse(value))
	);

	function summary(project: Project) {
		const settings = project.settings ?? DEFAULT_SETTINGS;
		const panels = project.roofs.reduce(
			(sum, roof) => sum + layoutRoof(roof, settings).panels.length,
			0
		);
		return { panels, kwp: (panels * settings.watts) / 1000, cost: panels * settings.cost };
	}

	const filtered = $derived(
		history.filter((p) =>
			`${p.customer.name} ${p.customer.address}`.toLowerCase().includes(query.trim().toLowerCase())
		)
	);

	function open(project: Project) {
		// The customer currently in the planner is archived, not overwritten.
		const [current, saveProject] = persistedProject();
		const rest = history.filter((p) => p.id !== project.id);
		saveHistory(archive($state.snapshot(rest), current, currentSettings));
		if (project.settings) saveSettings(project.settings);
		saveProject({ ...$state.snapshot(project), updatedAt: Date.now() });
		localStorage.removeItem('solar-view');
		track('history.opened', { roofs: project.roofs.length });
		goto(resolve('/'));
	}

	function remove() {
		const project = pendingDelete;
		if (!project) return;
		history = history.filter((p) => p.id !== project.id);
		saveHistory($state.snapshot(history));
		pendingDelete = null;
		track('history.deleted');
	}
</script>

<svelte:head>
	<title>{m.history_title()} · {m.app_name()}</title>
</svelte:head>

<div class="ledger-grid min-h-svh">
	<header class="border-base-content/15 bg-neutral/95 sticky top-0 z-20 border-b backdrop-blur-md">
		<div class="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
			<Button
				href={resolve('/')}
				shape="circle"
				variant="subtle"
				size="sm"
				icon={FluentArrowLeft24Regular}
				aria-label={m.back_to_planner()}
				title={m.back_to_planner()}
			/>
			<h1 class="text-base-content flex-1 text-2xl">{m.history_title()}</h1>
			<Badge tone="neutral" size="sm">{query.trim() ? filtered.length : history.length}</Badge>
		</div>
	</header>

	<main class="mx-auto max-w-3xl px-4 py-6">
		{#if history.length === 0}
			<div class="panel-muted fade_in mx-auto max-w-md p-12 text-center">
				<FluentHistory24Regular class="text-base-content/25 mx-auto size-10" />
				<h2 class="editorial-title text-base-content mt-4 text-lg">{m.history_empty()}</h2>
				<p class="text-base-content/60 mt-2 text-sm">{m.history_empty_hint()}</p>
				<Button href={resolve('/')} variant="subtle" size="sm" class="mt-5">
					{m.back_to_planner()}
				</Button>
			</div>
		{:else}
			<div class="relative mb-4">
				<FluentSearch24Regular
					class="text-base-content/50 pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
				/>
				<input
					type="search"
					placeholder={m.search_customers()}
					aria-label={m.search_customers()}
					class="field-control w-full rounded-full py-2 pr-4 pl-10 text-sm"
					bind:value={query}
				/>
			</div>

			{#if filtered.length === 0}
				<div class="panel-muted fade_in mx-auto max-w-md p-10 text-center" data-testid="no-matches">
					<FluentSearch24Regular class="text-base-content/25 mx-auto size-8" />
					<h2 class="editorial-title text-base-content mt-3 text-lg">{m.history_no_matches()}</h2>
					<p class="text-base-content/60 mt-1.5 text-sm">{m.history_no_matches_hint()}</p>
					<Button variant="ghost" size="sm" class="mt-4" onclick={() => (query = '')}>
						{m.clear_search()}
					</Button>
				</div>
			{:else}
				<ul class="space-y-2">
					{#each filtered as project (project.id)}
						{const stats = $derived(summary(project))}
						<li class="panel-interactive fade_in p-4">
							<div class="min-w-0">
								<h2
									class="editorial-title text-base-content truncate text-lg"
									title={project.customer.name || m.unnamed_customer()}
								>
									{project.customer.name || m.unnamed_customer()}
								</h2>
								{#if project.customer.address}
									<p class="text-base-content/65 flex items-start gap-1 text-sm">
										<FluentLocation24Regular class="mt-0.5 size-4 shrink-0" />
										<span class="min-w-0">{project.customer.address}</span>
									</p>
								{/if}
								<p class="text-base-content/50 mt-1 text-xs">
									{m.history_updated({ date: formatDate(new Date(project.updatedAt)) })}
								</p>
							</div>
							<div class="mt-3 flex flex-wrap items-center gap-1">
								<Badge tone="neutral">{m.history_roofs({ count: project.roofs.length })}</Badge>
								<Badge tone="blue">{formatNumber(stats.panels)} {m.stat_modules()}</Badge>
								<Badge tone="amber">{formatNumber(stats.kwp, 1)} kWp</Badge>
								<Badge tone="neutral">{formatEuro(stats.cost)}</Badge>
								<div class="ml-auto flex items-center gap-1">
									<Button size="sm" icon={FluentFolderOpen24Regular} onclick={() => open(project)}>
										{m.open()}
									</Button>
									<IconButton
										icon={FluentDelete24Regular}
										label={m.delete()}
										variant="soft-red"
										size="sm"
										onclick={() => (pendingDelete = project)}
									/>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</main>
</div>

{#if pendingDelete}
	<ConfirmDialog
		title={m.delete()}
		message={m.delete_confirm()}
		confirmLabel={m.delete()}
		onconfirm={remove}
		oncancel={() => (pendingDelete = null)}
	/>
{/if}

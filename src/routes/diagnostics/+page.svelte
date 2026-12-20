<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import FluentArrowLeft24Regular from '~icons/fluent/arrow-left-24-regular';
	import FluentCalendarDataBar24Regular from '~icons/fluent/calendar-data-bar-24-regular';
	import FluentArrowDownload24Regular from '~icons/fluent/arrow-download-24-regular';
	import FluentDelete24Regular from '~icons/fluent/delete-24-regular';
	import FluentShieldLock24Regular from '~icons/fluent/shield-lock-24-regular';
	import FluentCheckmarkCircle24Regular from '~icons/fluent/checkmark-circle-24-regular';
	import FluentWarning24Regular from '~icons/fluent/warning-24-regular';
	import { Badge, Button } from '#lib/components/ui';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import {
		clearDiagnostics,
		diagnosticsEnabled,
		exportDiagnostics,
		readEvents,
		setDiagnosticsEnabled,
		share,
		storageUsage,
		summarizeEvents,
		type DiagnosticEvent,
		type StorageEntry
	} from '#lib/telemetry';
	import { formatNumber, formatRelative } from '#lib/utils/format';
	import { m } from '#lib/paraglide/messages';

	let enabled = $state(false);
	let events = $state<DiagnosticEvent[]>([]);
	let usage = $state<StorageEntry[]>([]);
	let now = $state(Date.now());
	let confirmClear = $state(false);

	onMount(refresh);

	function refresh() {
		enabled = diagnosticsEnabled();
		events = readEvents();
		usage = storageUsage();
		now = Date.now();
	}

	const summary = $derived(summarizeEvents(events, now));
	const yieldTotal = $derived(summary.yieldPvgis + summary.yieldEstimate);
	const maxEventCount = $derived(Math.max(1, ...Object.values(summary.counts)));
	const topEvents = $derived(Object.entries(summary.counts).sort((a, b) => b[1] - a[1]));
	const maxDayCount = $derived(Math.max(1, ...summary.byDay.map((day) => day.count)));
	const windowTotal = $derived(summary.byDay.reduce((sum, day) => sum + day.count, 0));
	const maxStorage = $derived(Math.max(1, ...usage.map((entry) => entry.bytes)));
	const storageTotal = $derived(usage.reduce((sum, entry) => sum + entry.bytes, 0));

	const tiles = $derived([
		{
			id: 'events',
			label: m.diagnostics_kpi_events(),
			value: formatNumber(summary.total),
			tone: 'text-sky-300'
		},
		{
			id: 'days',
			label: m.diagnostics_kpi_days(),
			value: formatNumber(summary.activeDays),
			tone: 'text-violet-300'
		},
		{
			id: 'roofs',
			label: m.diagnostics_kpi_roofs(),
			value: formatNumber(summary.roofs),
			tone: 'text-amber-300'
		},
		{
			id: 'modules',
			label: m.diagnostics_kpi_modules(),
			value: formatNumber(summary.modules),
			tone: 'text-emerald-300'
		},
		{
			id: 'exports',
			label: m.diagnostics_kpi_exports(),
			value: formatNumber(summary.exports),
			tone: 'text-lime-300'
		},
		{
			id: 'pvgis',
			label: m.diagnostics_kpi_pvgis(),
			value:
				yieldTotal > 0 ? `${formatNumber(share(summary.yieldPvgis, yieldTotal) * 100)} %` : '–',
			tone: 'text-primary'
		},
		{
			id: 'errors',
			label: m.diagnostics_kpi_errors(),
			value: formatNumber(summary.errors),
			tone: 'text-red-300'
		}
	]);

	const STORAGE_LABELS: Record<string, () => string> = {
		'solar-project': m.storage_project,
		'solar-history': m.storage_history,
		'solar-branding': m.storage_branding,
		'solar-yield-cache': m.storage_yield_cache,
		'solar-diagnostics-log': m.storage_diagnostics,
		'solar-diagnostics': m.storage_diagnostics_setting,
		'solar-settings': m.storage_settings,
		'solar-view': m.storage_view,
		'solar-imagery-offset': m.storage_imagery_offset,
		'solar-imagery-source': m.storage_imagery_source,
		'solar-language': m.storage_language
	};

	function storageLabel(key: string): string {
		return STORAGE_LABELS[key]?.() ?? key;
	}

	function bytes(value: number): string {
		if (value < 1000) return `${formatNumber(value)} B`;
		if (value < 1_000_000) return `${formatNumber(value / 1000, 1)} KB`;
		return `${formatNumber(value / 1_000_000, 1)} MB`;
	}

	function toggle() {
		setDiagnosticsEnabled(!enabled);
		refresh();
	}

	function clear() {
		clearDiagnostics();
		confirmClear = false;
		refresh();
	}

	function download() {
		const blob = new Blob([exportDiagnostics()], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `solar-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
		link.click();
		URL.revokeObjectURL(url);
	}
</script>

<svelte:head>
	<title>{m.diagnostics_title()} · {m.app_name()}</title>
</svelte:head>

<div class="ledger-grid min-h-svh">
	<header class="border-base-content/15 bg-neutral/95 sticky top-0 z-20 border-b backdrop-blur-md">
		<div class="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
			<Button
				href={resolve('/settings')}
				shape="circle"
				variant="subtle"
				size="sm"
				icon={FluentArrowLeft24Regular}
				aria-label={m.settings()}
				title={m.settings()}
			/>
			<h1 class="text-base-content flex-1 text-2xl">{m.diagnostics_title()}</h1>
			<Badge tone="green" size="sm">{m.diagnostics_local_only()}</Badge>
		</div>
	</header>

	<main class="mx-auto max-w-3xl space-y-4 px-4 py-6">
		{#if !enabled}
			<section class="panel fade_in p-5">
				<h2 class="section-title mb-1">
					<FluentCalendarDataBar24Regular class="size-5 text-violet-300" />
					{m.diagnostics_off_title()}
				</h2>
				<p class="text-base-content/60 mb-4 max-w-prose text-sm">{m.diagnostics_off_hint()}</p>
				<Button icon={FluentCheckmarkCircle24Regular} onclick={toggle}>
					{m.diagnostics_enable()}
				</Button>
			</section>
		{:else}
			<section class="panel fade_in flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
				<span class="flex items-center gap-2 text-sm">
					<span
						class="size-2.5 animate-pulse rounded-full bg-emerald-400 motion-reduce:animate-none"
					></span>
					{m.diagnostics_recording()}
				</span>
				<span class="text-base-content/45 text-xs">
					{m.diagnostics_recorded({ count: formatNumber(summary.total) })}
				</span>
				<div class="ml-auto flex flex-wrap items-center justify-end gap-1.5">
					<Button size="xs" variant="subtle" icon={FluentArrowDownload24Regular} onclick={download}>
						{m.diagnostics_export()}
					</Button>
					<Button
						size="xs"
						variant="soft-red"
						icon={FluentDelete24Regular}
						onclick={() => (confirmClear = true)}
					>
						{m.diagnostics_clear()}
					</Button>
					<Button size="xs" variant="ghost" onclick={toggle}>{m.diagnostics_disable()}</Button>
				</div>
			</section>

			<section class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
				{#each tiles as tile (tile.id)}
					<div class="panel-muted px-3 py-2.5" data-testid="diagnostics-{tile.id}">
						<div class="editorial-title text-xl tabular-nums {tile.tone}">{tile.value}</div>
						<div class="text-base-content/55 text-[0.65rem] tracking-wide uppercase">
							{tile.label}
						</div>
					</div>
				{/each}
			</section>

			<div class="grid gap-4 md:grid-cols-2">
				<section class="panel fade_in p-4">
					<h2 class="section-title mb-1 text-base">{m.diagnostics_activity_title()}</h2>
					<p class="text-base-content/50 mb-3 text-xs">
						{m.diagnostics_activity_total({ count: formatNumber(windowTotal) })}
					</p>
					<div
						class="flex h-24 items-end gap-1"
						role="img"
						aria-label={m.diagnostics_activity_title()}
					>
						{#each summary.byDay as day (day.day)}
							<div
								class="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
								title="{day.day}: {day.count}"
							>
								<div
									class="w-full rounded-t-sm {day.count > 0
										? 'bg-primary/75'
										: 'bg-base-content/10'}"
									style:height="{Math.max(day.count > 0 ? 6 : 2, (day.count / maxDayCount) * 76)}px"
								></div>
								<span class="text-base-content/40 text-[0.6rem] tabular-nums">
									{day.day.slice(8)}
								</span>
							</div>
						{/each}
					</div>
				</section>

				<section class="panel fade_in p-4">
					<h2 class="section-title mb-1 text-base">{m.diagnostics_yield_title()}</h2>
					{#if yieldTotal === 0}
						<p class="text-base-content/50 mt-3 text-sm">{m.diagnostics_yield_empty()}</p>
					{:else}
						<div
							class="bg-base-content/10 mt-3 flex h-3 overflow-hidden rounded-full"
							role="img"
							aria-label={m.diagnostics_yield_title()}
						>
							<div
								class="bg-emerald-400"
								style:width="{share(summary.yieldPvgis, yieldTotal) * 100}%"
							></div>
							<div
								class="bg-amber-400"
								style:width="{share(summary.yieldEstimate, yieldTotal) * 100}%"
							></div>
						</div>
						<div class="mt-3 space-y-1.5 text-sm">
							<div class="flex items-center gap-2">
								<span class="size-2.5 rounded-full bg-emerald-400"></span>
								<span class="flex-1">{m.diagnostics_yield_pvgis()}</span>
								<span class="tabular-nums">{formatNumber(summary.yieldPvgis)}</span>
								<span class="text-base-content/45 w-12 text-right text-xs tabular-nums">
									{formatNumber(share(summary.yieldPvgis, yieldTotal) * 100)} %
								</span>
							</div>
							<div class="flex items-center gap-2">
								<span class="size-2.5 rounded-full bg-amber-400"></span>
								<span class="flex-1">{m.diagnostics_yield_estimate()}</span>
								<span class="tabular-nums">{formatNumber(summary.yieldEstimate)}</span>
								<span class="text-base-content/45 w-12 text-right text-xs tabular-nums">
									{formatNumber(share(summary.yieldEstimate, yieldTotal) * 100)} %
								</span>
							</div>
						</div>
					{/if}
				</section>
			</div>

			<section class="panel fade_in p-4">
				<h2 class="section-title mb-1 text-base">{m.diagnostics_events_title()}</h2>
				{#if topEvents.length === 0}
					<p class="text-base-content/50 mt-3 text-sm">{m.diagnostics_events_empty()}</p>
				{:else}
					<div class="divide-base-content/8 mt-2 divide-y">
						{#each topEvents as [name, count] (name)}
							<div class="flex items-center gap-3 py-2 text-sm">
								<span class="text-base-content/80 min-w-0 flex-1 truncate font-mono text-xs">
									{name}
								</span>
								<span class="text-base-content/50 w-10 text-right text-xs tabular-nums">
									{formatNumber(count)}
								</span>
								<span class="text-base-content/40 hidden w-28 text-right text-xs sm:block">
									{formatRelative(summary.lastSeen[name], now)}
								</span>
								<span class="hidden w-24 md:block">
									<span
										class="bg-primary/60 block h-1.5 rounded-full"
										style:width="{(count / maxEventCount) * 100}%"
									></span>
								</span>
							</div>
						{/each}
					</div>
				{/if}
			</section>

			<section class="panel fade_in p-4">
				<div class="mb-1 flex items-baseline justify-between gap-2">
					<h2 class="section-title text-base">{m.diagnostics_storage_title()}</h2>
					<span class="text-base-content/50 text-xs tabular-nums">
						{m.diagnostics_storage_total({ size: bytes(storageTotal) })}
					</span>
				</div>
				<p class="text-base-content/50 mb-3 text-xs">{m.diagnostics_storage_hint()}</p>
				{#each usage as entry (entry.key)}
					<div class="py-1.5">
						<div class="flex items-baseline justify-between gap-2 text-sm">
							<span class="truncate">{storageLabel(entry.key)}</span>
							<span class="text-base-content/50 shrink-0 text-xs tabular-nums">
								{bytes(entry.bytes)}
							</span>
						</div>
						<div class="bg-base-content/8 mt-1 h-1.5 rounded-full">
							<div
								class="bg-primary/70 h-full rounded-full"
								style:width="{Math.max(2, (entry.bytes / maxStorage) * 100)}%"
							></div>
						</div>
					</div>
				{:else}
					<p class="text-base-content/50 text-sm">{m.diagnostics_storage_empty()}</p>
				{/each}
			</section>
		{/if}

		<section class="panel-muted fade_in flex gap-3 p-4 text-sm">
			<FluentShieldLock24Regular class="size-5 shrink-0 text-emerald-300" />
			<div>
				<div class="text-base-content/85 font-medium">{m.diagnostics_privacy_title()}</div>
				<p class="text-base-content/55 mt-1 text-xs leading-relaxed">
					{m.diagnostics_privacy_note()}
				</p>
			</div>
		</section>

		{#if summary.errors > 0}
			<section class="panel-muted fade_in flex gap-3 p-4 text-sm">
				<FluentWarning24Regular class="text-error size-5 shrink-0" />
				<p class="text-base-content/65 text-xs leading-relaxed">
					{m.diagnostics_error_hint({ count: formatNumber(summary.errors) })}
				</p>
			</section>
		{/if}
	</main>
</div>

{#if confirmClear}
	<ConfirmDialog
		title={m.diagnostics_clear()}
		message={m.diagnostics_clear_confirm()}
		confirmLabel={m.diagnostics_clear()}
		onconfirm={clear}
		oncancel={() => (confirmClear = false)}
	/>
{/if}

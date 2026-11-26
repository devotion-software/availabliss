<script lang="ts">
	import { REPORT_REASON_LABELS } from '#lib/client/moderation.svelte';
	import StatusPill from '#lib/components/ui/StatusPill.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	let { data } = $props();

	const FILTERS = [
		{ value: 'open', label: 'Open' },
		{ value: 'actioned', label: 'Actioned' },
		{ value: 'dismissed', label: 'Dismissed' },
		{ value: 'all', label: 'All' }
	] as const;

	const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
	/** How long it's been waiting: the stores expect action within 24 hours. */
	const waiting = (iso: string) => {
		const hours = (Date.now() - Date.parse(iso)) / 3_600_000;
		return hours < 1 ? 'under an hour' : hours < 48 ? `${Math.floor(hours)} h` : `${Math.floor(hours / 24)} days`;
	};
	const overdue = (iso: string) => Date.now() - Date.parse(iso) > 24 * 3_600_000;
	const preview = (r: (typeof data.reports)[number]) => {
		const m = r.snapshot.message;
		if (!m) return 'Report about the person';
		const files = m.attachments.length ? ` [${m.attachments.length} file${m.attachments.length === 1 ? '' : 's'}]` : '';
		return `${m.text ?? (m.location ? `📍 ${m.location.name || 'Location'}` : `(${m.kind})`)}${files}`;
	};
</script>

<svelte:head><title>Reports · Admin · Availabliss</title></svelte:head>

<div class="head">
	<h1>Reports</h1>
	<p class="muted">Act on each report within 24 hours. Oldest open reports come first.</p>
</div>

<nav class="filters" aria-label="Filter reports">
	{#each FILTERS as f (f.value)}
		<a href="?status={f.value}" aria-current={data.status === f.value ? 'page' : undefined}>{f.label}</a>
	{/each}
</nav>

{#if !data.reports.length}
	<EmptyState icon="check-circle" title={data.status === 'open' ? 'No open reports' : 'No reports'} message="Nothing to look at here." />
{:else}
	<ul class="list">
		{#each data.reports as r (r.id)}
			<li>
				<a class="card glass" href="/admin/reports/{r.id}">
					<div class="top">
						<StatusPill tone={r.status === 'open' ? 'apricot' : r.status === 'actioned' ? 'mint' : 'neutral'}>
							{r.status === 'open' ? `Waiting ${waiting(r.createdAt)}` : r.status === 'actioned' ? 'Actioned' : 'Dismissed'}
						</StatusPill>
						<span class="reason">{REPORT_REASON_LABELS[r.reason]}</span>
						{#if r.status === 'open' && overdue(r.createdAt)}<span class="late">Over 24 hours</span>{/if}
						<span class="date">{when(r.createdAt)}</span>
					</div>
					<p class="who">
						<strong>{r.reported?.name ?? r.snapshot.userName ?? 'Deleted account'}</strong>
						{#if r.reported?.suspendedAt}<span class="tag">Suspended</span>{/if}
						{#if r.reportsAboutPerson > 1}<span class="tag">{r.reportsAboutPerson} reports</span>{/if}
						<span class="muted">
							in {r.group?.name ?? r.snapshot.groupName ?? 'a deleted group'} · reported by {r.reporter?.name ?? 'a deleted account'}
						</span>
					</p>
					<p class="preview">{preview(r)}</p>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.head h1 {
		font-size: 28px;
		font-weight: 800;
	}
	.muted {
		color: var(--muted);
		font-size: 14px;
	}
	.filters {
		display: flex;
		gap: 6px;
		margin: 16px 0;
		flex-wrap: wrap;
	}
	.filters a {
		padding: 6px 14px;
		border-radius: 999px;
		border: 1px solid var(--line);
		font-size: 14px;
		font-weight: 600;
	}
	.filters a[aria-current='page'] {
		background: var(--solid);
		color: var(--on-solid);
		border-color: transparent;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 14px 16px;
		border-radius: 20px;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.reason {
		font-weight: 700;
		font-size: 15px;
	}
	.late {
		font-size: 12px;
		font-weight: 700;
		color: var(--warn-ink);
	}
	.date {
		margin-left: auto;
		font-size: 13px;
		color: var(--muted);
	}
	.who {
		display: flex;
		align-items: baseline;
		gap: 8px;
		flex-wrap: wrap;
		font-size: 14px;
	}
	.tag {
		font-size: 12px;
		font-weight: 700;
		color: var(--warn-ink);
	}
	.preview {
		font-size: 14px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>

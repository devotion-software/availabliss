<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { REPORT_REASON_LABELS } from '#lib/client/moderation.svelte';
	import { toasts } from '#lib/client/toast.svelte';
	import StatusPill from '#lib/components/ui/StatusPill.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import TextField from '#lib/components/ui/TextField.svelte';

	let { data } = $props();
	const r = $derived(data.report);
	const m = $derived(r.snapshot.message);

	let note = $state('');
	let warning = $state((() => data.defaultWarning)());
	let tellReporter = $state(true);
	let busy = $state<string | null>(null);

	const when = (iso: string) =>
		new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

	const CONFIRM: Record<string, string> = {
		deleteMessage: 'Delete this message for everyone in the group?',
		suspend: 'Suspend this account? They are signed out everywhere and can’t sign in until you unsuspend them.',
		warn: 'Send this warning? They get it in Activity, as a push and by email.',
		deleteAccount: 'Delete this account and all its data for good? This can’t be undone.'
	};

	/** Confirms the destructive ones, shows the result as a toast, then reloads the report and counts. */
	const submit: SubmitFunction = ({ action, cancel }) => {
		const name = action.search.replace(/^\?\/?/, '');
		if (CONFIRM[name] && !confirm(CONFIRM[name])) return cancel();
		busy = name;
		return async ({ result }) => {
			busy = null;
			if (result.type === 'success') {
				toasts.success(String(result.data?.done ?? 'Done'));
				note = '';
				await invalidateAll();
				if (name === 'deleteAccount') warning = data.defaultWarning;
			} else if (result.type === 'failure') {
				toasts.error(String(result.data?.error ?? 'That didn’t work'));
			} else if (result.type === 'error') {
				toasts.error(result.error?.message ?? 'Something went wrong');
			}
		};
	};
</script>

<svelte:head><title>Report · Admin · Availabliss</title></svelte:head>

<a class="back" href="/admin/reports">← All reports</a>

<header class="head">
	<StatusPill tone={r.status === 'open' ? 'apricot' : r.status === 'actioned' ? 'mint' : 'neutral'}>
		{r.status === 'open' ? 'Open' : r.status === 'actioned' ? 'Actioned' : 'Dismissed'}
	</StatusPill>
	<h1>{REPORT_REASON_LABELS[r.reason]}</h1>
	<p class="muted">Reported {when(r.createdAt)} · {m ? 'a message' : 'a person'} · <code>{r.id}</code></p>
</header>

<div class="grid">
	<section class="glass box" aria-labelledby="reported-title">
		<h2 id="reported-title">Reported</h2>
		{#if r.reported}
			<p class="name">
				{r.reported.name}
				{#if r.reported.suspendedAt}<span class="tag">Suspended</span>{/if}
			</p>
			<p class="muted">{r.reported.email}</p>
			<p class="muted"><code>{r.reported.id}</code></p>
			{#if r.reportsAboutPerson > 1}<p class="tag">{r.reportsAboutPerson} reports about them in total</p>{/if}
		{:else}
			<p class="name">{r.snapshot.userName ?? 'Someone'}</p>
			<p class="muted">Their account has been deleted.</p>
		{/if}
	</section>

	<section class="glass box" aria-labelledby="reporter-title">
		<h2 id="reporter-title">Reported by</h2>
		{#if r.reporter}
			<p class="name">{r.reporter.name}</p>
			<p class="muted">{r.reporter.email}</p>
		{:else}
			<p class="muted">An account that has since been deleted.</p>
		{/if}
		<h2 class="sub">Group</h2>
		<p>
			{r.group?.name ?? r.snapshot.groupName ?? '—'}{#if !r.group && r.snapshot.groupName}<span class="muted"> (deleted)</span>{/if}
		</p>
	</section>
</div>

{#if m}
	<section class="glass box" aria-labelledby="message-title">
		<h2 id="message-title">The message</h2>
		<p class="muted">
			Sent {when(m.createdAt)} ·
			{#if !r.message}the group is gone{:else if r.message.deleted}deleted since{:else}still in the chat{/if}
		</p>
		{#if m.text}<blockquote>{m.text}</blockquote>{/if}
		{#if m.location}<p>📍 {m.location.name || 'A shared place'}{m.location.address ? `, ${m.location.address}` : ''}</p>{/if}
		{#if m.attachments.length}
			<ul class="files">
				{#each m.attachments as file, i (i)}
					<li><a href="/admin/reports/{r.id}/files/{i}" target="_blank" rel="noopener">{file.kind}: {file.name}</a></li>
				{/each}
			</ul>
			<p class="muted small">Files are kept until the report is closed, even if the message was deleted.</p>
		{/if}
	</section>
{/if}

{#if data.context.length > 1}
	<section class="glass box" aria-labelledby="context-title">
		<h2 id="context-title">Around it in the chat</h2>
		<ol class="context">
			{#each data.context as c (c.id)}
				<li class:reported={c.reported} class:gone={c.deleted}>
					<span class="ctx-who">{c.authorName ?? 'Group update'}</span>
					<span class="ctx-text">{c.text}</span>
					<span class="ctx-when">
						{new Date(c.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
					</span>
				</li>
			{/each}
		</ol>
		<p class="muted small">As the chat is now, so edits and deletions show.</p>
	</section>
{/if}

{#if r.details}
	<section class="glass box" aria-labelledby="details-title">
		<h2 id="details-title">What the reporter said</h2>
		<blockquote>{r.details}</blockquote>
	</section>
{/if}

{#if r.status !== 'open'}
	<section class="glass box" aria-labelledby="outcome-title">
		<h2 id="outcome-title">Outcome</h2>
		<p>
			{r.status === 'actioned' ? 'Actioned' : 'Dismissed'}{r.resolvedBy ? ` by ${r.resolvedBy}` : ''}{r.resolvedAt ? `, ${when(r.resolvedAt)}` : ''}
		</p>
		{#if r.note}<blockquote>{r.note}</blockquote>{/if}
	</section>
{/if}

<section class="glass box actions" aria-labelledby="actions-title">
	<h2 id="actions-title">{r.status === 'open' ? 'Act on it' : 'More'}</h2>
	<form id="act" method="POST" use:enhance={submit}>
		{#if r.status === 'open'}
			<TextField label="Note (what you did, or why it's fine)" name="note" bind:value={note} multiline rows={2} maxlength={2000} />
			{#if r.reporter}
				<label class="check">
					<input type="checkbox" name="tellReporter" bind:checked={tellReporter} />
					Tell {r.reporter.name} what happened (in Activity and by email, without the details)
				</label>
			{/if}
		{/if}
	</form>
	{#if r.status === 'open'}
		<div class="buttons">
			<Button type="submit" form="act" formaction="?/dismiss" variant="secondary" loading={busy === 'dismiss'}>Dismiss, nothing wrong</Button>
			<Button type="submit" form="act" formaction="?/resolve" variant="secondary" loading={busy === 'resolve'}>Close as handled</Button>
			{#if r.messageId && r.message && !r.message.deleted}
				<Button type="submit" form="act" formaction="?/deleteMessage" variant="danger" loading={busy === 'deleteMessage'}>Delete the message</Button>
			{/if}
			{#if r.reported && !r.reported.suspendedAt}
				<Button type="submit" form="act" formaction="?/suspend" variant="destructive" loading={busy === 'suspend'}>Suspend {r.reported.name}</Button>
			{/if}
		</div>
		<p class="muted small">“Close as handled” needs a note, e.g. that you contacted them. Every other action also closes the report.</p>
	{:else}
		<form method="POST" action="?/reopen" use:enhance={submit}>
			<Button type="submit" variant="secondary" loading={busy === 'reopen'}>Reopen the report</Button>
		</form>
	{/if}
	{#if r.reported?.suspendedAt}
		<form method="POST" action="?/unsuspend" use:enhance={submit}>
			<Button type="submit" variant="secondary" loading={busy === 'unsuspend'}>
				Unsuspend {r.reported.name} (suspended {when(r.reported.suspendedAt)})
			</Button>
		</form>
	{/if}
</section>

{#if r.reported}
	<section class="glass box" aria-labelledby="warn-title">
		<h2 id="warn-title">Warn {r.reported.name}</h2>
		<p class="muted small">From “the Availabliss team”, in their Activity, as a push and by email. They aren’t told who reported them.</p>
		<TextField label="Warning" hideLabel name="warning" form="act" bind:value={warning} multiline rows={3} maxlength={2000} />
		<div class="buttons">
			<Button type="submit" form="act" formaction="?/warn" variant="warn" loading={busy === 'warn'}>Send warning</Button>
		</div>
	</section>

	<section class="glass box danger-zone" aria-labelledby="delete-title">
		<h2 id="delete-title">Delete {r.reported.name}’s account</h2>
		<p class="muted small">
			Deletes the account and its data as if they’d done it themselves: they leave every group, groups they own pass to someone else, and their
			messages stay as from a deleted account. For repeated or serious abuse; suspending can be undone, this can’t.
		</p>
		<div class="buttons">
			<Button type="submit" form="act" formaction="?/deleteAccount" variant="destructive" loading={busy === 'deleteAccount'}>Delete account</Button>
		</div>
	</section>
{/if}

{#if r.others.length}
	<section class="glass box" aria-labelledby="others-title">
		<h2 id="others-title">Other reports about {r.reported?.name ?? 'them'}</h2>
		<ul class="others">
			{#each r.others as o (o.id)}
				<li>
					<a href="/admin/reports/{o.id}">{REPORT_REASON_LABELS[o.reason]}</a>
					<span class="muted">· {o.status} · {when(o.createdAt)}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.back {
		font-size: 14px;
		font-weight: 600;
		color: var(--accent-ink);
	}
	.head {
		margin: 12px 0 16px;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
	}
	h1 {
		font-size: 26px;
		font-weight: 800;
	}
	h2 {
		font-size: 13px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
	}
	h2.sub {
		margin-top: 10px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px;
	}
	.box {
		border-radius: 20px;
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 12px;
	}
	.grid .box {
		margin-bottom: 0;
	}
	.grid {
		margin-bottom: 12px;
	}
	.name {
		font-size: 17px;
		font-weight: 700;
	}
	.muted {
		color: var(--muted);
		font-size: 14px;
	}
	.small {
		font-size: 12px;
	}
	.tag {
		font-size: 12px;
		font-weight: 700;
		color: var(--warn-ink);
	}
	code {
		font-size: 12px;
		word-break: break-all;
	}
	blockquote {
		margin: 4px 0;
		padding: 10px 14px;
		border-left: 3px solid var(--line);
		background: var(--surface);
		border-radius: 10px;
		white-space: pre-wrap;
		word-break: break-word;
	}
	.files,
	.others {
		margin: 0;
		padding-left: 18px;
		font-size: 14px;
	}
	.files a,
	.others a {
		color: var(--accent-ink);
		font-weight: 600;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		font-size: 14px;
	}
	.context {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.context li {
		display: grid;
		grid-template-columns: 140px 1fr auto;
		gap: 10px;
		padding: 6px 10px;
		border-radius: 10px;
		font-size: 14px;
	}
	.context li.reported {
		background: var(--accent-soft);
		font-weight: 600;
	}
	.context li.gone .ctx-text {
		font-style: italic;
		color: var(--muted);
	}
	.ctx-who {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ctx-text {
		word-break: break-word;
	}
	.ctx-when {
		font-size: 12px;
		color: var(--muted);
	}
	@media (max-width: 639px) {
		.context li {
			grid-template-columns: 1fr;
			gap: 2px;
		}
	}
	.actions form + form {
		margin-top: 6px;
	}
</style>

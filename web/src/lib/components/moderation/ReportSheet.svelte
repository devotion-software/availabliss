<script lang="ts" module>
	/** What's being reported: a message (and so its author) or a person in a group. */
	export type ReportTarget =
		{ kind: 'message'; messageId: string; userId: string; name: string } | { kind: 'person'; userId: string; groupId: string; name: string };
</script>

<script lang="ts">
	import { REPORT_REASONS, type ReportReason } from '#lib/types';
	import { blocked, REPORT_REASON_LABELS } from '#lib/client/moderation.svelte';
	import { toasts } from '#lib/client/toast.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import TextField from '#lib/components/ui/TextField.svelte';
	import Toggle from '#lib/components/ui/Toggle.svelte';

	/** Report a message or a person: a reason, anything else to say, and optionally block them too. */
	interface Props {
		open: boolean;
		target: ReportTarget | null;
	}
	let { open = $bindable(), target }: Props = $props();

	const uid = $props.id();
	let reason = $state<ReportReason | null>(null);
	let details = $state('');
	let alsoBlock = $state(false);
	let sending = $state(false);
	let error = $state<string | null>(null);

	// Fresh each time it opens.
	$effect(() => {
		if (!open) return;
		reason = null;
		details = '';
		alsoBlock = false;
		error = null;
	});

	const alreadyBlocked = $derived(blocked.has(target?.userId));
	const title = $derived(target?.kind === 'message' ? 'Report message' : `Report ${target?.name ?? ''}`);

	async function send(e?: SubmitEvent) {
		e?.preventDefault();
		if (!target) return;
		if (!reason) {
			error = 'Choose a reason';
			return;
		}
		sending = true;
		error = null;
		try {
			const input = target.kind === 'message' ? { messageId: target.messageId } : { userId: target.userId, groupId: target.groupId };
			const result = await blocked.report(
				{ ...input, reason, details: details.trim() || undefined, block: alsoBlock && !alreadyBlocked ? true : undefined },
				target.userId
			);
			open = false;
			toasts.success(
				result.blocked && alsoBlock
					? `Thanks for reporting. We'll look at it within 24 hours. ${target.name} is blocked.`
					: "Thanks for reporting. We'll look at it within 24 hours."
			);
		} catch (err) {
			toasts.error(err);
		} finally {
			sending = false;
		}
	}
</script>

<Sheet bind:open {title} description="Tell us what's wrong. We won't tell {target?.name ?? 'them'} who reported it." width={440}>
	<form id="report-{uid}" class="form" onsubmit={send}>
		<div class="reasons glass" role="radiogroup" aria-label="Reason" aria-describedby={error ? `report-error-${uid}` : undefined}>
			{#each REPORT_REASONS as r (r)}
				<button type="button" role="radio" aria-checked={reason === r} class:sel={reason === r} onclick={() => ((reason = r), (error = null))}>
					<span>{REPORT_REASON_LABELS[r]}</span>
					{#if reason === r}<Icon name="check" size={18} />{/if}
				</button>
			{/each}
		</div>
		{#if error}<p class="error" id="report-error-{uid}" role="alert">{error}</p>{/if}

		<TextField label="Anything else we should know?" placeholder="Optional" bind:value={details} multiline rows={3} maxlength={1000} />

		{#if target && !alreadyBlocked}
			<div class="block">
				<span class="block-text" id="block-{uid}">
					<span class="block-label">Also block {target.name}</span>
					<span class="block-sub">You won't see their messages or get notifications from them</span>
				</span>
				<Toggle bind:checked={alsoBlock} labelledby="block-{uid}" />
			</div>
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" onclick={() => (open = false)}>Cancel</Button>
		<Button variant="danger" type="submit" form="report-{uid}" loading={sending}>Send report</Button>
	{/snippet}
</Sheet>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.reasons {
		border-radius: 18px;
		padding: 4px;
		display: flex;
		flex-direction: column;
	}
	.reasons button {
		min-height: 46px;
		padding: 8px 12px;
		border-radius: 14px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		text-align: left;
		font-size: 15px;
	}
	.reasons button + button {
		border-top: 1px solid var(--line);
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}
	.reasons .sel {
		font-weight: 600;
		color: var(--accent-ink);
	}
	.error {
		margin: -6px 4px 0;
		font-size: 13px;
		color: var(--warn-ink);
	}
	.block {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 4px;
	}
	.block-text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.block-label {
		font-size: 15px;
		font-weight: 600;
	}
	.block-sub {
		font-size: 12px;
		color: var(--muted);
	}
</style>

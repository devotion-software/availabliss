<script lang="ts">
	import type { BlockedUser } from '#lib/types';
	import { blocked, listBlocked } from '#lib/client/moderation.svelte';
	import { toasts } from '#lib/client/toast.svelte';
	import GlassPanel from '#lib/components/ui/GlassPanel.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';

	/** People you've blocked (from a group's member list or a report), each with Unblock. */
	let people = $state<BlockedUser[] | null>(null);
	let unblocking = $state<string | null>(null);

	// Reloaded whenever who's blocked changes, here or on another device.
	$effect(() => {
		void blocked.ids;
		listBlocked()
			.then((list) => (people = list))
			.catch(() => (people = []));
	});

	async function unblock(p: BlockedUser) {
		unblocking = p.id;
		try {
			await blocked.unblock(p.id);
			people = people?.filter((x) => x.id !== p.id) ?? null;
			toasts.success(`${p.name} is unblocked`);
		} catch (err) {
			toasts.error(err);
		} finally {
			unblocking = null;
		}
	}
</script>

<GlassPanel as="section" padding="16px" gap={10} aria-labelledby="blocked-title">
	<h2 class="eyebrow" id="blocked-title">Blocked people</h2>
	<p class="hint">You don't see their messages or get notifications from them. They aren't told, and you both stay in your groups.</p>
	{#if people === null}
		<div class="center"><Spinner /></div>
	{:else if !people.length}
		<p class="empty">You haven't blocked anyone.</p>
		<p class="hint">To block someone, use the menu next to their name in a group's member list.</p>
	{:else}
		<ul class="people">
			{#each people as p (p.id)}
				<li>
					<Avatar name={p.name} id={p.id} image={p.image} size={34} />
					<span class="who">
						<span class="name">{p.name}</span>
						{#if p.username}<span class="handle">@{p.username}</span>{/if}
					</span>
					<Button size="sm" variant="secondary" loading={unblocking === p.id} onclick={() => unblock(p)} aria-label="Unblock {p.name}">
						Unblock
					</Button>
				</li>
			{/each}
		</ul>
	{/if}
</GlassPanel>

<style>
	.hint {
		font-size: 13px;
		color: var(--muted);
	}
	.center {
		display: grid;
		place-items: center;
		padding: 8px;
	}
	.empty {
		font-size: 14px;
	}
	.people {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
	}
	li + li {
		border-top: 1px solid var(--line);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		font-size: 15px;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.handle {
		font-size: 12px;
		color: var(--muted);
	}
</style>

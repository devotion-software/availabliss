<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { invalidate, onNavigate } from '$app/navigation';
	import { live, type LivePayloads } from '#lib/client/live.svelte';
	import { activity } from '#lib/client/activity.svelte';
	import { unread } from '#lib/client/unread.svelte';
	import { blocked } from '#lib/client/moderation.svelte';
	import { newGroupSheet, upgradeSheet } from '#lib/client/ui-state.svelte';
	import Orbs from '#lib/components/ui/Orbs.svelte';
	import TabBar from '#lib/components/ui/TabBar.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import { toasts } from '#lib/client/toast.svelte';
	import UpgradeSheet from '#lib/components/plan/UpgradeSheet.svelte';

	let { data, children } = $props();

	// A short cross-fade between pages where the browser supports view transitions (and motion is welcome).
	onNavigate((navigation) => {
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// The new-group sheet validates with #lib/schemas (zod), so it's loaded the first
	// time it opens rather than with every /app page, then stays mounted. It mounts
	// closed and opens a tick later so the first open animates like the rest.
	let NewGroupSheet = $state<typeof import('#lib/components/groups/NewGroupSheet.svelte').default>();
	$effect(() => {
		if (!newGroupSheet.open || NewGroupSheet) return;
		newGroupSheet.open = false;
		import('#lib/components/groups/NewGroupSheet.svelte')
			.then(async (m) => {
				NewGroupSheet = m.default;
				await tick();
				newGroupSheet.open = true;
			})
			.catch(toasts.error);
	});

	$effect.pre(() => {
		activity.seed(data.notifications);
	});
	$effect(() => activity.listen());

	// Who you've blocked, for collapsing their messages; kept current from your other devices.
	$effect(() => {
		void data.user.id;
		blocked.load().catch(() => {});
		const off = blocked.listen();
		const offReconnect = live.onReconnect(() => blocked.load().catch(() => {}));
		return () => {
			off();
			offReconnect();
		};
	});

	// Unread chat counts: server counts from each groups load, patched by live chat events.
	$effect.pre(() => unread.seed(data.groups));
	$effect(() => {
		const me = data.user.id;
		return live.on(['message.created', 'message.receipts'], (e) => {
			if (e.type === 'message.created') {
				const message = e.payload as LivePayloads['message.created'];
				if (!blocked.has(message.authorId)) unread.onMessage(message, me);
			} else unread.onReceipts(e.groupId, e.payload as LivePayloads['message.receipts'], me);
		});
	});

	// Keep group badges (matches, replies needed) fresh. Bursts of events collapse
	// into one refetch. Group pages don't rerun their own loads when this does.
	$effect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const refresh = () => {
			clearTimeout(timer);
			timer = setTimeout(() => invalidate('app:groups'), 600);
		};
		const off = live.on(
			['group.updated', 'member.changed', 'proposal.created', 'proposal.updated', 'proposal.confirmed', 'availability.changed'],
			refresh
		);
		// Events sent while the stream was down are lost: refetch groups and activity.
		const offReconnect = live.onReconnect(() => invalidate('app:groups'));
		return () => {
			off();
			offReconnect();
			clearTimeout(timer);
		};
	});

	const path = $derived(page.url.pathname);
	// The main tab bar stays on every app screen, inside groups too.
	const mainTabs = $derived(!/\/events\/new$/.test(path));
	const tabs = $derived([
		{ href: '/app', label: 'Groups', icon: 'groups' as const, current: path === '/app' || /^\/app\/(groups|proposals)\//.test(path) },
		{ href: '/app/my-time', label: 'My time', icon: 'calendar' as const, current: path.startsWith('/app/my-time') },
		{
			href: '/app/activity',
			label: 'Activity',
			icon: 'bell' as const,
			current: path.startsWith('/app/activity'),
			badge: (activity.seeded ? activity.unread : data.notifications.unread) > 0
		},
		{
			href: '/app/settings',
			label: 'You',
			icon: 'user' as const,
			current: path.startsWith('/app/settings') || path.startsWith('/app/calendars')
		}
	]);
</script>

<Orbs />
<div class="shell" class:with-tabs={mainTabs}>
	<AppHeader user={data.user} />
	<main id="main">
		{@render children()}
	</main>
</div>
{#if mainTabs}
	<TabBar label="Main" {tabs} />
{/if}
{#if NewGroupSheet}
	<NewGroupSheet bind:open={newGroupSheet.open} user={data.user} basedOn={newGroupSheet.basedOn} />
{/if}
<UpgradeSheet bind:open={upgradeSheet.open} user={data.user} reason={upgradeSheet.reason} />

<style>
	.shell {
		position: relative;
		z-index: 1;
		max-width: 1440px;
		margin: 0 auto;
		padding: max(20px, env(safe-area-inset-top)) var(--gutter) 32px;
		display: flex;
		flex-direction: column;
		gap: 20px;
		min-height: 100dvh;
	}
	.shell.with-tabs {
		padding-bottom: calc(var(--tabbar-space) + env(safe-area-inset-bottom));
	}
	main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	@media (min-width: 900px) {
		.shell {
			--gutter: 24px;
		}
		.shell.with-tabs {
			padding-bottom: 32px;
		}
	}
</style>

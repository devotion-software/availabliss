<script lang="ts">
	import { page } from '$app/state';
	import Logo from '#lib/components/ui/Logo.svelte';

	let { data, children } = $props();
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>

<div class="admin">
	<header class="bar">
		<a class="brand" href="/admin/reports"><Logo size={22} /> <span>Admin</span></a>
		<nav aria-label="Admin">
			<a href="/admin/reports" aria-current={page.url.pathname.startsWith('/admin/reports') ? 'page' : undefined}>
				Reports{#if data.openReports}<span class="count" aria-label="{data.openReports} open">{data.openReports}</span>{/if}
			</a>
		</nav>
		<span class="who">{data.staffName}</span>
		<a class="back" href="/app">Back to the app</a>
	</header>
	<main>{@render children()}</main>
</div>

<style>
	.admin :global(a) {
		text-decoration: none;
		color: inherit;
	}
	.admin {
		min-height: 100dvh;
		background: var(--bg);
		color: var(--ink);
	}
	.bar {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 12px 20px;
		border-bottom: 1px solid var(--line);
		background: var(--surface);
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-weight: 700;
	}
	nav {
		flex: 1;
		display: flex;
		gap: 4px;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		border-radius: 999px;
		font-size: 14px;
		font-weight: 600;
		color: var(--muted);
	}
	nav a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent-ink);
	}
	.count {
		min-width: 20px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--warn-ink);
		color: var(--bg);
		font-size: 12px;
		text-align: center;
	}
	.who {
		font-size: 13px;
		color: var(--muted);
	}
	.back {
		font-size: 13px;
		font-weight: 600;
		color: var(--accent-ink);
	}
	main {
		max-width: 1000px;
		margin: 0 auto;
		padding: 20px 16px 48px;
	}
	@media (max-width: 639px) {
		.who {
			display: none;
		}
	}
</style>

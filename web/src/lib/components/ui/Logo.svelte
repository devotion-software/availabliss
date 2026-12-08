<script lang="ts">
	/**
	 * The brand mark: a ring-clock with a heart on top, on a soft rounded tile. Follows the app's colour scheme.
	 * The markup is availabliss-light/-dark.svg inline (colours as CSS variables), so the heart can pulse on its own.
	 */
	interface Props {
		size?: number;
		/** Show the "Availabliss" word mark beside it. */
		wordmark?: boolean;
		/** Gently breathe (landing hero). Off under reduced motion. */
		animated?: boolean;
		label?: string;
	}
	let { size = 34, wordmark = false, animated = false, label }: Props = $props();
	const uid = $props.id();
	const gapId = `ring-gap-${uid}`;
	const heartPath = 'M12 21C4 15.5 1 11 3 7C4.6 3.8 9 3.4 12 7C15 3.4 19.4 3.8 21 7C23 11 20 15.5 12 21Z';
</script>

<span class="logo" style:--size="{size}px">
	<svg
		class="brand-mark"
		class:animated
		width={size}
		height={size}
		viewBox="0 0 120 120"
		role={label ? 'img' : undefined}
		aria-label={label}
		aria-hidden={label ? undefined : 'true'}
	>
		<defs>
			<mask id={gapId} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
				<rect width="120" height="120" fill="#FFFFFF" />
				<path transform="translate(45.3 20.4) scale(1.222)" d={heartPath} fill="#000000" stroke="#000000" stroke-width="3.3" />
			</mask>
		</defs>
		<rect class="bg" width="120" height="120" rx="28" />
		<circle class="ring" cx="60" cy="66" r="28" fill="none" stroke-width="8" mask="url(#{gapId})" />
		<g transform="translate(45.3 20.4) scale(1.222)">
			<path class="heart" d={heartPath} />
		</g>
		<path
			class="hands"
			d="M60 52V66L70 72"
			fill="none"
			stroke-width="5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<circle class="hub" cx="60" cy="66" r="3.5" />
	</svg>
	{#if wordmark}<span class="word">Availabliss</span>{/if}
</span>

<style>
	.logo {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		--logo-bg: #dff5f8;
		--logo-ring: #0e8197;
		--logo-heart: #e0445a;
		--logo-hand: #0e8197;
	}
	:global(:root[data-scheme='dark']) .logo {
		--logo-bg: #1e1b2e;
		--logo-ring: #3cc4d8;
		--logo-heart: #ffffff;
		--logo-hand: #ffffff;
	}
	.word {
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: -0.025em;
		font-size: calc(var(--size) * 0.6);
		color: var(--ink);
	}
	svg {
		flex: none;
	}
	.bg {
		fill: var(--logo-bg);
	}
	.ring {
		stroke: var(--logo-ring);
	}
	.heart {
		fill: var(--logo-heart);
		transform-box: fill-box;
		transform-origin: 50% 60%;
	}
	.hands {
		stroke: var(--logo-hand);
	}
	.hub {
		fill: var(--logo-hand);
	}
	.animated {
		transform-origin: center;
		animation: breathe 7s ease-in-out infinite;
	}
	.animated .heart {
		animation: pulse 3.5s ease-in-out infinite;
	}
	@keyframes breathe {
		50% {
			transform: scale(1.035);
		}
	}
	@keyframes pulse {
		0%,
		60%,
		100% {
			transform: scale(1);
		}
		70% {
			transform: scale(1.14);
		}
		80% {
			transform: scale(0.98);
		}
		88% {
			transform: scale(1.08);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.animated,
		.animated .heart {
			animation: none;
		}
	}
</style>

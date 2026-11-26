<script lang="ts">
	import type { Member } from '#lib/types';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import Icon, { type IconName } from '#lib/components/ui/Icon.svelte';

	/**
	 * What you can do to a member: change the name they go by in the group (your own, or as an admin
	 * anyone's), as an admin change another member's role or remove them, and for anyone else, report
	 * or block them.
	 */
	interface Props {
		open: boolean;
		member: Member;
		/** Whether it's you. */
		isMe: boolean;
		/** Whether you can change their role and remove them. */
		canManage: boolean;
		/** Whether you can rename them (yourself, or anyone as an admin). */
		canRename?: boolean;
		/** Whether you've blocked them. */
		isBlocked?: boolean;
		onrename: () => void;
		onrole: (role: 'admin' | 'member') => void;
		onremove: () => void;
		onreport?: () => void;
		onblock?: () => void;
		onunblock?: () => void;
	}
	let {
		open = $bindable(),
		member,
		isMe,
		canManage,
		canRename = true,
		isBlocked = false,
		onrename,
		onrole,
		onremove,
		onreport,
		onblock,
		onunblock
	}: Props = $props();

	type Action = { label: string; sub: string; icon: IconName; run: () => void; danger?: boolean };
	const actions = $derived<Action[]>([
		...(canRename
			? ([
					{
						label: 'Change name in group',
						sub: isMe ? 'How this group sees you' : 'The name this group sees them by',
						icon: 'pencil',
						run: onrename
					}
				] satisfies Action[])
			: []),
		...(canManage
			? ([
					member.role === 'admin'
						? { label: 'Make a member', sub: 'They can no longer change timing or manage people', icon: 'user', run: () => onrole('member') }
						: { label: 'Make an admin', sub: 'They can change timing, invite and set replies', icon: 'shield', run: () => onrole('admin') },
					{ label: 'Remove from group', sub: 'Their busy times stop counting', icon: 'trash', run: onremove, danger: true }
				] satisfies Action[])
			: []),
		...(!isMe && isBlocked && onunblock
			? ([
					{ label: `Unblock ${member.name}`, sub: 'See their messages and get notifications from them again', icon: 'user', run: onunblock }
				] satisfies Action[])
			: []),
		...(!isMe && !isBlocked && onblock
			? ([
					{ label: `Block ${member.name}`, sub: "Hide their messages and notifications. They aren't told", icon: 'lock', run: onblock, danger: true }
				] satisfies Action[])
			: []),
		...(!isMe && onreport
			? ([
					{ label: `Report ${member.name}…`, sub: "Tell us about something they've done", icon: 'flag', run: onreport, danger: true }
				] satisfies Action[])
			: [])
	]);
</script>

<Sheet bind:open title={isMe ? `${member.name} (you)` : member.name} width={400}>
	<div class="actions">
		{#each actions as a (a.label)}
			<button
				type="button"
				class:danger={a.danger}
				onclick={() => {
					open = false;
					a.run();
				}}
			>
				<Icon name={a.icon} size={18} />
				<span class="text">
					<span class="label">{a.label}</span>
					<span class="sub">{a.sub}</span>
				</span>
			</button>
		{/each}
	</div>
</Sheet>

<style>
	.actions {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	button {
		min-height: 56px;
		border-radius: 16px;
		border: 1px solid var(--glass-border);
		background: var(--surface);
		padding: 8px 14px;
		display: flex;
		align-items: center;
		gap: 12px;
		text-align: left;
	}
	.danger {
		color: var(--warn-ink);
	}
	.text {
		display: flex;
		flex-direction: column;
	}
	.label {
		font-size: 15px;
		font-weight: 600;
	}
	.sub {
		font-size: 12px;
		color: var(--muted);
	}
</style>

import { ActionIcon, Group, Text } from '@mantine/core';
import { IconArrowLeft, IconDots, IconLayoutGrid } from '@tabler/icons-react';

import { useMobileNavStore } from './mobileNavStore';

export function MobileTopBar({
	title,
	onMenu,
}: {
	title: string;
	onMenu?: () => void;
}) {
	const view = useMobileNavStore((state) => state.view);
	const back = useMobileNavStore((state) => state.back);
	const go = useMobileNavStore((state) => state.go);

	return (
		<Group h={48} px="sm" justify="space-between" wrap="nowrap" style={{ borderBottom: '1px solid var(--xos-shell-border)' }}>
			<ActionIcon
				variant="subtle"
				size={44}
				aria-label="Назад"
				onClick={() => (view === 'home' ? undefined : back())}
			>
				<IconArrowLeft size={22} />
			</ActionIcon>
			<Text fw={600} lineClamp={1} style={{ flex: 1, textAlign: 'center' }}>
				{title}
			</Text>
			{view === 'app' ? (
				<Group gap={0} wrap="nowrap">
					<ActionIcon variant="subtle" size={44} aria-label="Меню" onClick={onMenu}>
						<IconDots size={22} />
					</ActionIcon>
					<ActionIcon variant="subtle" size={44} aria-label="Открытые" onClick={() => go('switcher')}>
						<IconLayoutGrid size={22} />
					</ActionIcon>
				</Group>
			) : (
				<span style={{ width: 44 }} />
			)}
		</Group>
	);
}

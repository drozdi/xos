import { Badge, UnstyledButton, Text } from '@mantine/core';
import {
	IconApps,
	IconBell,
	IconHome,
	IconLayoutGrid,
	IconSearch,
} from '@tabler/icons-react';

import { useShellNotifications } from '@/core/notifications/shellNotificationsStore';
import { useWmStore } from '@/core/windowManager/useWmStore';

import { useMobileNavStore, type MobileView } from './mobileNavStore';

const ITEMS: Array<{ view: MobileView | 'search'; label: string; icon: typeof IconHome }> = [
	{ view: 'home', label: 'Домой', icon: IconHome },
	{ view: 'library', label: 'Приложения', icon: IconApps },
	{ view: 'search', label: 'Поиск', icon: IconSearch },
	{ view: 'notifications', label: 'Уведомления', icon: IconBell },
	{ view: 'switcher', label: 'Открытые', icon: IconLayoutGrid },
];

export function MobileBottomNav() {
	const view = useMobileNavStore((state) => state.view);
	const go = useMobileNavStore((state) => state.go);
	const unread = useShellNotifications((state) => state.items.filter((item) => !item.read).length);
	const openCount = useWmStore(
		(state) => Object.values(state.windows).filter((window) => window.shellRole !== 'widget').length,
	);

	return (
		<nav className="xos-mobile-bottom">
			{ITEMS.map((item) => {
				const Icon = item.icon;
				const active = item.view !== 'search' && view === item.view;
				const badge = item.view === 'notifications' ? unread : item.view === 'switcher' ? openCount : 0;
				return (
					<UnstyledButton
						key={item.view}
						onClick={() => {
							if (item.view === 'search') {
								window.dispatchEvent(new Event('xos-open-search'));
								return;
							}
							go(item.view);
						}}
						style={{
							display: 'flex',
							flexDirection: 'column',
							alignItems: 'center',
							justifyContent: 'center',
							gap: 2,
							color: active ? 'var(--mantine-color-blue-filled)' : 'inherit',
							position: 'relative',
						}}
					>
						<Icon size={22} />
						<Text size="xs">{item.label}</Text>
						{badge > 0 ? (
							<Badge size="xs" circle style={{ position: 'absolute', top: 4, right: '22%' }}>
								{badge}
							</Badge>
						) : null}
					</UnstyledButton>
				);
			})}
		</nav>
	);
}

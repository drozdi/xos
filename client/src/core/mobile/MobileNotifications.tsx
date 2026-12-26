import { Button, Stack, Text, UnstyledButton } from '@mantine/core';

import { useAppManager } from '@/core/appManager/useAppManager';
import { useShellNotifications } from '@/core/notifications/shellNotificationsStore';

import { useMobileNavStore } from './mobileNavStore';

export function MobileNotifications() {
	const items = useShellNotifications((state) => state.items);
	const markRead = useShellNotifications((state) => state.markRead);
	const markAllRead = useShellNotifications((state) => state.markAllRead);
	const launchApp = useAppManager((state) => state.launchApp);
	const openWindow = useMobileNavStore((state) => state.openWindow);

	return (
		<Stack p="md" gap="sm">
			<Button size="xs" variant="light" onClick={() => markAllRead()}>
				Прочитать все
			</Button>
			{items.length === 0 ? <Text c="dimmed">Нет уведомлений</Text> : null}
			{items.map((item) => (
				<UnstyledButton
					key={item.id}
					onClick={() => {
						markRead(item.id);
						if (!item.launch) {
							return;
						}
						void launchApp(item.launch.appId, {
							instanceKey: item.launch.instanceKey,
							props: item.launch.props,
						}).then((windowId) => {
							if (windowId) {
								openWindow(windowId);
							}
						});
					}}
					style={{ textAlign: 'left', minHeight: 48 }}
				>
					<Text fw={item.read ? 400 : 600}>{item.title}</Text>
					{item.body ? (
						<Text size="sm" c="dimmed">
							{item.body}
						</Text>
					) : null}
				</UnstyledButton>
			))}
		</Stack>
	);
}

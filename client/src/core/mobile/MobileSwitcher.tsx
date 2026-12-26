import { Button, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useRef } from 'react';

import { getWindowApi } from '@/core/windowManager/windowApiRegistry';
import { useWmStore } from '@/core/windowManager/useWmStore';

import { useMobileNavStore } from './mobileNavStore';

export function MobileSwitcher() {
	const windows = useWmStore((state) =>
		Object.values(state.windows).filter((window) => window.shellRole !== 'widget'),
	);
	const openWindow = useMobileNavStore((state) => state.openWindow);
	const startY = useRef(0);

	const closeWindow = (windowId: string) => {
		void getWindowApi(windowId)?.close();
		useWmStore.getState().closeWindow(windowId);
	};

	return (
		<Stack p="md" gap="sm">
			<Group justify="space-between">
				<Text fw={600}>Открытые</Text>
				<Button
					size="xs"
					variant="light"
					onClick={() => {
						for (const window of windows) {
							closeWindow(window.id);
						}
					}}
				>
					Закрыть все
				</Button>
			</Group>
			{windows.length === 0 ? <Text c="dimmed">Нет открытых приложений</Text> : null}
			{windows.map((window) => (
				<UnstyledButton
					key={window.id}
					onPointerDown={(event) => {
						startY.current = event.clientY;
					}}
					onPointerUp={(event) => {
						if (startY.current - event.clientY > 60) {
							closeWindow(window.id);
							return;
						}
						openWindow(window.id);
					}}
					style={{
						minHeight: 72,
						padding: 12,
						border: '1px solid var(--xos-shell-border)',
						borderRadius: 8,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
					}}
				>
					<Text>{window.title}</Text>
					<Button
						size="compact-xs"
						variant="subtle"
						onClick={(event) => {
							event.stopPropagation();
							closeWindow(window.id);
						}}
					>
						×
					</Button>
				</UnstyledButton>
			))}
		</Stack>
	);
}

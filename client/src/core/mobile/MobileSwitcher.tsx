import { Button, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMemo, useRef } from 'react';

import { getWindowApi } from '@/core/windowManager/windowApiRegistry';
import { useWmStore } from '@/core/windowManager/useWmStore';

import { useMobileNavStore } from './mobileNavStore';

export function MobileSwitcher() {
	const windowMap = useWmStore((state) => state.windows);
	const windows = useMemo(
		() => Object.values(windowMap).filter((window) => window.shellRole !== 'widget'),
		[windowMap],
	);
	const openWindow = useMobileNavStore((state) => state.openWindow);
	const startY = useRef(0);

	const closeWindow = (windowId: string) => {
		const api = getWindowApi(windowId);
		if (api) {
			void api.close();
			return;
		}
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
				<div
					key={window.id}
					style={{
						minHeight: 72,
						padding: 12,
						border: '1px solid var(--xos-shell-border)',
						borderRadius: 8,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						gap: 8,
					}}
				>
					<UnstyledButton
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
							flex: 1,
							minHeight: 48,
							textAlign: 'left',
						}}
					>
						<Text>{window.title}</Text>
					</UnstyledButton>
					<Button
						size="compact-md"
						variant="subtle"
						aria-label={`Закрыть ${window.title}`}
						onPointerDown={(event) => event.stopPropagation()}
						onPointerUp={(event) => event.stopPropagation()}
						onClick={(event) => {
							event.stopPropagation();
							closeWindow(window.id);
						}}
						style={{ minWidth: 44, minHeight: 44 }}
					>
						×
					</Button>
				</div>
			))}
		</Stack>
	);
}

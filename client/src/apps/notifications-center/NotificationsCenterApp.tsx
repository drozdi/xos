import { Button, Group, Modal, ScrollArea, SegmentedControl, Stack, Switch, Text, TextInput } from '@mantine/core';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';

import { userDataApi } from '@/core/api/endpoints/userData';

import { useAppManager } from '@/core/appManager/useAppManager';
import {
	useShellNotifications,
	type ShellNotificationKind,
} from '@/core/notifications/shellNotificationsStore';

const SOURCES: Array<{ id: 'all' | ShellNotificationKind; label: string }> = [
	{ id: 'all', label: 'Все' },
	{ id: 'todo_due', label: 'Задачи' },
	{ id: 'board_due', label: 'Доска' },
	{ id: 'inbox', label: 'Почта' },
	{ id: 'calendar_reminder', label: 'Календарь' },
	{ id: 'local_reminder', label: 'Напоминания' },
];

function dayLabel(value: string): string {
	const day = dayjs(value);
	if (day.isSame(dayjs(), 'day')) {
		return 'Сегодня';
	}
	if (day.isSame(dayjs().subtract(1, 'day'), 'day')) {
		return 'Вчера';
	}
	return 'Ранее';
}

export default function NotificationsCenterApp() {
	const launchApp = useAppManager((s) => s.launchApp);
	const items = useShellNotifications((s) => s.items);
	const markRead = useShellNotifications((s) => s.markRead);
	const markAllRead = useShellNotifications((s) => s.markAllRead);
	const remove = useShellNotifications((s) => s.remove);
	const snooze = useShellNotifications((s) => s.snooze);
	const [query, setQuery] = useState('');
	const [mode, setMode] = useState('all');
	const [source, setSource] = useState<'all' | ShellNotificationKind>('all');
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [prefs, setPrefs] = useState<Record<string, boolean>>({});

	useEffect(() => {
		void userDataApi.getOptional('notifications.prefs').then((row) => {
			if (row?.value && typeof row.value === 'object') {
				setPrefs(row.value as Record<string, boolean>);
			}
		});
	}, []);

	const visible = useMemo(() => {
		const needle = query.trim().toLocaleLowerCase('ru');
		return items.filter((item) => {
			if (prefs[item.kind] === false) {
				return false;
			}
			if (source !== 'all' && item.kind !== source) {
				return false;
			}
			const snoozed = item.snoozedUntil && dayjs(item.snoozedUntil).isAfter(dayjs());
			if (mode === 'unread' && item.read) {
				return false;
			}
			if (mode === 'snoozed' && !snoozed) {
				return false;
			}
			if (mode !== 'snoozed' && snoozed) {
				return false;
			}
			if (!needle) {
				return true;
			}
			return `${item.title} ${item.body ?? ''}`.toLocaleLowerCase('ru').includes(needle);
		});
	}, [items, mode, prefs, query, source]);

	return (
		<Group align="stretch" gap="md" p="md" h="100%" wrap="nowrap">
			<Stack gap={4} w={180}>
				{SOURCES.map((item) => (
					<Button
						key={item.id}
						variant={source === item.id ? 'filled' : 'subtle'}
						justify="space-between"
						onClick={() => setSource(item.id)}
					>
						{item.label}
					</Button>
				))}
			</Stack>
			<Stack gap="sm" style={{ flex: 1, minWidth: 0 }}>
				<Group>
					<TextInput
						placeholder="Поиск"
						value={query}
						onChange={(event) => setQuery(event.currentTarget.value)}
						style={{ flex: 1 }}
					/>
					<SegmentedControl
						value={mode}
						onChange={setMode}
						data={[
							{ value: 'all', label: 'Все' },
							{ value: 'unread', label: 'Непрочитанные' },
							{ value: 'snoozed', label: 'Отложенные' },
						]}
					/>
					<Button variant="light" onClick={markAllRead}>
						Прочитать все
					</Button>
					<Button variant="light" onClick={() => setSettingsOpen(true)}>
						Настройки
					</Button>
				</Group>
				<ScrollArea style={{ flex: 1 }}>
					<Stack gap="xs">
						{visible.map((item) => (
							<Stack key={item.id} gap={4} p="xs" style={{ borderBottom: '1px solid var(--xos-shell-border)' }}>
								<Text size="xs" c="dimmed">
									{dayLabel(item.createdAt)}
								</Text>
								<Text fw={item.read ? 400 : 600}>{item.title}</Text>
								{item.body ? (
									<Text size="sm" c="dimmed">
										{item.body}
									</Text>
								) : null}
								<Group gap="xs">
									<Button
										size="compact-xs"
										onClick={() => {
											markRead(item.id);
											if (item.launch) {
												void launchApp(item.launch.appId, {
													instanceKey: item.launch.instanceKey,
													props: item.launch.props,
												});
											}
										}}
									>
										Открыть
									</Button>
									<Button size="compact-xs" variant="light" onClick={() => snooze(item.id, 15)}>
										На 15 мин
									</Button>
									<Button size="compact-xs" variant="light" onClick={() => snooze(item.id, 60)}>
										На час
									</Button>
									<Button size="compact-xs" variant="light" onClick={() => snooze(item.id, 24 * 60)}>
										Завтра
									</Button>
									<Button size="compact-xs" variant="subtle" color="red" onClick={() => remove(item.id)}>
										Удалить
									</Button>
								</Group>
							</Stack>
						))}
						{visible.length === 0 ? <Text c="dimmed">Пусто</Text> : null}
					</Stack>
				</ScrollArea>
			</Stack>
		<Modal opened={settingsOpen} onClose={() => setSettingsOpen(false)} title="Источники">
				<Stack gap="xs">
					{SOURCES.filter((item) => item.id !== 'all').map((item) => (
						<Switch
							key={item.id}
							label={item.label}
							checked={prefs[item.id] !== false}
							onChange={(event) => {
								const next = { ...prefs, [item.id]: event.currentTarget.checked };
								setPrefs(next);
								void userDataApi.upsert({ code: 'notifications.prefs', value: next });
							}}
						/>
					))}
				</Stack>
			</Modal>
		</Group>
	);
}

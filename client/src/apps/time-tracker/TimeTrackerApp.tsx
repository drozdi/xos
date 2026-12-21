import { Button, Group, NumberInput, RingProgress, Select, Stack, Tabs, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { todoApi } from '@/core/api/endpoints/todoApi';
import { useAuthStore } from '@/core/auth/authStore';
import { formatDayKey, isHabitListTitle } from '@/features/habits/habitUtils';
import {
	loadSessions,
	loadSettings,
	saveSessions,
	saveSettings,
	type TimeTrackerSession,
} from '@/features/time-tracker/timeTrackerStorage';
import { elapsedMs, useTimeTrackerStore } from '@/features/time-tracker/timeTrackerStore';
import { requestAccountList } from '@inccom/entities/account/api/account';
import { requestCategoryList } from '@inccom/entities/transaction-category/api/transaction-category';
import { requestTransactionCreate } from '@inccom/entities/transaction/api/transaction';
import { canAccessInccomFromRoles } from '@inccom/inccomAccess';

function beep(): void {
	const context = new AudioContext();
	const oscillator = context.createOscillator();
	oscillator.connect(context.destination);
	oscillator.start();
	window.setTimeout(() => {
		oscillator.stop();
		void context.close();
	}, 400);
}

export default function TimeTrackerApp() {
	const active = useTimeTrackerStore();
	const [now, setNow] = useState(Date.now());
	const [sessions, setSessions] = useState<TimeTrackerSession[]>([]);
	const [lists, setLists] = useState<Array<{ value: string; label: string }>>([]);
	const [items, setItems] = useState<Array<{ value: string; label: string }>>([]);
	const [habitId, setHabitId] = useState<string | null>(null);
	const [habitGoal, setHabitGoal] = useState(25);
	const [accountId, setAccountId] = useState<string | null>(null);
	const [categoryId, setCategoryId] = useState<string | null>(null);
	const [accounts, setAccounts] = useState<Array<{ value: string; label: string }>>([]);
	const [categories, setCategories] = useState<Array<{ value: string; label: string }>>([]);
	const [draftMinutes, setDraftMinutes] = useState(25);
	const roles = useAuthStore((s) => s.user?.roles);

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 500);
		void loadSessions().then(setSessions);
		void loadSettings().then((settings) => {
			setHabitId(settings.habitId);
			setHabitGoal(settings.habitGoal);
		});
		void todoApi.lists().then((rows) => {
			setLists(rows.map((row) => ({ value: String(row.id), label: row.title })));
		});
		if (canAccessInccomFromRoles(roles)) {
			void requestAccountList({ limit: 50, offset: 0 }).then((result) => {
				setAccounts(result.items.map((item) => ({ value: String(item.id), label: item.label })));
			});
		}
		return () => window.clearInterval(timer);
	}, [roles]);

	useEffect(() => {
		if (!active.todoListId) {
			setItems([]);
			return;
		}
		void todoApi.detail(active.todoListId).then((list) => {
			setItems((list.items ?? []).map((item) => ({ value: String(item.id), label: item.text })));
		});
	}, [active.todoListId]);

	useEffect(() => {
		if (!accountId) {
			setCategories([]);
			return;
		}
		void requestCategoryList({ accountId: Number(accountId), limit: 200, offset: 0 }).then((result) => {
			setCategories(result.items.map((item) => ({ value: String(item.id), label: item.label })));
		});
	}, [accountId]);

	const elapsed = elapsedMs(active, now);
	const remain = active.mode === 'pomodoro' ? Math.max(0, active.durationMs - elapsed) : elapsed;

	const persistSessions = async (next: TimeTrackerSession[]) => {
		setSessions(next);
		await saveSessions(next);
	};

	const finish = async () => {
		if (!active.startedAt && active.pausedElapsedMs === 0) {
			return;
		}
		const durationSec = Math.round(elapsedMs(active, Date.now()) / 1000);
		const session: TimeTrackerSession = {
			id: crypto.randomUUID(),
			startedAt: new Date(Date.now() - durationSec * 1000).toISOString(),
			endedAt: new Date().toISOString(),
			durationSec,
			mode: active.mode,
			todoListId: active.todoListId ?? undefined,
			todoItemId: active.todoItemId ?? undefined,
			todoLabel: active.todoLabel || undefined,
			projectTag: active.projectTag,
			hourlyRate: active.hourlyRate || undefined,
		};
		const next = [session, ...sessions];
		await persistSessions(next);
		active.set({ startedAt: null, pausedElapsedMs: 0, phase: 'idle' });
		if (active.mode === 'pomodoro') {
			beep();
		}
		if (habitId) {
			const today = formatDayKey(new Date());
			const minutes =
				next.filter((item) => item.startedAt.slice(0, 10) === today).reduce((sum, item) => sum + item.durationSec, 0) /
				60;
			if (minutes >= habitGoal) {
				const list = await todoApi.detail(Number(habitId));
				const habitItems = [...(list.items ?? [])];
				const existing = habitItems.find((item) => item.due_at?.slice(0, 10) === today);
				if (existing) {
					existing.done = true;
				} else {
					habitItems.push({ text: today, done: true, due_at: `${today}T12:00:00` });
				}
				await todoApi.update(list.id!, {
					title: list.title,
					color: list.color,
					notes_md: list.notes_md,
					items: habitItems.map((item) => ({
						id: item.id,
						text: item.text,
						done: item.done,
						due_at: item.due_at ?? null,
					})),
				});
				notifications.show({ color: 'green', message: 'Привычка отмечена' });
			}
		}
	};

	useEffect(() => {
		if (active.mode !== 'pomodoro' || !active.startedAt || remain > 0) {
			return;
		}
		void finish();
		// Finish once when the countdown reaches zero.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [remain, active.startedAt, active.mode]);

	const byDay = useMemo(() => {
		const map = new Map<string, number>();
		for (const session of sessions) {
			const day = session.startedAt.slice(0, 10);
			map.set(day, (map.get(day) ?? 0) + session.durationSec);
		}
		return [...map.entries()].map(([day, seconds]) => ({ day, minutes: Math.round(seconds / 60) }));
	}, [sessions]);

	const unpaidByProject = useMemo(() => {
		const map = new Map<string, TimeTrackerSession[]>();
		for (const session of sessions) {
			if (session.inccomTransactionId || !session.projectTag) {
				continue;
			}
			const rows = map.get(session.projectTag) ?? [];
			rows.push(session);
			map.set(session.projectTag, rows);
		}
		return [...map.entries()];
	}, [sessions]);

	const markTodoDone = async () => {
		if (!active.todoListId || !active.todoItemId) {
			return;
		}
		const list = await todoApi.detail(active.todoListId);
		await todoApi.update(list.id!, {
			title: list.title,
			color: list.color,
			notes_md: list.notes_md,
			items: (list.items ?? []).map((item) => ({
				id: item.id,
				text: item.text,
				done: item.id === active.todoItemId ? true : item.done,
				due_at: item.due_at ?? null,
			})),
		});
		notifications.show({ color: 'green', message: 'Задача отмечена выполненной' });
	};

	return (
		<Tabs defaultValue="timer" p="md">
			<Tabs.List>
				<Tabs.Tab value="timer">Таймер</Tabs.Tab>
				<Tabs.Tab value="journal">Журнал</Tabs.Tab>
				<Tabs.Tab value="stats">Аналитика</Tabs.Tab>
			</Tabs.List>
			<Tabs.Panel value="timer" pt="md">
				<Stack align="center" gap="sm">
					<RingProgress
						sections={[{ value: active.mode === 'pomodoro' ? (elapsed / active.durationMs) * 100 : 100, color: 'blue' }]}
						label={
							<Text ta="center">
								{Math.floor(remain / 60000)}:{String(Math.floor((remain / 1000) % 60)).padStart(2, '0')}
							</Text>
						}
					/>
					<Group>
						<Button variant={active.mode === 'pomodoro' ? 'filled' : 'light'} onClick={() => active.set({ mode: 'pomodoro' })}>
							Помодоро
						</Button>
						<Button variant={active.mode === 'stopwatch' ? 'filled' : 'light'} onClick={() => active.set({ mode: 'stopwatch' })}>
							Секундомер
						</Button>
					</Group>
					<Select
						placeholder="Список задач"
						data={lists}
						value={active.todoListId ? String(active.todoListId) : null}
						onChange={(value) => active.set({ todoListId: value ? Number(value) : null, todoItemId: null, todoLabel: '' })}
					/>
					<Select
						placeholder="Задача"
						data={items}
						value={active.todoItemId ? String(active.todoItemId) : null}
						onChange={(value, option) =>
							active.set({ todoItemId: value ? Number(value) : null, todoLabel: option?.label ?? '' })
						}
					/>
					<Select
						placeholder="Привычка"
						data={lists.filter((item) => isHabitListTitle(item.label))}
						value={habitId}
						onChange={(value) => {
							setHabitId(value);
							void saveSettings({ habitId: value, habitGoal });
						}}
					/>
					<NumberInput
						label="Цель, мин"
						value={habitGoal}
						onChange={(value) => {
							const next = Number(value) || 0;
							setHabitGoal(next);
							void saveSettings({ habitId, habitGoal: next });
						}}
					/>
					<NumberInput
						label="Ставка в час"
						value={active.hourlyRate}
						onChange={(value) => active.set({ hourlyRate: Number(value) || 0 })}
					/>
					<TextInput
						placeholder="Проект"
						value={active.projectTag}
						onChange={(event) => active.set({ projectTag: event.currentTarget.value })}
					/>
					<Group>
						<Button
							onClick={() => {
								if (active.startedAt) {
									active.set({
										startedAt: null,
										pausedElapsedMs: elapsedMs(active, Date.now()),
										phase: 'paused',
									});
								} else {
									active.set({ startedAt: Date.now(), phase: 'running' });
								}
							}}
						>
							{active.startedAt ? 'Пауза' : 'Старт'}
						</Button>
						<Button variant="light" onClick={() => void finish()}>
							Завершить
						</Button>
						<Button variant="light" onClick={() => void markTodoDone()}>
							Отметить задачу выполненной
						</Button>
					</Group>
				</Stack>
			</Tabs.Panel>
			<Tabs.Panel value="journal" pt="md">
				<Stack gap="xs">
					<Group>
						<NumberInput label="Минуты" value={draftMinutes} onChange={(value) => setDraftMinutes(Number(value) || 0)} />
						<Button
							mt={22}
							onClick={() => {
								const ended = new Date();
								const started = new Date(ended.getTime() - draftMinutes * 60_000);
								void persistSessions([
									{
										id: crypto.randomUUID(),
										startedAt: started.toISOString(),
										endedAt: ended.toISOString(),
										durationSec: draftMinutes * 60,
										mode: 'stopwatch',
										projectTag: active.projectTag,
										hourlyRate: active.hourlyRate || undefined,
									},
									...sessions,
								]);
							}}
						>
							Добавить
						</Button>
					</Group>
					{sessions.map((session) => (
						<Group key={session.id} justify="space-between">
							<Text size="sm">
								{session.startedAt.slice(0, 16).replace('T', ' ')} · {Math.round(session.durationSec / 60)} мин ·{' '}
								{session.projectTag || 'без проекта'}
								{session.inccomTransactionId ? ' · оплачено' : ''}
							</Text>
							<Group gap={4}>
								<Button
									size="xs"
									variant="light"
									onClick={() => {
										const minutes = Math.round(session.durationSec / 60) + 5;
										void persistSessions(
											sessions.map((item) =>
												item.id === session.id ? { ...item, durationSec: minutes * 60 } : item,
											),
										);
									}}
								>
									+5 мин
								</Button>
								<Button
									size="xs"
									color="red"
									variant="light"
									onClick={() => void persistSessions(sessions.filter((item) => item.id !== session.id))}
								>
									Удалить
								</Button>
							</Group>
						</Group>
					))}
				</Stack>
			</Tabs.Panel>
			<Tabs.Panel value="stats" pt="md">
				<Stack gap="sm">
					<div style={{ width: '100%', height: 220 }}>
						<ResponsiveContainer>
							<BarChart data={byDay}>
								<XAxis dataKey="day" />
								<YAxis />
								<Tooltip />
								<Bar dataKey="minutes" fill="#3b82f6" />
							</BarChart>
						</ResponsiveContainer>
					</div>
					{unpaidByProject.map(([project, rows]) => {
						const amount = rows.reduce(
							(sum, item) => sum + (item.durationSec / 3600) * (item.hourlyRate ?? active.hourlyRate),
							0,
						);
						return (
							<Text key={project} size="sm">
								{project}: {amount.toFixed(2)}
							</Text>
						);
					})}
					{canAccessInccomFromRoles(roles) ? (
						<>
							<Select placeholder="Счёт" data={accounts} value={accountId} onChange={setAccountId} />
							<Select placeholder="Категория" data={categories} value={categoryId} onChange={setCategoryId} />
							<Button
								onClick={() => {
									const unpaid = sessions.filter((item) => !item.inccomTransactionId && item.projectTag);
									const amount = unpaid.reduce(
										(sum, item) => sum + (item.durationSec / 3600) * (item.hourlyRate ?? active.hourlyRate),
										0,
									);
									if (!accountId || !categoryId || amount <= 0) {
										return;
									}
									void requestTransactionCreate({
										type: 'income',
										accountId: Number(accountId),
										categoryId: Number(categoryId),
										date: new Date().toISOString().slice(0, 10),
										amount: amount.toFixed(2),
										isManualAmount: true,
										comment: 'Трекер времени',
									}).then(async (created) => {
										await persistSessions(
											sessions.map((item) =>
												unpaid.some((row) => row.id === item.id)
													? { ...item, inccomTransactionId: created.id }
													: item,
											),
										);
									});
								}}
							>
								Провести доход в IncCom
							</Button>
						</>
					) : null}
				</Stack>
			</Tabs.Panel>
		</Tabs>
	);
}

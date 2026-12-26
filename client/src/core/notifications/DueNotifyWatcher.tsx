import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useRef } from 'react';

import { userDataApi } from '@/core/api/endpoints/userData';
import { boardApi } from '@/core/api/endpoints/boardApi';
import { calendarApi } from '@/core/api/endpoints/calendarApi';
import { inboxApi } from '@/core/api/endpoints/inboxApi';
import { todoApi } from '@/core/api/endpoints/todoApi';
import { useShellNotifications } from '@/core/notifications/shellNotificationsStore';
import { useVisiblePolling } from '@/core/notifications/useVisiblePolling';
import { canUseBoard } from '@/features/board/boardAccess';
import { canUseCalendar } from '@/features/calendar/calendarAccess';
import { canUseInbox } from '@/features/inbox/inboxAccess';
import { canUseTodo } from '@/features/todo/todoAccess';

/** Polls todo, board dues and unread inbox into the shell notification feed. */
export function DueNotifyWatcher() {
	const push = useShellNotifications((s) => s.push);
	const prefsRef = useRef<Record<string, boolean>>({});
	const signatureRef = useRef('');
	useEffect(() => {
		void userDataApi.getOptional('notifications.prefs').then((row) => {
			if (row?.value && typeof row.value === 'object') {
				prefsRef.current = row.value as Record<string, boolean>;
			}
		});
	}, []);
	const pushIfEnabled = (payload: Parameters<typeof push>[0]) => {
		if (prefsRef.current[payload.kind] === false) {
			return false;
		}
		return push(payload);
	};
	const enabled = canUseTodo();
	const boardEnabled = canUseBoard();
	const inboxEnabled = canUseInbox();
	const calendarEnabled = canUseCalendar();

	const start = dayjs().subtract(1, 'hour').format('YYYY-MM-DDTHH:mm:ss');
	const end = dayjs().add(24, 'hour').format('YYYY-MM-DDTHH:mm:ss');
	const calendarStart = dayjs().subtract(15, 'minute').format('YYYY-MM-DDTHH:mm:ss');
	const calendarEnd = dayjs().add(2, 'hour').format('YYYY-MM-DDTHH:mm:ss');

	const dueQuery = useQuery({
		queryKey: ['shell', 'todo-due', start.slice(0, 13)],
		queryFn: () => todoApi.dueItems(start, end),
		enabled,
		refetchInterval: false,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: false,
		staleTime: 30_000,
	});
	const boardQuery = useQuery({
		queryKey: ['shell', 'board-due', start.slice(0, 13)],
		queryFn: () => boardApi.dueCards(start, end),
		enabled: boardEnabled,
		refetchInterval: false,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: false,
		staleTime: 30_000,
	});
	const inboxQuery = useQuery({
		queryKey: ['inbox', 'messages', 'inbox'],
		queryFn: () => inboxApi.list('inbox'),
		enabled: inboxEnabled,
		refetchInterval: false,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: false,
		staleTime: 30_000,
	});
	const calendarQuery = useQuery({
		queryKey: ['shell', 'calendar-reminder', calendarStart.slice(0, 13)],
		queryFn: () => calendarApi.queryEvents({ start: calendarStart, end: calendarEnd }),
		enabled: calendarEnabled,
		refetchInterval: false,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: false,
		staleTime: 30_000,
	});

	const signature = JSON.stringify([
		dueQuery.dataUpdatedAt,
		boardQuery.dataUpdatedAt,
		inboxQuery.dataUpdatedAt,
		calendarQuery.dataUpdatedAt,
		dueQuery.data?.length ?? 0,
		boardQuery.data?.length ?? 0,
		inboxQuery.data?.length ?? 0,
		calendarQuery.data?.length ?? 0,
	]);
	const changed = signatureRef.current !== '' && signatureRef.current !== signature;
	signatureRef.current = signature;
	const polling = useVisiblePolling(changed);
	const refetchers = useRef({
		due: dueQuery.refetch,
		board: boardQuery.refetch,
		inbox: inboxQuery.refetch,
		calendar: calendarQuery.refetch,
	});
	refetchers.current = {
		due: dueQuery.refetch,
		board: boardQuery.refetch,
		inbox: inboxQuery.refetch,
		calendar: calendarQuery.refetch,
	};

	useEffect(() => {
		if (!polling.visible) {
			return;
		}
		const timer = window.setInterval(() => {
			if (enabled) {
				void refetchers.current.due();
			}
			if (boardEnabled) {
				void refetchers.current.board();
			}
			if (inboxEnabled) {
				void refetchers.current.inbox();
			}
			if (calendarEnabled) {
				void refetchers.current.calendar();
			}
		}, typeof polling.interval === 'number' ? polling.interval : 60_000);
		return () => window.clearInterval(timer);
	}, [boardEnabled, calendarEnabled, enabled, inboxEnabled, polling.interval, polling.visible]);

	useEffect(() => {
		if (!polling.visible) {
			return;
		}
		if (enabled) {
			void refetchers.current.due();
		}
		if (boardEnabled) {
			void refetchers.current.board();
		}
		if (inboxEnabled) {
			void refetchers.current.inbox();
		}
		if (calendarEnabled) {
			void refetchers.current.calendar();
		}
	}, [boardEnabled, calendarEnabled, enabled, inboxEnabled, polling.visible]);

	useEffect(() => {
		const items = dueQuery.data ?? [];
		const now = dayjs();
		for (const item of items) {
			if (!item.due_at || item.done) {continue;}
			const due = dayjs(item.due_at);
			if (!due.isValid()) {continue;}
			const hours = due.diff(now, 'hour', true);
			if (hours > 2 || hours < -24) {continue;}
			const overdue = hours < 0;
			const launchPayload = {
				appId: 'todo' as const,
				instanceKey: String(item.list_id ?? 0),
				props: { listId: item.list_id } as Record<string, unknown>,
			};
			const added = pushIfEnabled({
				kind: 'todo_due',
				title: overdue ? 'Просрочено' : 'Скоро срок',
				body: item.text || 'Задача',
				dedupeKey: `todo-due:${item.id}`,
				launch: launchPayload,
			});
			if (added) {
				notifications.show({
					color: overdue ? 'red' : 'yellow',
					title: overdue ? 'Просрочено' : 'Скоро срок',
					message: item.text || 'Задача',
				});
			}
		}
	}, [dueQuery.data, push]);

	useEffect(() => {
		const now = dayjs();
		for (const card of boardQuery.data ?? []) {
			if (!card.due_date) {
				continue;
			}
			const due = dayjs(card.due_date);
			if (!due.isValid()) {
				continue;
			}
			const hours = due.diff(now, 'hour', true);
			if (hours > 2 || hours < -24) {
				continue;
			}
			const overdue = hours < 0;
			const added = pushIfEnabled({
				kind: 'board_due',
				title: overdue ? 'Карточка просрочена' : 'Срок карточки',
				body: card.title,
				dedupeKey: `board-due:${card.id}`,
				launch: {
					appId: 'board',
					instanceKey: 'default',
					props: { boardId: card.board_id ?? undefined },
				},
			});
			if (added) {
				notifications.show({
					color: overdue ? 'red' : 'yellow',
					title: overdue ? 'Карточка просрочена' : 'Срок карточки',
					message: card.title,
				});
			}
		}
	}, [boardQuery.data, push]);

	useEffect(() => {
		for (const message of inboxQuery.data ?? []) {
			if (!message.is_unread) {
				continue;
			}
			const added = pushIfEnabled({
				kind: 'inbox',
				title: 'Новое сообщение',
				body: message.subject || 'Без темы',
				dedupeKey: `inbox:${message.id}`,
				launch: {
					appId: 'inbox-message',
					instanceKey: String(message.id),
				},
			});
			if (added) {
				notifications.show({
					color: 'blue',
					title: 'Новое сообщение',
					message: message.subject || 'Без темы',
				});
			}
		}
	}, [inboxQuery.data, push]);

	useEffect(() => {
		const now = dayjs();
		for (const event of calendarQuery.data ?? []) {
			const startAt = dayjs(event.start_at);
			const minutes = startAt.diff(now, 'minute');
			if (minutes < -15 || minutes > 30) {
				continue;
			}
			pushIfEnabled({
				kind: 'calendar_reminder',
				title: event.title,
				body: startAt.format('DD.MM HH:mm'),
				dueAt: event.start_at,
				dedupeKey: `cal:${event.id}:${event.start_at}`,
				launch: { appId: 'calendar', instanceKey: 'default', props: { date: event.start_at } },
			});
		}
	}, [calendarQuery.data, push]);

	return null;
}

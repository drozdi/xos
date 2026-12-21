import { userDataApi } from '@/core/api/endpoints/userData';

import type { TimeTrackerMode } from './timeTrackerStore';

export type TimeTrackerSession = {
	id: string;
	startedAt: string;
	endedAt: string;
	durationSec: number;
	mode: TimeTrackerMode;
	todoListId?: number;
	todoItemId?: number;
	todoLabel?: string;
	projectTag: string;
	hourlyRate?: number;
	inccomTransactionId?: number;
};

export type TimeTrackerSettings = {
	habitId: string | null;
	habitGoal: number;
};

function monthCode(date = new Date()): string {
	return `time-tracker.sessions.${date.toISOString().slice(0, 7)}`;
}

export async function loadSessions(date = new Date()): Promise<TimeTrackerSession[]> {
	const row = await userDataApi.getOptional(monthCode(date));
	return Array.isArray(row?.value) ? (row.value as TimeTrackerSession[]) : [];
}

export async function saveSessions(sessions: TimeTrackerSession[], date = new Date()): Promise<void> {
	await userDataApi.upsert({ code: monthCode(date), value: sessions });
}

export async function loadSettings(): Promise<TimeTrackerSettings> {
	const row = await userDataApi.getOptional('time-tracker.settings');
	const value = row?.value as Partial<TimeTrackerSettings> | undefined;
	return {
		habitId: value?.habitId ?? null,
		habitGoal: Number(value?.habitGoal ?? 25) || 25,
	};
}

export async function saveSettings(settings: TimeTrackerSettings): Promise<void> {
	await userDataApi.upsert({ code: 'time-tracker.settings', value: settings });
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TimeTrackerMode = 'pomodoro' | 'stopwatch';

export type TimeTrackerActive = {
	mode: TimeTrackerMode;
	phase: 'idle' | 'running' | 'paused';
	startedAt: number | null;
	pausedElapsedMs: number;
	durationMs: number;
	todoListId: number | null;
	todoItemId: number | null;
	todoLabel: string;
	projectTag: string;
	hourlyRate: number;
};

type Store = TimeTrackerActive & { set: (patch: Partial<TimeTrackerActive>) => void };

export const useTimeTrackerStore = create<Store>()(
	persist(
		(set) => ({
			mode: 'pomodoro',
			phase: 'idle',
			startedAt: null,
			pausedElapsedMs: 0,
			durationMs: 25 * 60_000,
			todoListId: null,
			todoItemId: null,
			todoLabel: '',
			projectTag: '',
			hourlyRate: 0,
			set: (patch) => set(patch),
		}),
		{ name: 'xos-time-tracker-active' },
	),
);

export function elapsedMs(active: TimeTrackerActive, now: number): number {
	if (!active.startedAt) {
		return active.pausedElapsedMs;
	}
	return active.pausedElapsedMs + (now - active.startedAt);
}

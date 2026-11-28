import { isPageUnloading } from '@/core/lifecycle/pageLifecycle';
import { SETTINGS_STORAGE_PREFIX } from '@/core/settings/adapters/LocalStorageAdapter';
import { settingManager } from '@/core/settings/SettingManager';

import { useWmStore } from './useWmStore';
import type { PersistedWindowState, WindowState } from './types';

const DEBOUNCE_MS = 300;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function makeWinSettingKey(appId: string, windowId: string): string {
	return `${appId}/${windowId}`;
}

export function parseWinSettingKey(key: string): { appId: string; windowId: string } | null {
	const slashIndex = key.indexOf('/');
	if (slashIndex <= 0 || slashIndex === key.length - 1) {return null;}
	return {
		appId: key.slice(0, slashIndex),
		windowId: key.slice(slashIndex + 1),
	};
}

export function toPersistedState(window: WindowState): PersistedWindowState {
	const bounds =
		window.maximized && window.preMaximize
			? window.preMaximize
			: {
				x: window.x,
				y: window.y,
				width: window.width,
				height: window.height,
			};

	return {
		position: {
			x: bounds.x,
			y: bounds.y,
			width: bounds.width,
			height: bounds.height,
		},
		state: {
			minimized: window.minimized,
			maximized: window.maximized,
		},
		wmGroup: window.wmGroup,
		wmSort: window.wmSort,
		title: window.title,
		...(window.documentPath ? { documentPath: window.documentPath } : {}),
	};
}

export function fromPersistedState(
	windowId: string,
	appId: string,
	persisted: PersistedWindowState,
): {
	id: string;
	appId: string;
	instanceKey: string;
	title: string;
	x: number;
	y: number;
	width: number;
	height: number;
	minimized: boolean;
	maximized: boolean;
	wmGroup: string;
	wmSort: number;
	documentPath?: string;
	props?: { documentPath: string };
} {
	const instanceKey = windowId.includes('__') ? windowId.split('__').slice(1).join('__') : windowId;
	const documentPath = persisted.documentPath;
	return {
		id: windowId,
		appId,
		instanceKey,
		title: persisted.title,
		x: persisted.position.x,
		y: persisted.position.y,
		width: persisted.position.width,
		height: persisted.position.height,
		minimized: persisted.state.minimized,
		maximized: persisted.state.maximized,
		wmGroup: persisted.wmGroup,
		wmSort: persisted.wmSort,
		...(documentPath
			? { documentPath, props: { documentPath } }
			: {}),
	};
}

export function isPersistedWindowState(value: unknown): value is PersistedWindowState {
	if (!value || typeof value !== 'object') {return false;}
	const record = value as Record<string, unknown>;
	const position = record.position;
	const state = record.state;
	if (!position || typeof position !== 'object' || !state || typeof state !== 'object') {
		return false;
	}
	const pos = position as Record<string, unknown>;
	const st = state as Record<string, unknown>;
	if (
		typeof pos.x !== 'number' ||
		typeof pos.y !== 'number' ||
		typeof pos.width !== 'number' ||
		typeof pos.height !== 'number' ||
		typeof st.minimized !== 'boolean' ||
		typeof st.maximized !== 'boolean'
	) {
		return false;
	}
	if (
		record.documentPath !== undefined &&
		typeof record.documentPath !== 'string'
	) {
		return false;
	}
	return true;
}

/** Update in-memory WIN documentPath and debounce persist (satellite setCurrentPath). */
export function setWindowDocumentPath(windowId: string, documentPath: string | null): void {
	const current = useWmStore.getState().windows[windowId];
	if (!current) {return;}
	const next = documentPath || undefined;
	if (current.documentPath === next) {return;}
	useWmStore.getState().updateWindow(windowId, { documentPath: next });
}

export async function persistWindowNow(windowId: string): Promise<void> {
	if (!settingManager.isInitialized()) {return;}

	const window = useWmStore.getState().windows[windowId];
	if (!window) {return;}

	const key = makeWinSettingKey(window.appId, windowId);
	await settingManager.set('WIN', key, toPersistedState(window));
}

/** Flush latest geometry for open windows (and API pending). Used after drag and on unload. */
export async function persistAllOpenWindowsNow(): Promise<void> {
	if (!settingManager.isInitialized()) {return;}
	const ids = Object.keys(useWmStore.getState().windows);
	await Promise.all(ids.map((id) => persistWindowNow(id)));
	await settingManager.flush();
}

/** Write open window geometry to localStorage before an unload keepalive save. */
export function writeOpenWindowsToLocalStorageSync(): void {
	if (typeof localStorage === 'undefined') {
		return;
	}
	for (const timer of timers.values()) {
		clearTimeout(timer);
	}
	timers.clear();

	for (const [windowId, window] of Object.entries(useWmStore.getState().windows)) {
		const key = makeWinSettingKey(window.appId, windowId);
		localStorage.setItem(
			`${SETTINGS_STORAGE_PREFIX}.WIN.${key}`,
			JSON.stringify(toPersistedState(window)),
		);
	}
}

export function schedulePersistWindow(windowId: string): void {
	const existing = timers.get(windowId);
	if (existing) {clearTimeout(existing);}

	timers.set(
		windowId,
		setTimeout(() => {
			timers.delete(windowId);
			void persistWindowNow(windowId);
		}, DEBOUNCE_MS),
	);
}

export async function removePersistedWindow(windowId: string, appId?: string): Promise<void> {
	const existing = timers.get(windowId);
	if (existing) {
		clearTimeout(existing);
		timers.delete(windowId);
	}

	// Tab close/refresh: keep WIN geometry on server for restore
	if (isPageUnloading()) {
		return;
	}

	if (!settingManager.isInitialized()) {return;}

	const resolvedAppId = appId ?? useWmStore.getState().windows[windowId]?.appId;
	if (!resolvedAppId) {return;}

	const key = makeWinSettingKey(resolvedAppId, windowId);
	await settingManager.remove('WIN', key);
}

/** Flush debounced WIN writes into SettingManager, then flush API pending. */
export async function flushPendingWindowPersists(): Promise<void> {
	const pendingIds = [...timers.keys()];
	for (const timer of timers.values()) {
		clearTimeout(timer);
	}
	timers.clear();

	await Promise.all(pendingIds.map((id) => persistWindowNow(id)));
	await settingManager.flush();
}

export function clearPersistTimers(): void {
	for (const timer of timers.values()) {
		clearTimeout(timer);
	}
	timers.clear();
}

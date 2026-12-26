import { notifications } from '@mantine/notifications';

import { apiBaseURL } from '@/core/api/client';
import {
	type DesktopStateDelta,
	type DesktopStateSnapshot,
	desktopStateApi,
} from '@/core/api/endpoints/desktopState';
import { useAuthStore } from '@/core/auth/authStore';
import { getAccessToken } from '@/core/auth/tokenStorage';
import { settingManager } from '@/core/settings/SettingManager';
import { writeOpenWindowsToLocalStorageSync } from '@/core/windowManager/persistWindow';

import type { SettingCategory } from './adapters/ISettingAdapter';
import { LocalStorageAdapter, SETTINGS_STORAGE_PREFIX } from './adapters/LocalStorageAdapter';

const USER_DESKTOP_STATE_KEYS = ['theme', 'startMenu.pinnedApps'] as const;
const LAUNCH_HISTORY_KEY = 'launchHistory';
export const DESKTOP_STATE_SAVE_DEBOUNCE_MS = 2500;
const EXPLORER_LAST_PATH_STORAGE_KEY = 'xos.explorer.lastPath';
const MANAGED_SETTING_CATEGORIES: SettingCategory[] = ['USER', 'APP', 'WIN'];

let saveErrorToastShown = false;

function apiSettingsEnabled(): boolean {
	const flag = import.meta.env.VITE_USE_API_SETTINGS;
	return flag !== 'false' && flag !== '0';
}

export function isDesktopStateSyncEnabled(): boolean {
	return apiSettingsEnabled() && useAuthStore.getState().isAuthenticated;
}

/** All USER/APP/WIN keys go through desktop-state (no per-key /api/settings). */
export function isManagedDesktopStateKey(category: SettingCategory, _key: string): boolean {
	return MANAGED_SETTING_CATEGORIES.includes(category);
}

function readExplorerLastPathSnapshot(): DesktopStateSnapshot['explorerLastPath'] {
	if (typeof localStorage === 'undefined') {
		return null;
	}
	try {
		const raw = localStorage.getItem(EXPLORER_LAST_PATH_STORAGE_KEY);
		if (!raw) {
			return null;
		}
		const parsed = JSON.parse(raw) as unknown;
		if (
			!parsed ||
			typeof parsed !== 'object' ||
			typeof (parsed as { path?: unknown }).path !== 'string' ||
			!(parsed as { path: string }).path.trim()
		) {
			return null;
		}
		return { path: (parsed as { path: string }).path };
	} catch {
		return null;
	}
}

function readCategorySync(category: SettingCategory): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	if (typeof localStorage === 'undefined') {
		return result;
	}
	const prefix = `${SETTINGS_STORAGE_PREFIX}.${category}.`;
	for (let i = 0; i < localStorage.length; i++) {
		const itemKey = localStorage.key(i);
		if (!itemKey?.startsWith(prefix)) {
			continue;
		}
		const raw = localStorage.getItem(itemKey);
		if (raw === null) {
			continue;
		}
		try {
			result[itemKey.slice(prefix.length)] = JSON.parse(raw) as unknown;
		} catch {
			// skip invalid entries
		}
	}
	return result;
}

function buildSnapshotFromLocalSync(): DesktopStateSnapshot {
	const settings: DesktopStateSnapshot['settings'] = [];
	for (const category of MANAGED_SETTING_CATEGORIES) {
		for (const [key, value] of Object.entries(readCategorySync(category))) {
			settings.push({ category, key, value });
		}
	}
	return {
		settings,
		explorerLastPath: readExplorerLastPathSnapshot(),
	};
}

async function buildSnapshotFromLocal(): Promise<DesktopStateSnapshot> {
	const local = new LocalStorageAdapter();
	const settings: DesktopStateSnapshot['settings'] = [];

	for (const category of MANAGED_SETTING_CATEGORIES) {
		const bag = await local.getAll(category);
		for (const [key, value] of Object.entries(bag)) {
			settings.push({ category, key, value });
		}
	}

	return {
		settings,
		explorerLastPath: readExplorerLastPathSnapshot(),
	};
}

function sendDesktopStateKeepalive(snapshot: DesktopStateSnapshot, delta: DesktopStateDelta | null): void {
	if (typeof fetch === 'undefined') {
		return;
	}
	const token = getAccessToken();
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (token) {
		headers.Authorization = `Bearer ${token}`;
	}
	const base = apiBaseURL.replace(/\/$/, '');
	const snapshotBody = JSON.stringify(snapshot);
	const useDelta = Boolean(delta) && snapshotBody.length > 60_000;
	void fetch(`${base}/api/desktop-state${useDelta ? '?compact=1' : ''}`, {
		method: useDelta ? 'PATCH' : 'PUT',
		keepalive: true,
		credentials: 'include',
		headers,
		body: useDelta ? JSON.stringify(delta) : snapshotBody,
	}).catch(() => undefined);
}

function showSaveErrorToast(): void {
	if (saveErrorToastShown) {
		return;
	}
	saveErrorToastShown = true;
	notifications.show({
		color: 'yellow',
		title: 'Настройки',
		message:
			'Не удалось синхронизировать состояние рабочего стола с сервером. Используется локальная копия.',
	});
}

export class DesktopStatePersister {
	private debounceTimer: ReturnType<typeof setTimeout> | null = null;
	private flushInFlight: Promise<void> | null = null;
	private scheduled = false;
	private listenersAttached = false;
	private readonly dirtySet = new Map<SettingCategory, Set<string>>();
	private readonly dirtyRemove = new Map<SettingCategory, Set<string>>();
	private explorerDirty = false;

	markSet(category: SettingCategory, key: string): void {
		this.bucket(this.dirtyRemove, category).delete(key);
		this.bucket(this.dirtySet, category).add(key);
	}

	markRemove(category: SettingCategory, key: string): void {
		this.bucket(this.dirtySet, category).delete(key);
		this.bucket(this.dirtyRemove, category).add(key);
	}

	markExplorer(): void {
		this.explorerDirty = true;
	}

	private bucket(map: Map<SettingCategory, Set<string>>, category: SettingCategory): Set<string> {
		let keys = map.get(category);
		if (!keys) {
			keys = new Set();
			map.set(category, keys);
		}
		return keys;
	}

	private snapshotDelta(): {
		delta: DesktopStateDelta | null;
		setKeys: Map<SettingCategory, string[]>;
		removeKeys: Map<SettingCategory, string[]>;
		explorer: boolean;
	} {
		const set: NonNullable<DesktopStateDelta['set']> = {};
		const remove: NonNullable<DesktopStateDelta['remove']> = {};
		const setKeys = new Map<SettingCategory, string[]>();
		const removeKeys = new Map<SettingCategory, string[]>();
		let empty = true;
		for (const category of MANAGED_SETTING_CATEGORIES) {
			if (category !== 'USER' && category !== 'APP' && category !== 'WIN') {
				continue;
			}
			const dirtySet = this.dirtySet.get(category);
			if (dirtySet && dirtySet.size > 0) {
				const values: Record<string, unknown> = {};
				const local = readCategorySync(category);
				const keys = [...dirtySet];
				for (const key of keys) {
					if (key in local) {
						values[key] = local[key];
					}
				}
				if (Object.keys(values).length > 0) {
					set[category] = values;
					empty = false;
				}
				setKeys.set(category, keys);
			}
			const dirtyRemove = this.dirtyRemove.get(category);
			if (dirtyRemove && dirtyRemove.size > 0) {
				const keys = [...dirtyRemove];
				remove[category] = keys;
				removeKeys.set(category, keys);
				empty = false;
			}
		}
		const delta: DesktopStateDelta = {};
		if (!empty) {
			delta.set = set;
			delta.remove = remove;
		}
		if (this.explorerDirty) {
			delta.explorerLastPath = readExplorerLastPathSnapshot();
			return { delta, setKeys, removeKeys, explorer: true };
		}
		return { delta: empty ? null : delta, setKeys, removeKeys, explorer: false };
	}

	private clearSentDelta(
		setKeys: Map<SettingCategory, string[]>,
		removeKeys: Map<SettingCategory, string[]>,
		explorer: boolean,
	): void {
		for (const [category, keys] of setKeys) {
			const bucket = this.dirtySet.get(category);
			for (const key of keys) {
				bucket?.delete(key);
			}
		}
		for (const [category, keys] of removeKeys) {
			const bucket = this.dirtyRemove.get(category);
			for (const key of keys) {
				bucket?.delete(key);
			}
		}
		if (explorer) {
			this.explorerDirty = false;
		}
	}

	private readonly onVisibilityChange = (): void => {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
			void this.flush();
		}
	};

	private readonly onPageHide = (): void => {
		this.flushOnPageHide();
	};

	schedule(): void {
		if (!isDesktopStateSyncEnabled() || !settingManager.isInitialized()) {
			return;
		}
		this.attachListeners();
		this.scheduled = true;
		if (this.debounceTimer !== null) {
			clearTimeout(this.debounceTimer);
		}
		this.debounceTimer = setTimeout(() => {
			this.debounceTimer = null;
			void this.flush();
		}, DESKTOP_STATE_SAVE_DEBOUNCE_MS);
	}

	/** Tab close: write windows, then PUT with keepalive in this same turn. */
	flushOnPageHide(): void {
		if (!isDesktopStateSyncEnabled() || !settingManager.isInitialized()) {
			return;
		}
		writeOpenWindowsToLocalStorageSync();
		if (this.debounceTimer !== null) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.scheduled = false;
		const pending = this.snapshotDelta();
		sendDesktopStateKeepalive(buildSnapshotFromLocalSync(), pending.delta);
	}

	async flush(): Promise<void> {
		if (!isDesktopStateSyncEnabled() || !settingManager.isInitialized()) {
			return;
		}
		if (this.debounceTimer !== null) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		if (this.flushInFlight) {
			await this.flushInFlight;
		}
		if (!this.scheduled) {
			return;
		}

		this.scheduled = false;
		const pending = this.snapshotDelta();
		const run = (async () => {
			try {
				if (pending.delta) {
					await desktopStateApi.patch(pending.delta);
					this.clearSentDelta(pending.setKeys, pending.removeKeys, pending.explorer);
				} else {
					await desktopStateApi.save(await buildSnapshotFromLocal());
				}
				saveErrorToastShown = false;
			} catch (error) {
				this.scheduled = true;
				showSaveErrorToast();
				// eslint-disable-next-line no-console -- degraded sync is best-effort
				console.warn('[desktop-state] save failed:', error);
			}
		})();

		this.flushInFlight = run;
		try {
			await run;
		} finally {
			if (this.flushInFlight === run) {
				this.flushInFlight = null;
			}
		}
	}

	attachListeners(): void {
		if (this.listenersAttached || typeof document === 'undefined') {
			return;
		}
		document.addEventListener('visibilitychange', this.onVisibilityChange);
		window.addEventListener('pagehide', this.onPageHide);
		window.addEventListener('beforeunload', this.onPageHide);
		this.listenersAttached = true;
	}

	detachListeners(): void {
		if (!this.listenersAttached || typeof document === 'undefined') {
			return;
		}
		document.removeEventListener('visibilitychange', this.onVisibilityChange);
		window.removeEventListener('pagehide', this.onPageHide);
		window.removeEventListener('beforeunload', this.onPageHide);
		this.listenersAttached = false;
	}
}

let sharedPersister: DesktopStatePersister | null = null;

export function getDesktopStatePersister(): DesktopStatePersister {
	if (!sharedPersister) {
		sharedPersister = new DesktopStatePersister();
	}
	return sharedPersister;
}

export function resetDesktopStatePersister(): void {
	sharedPersister?.detachListeners();
	sharedPersister = null;
	saveErrorToastShown = false;
}
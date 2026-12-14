import { notifications } from '@mantine/notifications';

import type { DesktopStateSnapshot } from '@/core/api/endpoints/desktopState';
import type { UserSettingDto } from '@/types/api.types';
import { clearExplorerLastPathLocalBuffer, writeExplorerLastPathLocalBuffer } from '@/features/explorer/explorerLastPath';

import { ApiAdapter } from './adapters/ApiAdapter';
import { CompositeAdapter } from './adapters/CompositeAdapter';
import { LocalStorageAdapter } from './adapters/LocalStorageAdapter';
import type { ISettingAdapter } from './adapters/ISettingAdapter';

let apiErrorToastShown = false;

function apiSettingsEnabled(): boolean {
	const flag = import.meta.env.VITE_USE_API_SETTINGS;
	return flag !== 'false' && flag !== '0';
}

export interface CreateSettingAdapterOptions {
	/** Успешный preload desktop snapshot. `undefined` — preload не выполнялся. */
	preloadedSnapshot?: DesktopStateSnapshot;
	/** Preload бросил ошибку: toast + local degraded, без clear LS. */
	preloadFailed?: boolean;
}

function showApiFallbackToast(): void {
	if (apiErrorToastShown) {
		return;
	}
	apiErrorToastShown = true;
	notifications.show({
		color: 'yellow',
		title: 'Настройки',
		message:
			'Не удалось синхронизировать настройки с сервером. Используется локальная копия.',
	});
}

async function clearThenSeedLocalAdapter(
	local: LocalStorageAdapter,
	items: UserSettingDto[],
): Promise<void> {
	local.clearAll();
	for (const item of items) {
		await local.set(item.category, item.key, item.value);
	}
}

async function clearThenSeedDesktopState(
	local: LocalStorageAdapter,
	snapshot: DesktopStateSnapshot,
): Promise<void> {
	await clearThenSeedLocalAdapter(local, snapshot.settings);
	if (snapshot.explorerLastPath) {
		writeExplorerLastPathLocalBuffer(snapshot.explorerLastPath.path);
	} else {
		clearExplorerLastPathLocalBuffer();
	}
}

/**
 * Создаёт adapter. При успешном preload: clear-then-seed local (await) и server-first Composite.
 * Barrier: вызывающий код должен `await` до `settingManager.init`.
 */
export async function createSettingAdapter(
	options: CreateSettingAdapterOptions = {},
): Promise<ISettingAdapter> {
	const local = new LocalStorageAdapter();

	if (!apiSettingsEnabled()) {
		return local;
	}

	if (options.preloadFailed) {
		showApiFallbackToast();
	}

	const api = new ApiAdapter();
	const hydrated = options.preloadedSnapshot !== undefined;
	const snapshot = hydrated
		? await adoptLocalOpenApps(local, options.preloadedSnapshot!)
		: undefined;

	if (hydrated && snapshot) {
		api.preload(snapshot.settings);
		await clearThenSeedDesktopState(local, snapshot);
	}

	return new CompositeAdapter(local, api, {
		useApi: true,
		serverFirst: hydrated,
		onApiError: (error, operation) => {
			// eslint-disable-next-line no-console -- intentional degraded-mode warning
			console.warn(`[settings] API fallback for ${operation}:`, error);
			showApiFallbackToast();
		},
	});
}

/** First login on this browser: server has no session yet, keep windows already stored locally. */
async function adoptLocalOpenApps(
	local: LocalStorageAdapter,
	snapshot: DesktopStateSnapshot,
): Promise<DesktopStateSnapshot> {
	const knowsSession = snapshot.settings.some(
		(item) => item.category === 'APP' && item.key === 'launchHistory',
	);
	if (knowsSession) {
		return snapshot;
	}
	const history = await local.get('APP', 'launchHistory');
	if (!Array.isArray(history) || history.length === 0) {
		return snapshot;
	}
	const now = new Date().toISOString();
	const extra: UserSettingDto[] = [
		{ category: 'APP', key: 'launchHistory', value: history, updatedAt: now },
	];
	const windows = await local.getAll('WIN');
	for (const [key, value] of Object.entries(windows)) {
		extra.push({ category: 'WIN', key, value, updatedAt: now });
	}
	return { ...snapshot, settings: [...snapshot.settings, ...extra] };
}

export function resetSettingAdapterState(): void {
	apiErrorToastShown = false;
}

export { apiSettingsEnabled };

import { lazy } from 'react';
import { IconApps } from '@tabler/icons-react';

import { AppRegistry } from './AppRegistry';
import type { AppManifest } from './types';
import { useAppManager } from './useAppManager';

const loaders = import.meta.glob<{ default?: AppManifest }>('../../apps/*/index.ts');

const manifests: AppManifest[] = [];
let catalogLoading: Promise<void> | null = null;
const loaderById = new Map<string, () => Promise<{ default?: AppManifest }>>();

for (const [path, load] of Object.entries(loaders)) {
	const match = path.match(/apps\/([^/]+)\/index\.ts$/);
	if (match?.[1]) {
		loaderById.set(match[1], load);
	}
}

const CatalogPlaceholder = lazy(async () => ({
	default: function CatalogPlaceholderApp() {
		return null;
	},
}));

interface CatalogApp {
	id: string;
	name: string;
	startMenuGroup?: string;
	startMenuSort?: number;
	startMenuBorderTop?: boolean;
	startMenuList?: boolean;
	shellRole?: 'app' | 'widget';
	requiredRole?: string;
	singleInstance?: boolean;
	startMenu?: boolean;
	minSize?: { width: number; height: number };
	defaultSize?: { width: number; height: number };
}

function stubManifest(app: CatalogApp): AppManifest {
	return {
		id: app.id,
		name: app.name,
		version: '0',
		icon: IconApps,
		component: CatalogPlaceholder,
		defaultSize: app.defaultSize ?? { width: 800, height: 600 },
		minSize: app.minSize,
		requiredRole: app.requiredRole,
		startMenuGroup: app.startMenuGroup,
		startMenuSort: app.startMenuSort,
		startMenuBorderTop: app.startMenuBorderTop,
		startMenuList: app.startMenuList,
		shellRole: app.shellRole ?? 'app',
		startMenu: app.startMenu,
		singleInstance: app.singleInstance ?? true,
		catalogOnly: true,
	};
}

function registerLoadedManifest(manifest: AppManifest): void {
	AppRegistry.register(manifest);
	if (!manifests.some((item) => item.id === manifest.id)) {
		manifests.push(manifest);
	} else {
		const index = manifests.findIndex((item) => item.id === manifest.id);
		if (index >= 0) {
			manifests[index] = manifest;
		}
	}
	useAppManager.getState().registerApps([manifest]);
}

async function importWithRetry<T>(load: () => Promise<T>): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt < 4; attempt += 1) {
		try {
			return await load();
		} catch (error) {
			lastError = error;
			await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
		}
	}
	throw lastError;
}

/** One manifest chunk. The window component stays lazy inside that index. */
export async function loadAppManifest(appId: string): Promise<AppManifest | null> {
	const existing = AppRegistry.get(appId);
	if (existing && !existing.catalogOnly) {
		return existing;
	}
	const load = loaderById.get(appId);
	if (!load) {
		return existing && !existing.catalogOnly ? existing : null;
	}
	const manifest = (await importWithRetry(load)).default;
	if (!manifest) {
		return null;
	}
	registerLoadedManifest(manifest);
	return manifest;
}

/**
 * Load app metadata from one catalog file. Window bodies stay behind `React.lazy`
 * and real manifests load when a window opens.
 */
export function ensureCatalogLoaded(): Promise<void> {
	if (import.meta.env.MODE === 'test') {
		return Promise.resolve();
	}
	if (!catalogLoading) {
		catalogLoading = (async () => {
			const response = await fetch('/app-catalog.json');
			if (!response.ok) {
				await registerAllApps();
				return;
			}
			const payload = (await response.json()) as { apps?: CatalogApp[] };
			for (const app of payload.apps ?? []) {
				const existing = AppRegistry.get(app.id);
				if (existing && !existing.catalogOnly) {
					continue;
				}
				registerLoadedManifest(stubManifest(app));
			}
		})().catch(async () => {
			await registerAllApps();
		});
	}
	return catalogLoading;
}

const MANIFEST_BATCH = 12;
let allManifestsLoading: Promise<void> | null = null;

export function registerAllApps(): Promise<void> {
	if (!allManifestsLoading) {
		allManifestsLoading = (async () => {
			const ids = [...loaderById.keys()];
			for (let offset = 0; offset < ids.length; offset += MANIFEST_BATCH) {
				await Promise.all(
					ids.slice(offset, offset + MANIFEST_BATCH).map((appId) =>
						loadAppManifest(appId).catch(() => null),
					),
				);
			}
		})();
	}
	return allManifestsLoading;
}

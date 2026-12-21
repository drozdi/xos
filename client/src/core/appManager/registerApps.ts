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

function registerLoadedManifest(manifest: AppManifest): void {
	AppRegistry.register(manifest);
	if (!manifests.some((item) => item.id === manifest.id)) {
		manifests.push(manifest);
	}
	useAppManager.getState().registerApps([manifest]);
}

const MANIFEST_BATCH = 12;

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
	if (existing) {
		return existing;
	}
	const load = loaderById.get(appId);
	if (!load) {
		return null;
	}
	const manifest = (await importWithRetry(load)).default;
	if (!manifest) {
		return null;
	}
	registerLoadedManifest(manifest);
	return manifest;
}

/**
 * Load every app index (metadata only). Window bodies stay behind `React.lazy`
 * and are fetched when a window opens.
 * A single Promise.all hits the host limit and nginx answers 429 with an HTML page,
 * which the browser then refuses as a script.
 */
export function ensureCatalogLoaded(): Promise<void> {
	return registerAllApps();
}

export function registerAllApps(): Promise<void> {
	if (!catalogLoading) {
		catalogLoading = (async () => {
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
	return catalogLoading;
}

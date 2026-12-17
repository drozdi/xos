import type { RetroGameId } from './games';
import type { RetroFile } from './validate';

export interface RetroLibrary {
	list: (gameId: string) => Promise<RetroFile[]>;
	upsert: (gameId: string, files: RetroFile[]) => Promise<void>;
	clear: (gameId: string) => Promise<void>;
}

interface BlobStore {
	keys: (prefix: string) => Promise<string[]>;
	get: (key: string) => Promise<Uint8Array | undefined>;
	set: (key: string, data: Uint8Array) => Promise<void>;
	delete: (key: string) => Promise<void>;
}

function fileKey(gameId: string, name: string): string {
	return `${gameId}:${name}`;
}

function toBytes(value: unknown): Uint8Array {
	if (value instanceof Uint8Array) {
		return value;
	}
	if (value instanceof ArrayBuffer) {
		return new Uint8Array(value);
	}
	return new Uint8Array();
}

export function createLibrary(store: BlobStore): RetroLibrary {
	return {
		async list(gameId) {
			const prefix = `${gameId}:`;
			const keys = await store.keys(prefix);
			const files: RetroFile[] = [];
			for (const key of keys) {
				const data = await store.get(key);
				if (!data || data.length === 0) {
					continue;
				}
				files.push({ name: key.slice(prefix.length), data });
			}
			return files;
		},
		async upsert(gameId, files) {
			for (const file of files) {
				await store.set(fileKey(gameId, file.name), file.data);
			}
		},
		async clear(gameId) {
			const prefix = `${gameId}:`;
			const keys = await store.keys(prefix);
			for (const key of keys) {
				await store.delete(key);
			}
		},
	};
}

export function createMemoryStore(): BlobStore {
	const records = new Map<string, Uint8Array>();
	return {
		async keys(prefix) {
			return [...records.keys()].filter((key) => key.startsWith(prefix));
		},
		async get(key) {
			const value = records.get(key);
			return value ? value.slice() : undefined;
		},
		async set(key, data) {
			records.set(key, data.slice());
		},
		async delete(key) {
			records.delete(key);
		},
	};
}

const DB_NAME = 'xos-retro';
const STORE = 'files';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Ошибка IndexedDB'));
	});
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains(STORE)) {
				db.createObjectStore(STORE);
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Не удалось открыть IndexedDB'));
	});
}

function createIdbStore(): BlobStore {
	return {
		async keys(prefix) {
			const db = await openDb();
			const keys = await requestToPromise(db.transaction(STORE).objectStore(STORE).getAllKeys());
			db.close();
			return keys.map(String).filter((key) => key.startsWith(prefix));
		},
		async get(key) {
			const db = await openDb();
			const value = await requestToPromise(db.transaction(STORE).objectStore(STORE).get(key));
			db.close();
			if (value == null) {
				return undefined;
			}
			return toBytes(value);
		},
		async set(key, data) {
			const db = await openDb();
			const tx = db.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).put(data.slice().buffer, key);
			await new Promise<void>((resolve, reject) => {
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error ?? new Error('Не удалось записать файл'));
			});
			db.close();
		},
		async delete(key) {
			const db = await openDb();
			const tx = db.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).delete(key);
			await new Promise<void>((resolve, reject) => {
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error ?? new Error('Не удалось удалить файл'));
			});
			db.close();
		},
	};
}

export const retroLibrary = createLibrary(createIdbStore());

export interface RetroSettings {
	muted: boolean;
}

export interface SettingStore {
	getItem: (key: string) => string | null;
	setItem: (key: string, value: string) => void;
}

function settingsKey(gameId: string): string {
	return `xos.retro.settings.${gameId}`;
}

export function readRetroSettings(gameId: RetroGameId, store: SettingStore = localStorage): RetroSettings {
	try {
		const raw = store.getItem(settingsKey(gameId));
		if (!raw) {
			return { muted: false };
		}
		const parsed = JSON.parse(raw) as { muted?: unknown };
		return { muted: parsed.muted === true };
	} catch {
		return { muted: false };
	}
}

export function writeRetroSettings(
	gameId: RetroGameId,
	patch: Partial<RetroSettings>,
	store: SettingStore = localStorage,
): RetroSettings {
	const next = { ...readRetroSettings(gameId, store), ...patch };
	store.setItem(settingsKey(gameId), JSON.stringify(next));
	return next;
}

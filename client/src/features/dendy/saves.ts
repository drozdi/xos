export const SAVE_SLOTS = [1, 2, 3, 4, 5] as const;

export interface DendyStore {
	get: (key: string) => Promise<unknown>;
	set: (key: string, value: unknown) => Promise<void>;
}

function slotKey(romKey: string, slot: number): string {
	return `state:${romKey}:${slot}`;
}

function sramKey(romKey: string): string {
	return `sram:${romKey}`;
}

export function createDendySaves(store: DendyStore) {
	return {
		async writeSlot(romKey: string, slot: number, state: unknown) {
			await store.set(slotKey(romKey, slot), state);
		},
		async readSlot(romKey: string, slot: number) {
			return store.get(slotKey(romKey, slot));
		},
		async writeSram(romKey: string, bytes: Uint8Array) {
			await store.set(sramKey(romKey), bytes);
		},
		async readSram(romKey: string) {
			const value = await store.get(sramKey(romKey));
			return value instanceof Uint8Array ? value : null;
		},
	};
}

export function createMemoryDendyStore(): DendyStore {
	const records = new Map<string, unknown>();
	return {
		async get(key) {
			return records.has(key) ? records.get(key) : null;
		},
		async set(key, value) {
			records.set(key, value);
		},
	};
}

const DB_NAME = 'xos-dendy';
const STORE = 'saves';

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
		request.onerror = () => reject(request.error ?? new Error('Не удалось открыть сохранения Dendy'));
	});
}

function createIdbStore(): DendyStore {
	return {
		async get(key) {
			const db = await openDb();
			const value = await requestToPromise(db.transaction(STORE).objectStore(STORE).get(key));
			db.close();
			return value ?? null;
		},
		async set(key, value) {
			const db = await openDb();
			const tx = db.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).put(value, key);
			await new Promise<void>((resolve, reject) => {
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error ?? new Error('Не удалось записать сохранение'));
			});
			db.close();
		},
	};
}

export const dendySaves = createDendySaves(createIdbStore());

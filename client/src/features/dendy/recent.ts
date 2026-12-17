export interface RecentRom {
	path: string;
	name: string;
}

const STORAGE_KEY = 'xos.dendy.recent';
const LIMIT = 8;

function fileName(path: string): string {
	const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
	return path.slice(slash + 1) || path;
}

export function readRecent(storage: Pick<Storage, 'getItem'> = localStorage): RecentRom[] {
	try {
		const raw = storage.getItem(STORAGE_KEY);
		const parsed = raw ? JSON.parse(raw) : [];
		if (!Array.isArray(parsed)) {
			return [];
		}
		return parsed.filter(
			(item): item is RecentRom =>
				!!item &&
				typeof item === 'object' &&
				typeof item.path === 'string' &&
				item.path.length > 0 &&
				typeof item.name === 'string',
		);
	} catch {
		return [];
	}
}

export function rememberRom(path: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): RecentRom[] {
	const next = [{ path, name: fileName(path) }, ...readRecent(storage).filter((item) => item.path !== path)].slice(0, LIMIT);
	storage.setItem(STORAGE_KEY, JSON.stringify(next));
	return next;
}

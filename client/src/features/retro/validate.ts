import type { RetroGame } from './games';

export interface IncomingFile {
	name: string;
	data: Uint8Array;
}

export interface RetroFile {
	name: string;
	data: Uint8Array;
}

export interface ValidateIncomingResult {
	accepted: RetroFile[];
	errors: string[];
}

export function basename(name: string): string {
	const slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
	return name.slice(slash + 1).toLowerCase();
}

export function fileKind(data: Uint8Array): 'wad' | 'pak' | null {
	if (data.length < 12) {
		return null;
	}
	const magic = String.fromCharCode(data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0);
	if (magic === 'IWAD' || magic === 'PWAD') {
		return 'wad';
	}
	if (magic === 'PACK') {
		return 'pak';
	}
	return null;
}

export function displayFileName(name: string): string {
	return name.toUpperCase();
}

export function missingRequirements(game: RetroGame, names: Iterable<string>): string[] {
	const have = new Set(names);
	const errors: string[] = [];
	for (const group of game.requires) {
		if (!group.anyOf.some((name) => have.has(name))) {
			errors.push(`Нужен файл: ${group.anyOf.map(displayFileName).join(' или ')}.`);
		}
	}
	return errors;
}

export function isGameReady(game: RetroGame, names: Iterable<string>): boolean {
	return missingRequirements(game, names).length === 0;
}

export function validateIncoming(game: RetroGame, incoming: IncomingFile[]): ValidateIncomingResult {
	const accepted: RetroFile[] = [];
	const errors: string[] = [];
	for (const file of incoming) {
		const name = basename(file.name);
		const spec = game.accepted[name];
		if (!spec) {
			errors.push(`«${file.name}» не подходит для ${game.title}. ${game.summary}`);
			continue;
		}
		const kind = fileKind(file.data);
		if (kind !== spec.kind) {
			const expected = spec.kind === 'wad' ? 'WAD' : 'PAK';
			errors.push(`«${file.name}» не является файлом ${expected}.`);
			continue;
		}
		accepted.push({ name, data: file.data });
	}
	return { accepted, errors };
}

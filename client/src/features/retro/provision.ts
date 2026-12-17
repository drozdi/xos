import { getRetroGame, type RetroGameId } from './games';
import { validateIncoming, type RetroFile } from './validate';

export const BUILTIN_FILES: Record<RetroGameId, { name: string; url: string }> = {
	doom: { name: 'freedoom1.wad', url: '/retro/data/freedoom1.wad' },
	doom2: { name: 'freedoom2.wad', url: '/retro/data/freedoom2.wad' },
	quake: { name: 'pak0.pak', url: '/retro/data/quake/pak0.pak' },
	quake2: { name: 'pak0.pak', url: '/retro/data/quake2/pak0.pak' },
};

export async function loadBuiltinGame(
	gameId: RetroGameId,
	fetchImpl: typeof fetch = fetch,
): Promise<RetroFile> {
	const spec = BUILTIN_FILES[gameId];
	const response = await fetchImpl(spec.url);
	if (!response.ok) {
		throw new Error('Не удалось открыть данные игры');
	}
	const data = new Uint8Array(await response.arrayBuffer());
	const result = validateIncoming(getRetroGame(gameId), [{ name: spec.name, data }]);
	const file = result.accepted[0];
	if (!file) {
		throw new Error(result.errors[0] ?? 'Данные игры повреждены');
	}
	return file;
}

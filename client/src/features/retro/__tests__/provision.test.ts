import { describe, expect, it } from 'vitest';

import { BUILTIN_FILES, loadBuiltinGame } from '../provision';

const iwad = new Uint8Array([0x49, 0x57, 0x41, 0x44, 0, 0, 0, 0, 0, 0, 0, 0]);
const pack = new Uint8Array([0x50, 0x41, 0x43, 0x4b, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('builtin game data', () => {
	it('loads Freedoom and shareware packs without a file picker', async () => {
		expect(BUILTIN_FILES.doom.url).toBe('/retro/data/freedoom1.wad');
		expect(BUILTIN_FILES.quake2.url).toBe('/retro/data/quake2/pak0.pak');
		const fetchImpl = (async (url: string) => {
			const body = String(url).includes('quake') ? pack : iwad;
			return new Response(body, { status: 200 });
		}) as typeof fetch;
		const doom = await loadBuiltinGame('doom', fetchImpl);
		const quake = await loadBuiltinGame('quake', fetchImpl);
		expect(doom.name).toBe('freedoom1.wad');
		expect(quake.name).toBe('pak0.pak');
	});
});

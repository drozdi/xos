import { describe, expect, it } from 'vitest';

import { createLibrary, createMemoryStore, readRetroSettings, writeRetroSettings } from '../storage';

describe('retro storage', () => {
	it('stores files per game and clears only that game', async () => {
		const library = createLibrary(createMemoryStore());
		const doom = new Uint8Array([1, 2, 3]);
		const quake = new Uint8Array([4, 5]);
		await library.upsert('doom', [{ name: 'doom.wad', data: doom }]);
		await library.upsert('quake', [{ name: 'pak0.pak', data: quake }]);
		await library.upsert('doom', [{ name: 'doom.wad', data: new Uint8Array([9]) }]);

		const stored = await library.list('doom');
		expect(stored).toHaveLength(1);
		expect(stored[0]?.name).toBe('doom.wad');
		expect([...stored[0]!.data]).toEqual([9]);
		expect(await library.list('quake')).toHaveLength(1);

		await library.clear('doom');
		expect(await library.list('doom')).toHaveLength(0);
		expect(await library.list('quake')).toHaveLength(1);
	});

	it('keeps the mute flag in settings', () => {
		const memory = new Map<string, string>();
		const store = {
			getItem: (key: string) => memory.get(key) ?? null,
			setItem: (key: string, value: string) => {
				memory.set(key, value);
			},
		};
		expect(readRetroSettings('quake', store).muted).toBe(false);
		writeRetroSettings('quake', { muted: true }, store);
		expect(readRetroSettings('quake', store).muted).toBe(true);
		expect(readRetroSettings('doom', store).muted).toBe(false);
	});
});

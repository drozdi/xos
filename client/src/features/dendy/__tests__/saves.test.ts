import { describe, expect, it } from 'vitest';

import { rememberRom, readRecent } from '../recent';
import { createDendySaves, createMemoryDendyStore, SAVE_SLOTS } from '../saves';

describe('dendy saves and recent roms', () => {
	it('keeps five slots and battery ram per ROM path', async () => {
		const saves = createDendySaves(createMemoryDendyStore());
		await saves.writeSlot('local://games/a.nes', 1, { cpu: { pc: 10 } });
		await saves.writeSram('local://games/a.nes', new Uint8Array([1, 2, 3]));
		expect(SAVE_SLOTS).toEqual([1, 2, 3, 4, 5]);
		expect(await saves.readSlot('local://games/a.nes', 1)).toEqual({ cpu: { pc: 10 } });
		expect(await saves.readSlot('local://games/a.nes', 2)).toBeNull();
		expect([...(await saves.readSram('local://games/a.nes'))!]).toEqual([1, 2, 3]);
	});

	it('remembers the explorer path of a ROM', () => {
		const memory = new Map<string, string>();
		const storage = {
			getItem: (key: string) => memory.get(key) ?? null,
			setItem: (key: string, value: string) => {
				memory.set(key, value);
			},
		};
		rememberRom('local://games/mario.nes', storage);
		rememberRom('local://games/zelda.nes', storage);
		rememberRom('local://games/mario.nes', storage);
		expect(readRecent(storage).map((item) => item.name)).toEqual(['mario.nes', 'zelda.nes']);
	});
});

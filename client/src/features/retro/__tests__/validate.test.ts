import { describe, expect, it } from 'vitest';

import { RETRO_GAMES } from '../games';
import { fileKind, isGameReady, missingRequirements, validateIncoming } from '../validate';

const iwad = new Uint8Array([0x49, 0x57, 0x41, 0x44, 0, 0, 0, 0, 0, 0, 0, 0]);
const pack = new Uint8Array([0x50, 0x41, 0x43, 0x4b, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('retro file validation', () => {
	it('recognizes WAD and PAK headers', () => {
		expect(fileKind(iwad)).toBe('wad');
		expect(fileKind(pack)).toBe('pak');
		expect(fileKind(new Uint8Array([1, 2, 3]))).toBeNull();
	});

	it('accepts a Doom IWAD and rejects a pak', () => {
		const game = RETRO_GAMES.doom;
		const result = validateIncoming(game, [
			{ name: 'DOOM.WAD', data: iwad },
			{ name: 'pak0.pak', data: pack },
		]);
		expect(result.accepted.map((file) => file.name)).toEqual(['doom.wad']);
		expect(result.errors.some((line) => line.includes('pak0.pak'))).toBe(true);
		expect(isGameReady(game, result.accepted.map((file) => file.name))).toBe(true);
	});

	it('requires pak0.pak for Quake', () => {
		const game = RETRO_GAMES.quake;
		expect(missingRequirements(game, [])[0]).toContain('PAK0.PAK');
		const result = validateIncoming(game, [{ name: 'id1/PAK0.PAK', data: pack }]);
		expect(result.accepted[0]?.name).toBe('pak0.pak');
		expect(isGameReady(game, ['pak0.pak', 'pak1.pak'])).toBe(true);
	});

	it('rejects a WAD renamed as pak', () => {
		const result = validateIncoming(RETRO_GAMES.quake2, [{ name: 'pak0.pak', data: iwad }]);
		expect(result.accepted).toHaveLength(0);
		expect(result.errors[0]).toContain('PAK');
	});
});

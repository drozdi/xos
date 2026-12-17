import { describe, expect, it } from 'vitest';

import { RETRO_BOOT_HTML } from '../engineBoot';
import { RETRO_GAMES } from '../games';
import { prepareLaunch } from '../launch';
import type { RetroFile } from '../validate';

function file(name: string): RetroFile {
	return { name, data: new Uint8Array([1, 2, 3, 4]) };
}

describe('retro launch', () => {
	it('points Doom at the chosen IWAD and a save directory', () => {
		const plan = prepareLaunch(RETRO_GAMES.doom, [file('freedoom1.wad'), file('doom.wad')]);
		expect(plan?.script).toBe('/retro/dwasm/index.js');
		expect(plan?.args).toEqual(['-iwad', '/user/doom.wad', '-save', '/user']);
		expect(plan?.files.map((item) => item.path)).toEqual(['/user/freedoom1.wad', '/user/doom.wad']);
	});

	it('does not launch Quake without pak0', () => {
		expect(prepareLaunch(RETRO_GAMES.quake, [file('pak1.pak')])).toBeNull();
	});

	it('places Quake II packs in baseq2', () => {
		const plan = prepareLaunch(RETRO_GAMES.quake2, [file('pak0.pak'), file('pak1.pak')]);
		expect(plan?.mount).toBe('/baseq2');
		expect(plan?.files.map((item) => item.path)).toContain('/baseq2/pak0.pak');
		expect(plan?.args).toContain('gles3');
	});

	it('boots the engine only after a host message and can pause it', () => {
		expect(RETRO_BOOT_HTML).toContain('xos-retro-host');
		expect(RETRO_BOOT_HTML).toContain('pauseMainLoop');
		expect(RETRO_BOOT_HTML).toContain('exitPointerLock');
		expect(RETRO_BOOT_HTML).not.toContain('DOOM.WAD');
	});
});

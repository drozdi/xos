import { describe, expect, it } from 'vitest';

import doom from '@/apps/doom';
import doom2 from '@/apps/doom2';
import quake from '@/apps/quake';
import quake2 from '@/apps/quake2';

import { RETRO_GAME_IDS } from '../games';

describe('retro game manifests', () => {
	it('registers four client games in the games group', () => {
		const manifests = [doom, doom2, quake, quake2];
		expect(manifests.map((item) => item.id)).toEqual(RETRO_GAME_IDS);
		for (const manifest of manifests) {
			expect(manifest.startMenuGroup).toBe('games');
			expect(manifest.wmGroup).toBe('games');
			expect(manifest.taskbarGroup).toBe('games');
			expect(manifest.requiredRole).toBeUndefined();
			expect(manifest.canAccess).toBeUndefined();
			expect(manifest.singleInstance).toBe(true);
		}
	});
});

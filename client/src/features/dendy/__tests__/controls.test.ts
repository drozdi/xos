import { describe, expect, it } from 'vitest';

import { assignKey, keyLabel, loadKeyMap, lookupKey, saveKeyMap } from '../controls';

describe('dendy controls', () => {
	it('maps arrows and WASD for player 1 by default', () => {
		const map = loadKeyMap({ getItem: () => null });
		expect(lookupKey(map, 'ArrowUp')).toEqual({ player: 1, button: 'up' });
		expect(lookupKey(map, 'KeyW')).toEqual({ player: 1, button: 'up' });
		expect(lookupKey(map, 'KeyX')).toEqual({ player: 1, button: 'a' });
		expect(lookupKey(map, 'KeyZ')).toEqual({ player: 1, button: 'b' });
		expect(keyLabel('ArrowUp')).toBe('↑');
		expect(keyLabel('KeyZ')).toBe('Z');
	});

	it('stores a remapped key', () => {
		const memory = new Map<string, string>();
		const storage = {
			getItem: (key: string) => memory.get(key) ?? null,
			setItem: (key: string, value: string) => {
				memory.set(key, value);
			},
		};
		const next = assignKey(loadKeyMap(storage), 1, 'a', 'KeyK');
		saveKeyMap(next, storage);
		expect(lookupKey(loadKeyMap(storage), 'KeyK')).toEqual({ player: 1, button: 'a' });
		expect(lookupKey(loadKeyMap(storage), 'KeyX')).toBeNull();
	});
});

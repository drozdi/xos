export type NesButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'start' | 'select';

export type PlayerId = 1 | 2;

export type KeyMap = Record<PlayerId, Record<NesButton, string[]>>;

export const NES_BUTTONS: NesButton[] = ['up', 'down', 'left', 'right', 'b', 'a', 'select', 'start'];

export const BUTTON_LABEL: Record<NesButton, string> = {
	up: 'Вверх',
	down: 'Вниз',
	left: 'Влево',
	right: 'Вправо',
	b: 'B',
	a: 'A',
	select: 'Select',
	start: 'Start',
};

export const BUTTON_CODE: Record<NesButton, number> = {
	a: 0,
	b: 1,
	select: 2,
	start: 3,
	up: 4,
	down: 5,
	left: 6,
	right: 7,
};

export const DEFAULT_KEYMAP: KeyMap = {
	1: {
		up: ['ArrowUp', 'KeyW'],
		down: ['ArrowDown', 'KeyS'],
		left: ['ArrowLeft', 'KeyA'],
		right: ['ArrowRight', 'KeyD'],
		b: ['KeyZ'],
		a: ['KeyX'],
		select: ['ShiftLeft'],
		start: ['Enter'],
	},
	2: {
		up: ['KeyI'],
		down: ['KeyK'],
		left: ['KeyJ'],
		right: ['KeyL'],
		b: ['KeyN'],
		a: ['KeyM'],
		select: ['Digit2'],
		start: ['Digit1'],
	},
};

const STORAGE_KEY = 'xos.dendy.keys';

function cloneMap(source: KeyMap): KeyMap {
	return {
		1: { ...source[1] },
		2: { ...source[2] },
	};
}

export function normalizeKeyMap(value: unknown): KeyMap {
	const next = cloneMap(DEFAULT_KEYMAP);
	if (!value || typeof value !== 'object') {
		return next;
	}
	const record = value as { 1?: Record<string, unknown>; 2?: Record<string, unknown> };
	for (const player of [1, 2] as const) {
		const buttons = record[player];
		if (!buttons) {
			continue;
		}
		for (const button of NES_BUTTONS) {
			const keys = buttons[button];
			if (Array.isArray(keys) && keys.every((key) => typeof key === 'string' && key.length > 0)) {
				next[player][button] = keys;
			}
		}
	}
	return next;
}

export function loadKeyMap(storage: Pick<Storage, 'getItem'> = localStorage): KeyMap {
	try {
		const raw = storage.getItem(STORAGE_KEY);
		return normalizeKeyMap(raw ? JSON.parse(raw) : null);
	} catch {
		return cloneMap(DEFAULT_KEYMAP);
	}
}

export function saveKeyMap(map: KeyMap, storage: Pick<Storage, 'setItem'> = localStorage): void {
	storage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function assignKey(map: KeyMap, player: PlayerId, button: NesButton, code: string): KeyMap {
	return {
		...map,
		[player]: {
			...map[player],
			[button]: [code],
		},
	};
}

export function keyLabel(code: string): string {
	const named: Record<string, string> = {
		ArrowUp: '↑',
		ArrowDown: '↓',
		ArrowLeft: '←',
		ArrowRight: '→',
		ShiftLeft: 'Shift',
		ShiftRight: 'Shift',
		Enter: 'Enter',
		Space: 'Пробел',
	};
	if (named[code]) {
		return named[code];
	}
	if (code.startsWith('Key')) {
		return code.slice(3);
	}
	if (code.startsWith('Digit')) {
		return code.slice(5);
	}
	return code;
}

export function lookupKey(map: KeyMap, code: string): { player: PlayerId; button: NesButton } | null {
	for (const player of [1, 2] as const) {
		for (const button of NES_BUTTONS) {
			if (map[player][button].includes(code)) {
				return { player, button };
			}
		}
	}
	return null;
}

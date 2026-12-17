export type RetroGameId = 'doom' | 'doom2' | 'quake' | 'quake2';

export type RetroEngine = 'dwasm' | 'qwasm' | 'qwasm2';

export type RetroFileKind = 'wad' | 'pak';

export interface RetroAcceptedFile {
	kind: RetroFileKind;
	hint: string;
}

export interface RetroGame {
	id: RetroGameId;
	title: string;
	engine: RetroEngine;
	mount: string;
	/** Каждая группа — хотя бы один из перечисленных файлов. */
	requires: { anyOf: string[] }[];
	accepted: Record<string, RetroAcceptedFile>;
	summary: string;
	engineNote: string;
}

export const ENGINE_SCRIPT: Record<RetroEngine, string> = {
	dwasm: '/retro/dwasm/index.js',
	qwasm: '/retro/qwasm/qwasm-gl.js',
	qwasm2: '/retro/qwasm2/index.js',
};

export const ENGINE_BASE: Record<RetroEngine, string> = {
	dwasm: '/retro/dwasm/',
	qwasm: '/retro/qwasm/',
	qwasm2: '/retro/qwasm2/',
};

const wad = (hint: string): RetroAcceptedFile => ({ kind: 'wad', hint });
const pak = (hint: string): RetroAcceptedFile => ({ kind: 'pak', hint });

export const RETRO_GAMES: Record<RetroGameId, RetroGame> = {
	doom: {
		id: 'doom',
		title: 'Doom',
		engine: 'dwasm',
		mount: '/user',
		requires: [{ anyOf: ['doom.wad', 'doom1.wad', 'doomu.wad', 'freedoom1.wad'] }],
		accepted: {
			'doom.wad': wad('Оригинальный Doom'),
			'doom1.wad': wad('Shareware Doom'),
			'doomu.wad': wad('The Ultimate Doom'),
			'freedoom1.wad': wad('Freedoom, фаза 1'),
		},
		summary: 'Нужен DOOM.WAD, DOOM1.WAD, DOOMU.WAD или freedoom1.wad.',
		engineNote: 'Freedoom, движок PrBoom (GPL-2.0).',
	},
	doom2: {
		id: 'doom2',
		title: 'Doom II',
		engine: 'dwasm',
		mount: '/user',
		requires: [{ anyOf: ['doom2.wad', 'freedoom2.wad'] }],
		accepted: {
			'doom2.wad': wad('Doom II: Hell on Earth'),
			'freedoom2.wad': wad('Freedoom, фаза 2'),
		},
		summary: 'Нужен DOOM2.WAD или freedoom2.wad.',
		engineNote: 'Freedoom, фаза 2, движок PrBoom (GPL-2.0).',
	},
	quake: {
		id: 'quake',
		title: 'Quake',
		engine: 'qwasm',
		mount: '/id1',
		requires: [{ anyOf: ['pak0.pak'] }],
		accepted: {
			'pak0.pak': pak('Shareware или зарегистрированный Quake'),
			'pak1.pak': pak('Полная версия Quake'),
			'pak2.pak': pak('Дополнение, если оно у вас есть'),
		},
		summary: 'Нужен pak0.pak. Для полной игры добавьте pak1.pak.',
		engineNote: 'Shareware Quake, движок GPL-2.0.',
	},
	quake2: {
		id: 'quake2',
		title: 'Quake II',
		engine: 'qwasm2',
		mount: '/baseq2',
		requires: [{ anyOf: ['pak0.pak'] }],
		accepted: {
			'pak0.pak': pak('Демо или полная версия, каталог baseq2'),
			'pak1.pak': pak('Обновление 3.20'),
			'pak2.pak': pak('Обновление 3.20'),
		},
		summary: 'Нужен pak0.pak из baseq2. Для версии 3.20 добавьте pak1.pak и pak2.pak.',
		engineNote: 'Демо Quake II, движок Yamagi Quake II (GPL-2.0).',
	},
};

export const RETRO_GAME_IDS = Object.keys(RETRO_GAMES) as RetroGameId[];

export function getRetroGame(id: RetroGameId): RetroGame {
	return RETRO_GAMES[id];
}

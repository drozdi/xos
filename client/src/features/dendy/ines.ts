/** Мапперы, которые умеет jsnes. */
export const SUPPORTED_MAPPERS = new Set([
	0, 1, 2, 3, 4, 5, 7, 9, 11, 34, 38, 66, 71, 79, 94, 118, 119, 140, 180, 240, 241,
]);

export interface InesInfo {
	prgBanks: number;
	chrBanks: number;
	mapper: number;
	battery: boolean;
	nes2: boolean;
	trainer: boolean;
}

export type InesResult = { ok: true; info: InesInfo } | { ok: false; error: string };

function mapperNumber(data: Uint8Array): { mapper: number; nes2: boolean } {
	const flags6 = data[6] ?? 0;
	const flags7 = data[7] ?? 0;
	const nes2 = (flags7 & 0x0c) === 0x08;
	const reservedDirty = !nes2 && data.subarray(8, 16).some((byte) => byte !== 0);
	const mapper = reservedDirty ? flags6 >> 4 : (flags6 >> 4) | (flags7 & 0xf0);
	return { mapper, nes2 };
}

export function parseInes(data: Uint8Array): InesResult {
	if (data.length < 16) {
		return { ok: false, error: 'Файл слишком короткий для ROM Dendy.' };
	}
	if (data[0] !== 0x4e || data[1] !== 0x45 || data[2] !== 0x53 || data[3] !== 0x1a) {
		return { ok: false, error: 'Это не ROM Dendy: нет заголовка iNES (NES).' };
	}
	const prgBanks = data[4] ?? 0;
	if (prgBanks === 0) {
		return { ok: false, error: 'В ROM нет программной памяти (PRG).' };
	}
	const { mapper, nes2 } = mapperNumber(data);
	if (!SUPPORTED_MAPPERS.has(mapper)) {
		return {
			ok: false,
			error: `Маппер ${mapper} не поддерживается. Нужен обычный картридж Dendy (мапперы 0–4 и несколько других).`,
		};
	}
	const trainer = ((data[6] ?? 0) & 4) !== 0;
	const expected = 16 + (trainer ? 512 : 0) + prgBanks * 16384;
	if (data.length < expected) {
		return { ok: false, error: 'ROM обрезан: данных меньше, чем указано в заголовке.' };
	}
	return {
		ok: true,
		info: {
			prgBanks,
			chrBanks: data[5] ?? 0,
			mapper,
			battery: ((data[6] ?? 0) & 2) !== 0,
			nes2,
			trainer,
		},
	};
}

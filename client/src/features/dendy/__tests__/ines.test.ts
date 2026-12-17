import { describe, expect, it } from 'vitest';

import { parseInes } from '../ines';

function header(bytes: number[]): Uint8Array {
	const data = new Uint8Array(16 + 16384);
	data.set([0x4e, 0x45, 0x53, 0x1a, ...bytes]);
	return data;
}

describe('iNES header', () => {
	it('accepts a mapper 0 ROM', () => {
		const result = parseInes(header([1, 1, 0, 0]));
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.info.mapper).toBe(0);
			expect(result.info.prgBanks).toBe(1);
		}
	});

	it('rejects a file without the NES magic', () => {
		const result = parseInes(new Uint8Array(32));
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('iNES');
		}
	});

	it('rejects an unsupported mapper', () => {
		const result = parseInes(header([1, 0, 0x60, 0]));
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('Маппер 6');
		}
	});

	it('ignores a dirty high mapper nibble', () => {
		const data = header([1, 0, 0x10, 0xff]);
		data[8] = 1;
		const result = parseInes(data);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.info.mapper).toBe(1);
		}
	});
});

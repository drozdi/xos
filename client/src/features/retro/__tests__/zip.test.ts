import { describe, expect, it } from 'vitest';

import { extractBySuffix, unzip } from '../zip';

function u16(view: number[], value: number) {
	view.push(value & 0xff, (value >> 8) & 0xff);
}

function u32(view: number[], value: number) {
	view.push(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff);
}

function storedZip(name: string, data: Uint8Array): Uint8Array {
	const nameBytes = [...new TextEncoder().encode(name)];
	const local: number[] = [];
	u32(local, 0x04034b50);
	u16(local, 20);
	u16(local, 0);
	u16(local, 0);
	u16(local, 0);
	u16(local, 0);
	u32(local, 0);
	u32(local, data.length);
	u32(local, data.length);
	u16(local, nameBytes.length);
	u16(local, 0);
	const localBytes = [...local, ...nameBytes, ...data];
	const central: number[] = [];
	u32(central, 0x02014b50);
	u16(central, 20);
	u16(central, 20);
	u16(central, 0);
	u16(central, 0);
	u16(central, 0);
	u16(central, 0);
	u32(central, 0);
	u32(central, data.length);
	u32(central, data.length);
	u16(central, nameBytes.length);
	u16(central, 0);
	u16(central, 0);
	u16(central, 0);
	u16(central, 0);
	u32(central, 0);
	u32(central, 0);
	const centralBytes = [...central, ...nameBytes];
	const eocd: number[] = [];
	u32(eocd, 0x06054b50);
	u16(eocd, 0);
	u16(eocd, 0);
	u16(eocd, 1);
	u16(eocd, 1);
	u32(eocd, centralBytes.length);
	u32(eocd, localBytes.length);
	u16(eocd, 0);
	return new Uint8Array([...localBytes, ...centralBytes, ...eocd]);
}

describe('retro zip', () => {
	it('reads a stored entry by suffix', async () => {
		const payload = new Uint8Array([9, 8, 7, 6]);
		const archive = storedZip('freedoom-0.13.0/freedoom1.wad', payload);
		const entries = await unzip(archive);
		expect(entries[0]?.name).toBe('freedoom-0.13.0/freedoom1.wad');
		expect([...entries[0]!.data]).toEqual([9, 8, 7, 6]);
		const extracted = await extractBySuffix(archive, 'freedoom1.wad');
		expect([...extracted]).toEqual([9, 8, 7, 6]);
	});
});

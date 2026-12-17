import { describe, expect, it } from 'vitest';

import { dendyPickerRequest, extractNes, readExplorerRom } from '../rom';

function nes(mapperLow = 0): Uint8Array {
	const data = new Uint8Array(16 + 16384);
	data.set([0x4e, 0x45, 0x53, 0x1a, 1, 0, mapperLow, 0]);
	return data;
}

function storedZip(name: string, payload: Uint8Array): Uint8Array {
	const nameBytes = [...new TextEncoder().encode(name)];
	const push16 = (list: number[], value: number) => list.push(value & 0xff, (value >> 8) & 0xff);
	const push32 = (list: number[], value: number) => list.push(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff);
	const local: number[] = [];
	push32(local, 0x04034b50);
	push16(local, 20);
	push16(local, 0);
	push16(local, 0);
	push16(local, 0);
	push16(local, 0);
	push32(local, 0);
	push32(local, payload.length);
	push32(local, payload.length);
	push16(local, nameBytes.length);
	push16(local, 0);
	const central: number[] = [];
	push32(central, 0x02014b50);
	push16(central, 20);
	push16(central, 20);
	push16(central, 0);
	push16(central, 0);
	push16(central, 0);
	push16(central, 0);
	push32(central, 0);
	push32(central, payload.length);
	push32(central, payload.length);
	push16(central, nameBytes.length);
	push16(central, 0);
	push16(central, 0);
	push16(central, 0);
	push16(central, 0);
	push32(central, 0);
	push32(central, 0);
	const eocd: number[] = [];
	push32(eocd, 0x06054b50);
	push16(eocd, 0);
	push16(eocd, 0);
	push16(eocd, 1);
	push16(eocd, 1);
	push32(eocd, central.length + nameBytes.length);
	push32(eocd, local.length + nameBytes.length + payload.length);
	push16(eocd, 0);
	return new Uint8Array([...local, ...nameBytes, ...payload, ...central, ...nameBytes, ...eocd]);
}

describe('dendy explorer rom', () => {
	it('asks the explorer picker for nes and zip files', () => {
		const request = dendyPickerRequest('window-1');
		expect(request.title).toBe('Выбрать ROM…');
		expect(request.extensions).toEqual(['nes', 'zip']);
		expect(request.consumerAppId).toBe('dendy:open:window-1');
	});

	it('downloads bytes through the explorer download function and checks iNES', async () => {
		const rom = nes();
		const result = await readExplorerRom('local://games/demo.nes', async () => rom);
		expect(result.info.mapper).toBe(0);
		expect(result.bytes).toBe(rom);
	});

	it('takes a nes file out of a zip', async () => {
		const rom = nes(0x10);
		const bytes = await extractNes('pack.zip', storedZip('game.nes', rom));
		expect(bytes[0]).toBe(0x4e);
		expect(bytes[6]).toBe(0x10);
	});
});

export interface ZipEntry {
	name: string;
	data: Uint8Array;
}

function findEocd(data: Uint8Array): number {
	const min = Math.max(0, data.length - 22 - 65536);
	for (let offset = data.length - 22; offset >= min; offset -= 1) {
		if (
			data[offset] === 0x50 &&
			data[offset + 1] === 0x4b &&
			data[offset + 2] === 0x05 &&
			data[offset + 3] === 0x06
		) {
			return offset;
		}
	}
	throw new Error('Это не ZIP-архив');
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
	const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
	const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(data: Uint8Array): Promise<ZipEntry[]> {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const eocd = findEocd(data);
	const count = view.getUint16(eocd + 10, true);
	let cursor = view.getUint32(eocd + 16, true);
	const entries: ZipEntry[] = [];
	for (let index = 0; index < count; index += 1) {
		if (view.getUint32(cursor, true) !== 0x02014b50) {
			throw new Error('Повреждённый ZIP-архив');
		}
		const method = view.getUint16(cursor + 10, true);
		const compressedSize = view.getUint32(cursor + 20, true);
		const nameLength = view.getUint16(cursor + 28, true);
		const extraLength = view.getUint16(cursor + 30, true);
		const commentLength = view.getUint16(cursor + 32, true);
		const localOffset = view.getUint32(cursor + 42, true);
		const name = new TextDecoder().decode(data.subarray(cursor + 46, cursor + 46 + nameLength));
		cursor += 46 + nameLength + extraLength + commentLength;
		if (name.endsWith('/')) {
			continue;
		}
		const localNameLength = view.getUint16(localOffset + 26, true);
		const localExtraLength = view.getUint16(localOffset + 28, true);
		const start = localOffset + 30 + localNameLength + localExtraLength;
		const compressed = data.subarray(start, start + compressedSize);
		let bytes: Uint8Array;
		if (method === 0) {
			bytes = compressed.slice();
		} else if (method === 8) {
			bytes = await inflateRaw(compressed);
		} else {
			throw new Error(`ZIP: метод сжатия ${method} не поддерживается`);
		}
		entries.push({ name, data: bytes });
	}
	return entries;
}

export async function extractBySuffix(data: Uint8Array, suffix: string): Promise<Uint8Array> {
	const needle = suffix.toLowerCase();
	const entries = await unzip(data);
	const found = entries.find((entry) => entry.name.toLowerCase().endsWith(needle));
	if (!found) {
		throw new Error(`В архиве нет ${suffix}`);
	}
	return found.data;
}

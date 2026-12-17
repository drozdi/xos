import { apiClient } from '@/core/api/client';
import { getExplorerDownloadUrl } from '@/features/explorer/explorerApi';
import { explorerOpenPickerConsumerId } from '@/features/explorer/useExplorerSatelliteFile';
import { unzip } from '@/features/retro/zip';

import { parseInes, type InesInfo } from './ines';

export function dendyPickerRequest(windowId: string) {
	return {
		mode: 'open' as const,
		consumerAppId: explorerOpenPickerConsumerId('dendy', windowId),
		fileTypes: ['nes'],
		extensions: ['nes', 'zip'],
		title: 'Выбрать ROM…',
	};
}

export async function fetchExplorerBytes(path: string): Promise<Uint8Array> {
	const { data } = await apiClient.get<ArrayBuffer>(getExplorerDownloadUrl(path), {
		responseType: 'arraybuffer',
	});
	return new Uint8Array(data);
}

export async function extractNes(fileName: string, bytes: Uint8Array): Promise<Uint8Array> {
	if (!fileName.toLowerCase().endsWith('.zip')) {
		return bytes;
	}
	const entries = await unzip(bytes);
	const roms = entries.filter((entry) => entry.name.toLowerCase().endsWith('.nes') && !entry.name.endsWith('/'));
	const rom = roms[0];
	if (!rom) {
		throw new Error('В архиве нет файла .nes.');
	}
	return rom.data;
}

export function inspectRom(bytes: Uint8Array): InesInfo {
	const parsed = parseInes(bytes);
	if (!parsed.ok) {
		throw new Error(parsed.error);
	}
	return parsed.info;
}

export async function readExplorerRom(
	path: string,
	download: (path: string) => Promise<Uint8Array> = fetchExplorerBytes,
): Promise<{ bytes: Uint8Array; info: InesInfo }> {
	const name = path.split('/').pop() ?? path;
	const bytes = await extractNes(name, await download(path));
	return { bytes, info: inspectRom(bytes) };
}

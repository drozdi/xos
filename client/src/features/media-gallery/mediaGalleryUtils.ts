import { userDataApi } from '@/core/api/endpoints/userData';

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'];
const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'mkv'];

export function mediaKind(name: string): 'image' | 'video' | null {
	const ext = name.split('.').pop()?.toLowerCase() ?? '';
	if (IMAGE_EXTS.includes(ext)) {
		return 'image';
	}
	if (VIDEO_EXTS.includes(ext)) {
		return 'video';
	}
	return null;
}

export async function loadAlbums(): Promise<string[]> {
	const row = await userDataApi.getOptional('media-gallery.albums');
	return Array.isArray(row?.value) ? row.value.filter((item): item is string => typeof item === 'string') : [];
}

export async function saveAlbums(albums: string[]): Promise<void> {
	await userDataApi.upsert({ code: 'media-gallery.albums', value: albums });
}

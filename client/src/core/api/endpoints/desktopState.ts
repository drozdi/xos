import { z } from 'zod';

import { apiClient } from '@/core/api/client';

import { userSettingDtoSchema } from './settings';

const desktopStateExplorerLastPathSchema = z.object({
	path: z.string().min(1),
	updatedAt: z.string().optional(),
});

export const desktopStateSnapshotSchema = z.object({
	settings: z.array(userSettingDtoSchema),
	explorerLastPath: desktopStateExplorerLastPathSchema.nullable(),
});

export type DesktopStateSnapshot = z.infer<typeof desktopStateSnapshotSchema>;

const PATH = '/api/desktop-state';

async function load(): Promise<DesktopStateSnapshot> {
	const { data } = await apiClient.get<unknown>(PATH);
	return desktopStateSnapshotSchema.parse(data);
}

async function save(snapshot: DesktopStateSnapshot): Promise<DesktopStateSnapshot> {
	const { data } = await apiClient.put<unknown>(PATH, snapshot);
	return desktopStateSnapshotSchema.parse(data);
}

export type DesktopStateDelta = {
	set?: Partial<Record<'USER' | 'APP' | 'WIN', Record<string, unknown>>>;
	remove?: Partial<Record<'USER' | 'APP' | 'WIN', string[]>>;
	explorerLastPath?: { path: string } | null;
};

async function patch(delta: DesktopStateDelta): Promise<DesktopStateSnapshot> {
	const { data } = await apiClient.patch<unknown>(PATH, delta);
	return desktopStateSnapshotSchema.parse(data);
}

export const desktopStateApi = {
	load,
	save,
	patch,
} as const;

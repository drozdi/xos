import { z } from 'zod';
import { useCallback, useEffect, useState } from 'react';

import { userDataApi } from '@/core/api/endpoints/userData';

const bookmarkSchema = z.object({
	id: z.string(),
	title: z.string(),
	url: z.string(),
	folderId: z.string().nullable(),
	pinned: z.boolean(),
	tags: z.array(z.string()),
});

const folderSchema = z.object({
	id: z.string(),
	name: z.string(),
});

const sessionSchema = z.object({
	id: z.string(),
	title: z.string(),
	urls: z.array(z.string()),
});

export type BrowserBookmark = z.infer<typeof bookmarkSchema>;
export type BookmarkFolder = z.infer<typeof folderSchema>;
export type BrowserSession = z.infer<typeof sessionSchema>;

const BOOKMARKS = 'browser.bookmarks';
const SESSIONS = 'browser.sessions';

async function readJson<T>(code: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
	const row = await userDataApi.getOptional(code);
	const parsed = schema.safeParse(row?.value);
	return parsed.success ? parsed.data : fallback;
}

export async function loadBookmarks(): Promise<{ folders: BookmarkFolder[]; bookmarks: BrowserBookmark[] }> {
	return readJson(
		BOOKMARKS,
		z.object({ folders: z.array(folderSchema), bookmarks: z.array(bookmarkSchema) }),
		{ folders: [], bookmarks: [] },
	);
}

export async function saveBookmarks(value: { folders: BookmarkFolder[]; bookmarks: BrowserBookmark[] }): Promise<void> {
	await userDataApi.upsert({ code: BOOKMARKS, value });
}

async function loadSessions(): Promise<BrowserSession[]> {
	return readJson(SESSIONS, z.array(sessionSchema), []);
}

export async function saveSessions(sessions: BrowserSession[]): Promise<void> {
	await userDataApi.upsert({ code: SESSIONS, value: sessions });
}

export function useBrowserBookmarks() {
	const [folders, setFolders] = useState<BookmarkFolder[]>([]);
	const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>([]);
	const [sessions, setSessions] = useState<BrowserSession[]>([]);

	const reload = useCallback(async () => {
		const data = await loadBookmarks();
		setFolders(data.folders);
		setBookmarks(data.bookmarks);
		setSessions(await loadSessions());
	}, []);

	useEffect(() => {
		void reload();
	}, [reload]);

	return { folders, bookmarks, sessions, reload, setFolders, setBookmarks, setSessions };
}

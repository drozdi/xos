import { Button, Group, Stack, Tabs, Text, TextInput } from '@mantine/core';
import { useState } from 'react';

import { useAppManager } from '@/core/appManager/useAppManager';
import { useWmStore } from '@/core/windowManager/useWmStore';
import {
	saveBookmarks,
	saveSessions,
	useBrowserBookmarks,
	type BookmarkFolder,
	type BrowserBookmark,
} from '@/features/browser/bookmarksStore';

export default function BrowserBookmarksApp() {
	const launchApp = useAppManager((s) => s.launchApp);
	const { folders, bookmarks, sessions, setFolders, setBookmarks, setSessions } = useBrowserBookmarks();
	const [folderId, setFolderId] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [title, setTitle] = useState('');
	const [url, setUrl] = useState('');
	const [folderName, setFolderName] = useState('');

	const persist = async (nextFolders: BookmarkFolder[], nextBookmarks: BrowserBookmark[]) => {
		setFolders(nextFolders);
		setBookmarks(nextBookmarks);
		await saveBookmarks({ folders: nextFolders, bookmarks: nextBookmarks });
	};

	const visible = bookmarks.filter((item) => {
		if (folderId && item.folderId !== folderId) {
			return false;
		}
		const needle = query.trim().toLocaleLowerCase('ru');
		return !needle || `${item.title} ${item.url}`.toLocaleLowerCase('ru').includes(needle);
	});

	return (
		<Tabs defaultValue="bookmarks" p="md" h="100%">
			<Tabs.List>
				<Tabs.Tab value="bookmarks">Закладки</Tabs.Tab>
				<Tabs.Tab value="sessions">Сессии</Tabs.Tab>
			</Tabs.List>
			<Tabs.Panel value="bookmarks" pt="sm">
				<Group align="flex-start" wrap="nowrap">
					<Stack gap={4} w={180}>
						<Button variant={folderId === null ? 'filled' : 'subtle'} onClick={() => setFolderId(null)}>
							Все
						</Button>
						{folders.map((folder) => (
							<Group key={folder.id} gap={4} wrap="nowrap">
								<Button
									variant={folderId === folder.id ? 'filled' : 'subtle'}
									onClick={() => setFolderId(folder.id)}
									style={{ flex: 1 }}
								>
									{folder.name}
								</Button>
								<Button
									size="compact-xs"
									variant="light"
									onClick={() => {
										const name = window.prompt('Имя папки', folder.name)?.trim();
										if (!name) {
											return;
										}
										void persist(
											folders.map((row) => (row.id === folder.id ? { ...row, name } : row)),
											bookmarks,
										);
									}}
								>
									Изм.
								</Button>
								<Button
									size="compact-xs"
									color="red"
									variant="light"
									onClick={() => {
										void persist(
											folders.filter((row) => row.id !== folder.id),
											bookmarks.map((row) => (row.folderId === folder.id ? { ...row, folderId: null } : row)),
										);
										if (folderId === folder.id) {
											setFolderId(null);
										}
									}}
								>
									Удал.
								</Button>
							</Group>
						))}
						<TextInput
							placeholder="Новая папка"
							value={folderName}
							onChange={(event) => setFolderName(event.currentTarget.value)}
						/>
						<Button
							size="xs"
							onClick={() => {
								if (!folderName.trim()) {
									return;
								}
								void persist([...folders, { id: crypto.randomUUID(), name: folderName.trim() }], bookmarks);
								setFolderName('');
							}}
						>
							Добавить папку
						</Button>
					</Stack>
					<Stack gap="xs" style={{ flex: 1 }}>
						<TextInput placeholder="Поиск" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
						<Group>
							<Button
								size="xs"
								variant="light"
								onClick={() => {
									const blob = new Blob([JSON.stringify({ folders, bookmarks }, null, 2)], { type: 'application/json' });
									const link = document.createElement('a');
									link.href = URL.createObjectURL(blob);
									link.download = 'bookmarks.json';
									link.click();
								}}
							>
								Экспорт
							</Button>
							<Button
								size="xs"
								variant="light"
								onClick={() => {
									const input = document.createElement('input');
									input.type = 'file';
									input.accept = 'application/json';
									input.onchange = () => {
										const file = input.files?.[0];
										if (!file) {
											return;
										}
										void file.text().then((text) => {
											const parsed = JSON.parse(text) as { folders?: BookmarkFolder[]; bookmarks?: BrowserBookmark[] };
											void persist(parsed.folders ?? [], parsed.bookmarks ?? []);
										});
									};
									input.click();
								}}
							>
								Импорт
							</Button>
						</Group>
						<Group>
							<TextInput placeholder="Название" value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
							<TextInput placeholder="https://" value={url} onChange={(event) => setUrl(event.currentTarget.value)} style={{ flex: 1 }} />
							<Button
								onClick={() => {
									if (!url.trim()) {
										return;
									}
									void persist(folders, [
										...bookmarks,
										{
											id: crypto.randomUUID(),
											title: title.trim() || url.trim(),
											url: url.trim(),
											folderId,
											pinned: false,
											tags: [],
										},
									]);
									setTitle('');
									setUrl('');
								}}
							>
								Добавить
							</Button>
						</Group>
						{visible.map((item) => (
							<Group key={item.id} justify="space-between">
								<Button
									variant="subtle"
									onClick={() =>
										void launchApp('browser', { instanceKey: crypto.randomUUID(), props: { url: item.url } })
									}
								>
									{item.title}
								</Button>
								<Button
									size="compact-xs"
									variant="light"
									onClick={() =>
										void persist(
											folders,
											bookmarks.map((row) => (row.id === item.id ? { ...row, pinned: !row.pinned } : row)),
										)
									}
								>
									{item.pinned ? 'Открепить' : 'Закрепить'}
								</Button>
							</Group>
						))}
					</Stack>
				</Group>
			</Tabs.Panel>
			<Tabs.Panel value="sessions" pt="sm">
				<Stack gap="sm">
					<Button
						onClick={() => {
							const urls = Object.values(useWmStore.getState().windows)
								.filter((window) => window.appId === 'browser' && typeof window.props?.url === 'string')
								.map((window) => String(window.props?.url));
							const next = [
								...sessions,
								{ id: crypto.randomUUID(), title: `Сессия ${sessions.length + 1}`, urls },
							];
							setSessions(next);
							void saveSessions(next);
						}}
					>
						Сохранить открытые окна
					</Button>
					{sessions.map((session) => (
						<Group key={session.id} justify="space-between">
							<Text>
								{session.title}: {session.urls.length}
							</Text>
							<Button
								size="xs"
								onClick={() => {
									for (const item of session.urls.slice(0, 8)) {
										void launchApp('browser', { instanceKey: crypto.randomUUID(), props: { url: item } });
									}
								}}
							>
								Открыть сессию
							</Button>
						</Group>
					))}
				</Stack>
			</Tabs.Panel>
		</Tabs>
	);
}

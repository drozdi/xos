import { Button, Stack, Text, Title } from '@mantine/core';
import { useEffect, useState } from 'react';

import { useAppManager } from '@/core/appManager/useAppManager';
import { loadBookmarks, type BrowserBookmark } from '@/features/browser/bookmarksStore';

import { BrowserIcon } from './BrowserIcon';

interface BrowserNewTabProps {
	onNavigate: (url: string) => void;
}

const QUICK_LINKS = [
	{ label: 'DuckDuckGo', url: 'https://duckduckgo.com' },
	{ label: 'Wikipedia', url: 'https://ru.wikipedia.org' },
	{ label: 'GitHub', url: 'https://github.com' },
];

export function BrowserNewTab({ onNavigate }: BrowserNewTabProps) {
	const launchApp = useAppManager((s) => s.launchApp);
	const [pinned, setPinned] = useState<BrowserBookmark[]>([]);

	useEffect(() => {
		void loadBookmarks().then((data) => setPinned(data.bookmarks.filter((item) => item.pinned)));
	}, []);

	const links = pinned.length > 0 ? pinned.map((item) => ({ label: item.title, url: item.url })) : QUICK_LINKS;

	return (
		<Stack align="center" justify="center" gap="md" p="xl" h="100%" style={{ minHeight: 0 }}>
			<BrowserIcon size={48} />
			<Title order={4}>Новая вкладка</Title>
			<Text size="sm" c="dimmed" ta="center" maw={360}>
				Введите адрес в строку поиска или выберите сайт ниже
			</Text>
			<Stack gap="xs">
				{links.map((link) => (
					<Button key={link.url} variant="light" onClick={() => onNavigate(link.url)}>
						{link.label}
					</Button>
				))}
			</Stack>
			<Button variant="subtle" onClick={() => void launchApp('browser-bookmarks')}>
				Все закладки
			</Button>
		</Stack>
	);
}

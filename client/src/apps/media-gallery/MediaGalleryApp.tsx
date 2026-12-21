import { Button, Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';

import { fetchExplorerConfig, fetchExplorerList, type ExplorerEntry } from '@/features/explorer/explorerApi';
import { loadAlbums, mediaKind, saveAlbums } from '@/features/media-gallery/mediaGalleryUtils';

import { MediaLightbox } from './MediaLightbox';
import { MediaThumb } from './MediaThumb';

export default function MediaGalleryApp() {
	const [disks, setDisks] = useState<Array<{ label: string; path: string }>>([]);
	const [albums, setAlbums] = useState<string[]>([]);
	const [path, setPath] = useState('home://');
	const [items, setItems] = useState<ExplorerEntry[]>([]);
	const [filter, setFilter] = useState('all');
	const [tile, setTile] = useState(120);
	const [sort, setSort] = useState('name');
	const [lightbox, setLightbox] = useState<number | null>(null);

	useEffect(() => {
		void fetchExplorerConfig().then((config) => {
			setDisks(config.disks.map((disk) => ({ label: disk.label, path: `${disk.code}://` })));
		});
		void loadAlbums().then(setAlbums);
	}, []);

	useEffect(() => {
		void fetchExplorerList(path).then((list) => setItems(list.items));
	}, [path]);

	const folders = items.filter((item) => item.type === 'folder');
	const media = useMemo(
		() =>
			items.filter((item) => {
				const kind = mediaKind(item.name);
				if (!kind) {
					return false;
				}
				return filter === 'all' || (filter === 'photo' ? kind === 'image' : kind === 'video');
			})
			.sort((a, b) => (sort === 'size' ? b.size - a.size : a.name.localeCompare(b.name, 'ru'))),
		[filter, items, sort],
	);

	return (
		<Group align="stretch" gap="md" p="md" h="100%" wrap="nowrap">
			<Stack gap={4} w={180}>
				<Text size="sm" fw={600}>
					Альбомы
				</Text>
				{albums.map((album) => (
					<Button key={album} variant="subtle" onClick={() => setPath(album)}>
						{album}
					</Button>
				))}
				<Button
					size="xs"
					variant="light"
					onClick={() => {
						const next = albums.includes(path) ? albums : [...albums, path];
						setAlbums(next);
						void saveAlbums(next);
					}}
				>
					Закрепить папку
				</Button>
				<Text size="sm" fw={600}>
					Диски
				</Text>
				{disks.map((disk) => (
					<Button key={disk.path} variant="subtle" onClick={() => setPath(disk.path)}>
						{disk.label}
					</Button>
				))}
			</Stack>
			<Stack gap="sm" style={{ flex: 1, minWidth: 0 }}>
				<Group>
					<Group gap={4}>
						{path
							.replace('://', ':///')
							.split('/')
							.filter(Boolean)
							.map((part, index, parts) => {
								const next = parts.slice(0, index + 1).join('/').replace(':///', '://');
								return (
									<Button key={next} size="compact-xs" variant="subtle" onClick={() => setPath(next.endsWith(':') ? `${next}//` : next)}>
										{part.replace(':', '')}
									</Button>
								);
							})}
					</Group>
					<SegmentedControl
						value={filter}
						onChange={setFilter}
						data={[
							{ value: 'all', label: 'Все' },
							{ value: 'photo', label: 'Фото' },
							{ value: 'video', label: 'Видео' },
						]}
					/>
					<SegmentedControl
						value={sort}
						onChange={setSort}
						data={[
							{ value: 'name', label: 'Имя' },
							{ value: 'size', label: 'Размер' },
						]}
					/>
					<SegmentedControl
						value={String(tile)}
						onChange={(value) => setTile(Number(value))}
						data={[
							{ value: '88', label: 'S' },
							{ value: '120', label: 'M' },
							{ value: '168', label: 'L' },
						]}
					/>
					<Button size="xs" disabled={media.length === 0} onClick={() => setLightbox(0)}>
						Слайд-шоу
					</Button>
				</Group>
				<Group gap="xs">
					{folders.map((folder) => (
						<Button key={folder.path ?? folder.name} variant="light" onClick={() => setPath(folder.path ?? path)}>
							{folder.name}
						</Button>
					))}
				</Group>
				<Group gap="xs" align="flex-start">
					{media.map((entry, index) => (
						<MediaThumb key={entry.path ?? entry.name} entry={entry} size={tile} onOpen={() => setLightbox(index)} />
					))}
				</Group>
			</Stack>
			{lightbox !== null ? (
				<MediaLightbox items={media} index={lightbox} onClose={() => setLightbox(null)} onIndex={setLightbox} />
			) : null}
		</Group>
	);
}

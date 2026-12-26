import { Button, Group, Modal } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';

import { getExplorerDownloadUrl, type ExplorerEntry } from '@/features/explorer/explorerApi';
import { openVfsPathWithApp } from '@/features/explorer/openWithRegistry';
import { useExplorerMediaUrl } from '@/features/explorer/useExplorerMediaUrl';
import { mediaKind } from '@/features/media-gallery/mediaGalleryUtils';

export function MediaLightbox({
	items,
	index,
	onClose,
	onIndex,
}: {
	items: ExplorerEntry[];
	index: number;
	onClose: () => void;
	onIndex: (index: number) => void;
}) {
	const entry = items[index];
	const kind = entry ? mediaKind(entry.name) : null;
	const url = useExplorerMediaUrl(kind === 'image' ? (entry?.path ?? null) : null);
	const videoUrl = useExplorerMediaUrl(kind === 'video' ? (entry?.path ?? null) : null);
	const [slideshow, setSlideshow] = useState(false);
	const [zoom, setZoom] = useState(1);
	const pinch = useRef<number | null>(null);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				onClose();
			}
			if (event.key === 'ArrowRight') {
				onIndex(Math.min(items.length - 1, index + 1));
			}
			if (event.key === 'ArrowLeft') {
				onIndex(Math.max(0, index - 1));
			}
			if (event.key === ' ') {
				event.preventDefault();
				setSlideshow((value) => !value);
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [index, items.length, onClose, onIndex]);

	useEffect(() => {
		if (!slideshow) {
			return;
		}
		const timer = window.setInterval(() => onIndex((index + 1) % items.length), 4000);
		return () => window.clearInterval(timer);
	}, [slideshow, index, items.length, onIndex]);

	if (!entry?.path) {
		return null;
	}

	return (
		<Modal opened onClose={onClose} size="xl" title={entry.name}>
			{kind === 'video' && videoUrl ? <video src={videoUrl} controls autoPlay style={{ width: '100%' }} /> : null}
			{kind === 'image' && url ? (
				<img
					src={url}
					alt=""
					style={{ maxWidth: '100%', transform: `scale(${zoom})`, transformOrigin: 'center center' }}
					onTouchStart={(event) => {
						const a = event.touches[0];
						const b = event.touches[1];
						if (a && b) {
							pinch.current = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
						}
					}}
					onTouchMove={(event) => {
						const a = event.touches[0];
						const b = event.touches[1];
						if (a && b && pinch.current) {
							const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
							setZoom((value) => Math.min(4, Math.max(1, value * (distance / pinch.current!))));
							pinch.current = distance;
						}
					}}
				/>
			) : null}
			<Group mt="sm">
				<Button
					size="xs"
					onClick={() =>
						void openVfsPathWithApp(kind === 'video' ? 'explorer-video-player' : 'explorer-image-viewer', entry.path!)
					}
				>
					Открыть в просмотрщике
				</Button>
				<Button size="xs" component="a" href={getExplorerDownloadUrl(entry.path)}>
					Скачать
				</Button>
			</Group>
		</Modal>
	);
}

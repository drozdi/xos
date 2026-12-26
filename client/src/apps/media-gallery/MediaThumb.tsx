import { Box, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';

import type { ExplorerEntry } from '@/features/explorer/explorerApi';
import { useExplorerThumbUrl } from '@/features/explorer/useExplorerThumbUrl';
import { mediaKind } from '@/features/media-gallery/mediaGalleryUtils';

export function MediaThumb({
	entry,
	size,
	onOpen,
}: {
	entry: ExplorerEntry;
	size: number;
	onOpen: () => void;
}) {
	const ref = useRef<HTMLButtonElement>(null);
	const [visible, setVisible] = useState(false);
	const kind = mediaKind(entry.name);
	const path = entry.path ?? null;
	const thumbWidth = size <= 120 ? 120 : size <= 240 ? 240 : 480;
	const url = useExplorerThumbUrl(visible && kind === 'image' ? path : null, thumbWidth);

	useEffect(() => {
		const node = ref.current;
		if (!node) {
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((item) => item.isIntersecting)) {
					setVisible(true);
				}
			},
			{ rootMargin: '200px' },
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return (
		<button
			ref={ref}
			type="button"
			onClick={onOpen}
			style={{
				width: size,
				border: '1px solid var(--xos-shell-border)',
				background: 'var(--xos-window-bg)',
				padding: 4,
				cursor: 'pointer',
			}}
		>
			<Box h={size - 28} style={{ display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
				{kind === 'image' && url ? (
					<img src={url} alt="" style={{ maxWidth: '100%', maxHeight: '100%' }} />
				) : (
					<Text size="xs">{kind === 'video' ? 'Видео' : '…'}</Text>
				)}
			</Box>
			<Text size="xs" lineClamp={1}>
				{entry.name}
			</Text>
		</button>
	);
}

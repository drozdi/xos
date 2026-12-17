import type { ComponentType, LazyExoticComponent } from 'react';

import type { AppManifest } from '@/core/appManager/types';

import { dispatchRetroAction } from './actions';
import { getRetroGame, type RetroGameId } from './games';

export function retroManifest(options: {
	id: RetroGameId;
	icon: ComponentType<{ size?: number }>;
	component: LazyExoticComponent<ComponentType>;
	sort: number;
}): AppManifest {
	const game = getRetroGame(options.id);
	return {
		id: game.id,
		name: game.title,
		version: '1.0.0',
		icon: options.icon,
		component: options.component,
		defaultSize: { width: 960, height: 640 },
		minSize: { width: 640, height: 480 },
		wmGroup: 'games',
		startMenuGroup: 'games',
		taskbarGroup: 'games',
		startMenuSort: options.sort,
		singleInstance: true,
		menu: () => import('./menu').then((module) => module.createRetroMenu(game.id)),
		contextMenu: {
			windowOverrides: {
				refresh: {
					id: 'refresh',
					label: 'Заново',
					onClick: () => dispatchRetroAction(game.id, 'restart'),
				},
			},
		},
	};
}

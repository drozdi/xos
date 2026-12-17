import type { AppMenuConfig } from '@/core/appMenu/types';

import { dispatchRetroAction } from './actions';

export function createRetroMenu(gameId: string): AppMenuConfig {
	return {
		layout: 'menu',
		items: [
			{
				id: 'game',
				type: 'submenu',
				label: 'Игра',
				items: [
					{
						id: 'restart',
						label: 'Заново',
						onClick: () => dispatchRetroAction(gameId, 'restart'),
					},
					{
						id: 'mute',
						label: 'Звук',
						onClick: () => dispatchRetroAction(gameId, 'toggle-mute'),
					},
					{
						id: 'fullscreen',
						label: 'На весь экран',
						onClick: () => dispatchRetroAction(gameId, 'fullscreen'),
					},
					{
						id: 'clear',
						label: 'Очистить данные',
						onClick: () => dispatchRetroAction(gameId, 'clear'),
					},
				],
			},
		],
	};
}

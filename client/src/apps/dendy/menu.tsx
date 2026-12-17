import type { AppMenuConfig } from '@/core/appMenu/types';
import { dispatchDendy } from '@/features/dendy/actions';

const menu: AppMenuConfig = {
	layout: 'menu',
	items: [
		{
			id: 'file',
			type: 'submenu',
			label: 'Файл',
			items: [
				{
					id: 'open',
					label: 'Выбрать ROM…',
					shortcut: 'Ctrl+O',
					onClick: (ctx) => dispatchDendy(ctx.windowId, 'open'),
				},
			],
		},
		{
			id: 'game',
			type: 'submenu',
			label: 'Игра',
			items: [
				{
					id: 'pause',
					label: 'Пауза',
					onClick: (ctx) => dispatchDendy(ctx.windowId, 'pause'),
				},
				{
					id: 'reset',
					label: 'Reset',
					onClick: (ctx) => dispatchDendy(ctx.windowId, 'reset'),
				},
				{
					id: 'fullscreen',
					label: 'На весь экран',
					onClick: (ctx) => dispatchDendy(ctx.windowId, 'fullscreen'),
				},
				{
					id: 'keys',
					label: 'Клавиши',
					onClick: (ctx) => dispatchDendy(ctx.windowId, 'keys'),
				},
			],
		},
	],
};

export default menu;

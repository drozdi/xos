import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';
import { registerExplorerFileAssociation } from '@/features/explorer/openWithRegistry';

import { DendyIcon } from './DendyIcon';

registerExplorerFileAssociation({
	appId: 'dendy',
	label: 'Dendy (NES)',
	fileTypes: ['nes'],
	extensions: ['nes'],
	contextMenuLabel: 'Открыть в Dendy',
});

const DendyApp = lazy(() => import('./DendyApp'));

const manifest: AppManifest = {
	id: 'dendy',
	name: 'Dendy (NES)',
	version: '1.0.0',
	icon: DendyIcon,
	component: DendyApp,
	defaultSize: { width: 780, height: 640 },
	minSize: { width: 520, height: 420 },
	wmGroup: 'games',
	startMenuGroup: 'games',
	taskbarGroup: 'games',
	startMenuSort: 44,
	singleInstance: true,
	menu: () => import('./menu').then((module) => module.default),
};

export default manifest;

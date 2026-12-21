import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';

import { PlanAppIcon } from '../shared/AppIcons';

const BrowserBookmarksApp = lazy(() => import('./BrowserBookmarksApp'));

const manifest: AppManifest = {
	id: 'browser-bookmarks',
	name: 'Закладки',
	version: '1.0.0',
	icon: PlanAppIcon,
	component: BrowserBookmarksApp,
	defaultSize: { width: 820, height: 560 },
	minSize: { width: 520, height: 360 },
	wmGroup: 'tools',
	startMenuGroup: 'tools',
	taskbarGroup: 'tools',
	singleInstance: true,
};

export default manifest;

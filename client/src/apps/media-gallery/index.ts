import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';
import { canReadExplorer } from '@/features/explorer/explorerAccess';

import { PlanAppIcon } from '../shared/AppIcons';

const MediaGalleryApp = lazy(() => import('./MediaGalleryApp'));

const manifest: AppManifest = {
	id: 'media-gallery',
	name: 'Медиа-галерея',
	version: '1.0.0',
	icon: PlanAppIcon,
	component: MediaGalleryApp,
	defaultSize: { width: 1020, height: 680 },
	minSize: { width: 640, height: 420 },
	wmGroup: 'explorer',
	startMenuGroup: 'tools',
	taskbarGroup: 'explorer',
	requiredRole: 'explorer',
	canAccess: canReadExplorer,
	singleInstance: false,
};

export default manifest;

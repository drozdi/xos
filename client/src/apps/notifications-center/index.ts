import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';

import { PlanAppIcon } from '../shared/AppIcons';

const NotificationsCenterApp = lazy(() => import('./NotificationsCenterApp'));

const manifest: AppManifest = {
	id: 'notifications-center',
	name: 'Центр уведомлений',
	version: '1.0.0',
	icon: PlanAppIcon,
	component: NotificationsCenterApp,
	defaultSize: { width: 760, height: 560 },
	minSize: { width: 480, height: 360 },
	wmGroup: 'tools',
	startMenuGroup: 'tools',
	taskbarGroup: 'tools',
	singleInstance: true,
};

export default manifest;

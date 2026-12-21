import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';

import { PlanAppIcon } from '../shared/AppIcons';

const TimeTrackerApp = lazy(() => import('./TimeTrackerApp'));

const manifest: AppManifest = {
	id: 'time-tracker',
	name: 'Трекер времени',
	version: '1.0.0',
	icon: PlanAppIcon,
	component: TimeTrackerApp,
	defaultSize: { width: 780, height: 580 },
	minSize: { width: 480, height: 360 },
	wmGroup: 'tools',
	startMenuGroup: 'tools',
	taskbarGroup: 'tools',
	singleInstance: true,
};

export default manifest;

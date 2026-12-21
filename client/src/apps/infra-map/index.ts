import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';

import { PlanAppIcon } from '../shared/AppIcons';

const InfraMapApp = lazy(() => import('./InfraMapApp'));

const manifest: AppManifest = {
	id: 'infra-map',
	name: 'Карта инфраструктуры',
	version: '1.0.0',
	icon: PlanAppIcon,
	component: InfraMapApp,
	defaultSize: { width: 1080, height: 700 },
	minSize: { width: 720, height: 480 },
	wmGroup: 'system',
	startMenuGroup: 'system',
	taskbarGroup: 'system',
	singleInstance: true,
};

export default manifest;

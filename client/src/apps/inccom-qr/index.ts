import { lazy } from 'react';

import type { AppManifest } from '@/core/appManager/types';
import { canReadInccom } from '@/features/inccom/inccomAccess';

import { IncComIcon } from '../inccom/IncComIcon';

const IncComQrApp = lazy(() => import('./IncComQrApp'));

const manifest: AppManifest = {
	id: 'inccom-qr',
	name: 'Сканер QR',
	version: '1.0.0',
	icon: IncComIcon,
	component: IncComQrApp,
	defaultSize: { width: 420, height: 560 },
	minSize: { width: 320, height: 420 },
	wmGroup: 'inccom',
	taskbarGroup: 'inccom',
	requiredRole: 'inccom',
	canAccess: canReadInccom,
	startMenu: false,
	startMenuList: false,
	singleInstance: true,
	instanceKey: 'scan',
};

export default manifest;

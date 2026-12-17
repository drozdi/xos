import { lazy } from 'react';

import { retroManifest } from '@/features/retro/manifest';

import { DoomIcon } from './DoomIcon';

const DoomApp = lazy(() => import('./DoomApp'));

export default retroManifest({
	id: 'doom',
	icon: DoomIcon,
	component: DoomApp,
	sort: 40,
});

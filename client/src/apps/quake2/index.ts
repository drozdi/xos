import { lazy } from 'react';

import { retroManifest } from '@/features/retro/manifest';

import { Quake2Icon } from './Quake2Icon';

const Quake2App = lazy(() => import('./Quake2App'));

export default retroManifest({
	id: 'quake2',
	icon: Quake2Icon,
	component: Quake2App,
	sort: 43,
});

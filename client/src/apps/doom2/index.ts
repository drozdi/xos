import { lazy } from 'react';

import { retroManifest } from '@/features/retro/manifest';

import { Doom2Icon } from './Doom2Icon';

const Doom2App = lazy(() => import('./Doom2App'));

export default retroManifest({
	id: 'doom2',
	icon: Doom2Icon,
	component: Doom2App,
	sort: 41,
});

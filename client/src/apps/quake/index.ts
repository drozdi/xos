import { lazy } from 'react';

import { retroManifest } from '@/features/retro/manifest';

import { QuakeIcon } from './QuakeIcon';

const QuakeApp = lazy(() => import('./QuakeApp'));

export default retroManifest({
	id: 'quake',
	icon: QuakeIcon,
	component: QuakeApp,
	sort: 42,
});

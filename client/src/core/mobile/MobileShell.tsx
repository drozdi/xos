import { useEffect, useRef } from 'react';

import { useAppManager } from '@/core/appManager';
import { ShellSearch } from '@/core/desktop/ShellSearch';
import {
	attachPageLifecycleListeners,
	registerUnloadFlush,
} from '@/core/lifecycle/pageLifecycle';
import { LocalRemindersWatcher } from '@/core/notifications/LocalRemindersWatcher';
import { DueNotifyWatcher } from '@/core/notifications';
import { getDesktopStatePersister } from '@/core/settings/desktopStatePersister';
import { useWmStore } from '@/core/windowManager/useWmStore';

import { MobileAppLibrary } from './MobileAppLibrary';
import { MobileAppScreen } from './MobileAppScreen';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileHome } from './MobileHome';
import { MobileNotifications } from './MobileNotifications';
import { MobileSwitcher } from './MobileSwitcher';
import { MobileTopBar } from './MobileTopBar';
import { useHistoryBack } from './useHistoryBack';
import { useMobileGestures } from './useMobileGestures';
import { useMobileNavStore } from './mobileNavStore';
import './mobile.css';

export function MobileShell() {
	const restoreFromHistory = useAppManager((state) => state.restoreFromHistory);
	const initializedRef = useRef(false);
	const view = useMobileNavStore((state) => state.view);
	const activeWindowId = useMobileNavStore((state) => state.activeWindowId);
	const title = useWmStore((state) =>
		activeWindowId ? (state.windows[activeWindowId]?.title ?? 'XOS') : 'XOS',
	);

	useHistoryBack();
	useMobileGestures();

	useEffect(() => {
		attachPageLifecycleListeners();
		return registerUnloadFlush(() => {
			getDesktopStatePersister().flushOnPageHide();
		});
	}, []);

	useEffect(() => {
		if (initializedRef.current) {
			return;
		}
		initializedRef.current = true;
		void restoreFromHistory();
	}, [restoreFromHistory]);

	const heading =
		view === 'app'
			? title
			: view === 'library'
				? 'Приложения'
				: view === 'switcher'
					? 'Открытые'
					: view === 'notifications'
						? 'Уведомления'
						: 'XOS';

	return (
		<div className="xos-mobile-shell">
			<DueNotifyWatcher />
			<LocalRemindersWatcher />
			<ShellSearch />
			<MobileTopBar title={heading} />
			<div className="xos-mobile-body">
				<div style={{ display: view === 'home' ? 'block' : 'none', height: '100%' }}>
					<MobileHome />
				</div>
				{view === 'library' ? <MobileAppLibrary /> : null}
				{view === 'notifications' ? <MobileNotifications /> : null}
				{view === 'switcher' ? <MobileSwitcher /> : null}
				<MobileAppScreen />
			</div>
			<MobileBottomNav />
		</div>
	);
}

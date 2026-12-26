import { Box } from '@mantine/core';
import { useEffect, useRef } from 'react';

import { HKEY_CONFIG_DEFAULTS } from '@/config/defaults';
import { useAppManager } from '@/core/appManager';
import { DesktopSurface } from '@/core/desktop/DesktopSurface';
import { readDesktopPage, switchDesktopPage } from '@/core/desktop/desktopWidgets';
import { ShellSearch } from '@/core/desktop/ShellSearch';
import { Layout, LayoutArea } from '@/core/layout';
import {
	attachPageLifecycleListeners,
	registerUnloadFlush,
} from '@/core/lifecycle/pageLifecycle';
import { LocalRemindersWatcher } from '@/core/notifications/LocalRemindersWatcher';
import { DueNotifyWatcher } from '@/core/notifications';
import { getDesktopStatePersister } from '@/core/settings/desktopStatePersister';
import { Taskbar } from '@/core/taskbar';
import { WindowManager } from '@/core/windowManager';
import { MobileShell } from '@/core/mobile/MobileShell';
import { ShellModeProvider, useShellModeValue } from '@/core/shell/ShellModeContext';

/**
 * After auth + settings hydrate: restore open apps from APP.launchHistory + WIN geometry.
 * Same path for fresh login and returning session (token hydrate after browser reopen).
 */
function DesktopRoot() {
	const mode = useShellModeValue();
	const restoreFromHistory = useAppManager((state) => state.restoreFromHistory);
	const initializedRef = useRef(false);

	useEffect(() => {
		attachPageLifecycleListeners();
		const unregisterFlush = registerUnloadFlush(() => {
			getDesktopStatePersister().flushOnPageHide();
		});
		return unregisterFlush;
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (!event.ctrlKey || !event.altKey) {
				return;
			}
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
				return;
			}
			event.preventDefault();
			void (async () => {
				const current = await readDesktopPage();
				const next = event.key === 'ArrowRight' ? current + 1 : current - 1;
				await switchDesktopPage(next);
			})();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, []);

	useEffect(() => {
		if (initializedRef.current) {return;}
		initializedRef.current = true;

		void (async () => {
			await restoreFromHistory();
		})();
	}, [restoreFromHistory]);

	if (mode === 'mobile') {
		return <MobileShell />;
	}

	return (
		<>
			<DueNotifyWatcher />
			<LocalRemindersWatcher />
			<ShellSearch />
			<Layout
				view={HKEY_CONFIG_DEFAULTS.layout.view}
				mobileView={HKEY_CONFIG_DEFAULTS.layout.mobileView}
			>
				<LayoutArea area="m">
					<Box style={{ position: 'absolute', inset: 0 }}>
						<DesktopSurface />
						<WindowManager />
					</Box>
				</LayoutArea>
				<LayoutArea area="f">
					<Taskbar />
				</LayoutArea>
			</Layout>
		</>
	);
}

export function Desktop() {
	return (
		<ShellModeProvider>
			<DesktopRoot />
		</ShellModeProvider>
	);
}

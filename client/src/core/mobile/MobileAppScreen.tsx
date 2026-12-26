import { useShallow } from 'zustand/react/shallow';

import { AppWindowContent } from '@/core/windowManager/WindowManager';
import { useWmStore } from '@/core/windowManager/useWmStore';
import { selectContentWindow, selectMountedWindowIds } from '@/core/windowManager/windowSelectors';

import { useMobileNavStore } from './mobileNavStore';

export function MobileAppScreen() {
	const activeWindowId = useMobileNavStore((state) => state.activeWindowId);
	const view = useMobileNavStore((state) => state.view);
	const mounted = useWmStore(useShallow(selectMountedWindowIds));
	const windows = useWmStore((state) => state.windows);

	return (
		<div className="xos-mobile-windows">
			{mounted.map((windowId) => {
				const window = windows[windowId];
				if (!window || window.shellRole === 'widget') {
					return null;
				}
				const content = selectContentWindow(window);
				if (!content) {
					return null;
				}
				const visible = view === 'app' && activeWindowId === windowId;
				return (
					<div
						key={windowId}
						className="xos-mobile-window"
						style={{ display: visible ? 'flex' : 'none' }}
					>
						<AppWindowContent window={{ ...content, visible }} />
					</div>
				);
			})}
		</div>
	);
}

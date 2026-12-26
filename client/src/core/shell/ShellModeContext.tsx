import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';

import { useWmStore } from '@/core/windowManager/useWmStore';
import {
	fromPersistedState,
	isPersistedWindowState,
	makeWinSettingKey,
} from '@/core/windowManager/persistWindow';
import { settingManager } from '@/core/settings/SettingManager';

import { useShellMode, type ShellMode } from './useShellMode';

const ShellModeContext = createContext<ShellMode>('desktop');

async function restoreDesktopGeometry(): Promise<void> {
	if (!settingManager.isInitialized()) {
		return;
	}
	const windows = useWmStore.getState().windows;
	for (const window of Object.values(windows)) {
		const value = await settingManager.get('WIN', makeWinSettingKey(window.appId, window.id));
		if (!isPersistedWindowState(value)) {
			continue;
		}
		const restored = fromPersistedState(window.id, window.appId, value);
		useWmStore.getState().updateWindow(window.id, {
			x: restored.x,
			y: restored.y,
			width: restored.width,
			height: restored.height,
			minimized: restored.minimized,
			maximized: restored.maximized,
		});
	}
}

export function ShellModeProvider({ children }: { children: ReactNode }) {
	const mode = useShellMode();
	const previous = useRef<ShellMode>(mode);

	useEffect(() => {
		document.documentElement.dataset.xosShell = mode;
		if (previous.current === 'mobile' && mode === 'desktop') {
			void restoreDesktopGeometry();
		}
		previous.current = mode;
		return () => {
			delete document.documentElement.dataset.xosShell;
		};
	}, [mode]);

	return <ShellModeContext.Provider value={mode}>{children}</ShellModeContext.Provider>;
}

export function useIsMobileShell(): boolean {
	return useContext(ShellModeContext) === 'mobile';
}

export function useShellModeValue(): ShellMode {
	return useContext(ShellModeContext);
}

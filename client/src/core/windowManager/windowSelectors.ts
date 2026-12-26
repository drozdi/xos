import type { WindowState } from './types';

interface WindowsSlice {
	windows: Record<string, WindowState>;
}

const KEEP_MOUNTED_APPS = new Set(['ssh', 'sftp']);
const UNMOUNT_ON_MINIMIZE = new Set(['rdp', 'vnc']);
const MAX_MINIMIZED_MOUNTED = 5;

/** Ids of non-minimized windows; stable under focus/geometry changes when compared shallowly. */
export function selectVisibleWindowIds(state: WindowsSlice): string[] {
	return Object.values(state.windows)
		.filter((window) => !window.minimized)
		.map((window) => window.id);
}

/**
 * Windows that stay mounted. Minimized RDP/VNC unmount as before.
 * SSH/SFTP stay mounted. Other minimized windows keep the last 5.
 */
export function selectMountedWindowIds(state: WindowsSlice): string[] {
	const windows = Object.values(state.windows);
	const mounted = windows.filter((window) => !window.minimized).map((window) => window.id);
	const minimized = windows
		.filter((window) => window.minimized && !UNMOUNT_ON_MINIMIZE.has(window.appId))
		.sort((a, b) => (b.minimizedAt ?? 0) - (a.minimizedAt ?? 0));

	let kept = 0;
	for (const window of minimized) {
		if (KEEP_MOUNTED_APPS.has(window.appId) || kept < MAX_MINIMIZED_MOUNTED) {
			mounted.push(window.id);
			if (!KEEP_MOUNTED_APPS.has(window.appId)) {
				kept += 1;
			}
		}
	}
	return mounted;
}

/** Content props that change what the app renders; geometry and zIndex are excluded. */
export function selectContentWindow(window: WindowState | undefined) {
	if (!window) {
		return undefined;
	}
	return {
		id: window.id,
		appId: window.appId,
		instanceKey: window.instanceKey,
		props: window.props,
		widgetSettingsTick: window.widgetSettingsTick,
		shellRole: window.shellRole,
		title: window.title,
		contentKey: window.contentKey,
		compact: window.height < 90,
		visible: !window.minimized,
	};
}

export type ContentWindow = NonNullable<ReturnType<typeof selectContentWindow>>;

/** Fields the taskbar renders; geometry and zIndex changes must not re-render it. */
export function selectTaskbarSignature(state: WindowsSlice): string {
	return Object.values(state.windows)
		.map(
			(w) =>
				`${w.id}\u0001${w.appId}\u0001${w.title}\u0001${w.taskbarGroup}\u0001${w.wmSort}\u0001${w.minimized ? 1 : 0}\u0001${w.maximized ? 1 : 0}\u0001${w.shellRole}\u0001${w.instanceKey}`,
		)
		.join('\u0002');
}

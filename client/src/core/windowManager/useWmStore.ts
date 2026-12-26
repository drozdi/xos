import { create } from 'zustand';

import { AppRegistry } from '@/core/appManager/AppRegistry';
import { resolveTaskbarGroup } from '@/core/taskbar/taskbarUtils';
import { HKEY_CONFIG_DEFAULTS } from '@/config/defaults';

import { removePersistedWindow, schedulePersistWindow } from './persistWindow';
import type { OpenWindowPayload, WindowState } from './types';
import { resolveWindowLayoutConfig } from './windowLayout';

const BASE_APP_Z_INDEX = 100;
const BASE_WIDGET_Z_INDEX = 20;
const MAX_WIDGET_Z_INDEX = 99;

interface WmStore {
	windows: Record<string, WindowState>;
	activeWindowId: string | null;
	nextZIndex: number;
	nextWidgetZIndex: number;
	openWindow: (payload: OpenWindowPayload) => string;
	closeWindow: (id: string) => void;
	focusWindow: (id: string) => void;
	updateWindow: (id: string, patch: Partial<WindowState>) => void;
	minimizeWindow: (id: string) => void;
	maximizeWindow: (id: string, bounds: { x: number; y: number; width: number; height: number }) => void;
	restoreWindow: (id: string) => void;
	getWindowsByGroup: (wmGroup: string) => WindowState[];
	minimizeGroup: (wmGroup: string) => void;
	restoreGroup: (wmGroup: string) => void;
}

function allocateZIndex(
	shellRole: 'app' | 'widget',
	state: { nextZIndex: number; nextWidgetZIndex: number },
): { zIndex: number; nextZIndex: number; nextWidgetZIndex: number } {
	if (shellRole === 'widget') {
		const zIndex = Math.min(state.nextWidgetZIndex, MAX_WIDGET_Z_INDEX);
		const nextWidgetZIndex =
			state.nextWidgetZIndex >= MAX_WIDGET_Z_INDEX
				? BASE_WIDGET_Z_INDEX
				: state.nextWidgetZIndex + 1;
		return { zIndex, nextZIndex: state.nextZIndex, nextWidgetZIndex };
	}
	return {
		zIndex: state.nextZIndex,
		nextZIndex: state.nextZIndex + 1,
		nextWidgetZIndex: state.nextWidgetZIndex,
	};
}

function createWindowId(appId: string, instanceKey: string, id?: string): string {
	return id ?? `${appId}__${instanceKey}`;
}

function shouldPersist(patch: Partial<WindowState>): boolean {
	return Object.keys(patch).some((key) => key !== 'zIndex' && key !== 'contentKey');
}

function defaultWindowBounds(): Pick<WindowState, 'x' | 'y' | 'width' | 'height'> {
	const { defaultWidth, defaultHeight } = HKEY_CONFIG_DEFAULTS.window;
	const offset = Object.keys(useWmStore.getState().windows).length * 24;
	return {
		x: 80 + offset,
		y: 60 + offset,
		width: defaultWidth,
		height: defaultHeight,
	};
}

/** Top-right stack for desktop widgets (no persisted geometry). Stays inside the desktop. */
function defaultWidgetPosition(width: number, height: number): { x: number; y: number } {
	const margin = 16;
	const gap = 10;
	const taskbarHeight = HKEY_CONFIG_DEFAULTS.taskbar.height;
	const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
	const vh =
		typeof window !== 'undefined' ? Math.max(0, window.innerHeight - taskbarHeight) : 800;
	const widgets = Object.values(useWmStore.getState().windows).filter(
		(w) => w.shellRole === 'widget' && !w.minimized,
	);
	let y = margin;
	for (const w of widgets) {
		const nearRight = w.x + w.width >= vw - width - margin * 2;
		if (nearRight) {
			y = Math.max(y, w.y + w.height + gap);
		}
	}
	const maxX = Math.max(0, vw - width);
	const maxY = Math.max(0, vh - height);
	return {
		x: Math.min(maxX, Math.max(0, vw - width - margin)),
		y: Math.min(maxY, Math.max(0, y)),
	};
}

export const useWmStore = create<WmStore>((set, get) => ({
	windows: {},
	activeWindowId: null,
	nextZIndex: BASE_APP_Z_INDEX,
	nextWidgetZIndex: BASE_WIDGET_Z_INDEX,

	openWindow: (payload) => {
		const id = createWindowId(payload.appId, payload.instanceKey, payload.id);
		const defaults = defaultWindowBounds();

		const layout = resolveWindowLayoutConfig({
			resizable: payload.resizable,
			positionFixed: payload.positionFixed,
			autoSize: payload.autoSize,
		});

		const manifest = AppRegistry.get(payload.appId);
		const shellRole = payload.shellRole ?? manifest?.shellRole ?? 'app';
		const taskbarGroup =
			payload.taskbarGroup ??
			(manifest ? resolveTaskbarGroup(manifest) : payload.appId);

		const documentPath =
			payload.documentPath ??
			(typeof payload.props?.documentPath === 'string'
				? payload.props.documentPath
				: undefined);

		const zAlloc = allocateZIndex(shellRole, get());

		const width = payload.width ?? defaults.width;
		const height = payload.height ?? defaults.height;
		const widgetPos =
			shellRole === 'widget' && payload.x == null && payload.y == null
				? defaultWidgetPosition(width, height)
				: null;

		const windowState: WindowState = {
			id,
			appId: payload.appId,
			instanceKey: payload.instanceKey,
			props: payload.props,
			...(documentPath ? { documentPath } : {}),
			title: payload.title,
			x: payload.x ?? widgetPos?.x ?? defaults.x,
			y: payload.y ?? widgetPos?.y ?? defaults.y,
			width,
			height,
			zIndex: zAlloc.zIndex,
			minimized: payload.minimized ?? false,
			maximized: payload.maximized ?? false,
			wmGroup: payload.wmGroup ?? 'default',
			wmSort: payload.wmSort ?? 0,
			taskbarGroup,
			contentKey: 0,
			dragHandles: payload.dragHandles,
			dragCancel: payload.dragCancel,
			resizable: layout.resizable,
			positionFixed: layout.positionFixed,
			autoSize: layout.autoSize,
			shellRole,
		};

		if (windowState.maximized) {
			windowState.preMaximize = {
				x: windowState.x,
				y: windowState.y,
				width: windowState.width,
				height: windowState.height,
			};
		}

		set((state) => ({
			windows: { ...state.windows, [id]: windowState },
			activeWindowId: id,
			nextZIndex: zAlloc.nextZIndex,
			nextWidgetZIndex: zAlloc.nextWidgetZIndex,
		}));

		schedulePersistWindow(id);
		return id;
	},

	closeWindow: (id) => {
		const removed = get().windows[id];
		if (!removed) {return;}

		set((state) => {
			const { [id]: _closed, ...rest } = state.windows;
			const windowIds = Object.keys(rest);
			const activeWindowId =
				state.activeWindowId === id
					? (windowIds[windowIds.length - 1] ?? null)
					: state.activeWindowId;

			return { windows: rest, activeWindowId };
		});

		void removePersistedWindow(id, removed.appId);
	},

	focusWindow: (id) => {
		const windowState = get().windows[id];
		if (!windowState || get().activeWindowId === id) {return;}

		const zAlloc = allocateZIndex(windowState.shellRole ?? 'app', get());
		set((state) => ({
			activeWindowId: id,
			nextZIndex: zAlloc.nextZIndex,
			nextWidgetZIndex: zAlloc.nextWidgetZIndex,
			windows: {
				...state.windows,
				[id]: { ...windowState, zIndex: zAlloc.zIndex, minimized: false },
			},
		}));
	},

	updateWindow: (id, patch) => {
		const current = get().windows[id];
		if (!current) {return;}

		const hasGeometryPatch =
			patch.x !== undefined ||
			patch.y !== undefined ||
			patch.width !== undefined ||
			patch.height !== undefined;
		const nextPatch =
			current.maximized && current.preMaximize && hasGeometryPatch
				? { ...patch, preMaximize: current.preMaximize }
				: patch;

		const hasChanges = Object.entries(nextPatch).some(
			([key, value]) => current[key as keyof WindowState] !== value,
		);
		if (!hasChanges) {return;}

		set((state) => ({
			windows: {
				...state.windows,
				[id]: { ...current, ...nextPatch },
			},
		}));

		if (shouldPersist(patch)) {
			schedulePersistWindow(id);
		}
	},

	minimizeWindow: (id) => {
		get().updateWindow(id, { minimized: true, minimizedAt: Date.now() });
	},

	maximizeWindow: (id, bounds) => {
		const current = get().windows[id];
		if (!current || current.maximized) {return;}

		set((state) => ({
			windows: {
				...state.windows,
				[id]: {
					...current,
					preMaximize: {
						x: current.x,
						y: current.y,
						width: current.width,
						height: current.height,
					},
					x: bounds.x,
					y: bounds.y,
					width: bounds.width,
					height: bounds.height,
					maximized: true,
				},
			},
		}));

		schedulePersistWindow(id);
	},

	restoreWindow: (id) => {
		const current = get().windows[id];
		if (!current) {return;}

		if (current.maximized && current.preMaximize) {
			set((state) => ({
				windows: {
					...state.windows,
					[id]: {
						...current,
						x: current.preMaximize!.x,
						y: current.preMaximize!.y,
						width: current.preMaximize!.width,
						height: current.preMaximize!.height,
						maximized: false,
						minimized: false,
						preMaximize: undefined,
					},
				},
			}));
			schedulePersistWindow(id);
			return;
		}

		get().updateWindow(id, { minimized: false });
	},

	getWindowsByGroup: (groupId) => {
		return Object.values(get().windows).filter((window) => window.taskbarGroup === groupId);
	},

	minimizeGroup: (groupId) => {
		for (const window of get().getWindowsByGroup(groupId)) {
			if (!window.minimized) {
				get().minimizeWindow(window.id);
			}
		}
	},

	restoreGroup: (groupId) => {
		const groupWindows = get().getWindowsByGroup(groupId);
		const minimized = groupWindows.filter((window) => window.minimized);
		if (minimized.length === 0) {return;}

		const activeId = get().activeWindowId;
		if (activeId && minimized.some((window) => window.id === activeId)) {
			get().restoreWindow(activeId);
			get().focusWindow(activeId);
			return;
		}

		const target = [...minimized].sort(
			(a, b) => b.wmSort - a.wmSort || b.zIndex - a.zIndex,
		)[0];

		if (!target) {return;}

		get().restoreWindow(target.id);
		get().focusWindow(target.id);
	},
}));

import type { ReactNode } from 'react';

import type { WindowDragConfig } from './windowDrag';
import type { WindowAutoSizeMode } from './windowLayout';

export interface WindowState {
	id: string;
	appId: string;
	instanceKey: string;
	props?: Record<string, unknown>;
	/** Last opened document path; mirrored into WIN persist (satellites). */
	documentPath?: string;
	title: string;
	x: number;
	y: number;
	width: number;
	height: number;
	zIndex: number;
	minimized: boolean;
	/** When the window was minimized; used to keep the last few minimized windows mounted. */
	minimizedAt?: number;
	maximized: boolean;
	wmGroup: string;
	wmSort: number;
	taskbarGroup: string;
	contentKey: number;
	dragHandles?: string[];
	dragCancel?: string[];
	resizable: boolean;
	positionFixed: boolean;
	autoSize: WindowAutoSizeMode;
	/** Shell role from manifest (widget stays below apps). */
	shellRole: 'app' | 'widget';
	/** Bumped by chrome ⚙ to open in-app settings. */
	widgetSettingsTick?: number;
	preMaximize?: {
		x: number;
		y: number;
		width: number;
		height: number;
	};
}

export interface OpenWindowPayload {
	id?: string;
	appId: string;
	instanceKey: string;
	props?: Record<string, unknown>;
	documentPath?: string;
	title: string;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	minimized?: boolean;
	maximized?: boolean;
	wmGroup?: string;
	wmSort?: number;
	taskbarGroup?: string;
	dragHandles?: string[];
	dragCancel?: string[];
	resizable?: boolean;
	positionFixed?: boolean;
	autoSize?: WindowAutoSizeMode;
	shellRole?: 'app' | 'widget';
}

export interface PersistedWindowState {
	position: {
		x: number;
		y: number;
		width: number;
		height: number;
	};
	state: {
		minimized: boolean;
		maximized: boolean;
	};
	wmGroup: string;
	wmSort: number;
	title: string;
	/** Last opened file for satellite apps (optional). */
	documentPath?: string;
}

export type WindowEvent = 'close' | 'focus' | 'resize' | 'dragStart';

export type CloseEventHandler = () => boolean | void | Promise<boolean | void>;
export type WindowEventHandler = () => void;

export interface ChildWindowOptions {
	title?: string;
	width?: number;
	height?: number;
	content?: ReactNode;
}

export interface ChildWindowHandle {
	id: string;
	close: () => void;
}

export interface WindowApi {
	close: (force?: boolean) => Promise<boolean>;
	minimize: () => void;
	maximize: () => void;
	restore: () => void;
	refresh: () => void;
	setTitle: (title: string) => void;
	setSize: (width: number, height: number) => void;
	setPosition: (x: number, y: number) => void;
	setDragOptions: (options: WindowDragConfig) => void;
	setResizable: (resizable: boolean) => void;
	setPositionFixed: (fixed: boolean) => void;
	setAutoSize: (mode: WindowAutoSizeMode) => void;
	fitToContent: () => void;
	on: (event: WindowEvent, handler: CloseEventHandler | WindowEventHandler) => () => void;
	off: (event: WindowEvent, handler: CloseEventHandler | WindowEventHandler) => void;
	createChildWindow: (options: ChildWindowOptions) => ChildWindowHandle;
}

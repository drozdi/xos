import { useWmStore } from '@/core/windowManager/useWmStore';

import { RETRO_BOOT_HTML } from './engineBoot';

export interface RetroFrame {
	host: HTMLDivElement;
	iframe: HTMLIFrameElement;
	booted: boolean;
}

const frames = new Map<string, RetroFrame>();
let watching = false;

export function postToFrame(
	frame: HTMLIFrameElement,
	payload: Record<string, unknown>,
	transfer: Transferable[] = [],
): void {
	frame.contentWindow?.postMessage({ source: 'xos-retro-host', ...payload }, '*', transfer);
}

function parkHost(): HTMLElement {
	let host = document.getElementById('xos-retro-park');
	if (!host) {
		host = document.createElement('div');
		host.id = 'xos-retro-park';
		host.setAttribute('aria-hidden', 'true');
		host.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;left:0;top:0;';
		document.body.appendChild(host);
	}
	return host;
}

function watchCloses(): void {
	if (watching) {
		return;
	}
	watching = true;
	useWmStore.subscribe((state) => {
		for (const windowId of [...frames.keys()]) {
			if (!state.windows[windowId]) {
				releaseFrame(windowId);
			}
		}
	});
}

export function ensureFrame(windowId: string, title: string): RetroFrame {
	watchCloses();
	const existing = frames.get(windowId);
	if (existing) {
		return existing;
	}
	const host = document.createElement('div');
	host.style.cssText = 'position:absolute;inset:0;';
	const iframe = document.createElement('iframe');
	iframe.title = title;
	iframe.setAttribute('allow', 'pointer-lock; fullscreen; autoplay');
	iframe.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#000;';
	iframe.srcdoc = RETRO_BOOT_HTML;
	host.appendChild(iframe);
	const frame = { host, iframe, booted: false };
	frames.set(windowId, frame);
	return frame;
}

export function reloadFrame(windowId: string): void {
	const frame = frames.get(windowId);
	if (!frame) {
		return;
	}
	frame.booted = false;
	frame.iframe.srcdoc = RETRO_BOOT_HTML;
}

export function releaseFrame(windowId: string): void {
	const frame = frames.get(windowId);
	if (!frame) {
		return;
	}
	postToFrame(frame.iframe, { type: 'stop' });
	frame.host.remove();
	frames.delete(windowId);
}

export function parkFrame(windowId: string): void {
	const frame = frames.get(windowId);
	if (!frame) {
		return;
	}
	postToFrame(frame.iframe, { type: 'pause' });
	parkHost().appendChild(frame.host);
}

export function mountFrame(windowId: string, parent: HTMLElement, title: string): RetroFrame {
	const frame = ensureFrame(windowId, title);
	parent.appendChild(frame.host);
	return frame;
}

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useAppContext } from '@/core/context/AppContext';
import { useWindowTitle } from '@/core/hooks/useWindowTitle';
import { useWmStore } from '@/core/windowManager/useWmStore';

import { bindRetroActions } from './actions';
import { getRetroGame, type RetroGameId } from './games';
import { prepareLaunch } from './launch';
import { BUILTIN_FILES } from './provision';
import { ensureFrame, parkFrame, postToFrame, releaseFrame, reloadFrame } from './session';
import { readRetroSettings, writeRetroSettings } from './storage';
import { isGameReady, type RetroFile } from './validate';

interface RetroShellProps {
	gameId: RetroGameId;
}

function fileSignature(files: RetroFile[]): string {
	return files.map((file) => `${file.name}:${file.data.byteLength}`).join('|');
}

const Stage = memo(({ windowId, title }: { windowId: string; title: string }) => {
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const node = ref.current;
		if (!node) {
			return;
		}
		const frame = ensureFrame(windowId, title);
		node.appendChild(frame.host);
		if (frame.booted) {
			postToFrame(frame.iframe, { type: 'resume' });
		}
		return () => {
			const win = useWmStore.getState().windows[windowId];
			if (win?.minimized) {
				parkFrame(windowId);
			} else {
				releaseFrame(windowId);
			}
		};
	}, [title, windowId]);
	return <div ref={ref} style={{ position: 'absolute', inset: 0, background: '#000' }} />;
});

export function RetroShell({ gameId }: RetroShellProps) {
	const game = getRetroGame(gameId);
	const { windowId } = useAppContext();
	useWindowTitle(game.title);
	const isActive = useWmStore((state) => state.activeWindowId === windowId);
	const [files, setFiles] = useState<RetroFile[]>([]);
	const [errors, setErrors] = useState<string[]>([]);
	const [status, setStatus] = useState('');
	const [loading, setLoading] = useState(true);
	const [muted, setMuted] = useState(false);
	const [armed, setArmed] = useState(false);
	const [engineReady, setEngineReady] = useState(false);
	const [boot, setBoot] = useState(0);
	const rootRef = useRef<HTMLDivElement>(null);
	const filesRef = useRef(files);
	const mutedRef = useRef(muted);
	const frameRef = useRef<HTMLIFrameElement | null>(null);
	const sendBootRef = useRef<(iframe: HTMLIFrameElement) => void>(() => undefined);
	filesRef.current = files;
	mutedRef.current = muted;
	const ready = isGameReady(game, files.map((file) => file.name));
	const signature = fileSignature(files);

	const sendBoot = useCallback((iframe: HTMLIFrameElement) => {
		const spec = BUILTIN_FILES[gameId];
		const plan = prepareLaunch(game, [{ name: spec.name, data: new Uint8Array(0) }]);
		if (!plan) {
			return;
		}
		postToFrame(iframe, {
			type: 'boot',
			script: plan.script,
			base: plan.base,
			mount: plan.mount,
			args: plan.args,
			files: [{ path: `${plan.mount}/${spec.name}`, url: spec.url }],
		});
		postToFrame(iframe, { type: 'mute', muted: mutedRef.current });
	}, [game, gameId]);
	sendBootRef.current = sendBoot;

	useEffect(() => {
		setMuted(readRetroSettings(gameId).muted);
		setEngineReady(false);
		setErrors([]);
		setStatus('Запуск…');
		setLoading(false);
		const spec = BUILTIN_FILES[gameId];
		setFiles([{ name: spec.name, data: new Uint8Array(0) }]);
	}, [gameId]);

	const toggleMute = useCallback(() => {
		setMuted((value) => {
			const next = !value;
			writeRetroSettings(gameId, { muted: next });
			if (frameRef.current) {
				postToFrame(frameRef.current, { type: 'mute', muted: next });
			}
			return next;
		});
	}, [gameId]);

	const fullscreen = useCallback(() => {
		const node = rootRef.current;
		if (!node) {
			return;
		}
		if (document.fullscreenElement) {
			void document.exitFullscreen();
		} else {
			void node.requestFullscreen();
		}
	}, []);

	useEffect(() => {
		return bindRetroActions(gameId, (action) => {
			if (action === 'restart') {
				setBoot((value) => value + 1);
			}
			if (action === 'toggle-mute') {
				toggleMute();
			}
			if (action === 'fullscreen') {
				fullscreen();
			}
			if (action === 'clear') {
				setEngineReady(false);
				setBoot((value) => value + 1);
			}
		});
	}, [fullscreen, gameId, toggleMute]);

	useEffect(() => {
		if (!ready) {
			return;
		}
		const frame = ensureFrame(windowId, game.title);
		frameRef.current = frame.iframe;
		const onLoad = () => {
			if (frame.booted) {
				return;
			}
			frame.booted = true;
			sendBoot(frame.iframe);
		};
		frame.iframe.addEventListener('load', onLoad);
		if (!frame.booted && frame.iframe.contentDocument?.readyState === 'complete') {
			onLoad();
		}
		const observer = new ResizeObserver(() => {
			postToFrame(frame.iframe, { type: 'resize' });
		});
		observer.observe(frame.host);
		return () => {
			frame.iframe.removeEventListener('load', onLoad);
			observer.disconnect();
		};
	}, [game.title, ready, sendBoot, windowId]);

	useEffect(() => {
		if (!ready || boot === 0) {
			return;
		}
		reloadFrame(windowId);
	}, [boot, ready, windowId]);

	useEffect(() => {
		const frame = frameRef.current;
		if (!frame) {
			return;
		}
		frame.style.pointerEvents = isActive ? 'auto' : 'none';
		if (!isActive) {
			setArmed(false);
			postToFrame(frame, { type: 'unlock' });
			frame.blur();
		}
	}, [isActive, boot, ready, signature]);

	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			if (event.source !== frameRef.current?.contentWindow) {
				return;
			}
			const data = event.data as { source?: string; type?: string; message?: string };
			if (!data || data.source !== 'xos-retro') {
				return;
			}
			if (data.type === 'listening') {
				const frame = frameRef.current;
				if (frame) {
					sendBootRef.current(frame);
				}
			}
			if (data.type === 'armed') {
				setArmed(true);
			}
			if (data.type === 'unlocked') {
				setArmed(false);
			}
			if (data.type === 'status' && data.message) {
				setStatus(data.message);
			}
			if (data.type === 'error') {
				setErrors([data.message || 'Движок остановился']);
				setStatus('');
			}
			if (data.type === 'ready') {
				setEngineReady(true);
				setStatus('');
			}
		};
		window.addEventListener('message', onMessage);
		return () => window.removeEventListener('message', onMessage);
	}, []);

	return (
		<div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
			<div style={{ display: 'flex', gap: 8, padding: '6px 8px', flexShrink: 0 }}>
				<button type="button" onClick={toggleMute}>{muted ? 'Звук выкл' : 'Звук вкл'}</button>
				<button type="button" onClick={() => setBoot((value) => value + 1)} disabled={!ready}>Заново</button>
				<button type="button" onClick={fullscreen}>На весь экран</button>
			</div>
			{errors.length > 0 ? (
				<p role="alert" style={{ margin: '0 8px' }}>{errors.join(' ')}</p>
			) : null}
			{!ready ? (
				<div style={{ padding: 16 }}>
					<p>{loading || status ? 'Подготовка…' : game.engineNote}</p>
				</div>
			) : (
				<div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
					<Stage windowId={windowId} title={game.title} />
					{!engineReady || !isActive || !armed ? (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								padding: 16,
								textAlign: 'center',
								color: '#ddd',
								pointerEvents: engineReady && isActive ? 'none' : 'auto',
								background: engineReady && isActive ? 'transparent' : 'rgba(0,0,0,0.45)',
							}}
						>
							{errors[0]
								? errors[0]
								: !engineReady
									? (status || 'Запуск…')
									: isActive
										? 'Кликните по игре, чтобы захватить мышь'
										: 'Окно не активно'}
						</div>
					) : null}
				</div>
			)}
		</div>
	);
}

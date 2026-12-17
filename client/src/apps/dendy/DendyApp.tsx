import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppContext } from '@/core/context/AppContext';
import { useWindowTitle } from '@/core/hooks/useWindowTitle';
import { useWmStore } from '@/core/windowManager/useWmStore';
import { bindDendy } from '@/features/dendy/actions';
import {
	assignKey,
	BUTTON_LABEL,
	keyLabel,
	loadKeyMap,
	lookupKey,
	NES_BUTTONS,
	saveKeyMap,
	type KeyMap,
	type NesButton,
	type PlayerId,
} from '@/features/dendy/controls';
import { createEmulator, type EmulatorHandle } from '@/features/dendy/engine';
import { readRecent, rememberRom, type RecentRom } from '@/features/dendy/recent';
import { dendyPickerRequest, readExplorerRom } from '@/features/dendy/rom';
import { dendySaves, SAVE_SLOTS } from '@/features/dendy/saves';
import { getExplorerFileName } from '@/features/explorer/explorerPathUtils';
import { openExplorerPicker } from '@/features/explorer/explorerPickerStore';
import { useExplorerSatelliteFile } from '@/features/explorer/useExplorerSatelliteFile';

const parked = new Map<string, EmulatorHandle>();

function readVolume(): number {
	const raw = Number(localStorage.getItem('xos.dendy.volume'));
	return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.6;
}

function readScale(): 'tv' | 'pixel' {
	return localStorage.getItem('xos.dendy.scale') === 'pixel' ? 'pixel' : 'tv';
}

export default function DendyApp() {
	const { windowId } = useAppContext();
	const isActive = useWmStore((state) => state.activeWindowId === windowId);
	const { currentPath, setCurrentPath } = useExplorerSatelliteFile({
		appId: 'dendy',
		fileTypes: ['nes'],
		extensions: ['nes', 'zip'],
	});
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const handleRef = useRef<EmulatorHandle | null>(null);
	const activeRef = useRef(isActive);
	const keyMapRef = useRef<KeyMap>(loadKeyMap());
	const volumeRef = useRef(0.6);
	const mutedRef = useRef(false);
	const romKeyRef = useRef<string | null>(null);
	const keysOpenRef = useRef(false);
	activeRef.current = isActive;
	const [title, setTitle] = useState('Dendy (NES)');
	const [error, setError] = useState('');
	const [status, setStatus] = useState('');
	const [paused, setPaused] = useState(false);
	const [muted, setMuted] = useState(false);
	const [volume, setVolume] = useState(readVolume);
	const [scale, setScale] = useState(readScale);
	const [recent, setRecent] = useState<RecentRom[]>(() => readRecent());
	const [keyMap, setKeyMap] = useState<KeyMap>(() => loadKeyMap());
	const [capture, setCapture] = useState<{ player: PlayerId; button: NesButton } | null>(null);
	const [keysOpen, setKeysOpen] = useState(false);
	keysOpenRef.current = keysOpen;
	const [romKey, setRomKey] = useState<string | null>(null);
	const [slot, setSlot] = useState(1);
	useWindowTitle(title);
	keyMapRef.current = keyMap;
	volumeRef.current = volume;
	mutedRef.current = muted;
	romKeyRef.current = romKey;

	const chooseRom = useCallback(() => {
		void openExplorerPicker(dendyPickerRequest(windowId));
	}, [windowId]);

	const boot = useCallback(async (path: string) => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		setError('');
		setStatus('Загрузка ROM…');
		try {
			const { bytes, info } = await readExplorerRom(path);
			handleRef.current?.destroy();
			parked.delete(windowId);
			const handle = await createEmulator({
				canvas,
				rom: bytes,
				volume: volumeRef.current,
				muted: mutedRef.current,
				battery: info.battery,
			});
			const sram = await dendySaves.readSram(path);
			if (sram) {
				handle.writeSram(sram);
			}
			handle.setInputEnabled(activeRef.current && !keysOpenRef.current);
			handleRef.current = handle;
			setRomKey(path);
			setTitle(getExplorerFileName(path));
			setRecent(rememberRom(path));
			setPaused(false);
			setStatus('');
		} catch (loadError) {
			setStatus('');
			setError(loadError instanceof Error ? loadError.message : 'Не удалось открыть ROM.');
		}
	}, [windowId]);

	useEffect(() => {
		const existing = parked.get(windowId);
		if (existing && canvasRef.current) {
			parked.delete(windowId);
			existing.attach(canvasRef.current);
			existing.setInputEnabled(activeRef.current && !keysOpenRef.current);
			if (activeRef.current) {
				existing.resume();
			}
			handleRef.current = existing;
		}
		return () => {
			const handle = handleRef.current;
			const win = useWmStore.getState().windows[windowId];
			if (!handle) {
				return;
			}
			if (win?.minimized) {
				handle.pause();
				handle.setInputEnabled(false);
				parked.set(windowId, handle);
				return;
			}
			const sram = handle.readSram();
			if (romKeyRef.current && sram) {
				void dendySaves.writeSram(romKeyRef.current, sram);
			}
			handle.destroy();
			handleRef.current = null;
		};
	}, [windowId]);

	useEffect(() => {
		if (currentPath) {
			void boot(currentPath);
		}
	}, [boot, currentPath]);

	useEffect(() => {
		const handle = handleRef.current;
		if (!handle) {
			return;
		}
		handle.setInputEnabled(isActive && !paused && !keysOpen);
	}, [isActive, keysOpen, paused]);

	useEffect(() => {
		return bindDendy(windowId, (action) => {
			if (action === 'open') {
				chooseRom();
			}
			if (action === 'pause') {
				const handle = handleRef.current;
				if (!handle) {
					return;
				}
				if (paused) {
					handle.resume();
					handle.setInputEnabled(activeRef.current && !keysOpenRef.current);
				} else {
					handle.pause();
				}
				setPaused((value) => !value);
			}
			if (action === 'reset') {
				handleRef.current?.reset();
			}
			if (action === 'keys') {
				setKeysOpen((value) => !value);
			}
			if (action === 'fullscreen') {
				const node = rootRef.current;
				if (!node) {
					return;
				}
				if (document.fullscreenElement) {
					void document.exitFullscreen();
				} else {
					void node.requestFullscreen();
				}
			}
		});
	}, [chooseRom, paused, windowId]);

	useEffect(() => {
		if (!isActive) {
			return;
		}
		const down = (event: KeyboardEvent) => {
			if (capture) {
				event.preventDefault();
				const next = assignKey(keyMapRef.current, capture.player, capture.button, event.code);
				setKeyMap(next);
				saveKeyMap(next);
				setCapture(null);
				return;
			}
			const binding = lookupKey(keyMapRef.current, event.code);
			if (!binding || !handleRef.current) {
				return;
			}
			event.preventDefault();
			handleRef.current.press(binding.player, binding.button, true);
		};
		const up = (event: KeyboardEvent) => {
			const binding = lookupKey(keyMapRef.current, event.code);
			if (!binding || !handleRef.current) {
				return;
			}
			handleRef.current.press(binding.player, binding.button, false);
		};
		window.addEventListener('keydown', down);
		window.addEventListener('keyup', up);
		return () => {
			window.removeEventListener('keydown', down);
			window.removeEventListener('keyup', up);
		};
	}, [capture, isActive]);

	useEffect(() => {
		if (!romKey) {
			return;
		}
		const timer = window.setInterval(() => {
			const sram = handleRef.current?.readSram();
			if (sram) {
				void dendySaves.writeSram(romKey, sram);
			}
		}, 2000);
		return () => window.clearInterval(timer);
	}, [romKey]);

	return (
		<div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
			<div style={{ display: 'flex', gap: 8, padding: 8, flexWrap: 'wrap', alignItems: 'center' }}>
				<button type="button" onClick={chooseRom}>Выбрать ROM…</button>
				<button type="button" onClick={() => setKeysOpen((value) => !value)}>Клавиши</button>
				<button
					type="button"
					onClick={() => {
						const handle = handleRef.current;
						if (!handle) {
							return;
						}
						if (paused) {
							handle.resume();
							handle.setInputEnabled(isActive && !keysOpenRef.current);
						} else {
							handle.pause();
						}
						setPaused((value) => !value);
					}}
				>
					{paused ? 'Продолжить' : 'Пауза'}
				</button>
				<button type="button" onClick={() => handleRef.current?.reset()}>Reset</button>
				<button type="button" onClick={() => {
					const next = !muted;
					setMuted(next);
					handleRef.current?.setMuted(next);
				}}>
					{muted ? 'Звук выкл' : 'Звук'}
				</button>
				<input
					aria-label="Громкость"
					type="range"
					min={0}
					max={1}
					step={0.05}
					value={volume}
					onChange={(event) => {
						const next = Number(event.target.value);
						setVolume(next);
						localStorage.setItem('xos.dendy.volume', String(next));
						handleRef.current?.setVolume(next);
					}}
				/>
				<button type="button" onClick={() => {
					const next = scale === 'tv' ? 'pixel' : 'tv';
					setScale(next);
					localStorage.setItem('xos.dendy.scale', next);
				}}>
					{scale === 'tv' ? '4:3' : 'Пиксели'}
				</button>
				<button type="button" onClick={() => {
					const node = rootRef.current;
					if (!node) {
						return;
					}
					if (document.fullscreenElement) {
						void document.exitFullscreen();
					} else {
						void node.requestFullscreen();
					}
				}}>
					На весь экран
				</button>
				<label>
					Слот
					<select aria-label="Слот сохранения" value={slot} onChange={(event) => setSlot(Number(event.target.value))}>
						{SAVE_SLOTS.map((item) => (
							<option key={item} value={item}>{item}</option>
						))}
					</select>
				</label>
				<button type="button" disabled={!romKey} onClick={() => {
					const state = handleRef.current?.saveState();
					if (romKey && state) {
						void dendySaves.writeSlot(romKey, slot, state);
						setStatus(`Слот ${slot} сохранён`);
					}
				}}>
					Сохранить
				</button>
				<button type="button" disabled={!romKey} onClick={() => {
					if (!romKey) {
						return;
					}
					void dendySaves.readSlot(romKey, slot).then((state) => {
						if (!state) {
							setError(`Слот ${slot} пуст.`);
							return;
						}
						handleRef.current?.loadState(state);
						setError('');
					});
				}}>
					Загрузить
				</button>
			</div>
			{error ? <p role="alert" style={{ margin: '0 8px' }}>{error}</p> : null}
			{status ? <p style={{ margin: '0 8px' }}>{status}</p> : null}
			<div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111' }}>
				<canvas
					ref={canvasRef}
					width={256}
					height={240}
					style={{
						imageRendering: 'pixelated',
						background: '#000',
						width: scale === 'tv' ? '100%' : 'auto',
						height: scale === 'tv' ? '100%' : 'min(100%, 480px)',
						maxWidth: '100%',
						maxHeight: '100%',
						aspectRatio: scale === 'tv' ? '4 / 3' : '256 / 240',
					}}
				/>
				{!romKey || keysOpen ? (
					<div style={{ position: 'absolute', inset: 8, overflow: 'auto', background: keysOpen ? 'rgba(0,0,0,0.82)' : undefined }}>
						{!romKey ? <p>Выберите ROM Dendy (.nes или .zip) в Проводнике.</p> : null}
						<p>Игрок 1: стрелки или WASD, Z — B, X — A, Enter — Start, Shift — Select.</p>
						{!romKey && recent.length > 0 ? <p>Недавние:</p> : null}
						{!romKey ? recent.map((item) => (
							<button key={item.path} type="button" onClick={() => setCurrentPath(item.path)}>
								{item.name}
							</button>
						)) : null}
						{keysOpen ? (
							<div>
								{capture ? <p>Нажмите клавишу для {BUTTON_LABEL[capture.button]}</p> : <p>Нажмите кнопку и затем новую клавишу.</p>}
								{([1, 2] as const).map((player) => (
									<div key={player}>
										<p>Игрок {player}</p>
										{NES_BUTTONS.map((button) => (
											<button key={`${player}-${button}`} type="button" onClick={() => setCapture({ player, button })}>
												{BUTTON_LABEL[button]}: {keyMap[player][button].map(keyLabel).join(', ')}
											</button>
										))}
									</div>
								))}
							</div>
						) : null}
					</div>
				) : null}
			</div>
		</div>
	);
}

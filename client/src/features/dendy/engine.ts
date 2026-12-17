import type { NES } from 'jsnes';

import { BUTTON_CODE, type NesButton, type PlayerId } from './controls';

const WIDTH = 256;
const HEIGHT = 240;
const SRAM_OFFSET = 0x6000;
const SRAM_SIZE = 0x2000;

type NesWithCpu = NES & { cpu: { mem: ArrayLike<number> & { [index: number]: number } } };

export interface EmulatorHandle {
	attach: (canvas: HTMLCanvasElement) => void;
	pause: () => void;
	resume: () => void;
	destroy: () => void;
	reset: () => void;
	setVolume: (volume: number) => void;
	setMuted: (muted: boolean) => void;
	setInputEnabled: (enabled: boolean) => void;
	press: (player: PlayerId, button: NesButton, down: boolean) => void;
	saveState: () => unknown;
	loadState: (state: unknown) => void;
	readSram: () => Uint8Array | null;
	writeSram: (bytes: Uint8Array) => void;
	readonly battery: boolean;
}

export async function createEmulator(options: {
	canvas: HTMLCanvasElement;
	rom: Uint8Array;
	volume: number;
	muted: boolean;
	battery: boolean;
	onBattery?: () => void;
}): Promise<EmulatorHandle> {
	const { NES } = await import('jsnes');
	const audio = new AudioContext();
	const gain = audio.createGain();
	gain.gain.value = options.muted ? 0 : options.volume;
	const node = audio.createScriptProcessor(4096, 0, 2);
	const ringL = new Float32Array(16384);
	const ringR = new Float32Array(16384);
	let writePos = 0;
	let readPos = 0;
	let count = 0;
	let inputEnabled = true;
	let userPaused = false;
	let destroyed = false;
	let canvas = options.canvas;
	let frame: ArrayLike<number> | null = null;
	const image = document.createElement('canvas').getContext('2d')!.createImageData(WIDTH, HEIGHT);
	const view = new Uint32Array(image.data.buffer);

	function pushSample(left: number, right: number) {
		if (count >= ringL.length) {
			readPos = (readPos + 1) % ringL.length;
			count -= 1;
		}
		ringL[writePos] = left;
		ringR[writePos] = right;
		writePos = (writePos + 1) % ringL.length;
		count += 1;
	}

	node.onaudioprocess = (event) => {
		const left = event.outputBuffer.getChannelData(0);
		const right = event.outputBuffer.getChannelData(1);
		for (let i = 0; i < left.length; i += 1) {
			if (count > 0) {
				left[i] = ringL[readPos] ?? 0;
				right[i] = ringR[readPos] ?? 0;
				readPos = (readPos + 1) % ringL.length;
				count -= 1;
			} else {
				left[i] = 0;
				right[i] = 0;
			}
		}
	};
	node.connect(gain);
	gain.connect(audio.destination);

	const nes = new NES({
		sampleRate: audio.sampleRate,
		onFrame: (buffer) => {
			frame = buffer;
		},
		onAudioSample: (left, right) => {
			if (!userPaused && inputEnabled) {
				pushSample(left, right);
			}
		},
		onBatteryRamWrite: () => {
			options.onBattery?.();
		},
	});
	nes.loadROM(options.rom);

	function paint() {
		const ctx = canvas.getContext('2d');
		if (!ctx || !frame) {
			return;
		}
		for (let i = 0; i < WIDTH * HEIGHT; i += 1) {
			view[i] = 0xff000000 | (frame[i] ?? 0);
		}
		ctx.putImageData(image, 0, 0);
	}

	let raf = 0;
	function loop() {
		if (destroyed) {
			return;
		}
		if (!userPaused && inputEnabled) {
			pollGamepad(nes);
			nes.frame();
			paint();
		}
		raf = requestAnimationFrame(loop);
	}

	const held = new Map<string, boolean>();
	function pollGamepad(target: NES) {
		const pads = navigator.getGamepads?.() ?? [];
		const pad = pads[0];
		if (!pad) {
			return;
		}
		const pressed: Record<NesButton, boolean> = {
			a: pad.buttons[0]?.pressed ?? false,
			b: pad.buttons[1]?.pressed ?? false,
			select: pad.buttons[8]?.pressed ?? false,
			start: pad.buttons[9]?.pressed ?? false,
			up: (pad.buttons[12]?.pressed ?? false) || (pad.axes[1] ?? 0) < -0.5,
			down: (pad.buttons[13]?.pressed ?? false) || (pad.axes[1] ?? 0) > 0.5,
			left: (pad.buttons[14]?.pressed ?? false) || (pad.axes[0] ?? 0) < -0.5,
			right: (pad.buttons[15]?.pressed ?? false) || (pad.axes[0] ?? 0) > 0.5,
		};
		for (const button of Object.keys(pressed) as NesButton[]) {
			const key = `pad:${button}`;
			const down = pressed[button];
			if (down === held.get(key)) {
				continue;
			}
			held.set(key, down);
			const code = BUTTON_CODE[button] as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
			if (down) {
				target.buttonDown(1, code);
			} else {
				target.buttonUp(1, code);
			}
		}
	}

	function applyAudio() {
		if (userPaused || !inputEnabled || gain.gain.value === 0) {
			void audio.suspend();
			return;
		}
		void audio.resume();
	}

	raf = requestAnimationFrame(loop);

	const handle: EmulatorHandle = {
		battery: options.battery,
		attach(next) {
			canvas = next;
			paint();
		},
		pause() {
			userPaused = true;
			applyAudio();
		},
		resume() {
			userPaused = false;
			applyAudio();
		},
		destroy() {
			destroyed = true;
			cancelAnimationFrame(raf);
			node.disconnect();
			gain.disconnect();
			void audio.close();
		},
		reset() {
			nes.reset();
		},
		setVolume(volume) {
			options.volume = volume;
			gain.gain.value = options.muted ? 0 : volume;
			applyAudio();
		},
		setMuted(muted) {
			options.muted = muted;
			gain.gain.value = muted ? 0 : options.volume;
			applyAudio();
		},
		setInputEnabled(enabled) {
			inputEnabled = enabled;
			applyAudio();
		},
		press(player, button, down) {
			const code = BUTTON_CODE[button] as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
			if (down) {
				nes.buttonDown(player, code);
			} else {
				nes.buttonUp(player, code);
			}
		},
		saveState() {
			return nes.toJSON();
		},
		loadState(state) {
			nes.fromJSON(state as ReturnType<NES['toJSON']>);
		},
		readSram() {
			if (!options.battery) {
				return null;
			}
			const mem = (nes as NesWithCpu).cpu.mem;
			const bytes = new Uint8Array(SRAM_SIZE);
			for (let i = 0; i < SRAM_SIZE; i += 1) {
				bytes[i] = mem[SRAM_OFFSET + i] ?? 0;
			}
			return bytes;
		},
		writeSram(bytes) {
			const mem = (nes as NesWithCpu).cpu.mem;
			for (let i = 0; i < Math.min(bytes.length, SRAM_SIZE); i += 1) {
				mem[SRAM_OFFSET + i] = bytes[i] ?? 0;
			}
		},
	};
	return handle;
}

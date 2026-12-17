import { ENGINE_BASE, ENGINE_SCRIPT, type RetroGame } from './games';
import { isGameReady, type RetroFile } from './validate';

export interface LaunchFile {
	path: string;
	name: string;
}

export interface LaunchPlan {
	script: string;
	base: string;
	mount: string;
	args: string[];
	files: LaunchFile[];
}

export function pickIwad(game: RetroGame, names: Iterable<string>): string | null {
	const have = new Set(names);
	for (const group of game.requires) {
		const found = group.anyOf.find((name) => have.has(name));
		if (found) {
			return found;
		}
	}
	return null;
}

export function prepareLaunch(game: RetroGame, files: RetroFile[]): LaunchPlan | null {
	const names = files.map((file) => file.name);
	if (!isGameReady(game, names)) {
		return null;
	}
	const iwad = pickIwad(game, names);
	const args =
		game.engine === 'dwasm' && iwad
			? ['-iwad', `${game.mount}/${iwad}`, '-save', game.mount]
			: game.engine === 'qwasm2'
				? ['+set', 'vid_renderer', 'gles3']
				: [];
	return {
		script: ENGINE_SCRIPT[game.engine],
		base: ENGINE_BASE[game.engine],
		mount: game.mount,
		args,
		files: files.map((file) => ({
			name: file.name,
			path: `${game.mount}/${file.name}`,
		})),
	};
}

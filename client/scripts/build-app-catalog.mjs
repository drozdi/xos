import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appsDir = join(root, 'src', 'apps');
const gamesFile = join(root, 'src', 'features', 'retro', 'games.ts');
const outFile = join(root, 'static', 'app-catalog.json');

const HELPERS = {
	createMainListManifestOptions: { startMenuGroup: 'admin', requiredRole: 'main', list: true },
	createMainDetailManifestOptions: { requiredRole: 'main', startMenu: false },
	createIblockListManifestOptions: { startMenuGroup: 'iblock', requiredRole: 'iblock', list: true },
	createIblockDetailManifestOptions: { startMenuGroup: 'iblock', requiredRole: 'iblock', startMenu: false },
	createDeviceListManifestOptions: { startMenuGroup: 'device', requiredRole: 'device', list: true },
	createDeviceDetailManifestOptions: { startMenuGroup: 'device', requiredRole: 'device', startMenu: false },
	createSchooltaskListManifestOptions: {
		startMenuGroup: 'schooltask',
		requiredRole: 'schooltask',
		list: true,
	},
	createSchooltaskDetailManifestOptions: {
		startMenuGroup: 'schooltask',
		requiredRole: 'schooltask',
		startMenu: false,
	},
};

function readString(source, key) {
	const match = source.match(new RegExp(`${key}:\\s*['"]([^'"]+)['"]`));
	return match?.[1];
}

function readNumber(source, key) {
	const match = source.match(new RegExp(`${key}:\\s*(\\d+)`));
	return match ? Number(match[1]) : undefined;
}

function readBool(source, key) {
	const match = source.match(new RegExp(`${key}:\\s*(true|false)`));
	return match ? match[1] === 'true' : undefined;
}

function readSize(source, key) {
	const match = source.match(
		new RegExp(`${key}:\\s*\\{\\s*width:\\s*(\\d+)\\s*,\\s*height:\\s*(\\d+)\\s*\\}`),
	);
	if (!match) {
		return undefined;
	}
	return { width: Number(match[1]), height: Number(match[2]) };
}

function readRetroTitles() {
	const source = readFileSync(gamesFile, 'utf8');
	const titles = {};
	for (const match of source.matchAll(/id:\s*'([^']+)',\s*\n\s*title:\s*'([^']+)'/g)) {
		titles[match[1]] = match[2];
	}
	return titles;
}

function helperOptions(source) {
	for (const [name, meta] of Object.entries(HELPERS)) {
		const match = source.match(new RegExp(`${name}\\(\\s*['"]([^'"]+)['"]\\s*,\\s*(\\d+)\\s*\\)`));
		if (!match) {
			continue;
		}
		const sort = Number(match[2]);
		return {
			startMenuGroup: meta.startMenuGroup,
			requiredRole: meta.requiredRole,
			startMenu: meta.startMenu,
			startMenuSort: meta.list ? sort : undefined,
			wmSort: sort,
			singleInstance: meta.list ? true : false,
		};
	}

	if (/\bretroManifest\s*\(/.test(source)) {
		const sort = readNumber(source, 'sort');
		return {
			startMenuGroup: 'games',
			startMenuSort: sort,
			wmSort: sort,
			singleInstance: true,
			minSize: { width: 640, height: 480 },
			defaultSize: { width: 960, height: 640 },
		};
	}

	return {};
}

const retroTitles = readRetroTitles();
const apps = [];
for (const name of readdirSync(appsDir)) {
	const file = join(appsDir, name, 'index.ts');
	let source;
	try {
		source = readFileSync(file, 'utf8');
	} catch {
		continue;
	}
	const helper = helperOptions(source);
	const id = readString(source, 'id') ?? name;
	const startMenu = readBool(source, 'startMenu') ?? helper.startMenu;
	const startMenuList = readBool(source, 'startMenuList');
	const startMenuSort = readNumber(source, 'startMenuSort') ?? helper.startMenuSort;
	const startMenuBorderTop = readBool(source, 'startMenuBorderTop');
	const app = {
		id,
		name: readString(source, 'name') ?? retroTitles[id] ?? id,
		startMenuGroup:
			readString(source, 'startMenuGroup') ??
			helper.startMenuGroup ??
			readString(source, 'wmGroup') ??
			'default',
		shellRole: readString(source, 'shellRole') ?? 'app',
		requiredRole: readString(source, 'requiredRole') ?? helper.requiredRole,
		singleInstance: readBool(source, 'singleInstance') ?? helper.singleInstance ?? true,
		minSize: readSize(source, 'minSize') ?? helper.minSize,
		defaultSize: readSize(source, 'defaultSize') ?? helper.defaultSize ?? { width: 800, height: 600 },
	};
	if (startMenu !== undefined) {
		app.startMenu = startMenu;
	}
	if (startMenuList !== undefined) {
		app.startMenuList = startMenuList;
	}
	if (startMenuSort !== undefined) {
		app.startMenuSort = startMenuSort;
	}
	if (startMenuBorderTop) {
		app.startMenuBorderTop = true;
	}
	apps.push(app);
}

apps.sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `${JSON.stringify({ apps }, null, '\t')}\n`);
console.log(`app catalog ${apps.length}`);

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appsDir = join(root, 'src', 'apps');
const outFile = join(root, 'static', 'app-catalog.json');

function readString(source, key) {
	const match = source.match(new RegExp(`${key}:\\s*['"]([^'"]+)['"]`));
	return match?.[1];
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

const apps = [];
for (const name of readdirSync(appsDir)) {
	const file = join(appsDir, name, 'index.ts');
	let source;
	try {
		source = readFileSync(file, 'utf8');
	} catch {
		continue;
	}
	const id = readString(source, 'id') ?? name;
	apps.push({
		id,
		name: readString(source, 'name') ?? id,
		startMenuGroup: readString(source, 'startMenuGroup') ?? readString(source, 'wmGroup') ?? 'default',
		shellRole: readString(source, 'shellRole') ?? 'app',
		requiredRole: readString(source, 'requiredRole'),
		singleInstance: readBool(source, 'singleInstance') ?? true,
		startMenu: readBool(source, 'startMenu'),
		minSize: readSize(source, 'minSize'),
		defaultSize: readSize(source, 'defaultSize') ?? { width: 800, height: 600 },
	});
}

apps.sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `${JSON.stringify({ apps }, null, '\t')}\n`);
console.log(`app catalog ${apps.length}`);

// Сборка клиента и выгрузка путей по FTP.
//   npm run deploy
//   node scripts/deploy-ftp.mjs client/dist
// Настройки и список папок: deploy.ftp.json
// composer: только при "composerInstall": true в deploy.ftp.json (vendor заливайте сами или на сервере)

import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
	console.error(message);
	process.exit(1);
}

function run(command, args, cwd, opts = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			cwd,
			stdio: 'inherit',
			shell: opts.shell !== false,
		});
		child.on('error', reject);
		child.on('exit', (code) => {
			if (code === 0) {
				resolve();
				return;
			}
			const label = args.length > 0 ? `${command} ${args.join(' ')}` : command;
			reject(new Error(`${label} завершилась с кодом ${code}`));
		});
	});
}

/** PHP + composer.phar: env, затем OSPanel (C:\OSPanel\...), иначе composer в PATH. */
function resolveComposer() {
	const envPhp = process.env.PHP_BIN;
	const envPhar = process.env.COMPOSER_PHAR;
	if (envPhp && envPhar && existsSync(envPhp) && existsSync(envPhar)) {
		return { mode: 'phar', php: envPhp, phar: envPhar };
	}

	const ospRoots = [
		process.env.OSPANEL_ROOT,
		process.env.OSP_ROOT,
		path.resolve(root, '../..'),
		'C:/OSPanel',
	].filter((item) => typeof item === 'string' && item !== '');

	for (const ospRoot of ospRoots) {
		for (const phpVer of ['PHP-8.3', 'PHP-8.4', 'PHP-8.5']) {
			const php = path.join(ospRoot, 'modules', phpVer, 'PHP', 'php.exe');
			const phar = path.join(ospRoot, 'data', phpVer, 'default', 'composer', 'composer.phar');
			if (existsSync(php) && existsSync(phar)) {
				return { mode: 'phar', php, phar };
			}
		}
	}

	return { mode: 'global' };
}

class Ftp {
	#socket;
	#buffer = '';
	#lines = [];
	#replies = [];
	#waiting = null;
	#controlHost = '';
	#passiveFix = true;
	#passiveHost = '';
	#dataTimeoutMs = 120_000;

	constructor(options = {}) {
		this.#passiveFix = options.passiveFix !== false;
		this.#passiveHost = String(options.passiveHost ?? '').trim();
		this.#dataTimeoutMs = Number(options.dataTimeoutMs) || 120_000;
	}

	connect(host, port) {
		this.#controlHost = host;
		return new Promise((resolve, reject) => {
			this.#socket = net.connect({ port, host, timeout: 30_000 }, () => resolve());
			this.#socket.setEncoding('utf8');
			this.#socket.on('data', (chunk) => this.#onData(chunk));
			this.#socket.on('error', (error) => {
				if (this.#waiting) {
					this.#waiting.reject(error);
					this.#waiting = null;
				}
				reject(error);
			});
		}).then(() => this.#next());
	}

	#dataHost(pasvIp) {
		if (this.#passiveHost !== '') {
			return this.#passiveHost;
		}
		if (this.#passiveFix && pasvIp !== this.#controlHost) {
			return this.#controlHost;
		}
		return pasvIp;
	}

	#connectData(port, pasvIp) {
		const host = this.#dataHost(pasvIp);
		return new Promise((resolve, reject) => {
			const data = net.connect({ port, host, timeout: this.#dataTimeoutMs });
			data.once('connect', () => resolve(data));
			data.once('error', reject);
			data.once('timeout', () => {
				data.destroy();
				reject(new Error(`Таймаут data-соединения ${host}:${port}`));
			});
		});
	}

	async #openDataSocket() {
		this.#socket.write('EPSV\r\n');
		const epsvReply = await this.#next();
		if (epsvReply.code < 400) {
			const epsvPort = epsvReply.text.match(/\(\|\|\|(\d+)\|\)/);
			if (epsvPort) {
				return this.#connectData(Number(epsvPort[1]), this.#controlHost);
			}
		}

		const passive = await this.command('PASV');
		const match = passive.text.match(/(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/);
		if (!match) {
			throw new Error(passive.text);
		}
		const pasvIp = match.slice(1, 5).join('.');
		const dataPort = Number(match[5]) * 256 + Number(match[6]);
		return this.#connectData(dataPort, pasvIp);
	}

	#onData(chunk) {
		this.#buffer += chunk;
		while (true) {
			const end = this.#buffer.indexOf('\r\n');
			if (end < 0) {
				return;
			}
			const line = this.#buffer.slice(0, end);
			this.#buffer = this.#buffer.slice(end + 2);
			this.#lines.push(line);
			if (/^\d{3} /.test(line)) {
				const text = this.#lines.join('\n');
				this.#lines = [];
				this.#replies.push({ code: Number(line.slice(0, 3)), text });
				if (this.#waiting) {
					const pending = this.#waiting;
					this.#waiting = null;
					pending.resolve(this.#replies.shift());
				}
			}
		}
	}

	#next() {
		if (this.#replies.length > 0) {
			return Promise.resolve(this.#replies.shift());
		}
		return new Promise((resolve, reject) => {
			this.#waiting = { resolve, reject };
		});
	}

	async command(line) {
		this.#socket.write(`${line}\r\n`);
		const reply = await this.#next();
		if (reply.code >= 400) {
			throw new Error(reply.text);
		}
		return reply;
	}

	async mkdir(remoteDir) {
		this.#socket.write(`MKD ${remoteDir}\r\n`);
		const reply = await this.#next();
		if (reply.code >= 400 && reply.code !== 550) {
			throw new Error(reply.text);
		}
	}

	async upload(remoteFile, localFile) {
		const data = await this.#openDataSocket();
		const started = this.command(`STOR ${remoteFile}`);
		await pipeline(createReadStream(localFile), data);
		await started;
		const done = await this.#next();
		if (done.code >= 400) {
			throw new Error(done.text);
		}
	}

	async remove(remoteFile) {
		this.#socket.write(`DELE ${remoteFile}\r\n`);
		const reply = await this.#next();
		if (reply.code >= 400 && reply.code !== 550) {
			throw new Error(reply.text);
		}
	}

	close() {
		this.#socket.end('QUIT\r\n');
	}
}

async function filesIn(target) {
	const stat = await fs.stat(target);
	if (!stat.isDirectory()) {
		return [target];
	}
	const found = [];
	const stack = [target];
	while (stack.length > 0) {
		const dir = stack.pop();
		const entries = await fs.readdir(dir, { withFileTypes: true });
		for (const entry of entries) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				stack.push(full);
			} else if (entry.isFile()) {
				found.push(full);
			}
		}
	}
	return found;
}

const configPath = path.join(root, 'deploy.ftp.json');
let config;
try {
	config = JSON.parse(await fs.readFile(configPath, 'utf8'));
} catch {
	fail('Нет deploy.ftp.json. Скопируйте deploy.ftp.example.json и заполните доступ.');
}

const host = String(config.host ?? '');
const user = String(config.user ?? '');
const password = String(config.password ?? '');
const remoteRoot = String(config.remote ?? '').trim().replace(/\/+$/, '');
const port = Number(config.port || 21);
function asTarget(item) {
	if (typeof item === 'string') {
		return { from: item, to: item, remote: '' };
	}
	const from = String(item?.from ?? '');
	return {
		from,
		to: String(item?.to ?? from),
		remote: String(item?.remote ?? ''),
	};
}

const paths = process.argv.slice(2).filter((item) => item !== '');
const selected = paths.length > 0 ? paths.map((item) => ({ from: item, to: item })) : (Array.isArray(config.paths) ? config.paths.map(asTarget) : []);

if (host === '' || user === '' || remoteRoot === '') {
	fail('В deploy.ftp.json нужны host, user и remote.');
}
if (config.ssl) {
	fail('Включен ssl. Этот скрипт ходит по обычному FTP.');
}
if (config.passive === false) {
	fail('Нужен passive: true.');
}
if (selected.length === 0) {
	fail('Укажите пути аргументами или полем paths в deploy.ftp.json.');
}

console.log('Сборка клиента');
await run('npm', ['run', 'build:ignore'], path.join(root, 'client'));

const serverDir = path.join(root, 'server');
// Без post-install (cache:clear): с --no-dev нет MakerBundle, а .env часто APP_ENV=dev.
const composerArgs = ['install', '--no-dev', '--no-interaction', '--prefer-dist', '--no-scripts'];
if (config.composerInstall === true) {
	const tool = resolveComposer();
	console.log('composer install --no-dev (server)');
	if (tool.mode === 'phar') {
		console.log(`  ${tool.php} ${tool.phar}`);
		await run(tool.php, [tool.phar, ...composerArgs], serverDir, { shell: false });
	} else {
		await run('composer', composerArgs, serverDir);
	}
}

function buildRemotePath(remoteBase, to, relative, localFile) {
	const rootParts = remoteBase.split('/').filter((part) => part !== '' && part !== '.');
	const toParts =
		to === '.' || to === '' ? [] : String(to).split('/').filter((part) => part !== '' && part !== '.');
	const relParts = relative
		? relative.split('/').filter((part) => part !== '' && part !== '.')
		: [path.basename(localFile)];
	const segments = [...rootParts, ...toParts, ...relParts];
	return `/${segments.join('/')}`;
}

const files = [];
for (const item of selected) {
	if (item.from === '') {
		fail('В paths нужен from.');
	}
	const full = path.resolve(root, item.from);
	try {
		const entries = await filesIn(full);
		const singleRemote =
			item.remote !== '' && entries.length === 1 ? item.remote.trim().replace(/^\/+/, '') : '';
		for (const file of entries) {
			const relative = path.relative(full, file).split(path.sep).join('/');
			// dist/.htaccess ломает /api на проде (нет index.php в корне) — остаётся корневой .htaccess репо.
			if (item.from === 'client/dist' && relative === '.htaccess') {
				continue;
			}
			const remote =
				singleRemote !== ''
				 ? `/${remoteRoot.split('/').filter((part) => part !== '' && part !== '.').concat(singleRemote.split('/').filter((part) => part !== '' && part !== '.')).join('/')}`
					: buildRemotePath(remoteRoot, item.to, relative, file);
			files.push({ file, remote, from: item.from });
		}
	} catch {
		fail(`Не найдено: ${item.from}`);
	}
}

const ftp = new Ftp({
	passiveFix: config.passiveFix !== false,
	passiveHost: config.passiveHost,
	dataTimeoutMs: config.dataTimeoutMs,
});
const greeting = await ftp.connect(host, port);
if (greeting.code >= 400) {
	fail(greeting.text);
}
await ftp.command(`USER ${user}`);
await ftp.command(`PASS ${password}`);
await ftp.command('TYPE I');

const made = new Set();
async function ensureDir(remoteDir) {
	const parts = remoteDir.split('/').filter((part) => part !== '');
	let current = '';
	for (const part of parts) {
		current += `/${part}`;
		if (made.has(current)) {
			continue;
		}
		await ftp.mkdir(current);
		made.add(current);
	}
}

function uploadPriority(remote, localFile) {
	const normalized = remote.replace(/\\/g, '/');
	const isRepoRootHtaccess =
		normalized.endsWith('/.htaccess') &&
		path.basename(path.dirname(localFile)) === path.basename(root);
	if (isRepoRootHtaccess) {
		return 9;
	}
	if (normalized.endsWith('/.htaccess')) {
		return 1;
	}
	if (normalized.includes('/server/public/index.php') || normalized.endsWith('/server/.env')) {
		return 0;
	}
	// Сначала все assets, в конце index.html (одна сборка — одни хеши в index и chunks)
	if (normalized.endsWith('/index.html') && !normalized.includes('/client/dist/')) {
		return 3;
	}
	if (normalized.includes('/assets/')) {
		return 1;
	}
	return 2;
}

files.sort((a, b) => uploadPriority(a.remote, a.file) - uploadPriority(b.remote, b.file));

console.log(`Выгрузка ${files.length} файлов на ${host}`);

async function uploadWithRetry(remote, file, attempts = 4) {
	let lastError;
	for (let i = 0; i < attempts; i += 1) {
		try {
			await ftp.upload(remote, file);
			return;
		} catch (error) {
			lastError = error;
			const retriable =
				error?.code === 'ETIMEDOUT' ||
				error?.code === 'ECONNRESET' ||
				error?.code === 'EPIPE' ||
				/Таймаут data-соединения/.test(String(error?.message ?? ''));
			if (!retriable || i === attempts - 1) {
				throw error;
			}
			const delay = 1500 * (i + 1);
			console.warn(`  повтор ${remote} (${i + 2}/${attempts}): ${error.message}; пауза ${delay} ms`);
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}
	throw lastError;
}

for (const { file, remote } of files) {
	await ensureDir(remote.slice(0, remote.lastIndexOf('/')));
	await uploadWithRetry(remote, file);
	console.log(`  ${remote}`);
}

const remove = Array.isArray(config.remove) ? config.remove : [];
for (const item of remove) {
	const remote = `${remoteRoot}/${String(item)}`.replace(/\/{2,}/g, '/');
	await ftp.remove(remote);
	console.log(`  удалено ${remote}`);
}

ftp.close();
console.log('Готово');

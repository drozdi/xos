// Сборка клиента и выгрузка путей по FTP.
//   npm run deploy
//   node scripts/deploy-ftp.mjs client/public
// Настройки и список папок: deploy.ftp.json

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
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

function run(command, args, cwd) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { cwd, stdio: 'inherit', shell: true });
		child.on('error', reject);
		child.on('exit', (code) => {
			if (code === 0) {
				resolve();
				return;
			}
			reject(new Error(`${command} ${args.join(' ')} завершилась с кодом ${code}`));
		});
	});
}

class Ftp {
	#socket;
	#buffer = '';
	#lines = [];
	#replies = [];
	#waiting = null;

	#failWait(error) {
		if (!this.#waiting) {
			return false;
		}
		const pending = this.#waiting;
		this.#waiting = null;
		pending.reject(error);
		return true;
	}

	connect(host, port) {
		const timeoutMs = 20000;
		const socket = net.connect({ port, host });
		this.#socket = socket;
		socket.setEncoding('utf8');
		socket.on('data', (chunk) => this.#onData(chunk));

		return new Promise((resolve, reject) => {
			let settled = false;
			const timer = setTimeout(() => {
				settle(new Error(`FTP ${host}:${port}: нет ответа за ${timeoutMs / 1000} с`));
			}, timeoutMs);
			const settle = (error, reply) => {
				if (settled) {
					return;
				}
				settled = true;
				clearTimeout(timer);
				if (error) {
					socket.destroy();
					reject(error);
					return;
				}
				resolve(reply);
			};
			socket.on('error', (error) => {
				if (!settled) {
					settle(error);
					return;
				}
				this.#failWait(error);
			});
			socket.on('close', () => {
				const error = new Error(`FTP ${host}:${port}: соединение закрыто`);
				if (!settled) {
					settle(error);
					return;
				}
				this.#failWait(error);
			});
			socket.once('connect', () => {
				if (this.#replies.length > 0) {
					settle(null, this.#replies.shift());
					return;
				}
				this.#waiting = {
					resolve: (reply) => settle(null, reply),
					reject: (error) => settle(error),
				};
			});
		});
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
		const passive = await this.command('PASV');
		const match = passive.text.match(/(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/);
		if (!match) {
			throw new Error(passive.text);
		}
		const dataHost = match.slice(1, 5).join('.');
		const dataPort = Number(match[5]) * 256 + Number(match[6]);
		const data = net.connect(dataPort, dataHost);
		await new Promise((resolve, reject) => {
			data.once('connect', resolve);
			data.once('error', reject);
		});
		const started = this.command(`STOR ${remoteFile}`);
		await pipeline(createReadStream(localFile), data);
		await started;
		const done = await this.#next();
		if (done.code >= 400) {
			throw new Error(done.text);
		}
	}

	close() {
		if (!this.#socket || this.#socket.destroyed) {
			return;
		}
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

async function readConfig() {
	const configPath = path.join(root, 'deploy.ftp.json');
	try {
		return JSON.parse(await fs.readFile(configPath, 'utf8'));
	} catch {
		fail('Нет deploy.ftp.json. Скопируйте deploy.ftp.example.json и заполните доступ.');
	}
}

function asTarget(item) {
	if (typeof item === 'string') {
		return { from: item, to: item };
	}
	const from = String(item?.from ?? '');
	return { from, to: String(item?.to ?? from) };
}

async function main() {
	const config = await readConfig();
	const remoteRoot = String(config.remote ?? '').trim().replace(/\/+$/, '');
	const paths = process.argv.slice(2).filter((item) => item !== '');
	const selected = paths.length > 0 ? paths.map((item) => ({ from: item, to: item })) : (Array.isArray(config.paths) ? config.paths.map(asTarget) : []);

	if (String(config.host ?? '') === '' || String(config.user ?? '') === '' || remoteRoot === '') {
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

	const files = [];
	for (const item of selected) {
		if (item.from === '') {
			fail('В paths нужен from.');
		}
		const full = path.resolve(root, item.from);
		try {
			for (const file of await filesIn(full)) {
				const relative = path.relative(full, file).split(path.sep).join('/');
				files.push({ file, remote: `${remoteRoot}/${item.to}/${relative}`.replace(/\/{2,}/g, '/') });
			}
		} catch {
			fail(`Не найдено: ${item.from}`);
		}
	}

	await uploadFiles(files);
	console.log('Готово');
}

const invokedDirectly = process.argv[1]
	&& path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
	await main();
}

export async function uploadFiles(entries) {
	const ftpConfig = await readConfig();
	const ftpHost = String(ftpConfig.host ?? '');
	const ftpUser = String(ftpConfig.user ?? '');
	const ftpPassword = String(ftpConfig.password ?? '');
	const ftpPort = Number(ftpConfig.port || 21);
	if (ftpHost === '' || ftpUser === '') {
		fail('В deploy.ftp.json нужны host и user.');
	}
	let ftp = new Ftp();
	let greeting;
	for (let attempt = 1; attempt <= 3; attempt += 1) {
		try {
			console.log(attempt === 1 ? `Подключение к ${ftpHost}:${ftpPort}` : `Повтор ${attempt}/3`);
			greeting = await ftp.connect(ftpHost, ftpPort);
			break;
		} catch (error) {
			ftp.close();
			const message = error instanceof Error ? error.message : String(error);
			if (attempt === 3) {
				fail(message);
			}
			console.error(message);
			await new Promise((resolve) => setTimeout(resolve, 2000));
			ftp = new Ftp();
		}
	}
	if (greeting.code >= 400) {
		fail(greeting.text);
	}
	await ftp.command(`USER ${ftpUser}`);
	await ftp.command(`PASS ${ftpPassword}`);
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

	console.log(`Выгрузка ${entries.length} файлов на ${ftpHost}`);
	for (const { file, remote } of entries) {
		await ensureDir(remote.slice(0, remote.lastIndexOf('/')));
		await ftp.upload(remote, file);
		console.log(`  ${remote}`);
	}
	ftp.close();
}

#!/usr/bin/env node
/**
 * Установка MuDeskClient в server/mudesk (composer create-project, идемпотентно).
 * Использование: node scripts/install-mudesk.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveComposer() {
	const envPhp = process.env.PHP_BIN;
	const envPhar = process.env.COMPOSER_PHAR;
	if (envPhp && envPhar && fs.existsSync(envPhp) && fs.existsSync(envPhar)) {
		return { mode: 'phar', php: envPhp, phar: envPhar };
	}
	const ospRoots = [process.env.OSPANEL_ROOT, process.env.OSP_ROOT, path.resolve(root, '../..'), 'C:/OSPanel'].filter(
		(item) => typeof item === 'string' && item !== '',
	);
	for (const ospRoot of ospRoots) {
		for (const phpVer of ['PHP-8.5', 'PHP-8.4', 'PHP-8.3']) {
			const phpCandidates = [
				path.join(ospRoot, 'modules', phpVer, 'php.exe'),
				path.join(ospRoot, 'modules', phpVer, 'PHP', 'php.exe'),
			];
			const phar = path.join(ospRoot, 'data', phpVer, 'default', 'composer', 'composer.phar');
			const php = phpCandidates.find((candidate) => fs.existsSync(candidate));
			if (php && fs.existsSync(phar)) {
				return { mode: 'phar', php, phar };
			}
		}
	}
	return { mode: 'global' };
}
const target = path.join(root, 'server', 'mudesk');
const index = path.join(target, 'public', 'index.php');

if (fs.existsSync(index)) {
	console.log('MuDeskClient уже установлен:', target);
	process.exit(0);
}

fs.mkdirSync(path.dirname(target), { recursive: true });

const resolved = resolveComposer();
const args = ['create-project', 'miguelenred/mudeskclient', target, '--no-interaction'];
const composer =
	resolved.mode === 'phar'
		? spawnSync(resolved.php, [resolved.phar, ...args], { cwd: root, stdio: 'inherit' })
		: spawnSync('composer', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

if (composer.status !== 0) {
	console.error('composer create-project завершился с ошибкой');
	process.exit(composer.status ?? 1);
}

const sample = path.join(target, 'config.sample.php');
const config = path.join(target, 'config.php');
if (fs.existsSync(sample) && !fs.existsSync(config)) {
	fs.copyFileSync(sample, config);
	console.log('Создан config.php из config.sample.php — проверьте data_dir и HTTPS.');
}

const ssoSrc = path.join(root, 'scripts', 'mudesk', 'xos-sso.php');
const ssoDst = path.join(target, 'public', 'xos-sso.php');
if (fs.existsSync(ssoSrc)) {
	fs.copyFileSync(ssoSrc, ssoDst);
	console.log('Установлен xos-sso.php для входа из xos');
}

console.log('MuDeskClient установлен:', target);
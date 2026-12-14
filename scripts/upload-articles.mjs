// Выгрузка дерева статей на прод.
//   npm run upload-articles
// Локально снимает дерево счёта 1 в JSON и кладёт его на FTP.
// На сервере после этого:
//   php bin/console inccom:import-cashfly --json=var/inccom-articles.json --apply

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uploadFiles } from './deploy-ftp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const php = process.env.PHP_BIN || 'C:/OSPanel/modules/PHP-8.3/php.exe';
const jsonPath = path.join(root, 'server', 'var', 'inccom-articles.json');
const commandPath = path.join(root, 'server', 'src', 'IncCom', 'Command', 'ImportCashflyTreeCommand.php');

function run(command, args, cwd) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { cwd, stdio: 'inherit', shell: true });
		child.on('error', reject);
		child.on('exit', (code) => {
			if (code === 0) {
				resolve();
				return;
			}
			reject(new Error(`${command} завершилась с кодом ${code}`));
		});
	});
}

await run(php, ['bin/console', 'inccom:import-cashfly', '--export=var/inccom-articles.json', '--account=1'], path.join(root, 'server'));

const ftpConfig = JSON.parse(await fs.readFile(path.join(root, 'deploy.ftp.json'), 'utf8'));
const remoteRoot = String(ftpConfig.remote ?? '').trim().replace(/\/+$/, '');
await uploadFiles([
	{ file: jsonPath, remote: `${remoteRoot}/var/inccom-articles.json` },
	{ file: commandPath, remote: `${remoteRoot}/src/IncCom/Command/ImportCashflyTreeCommand.php` },
]);

console.log('На сервере: php bin/console inccom:import-cashfly --json=var/inccom-articles.json --apply');

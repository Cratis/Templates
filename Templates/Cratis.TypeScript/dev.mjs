// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.
import { spawn, execFileSync } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyGeneratorArgs } from './generate-proxies.mjs';

const cwd = dirname(fileURLToPath(import.meta.url));
const options = { cwd, stdio: 'inherit' };
const generator = proxyGeneratorArgs();
execFileSync(process.execPath, generator, options);
const children = [
    spawn(process.execPath, [...generator, '--watch'], options),
    spawn(process.execPath, ['--watch', '--import', 'tsx', 'main.ts'], {
        ...options, env: { ...process.env, VITE_DEV_SERVER: '1' }
    }),
    spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', '.frontend/vite.config.ts'], options)
];
let stopping = false;
function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    for (const child of children) child.kill('SIGTERM');
    process.exitCode = code;
}
for (const child of children) {
    child.on('error', error => { console.error(error); stop(1); });
    child.on('exit', code => { if (!stopping) stop(code || 1); });
}
process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());

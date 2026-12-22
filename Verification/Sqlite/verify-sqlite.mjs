// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

// Only Chronicle may open the SQLite files (Cratis/Templates#148). Checks both SQLite scaffolds, and runs the
// Cratis one against its compose file: an open query receives a registration, and the row is still there in a
// new Chronicle container.
//
//   node verify-sqlite.mjs <cratis scaffold> <cratis-aspire scaffold>
//
// The cratis scaffold must be built in Release. Needs Docker and the ports of its compose file.
// Exit code: 0 passed, 1 a check failed, 2 the checks could not run.

import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { get } from 'node:https';
import { basename, join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const skippedFolders = new Set(['bin', 'obj', 'node_modules', '.git']);

class CheckFailed extends Error {}

function filesIn(folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return skippedFolders.has(entry.name) ? [] : filesIn(path);
        return [path];
    });
}

/** Finds everything in the two scaffolds that lets something other than Chronicle open the SQLite files. */
export function sqliteFailures(web, aspire) {
    const failures = [];
    const compose = readFileSync(join(web, 'docker-compose.yml'), 'utf8');
    const mounts = compose.split('\n').map(line => line.trim()).filter(line => /:\/data(:\w+)?$/.test(line));
    if (mounts.length !== 1 || mounts[0] !== '- chronicle-data:/data') {
        failures.push(`${join(web, 'docker-compose.yml')}: /data must be mounted once, from the chronicle-data volume, found: ${mounts.join(', ') || 'nothing'}`);
    }

    const compositions = filesIn(aspire).filter(path => /\.Composition[\\/]Program\.cs$/.test(path));
    if (compositions.length !== 1) failures.push(`${aspire}: expected one Composition/Program.cs, found ${compositions.length}`);
    for (const path of compositions) {
        const source = readFileSync(path, 'utf8');
        if (!/WithVolume\(.*"\/data"\)/.test(source)) failures.push(`${path}: /data is not on a volume`);
        for (const [shared] of source.matchAll(/WithBindMount|ConnectionStrings__\w*/g)) {
            failures.push(`${path}: ${shared} shares the SQLite files with the host`);
        }
    }

    for (const root of [web, aspire]) {
        for (const path of filesIn(root).filter(file => /\.csproj$|appsettings[^\\/]*\.json$/.test(file))) {
            const [reference] = readFileSync(path, 'utf8').match(/EntityFrameworkCore|ConnectionStrings/) ?? [];
            if (reference) failures.push(`${join(basename(root), relative(root, path))}: ${reference} lets the application open the SQLite files`);
        }
    }
    return failures;
}

async function eventually(description, attempt) {
    for (let count = 0; count < 90; count++) {
        const result = await attempt().catch(() => undefined);
        if (result) return result;
        await delay(2000);
    }
    throw new Error(`timed out waiting for ${description}`);
}

function chronicleIsHealthy() {
    return new Promise((done, failed) => {
        // Chronicle's development image has a self-signed certificate.
        const request = get('https://localhost:35000/health', { rejectUnauthorized: false, timeout: 5000 }, response => {
            let body = '';
            response.on('data', chunk => body += chunk).on('end', () => done(body === 'Healthy')).on('error', failed);
        });
        request.on('timeout', () => request.destroy(new Error('timeout'))).on('error', failed);
    });
}

/** Opens the listing query once. `names` waits, on that same connection, for a result with this many rows. */
async function openListings(url) {
    const abort = new AbortController();
    const response = await fetch(url, { headers: { Accept: 'text/event-stream' }, signal: abort.signal });
    if (!response.ok) throw new CheckFailed(`${url} answered ${response.status}`);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    let latest = 'no result';

    return {
        close: () => abort.abort(),
        async names(count) {
            const timer = setTimeout(() => abort.abort(), 60_000);
            try {
                for (;;) {
                    const { value, done } = await reader.read();
                    if (done) throw new Error('the server closed the query');
                    const lines = (buffer + value).split('\n');
                    buffer = lines.pop();
                    for (const line of lines.filter(text => text.startsWith('data:'))) {
                        latest = line;
                        const result = JSON.parse(line.slice('data:'.length));
                        if (result.isSuccess && result.data?.length === count) return result.data.map(row => row.name);
                    }
                }
            } catch (error) {
                throw new CheckFailed(`the open listing query never had ${count} row(s): ${error.message}; last: ${latest.slice(0, 500)}`);
            } finally {
                clearTimeout(timer);
            }
        }
    };
}

async function verifyRunning(web) {
    const name = basename(web);
    const url = `http://127.0.0.1:${process.env.APP_PORT ?? 5080}`;
    const assembly = join(web, 'bin/Release/net11.0', `${name}.dll`);
    if (!existsSync(assembly)) throw new Error(`${assembly} does not exist; build the scaffold in Release first`);
    const logPath = join(web, 'verify-sqlite.log');
    const log = openSync(logPath, 'w');
    let app;

    const compose = (...args) => {
        const result = spawnSync('docker', ['compose', '--project-directory', web, '-p', `verify-sqlite-${process.pid}`, ...args], { stdio: 'inherit' });
        if (result.status !== 0) throw new Error(`docker compose ${args.join(' ')} failed: ${result.error?.message ?? `exit code ${result.status}`}`);
    };
    const start = async () => {
        compose('up', '-d', 'chronicle');
        await eventually('Chronicle to be healthy', chronicleIsHealthy);
        app = spawn('dotnet', [assembly], { cwd: web, env: { ...process.env, ASPNETCORE_URLS: url }, stdio: ['ignore', log, log] });
        app.on('error', error => console.error(`could not start ${assembly}: ${error.message}`));
        const { paths } = await eventually(`${name} to start`, async () => (await fetch(`${url}/swagger/v1/swagger.json`)).json());
        const route = Object.keys(paths).find(path => /listing/i.test(path) && paths[path].get);
        if (!route) throw new CheckFailed(`${name} has no listing query`);
        return openListings(url + route);
    };
    const stop = async () => {
        if (app?.pid && app.exitCode === null && app.signalCode === null) {
            const exited = new Promise(done => app.once('exit', done));
            app.kill();
            await exited;
        }
        app = undefined;
    };

    try {
        const listings = await start();
        await listings.names(0);
        const response = await fetch(`${url}/api/some-module/some-feature/registration`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'persisted' })
        });
        const registration = await response.text();
        if (!response.ok || !JSON.parse(registration).isSuccess) throw new CheckFailed(`registration was not accepted: ${response.status} ${registration}`);
        const [live] = await listings.names(1);
        if (live !== 'persisted') throw new CheckFailed(`the open listing query received '${live}' instead of 'persisted'`);
        listings.close();

        // A new container, so that only the volume can hold the data.
        await stop();
        compose('down');
        const reopened = await start();
        const [persisted] = await reopened.names(1);
        reopened.close();
        if (persisted !== 'persisted') throw new CheckFailed(`read back '${persisted}' instead of 'persisted'`);
    } catch (error) {
        console.error(readFileSync(logPath, 'utf8'));
        spawnSync('docker', ['compose', '--project-directory', web, '-p', `verify-sqlite-${process.pid}`, 'logs', '--tail', '100', 'chronicle'], { stdio: 'inherit' });
        throw error;
    } finally {
        await stop();
        closeSync(log);
        compose('down', '-v');
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [web, aspire] = process.argv.slice(2).map(path => resolve(path));
    try {
        if (!web || !aspire) throw new Error('usage: verify-sqlite.mjs <cratis scaffold> <cratis-aspire scaffold>');
        const failures = sqliteFailures(web, aspire);
        if (failures.length) throw new CheckFailed(failures.join('\n'));
        await verifyRunning(web);
        console.log('SQLite verification passed: the open query received the registration, and a new Chronicle container still has it');
    } catch (error) {
        const failed = error instanceof CheckFailed;
        for (const line of error.message.split('\n')) console.error(`::error::${failed ? '' : 'SQLite verification could not run: '}${line}`);
        process.exitCode = failed ? 1 : 2;
    }
}

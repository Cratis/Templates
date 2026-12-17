// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
export function proxyGeneratorArgs() {
    const output = join(root, 'build/generated/arc-proxies');
    mkdirSync(output, { recursive: true });
    return [join(root, 'node_modules/@cratis/arc.proxygenerator/dist/cli.js'),
        '--project', join(root, 'tsconfig.json'), '--artifacts', join(root, 'Features'),
        '--output', output, '--metadata', join(root, 'Features/generatedMetadata.ts'),
        '--api-prefix', 'api', '--segments-to-skip', '0'];
}

if (import.meta.main) {
    execFileSync(process.execPath, [...proxyGeneratorArgs(), ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
}

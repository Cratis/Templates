// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const rootPackage = 'Cratis.Templates';
// `cratis extension new` installs this separately from the `cratis new` set.
const extensionPackage = 'Cratis.Templates.Extensions';

export function lockstepPackages(root) {
    const workflow = readFileSync(join(root, '.github/workflows/publish.yml'), 'utf8');
    const projects = Array.from(workflow.matchAll(/dotnet pack (\S+\.csproj)/g), match => match[1]);
    if (projects.length === 0) {
        throw new Error('No dotnet pack projects found in .github/workflows/publish.yml');
    }

    const ids = new Set();
    for (const project of projects) {
        const contents = readFileSync(join(root, project), 'utf8');
        const id = contents.match(/<PackageId>([^<]+)<\/PackageId>/)?.[1].trim();
        if (!id) {
            throw new Error(`No PackageId found in ${project}`);
        }
        if (id !== extensionPackage) {
            ids.add(id);
        }
    }
    return [...ids].sort();
}

export function catalogFailures(catalog, lockstep) {
    if (catalog === null || typeof catalog !== 'object' || Array.isArray(catalog)) {
        return ['The template-set catalog must be a JSON object'];
    }

    const failures = [];
    const { packages, minimumCliVersion } = catalog;
    if (!Array.isArray(packages) || packages.some(id => typeof id !== 'string' || id.length === 0)) {
        failures.push('packages must be an array of non-empty strings');
    } else {
        const listed = new Set(packages);
        if (listed.size !== packages.length) {
            failures.push('packages must not contain duplicate ids');
        }
        if (!listed.has(rootPackage)) {
            failures.push(`packages must include ${rootPackage}`);
        }
        const missing = lockstep.filter(id => !listed.has(id));
        const unpacked = [...listed].filter(id => !lockstep.includes(id));
        if (missing.length > 0) {
            failures.push(`packages is missing lockstep packages: ${missing.join(', ')}`);
        }
        if (unpacked.length > 0) {
            failures.push(`packages names packages outside the lockstep set: ${unpacked.join(', ')}`);
        }
    }

    if (Object.hasOwn(catalog, 'minimumCliVersion') &&
        (typeof minimumCliVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(minimumCliVersion))) {
        failures.push('minimumCliVersion must be a numeric x.y.z version');
    }
    return failures;
}

function main() {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const { values } = parseArgs({
        options: {
            catalog: { type: 'string', default: join(root, 'catalog.json') },
            package: { type: 'string' },
        },
    });
    const catalogFile = readFileSync(values.catalog);
    const catalog = JSON.parse(catalogFile.toString('utf8'));
    const lockstep = lockstepPackages(root);
    const failures = catalogFailures(catalog, lockstep);
    const nupkg = values.package;
    if (nupkg !== undefined) {
        const result = spawnSync('unzip', ['-p', nupkg, 'catalog.json']);
        if (result.status !== 0 || !catalogFile.equals(result.stdout)) {
            failures.push(`catalog.json is missing from the root of ${nupkg} or differs from the repository file`);
        }
    }

    if (failures.length > 0) {
        for (const failure of failures) {
            console.error(`::error::${failure}`);
        }
        return 1;
    }

    const packageCheck = nupkg === undefined ? '' : ` and is byte-identical at the root of ${nupkg}`;
    console.log(`catalog.json matches ${lockstep.length} lockstep packages${packageCheck}`);
    return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = main();
    } catch (error) {
        console.error(`::error::${error.message}`);
        process.exitCode = 1;
    }
}

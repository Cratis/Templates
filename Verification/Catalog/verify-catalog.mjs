// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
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

    const packedProjects = new Set(projects.map(project => resolve(root, project)));
    const unpublished = unpublishedPackages(root, packedProjects);
    if (unpublished.length > 0) {
        throw new Error(`Packable template packages must be packed in .github/workflows/publish.yml and listed in catalog.json: ${unpublished.join(', ')}`);
    }

    const ids = Array.from(packedProjects, project => packageId(project, readFileSync(project, 'utf8')));
    return [...new Set(ids.filter(id => id !== extensionPackage))].sort();
}

function unpublishedPackages(root, packedProjects) {
    return readdirSync(root)
        .filter(project => /^Cratis\.Templates\..+\.csproj$/.test(project))
        .map(project => resolve(root, project))
        .filter(project => !packedProjects.has(project))
        .map(project => [project, readFileSync(project, 'utf8')])
        .filter(([, contents]) => !/<IsPackable>\s*false\s*<\/IsPackable>/i.test(contents))
        .map(([project, contents]) => packageId(project, contents))
        .filter(id => id !== extensionPackage);
}

function packageId(project, contents) {
    const id = contents.match(/<PackageId>([^<]+)<\/PackageId>/)?.[1].trim();
    if (!id) {
        throw new Error(`No PackageId found in ${project}`);
    }
    return id;
}

export function catalogFailures(catalog, lockstep) {
    if (catalog === null || typeof catalog !== 'object' || Array.isArray(catalog)) {
        return ['The template-set catalog must be a JSON object'];
    }

    const failures = packageListFailures(catalog.packages, lockstep);
    if (Object.hasOwn(catalog, 'minimumCliVersion') && !isNumericVersion(catalog.minimumCliVersion)) {
        failures.push('minimumCliVersion must be a numeric x.y.z version');
    }
    return failures;
}

function isNumericVersion(version) {
    return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version);
}

function packageListFailures(packages, lockstep) {
    if (!Array.isArray(packages) || !packages.every(isPackageId)) {
        return ['packages must be an array of non-empty strings'];
    }

    const listed = new Set(packages);
    const failures = [];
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
    return failures;
}

function isPackageId(id) {
    return typeof id === 'string' && id.length > 0;
}

function matchesPackagedCatalog(nupkg, catalogFile) {
    const result = spawnSync('unzip', ['-p', nupkg, 'catalog.json']);
    return result.status === 0 && catalogFile.equals(result.stdout);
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
    if (nupkg !== undefined && !matchesPackagedCatalog(nupkg, catalogFile)) {
        failures.push(`catalog.json is missing from the root of ${nupkg} or differs from the repository file`);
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

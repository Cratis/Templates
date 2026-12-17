// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogFailures, lockstepPackages } from './verify-catalog.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const packages = ['Cratis.Templates', 'Cratis.Templates.Java', 'Cratis.Templates.Kotlin'];

test('the repository catalog matches the packed lockstep packages', () => {
    const catalog = JSON.parse(readFileSync(join(repoRoot, 'catalog.json'), 'utf8'));
    const lockstep = lockstepPackages(repoRoot);

    assert.deepEqual(lockstep, packages);
    assert.deepEqual(catalogFailures(catalog, lockstep), []);
});

test('a catalog missing a lockstep package fails', () => {
    const missing = 'Cratis.Templates.Java';
    const catalog = { packages: packages.filter(id => id !== missing) };

    const failures = catalogFailures(catalog, packages);

    assert.ok(failures.some(failure => failure.includes(missing)));
});

test('a catalog naming an unpacked package fails', () => {
    const unpacked = 'Cratis.Templates.Go';
    const catalog = { packages: [...packages, unpacked] };

    const failures = catalogFailures(catalog, packages);

    assert.ok(failures.some(failure => failure.includes(unpacked)));
});

test('a catalog without packages fails', () => {
    assert.notEqual(catalogFailures({}, packages).length, 0);
});

test('a non-numeric minimumCliVersion fails', () => {
    assert.notEqual(catalogFailures({ packages, minimumCliVersion: 'v3.89' }, packages).length, 0);
});

test('an omitted minimumCliVersion passes', () => {
    assert.deepEqual(catalogFailures({ packages }, packages), []);
});

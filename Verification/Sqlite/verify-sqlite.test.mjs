// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { sqliteFailures } from './verify-sqlite.mjs';

const compose = 'web/docker-compose.yml';
const composition = 'aspire/Shop/Shop.Composition/Program.cs';
const safe = {
    [compose]: 'services:\n  chronicle:\n    volumes:\n      - chronicle-data:/data\nvolumes:\n  chronicle-data:\n',
    [composition]: 'chronicle.WithVolume(VolumeNameGenerator.Generate(chronicle, "data"), "/data");\n',
    'web/web.csproj': '<Project />',
    'web/appsettings.json': '{}',
    'aspire/Shop/Shop/Shop.csproj': '<Project />'
};

function failuresFor(t, changes) {
    const root = mkdtempSync(join(tmpdir(), 'verify-sqlite-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const [path, content] of Object.entries({ ...safe, ...changes })) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), content);
    }
    return sqliteFailures(join(root, 'web'), join(root, 'aspire'));
}

test('scaffolds where only Chronicle opens the files pass', t => assert.deepEqual(failuresFor(t, {}), []));

const unsafe = {
    'a host folder on /data': { [compose]: safe[compose].replace('- chronicle-data:', '- ./chronicle-data:') },
    'a second, read-only mount of /data': { [compose]: safe[compose].replace('/data\n', '/data\n      - ./chronicle-data:/data:ro\n') },
    'no mount of /data': { [compose]: 'services:\n  chronicle:\n' },
    'an app host without a volume': { [composition]: 'builder.Build().Run();\n' },
    'an app host with a bind mount': { [composition]: `${safe[composition]}chronicle.WithBindMount(dataFolder, "/logs");\n` },
    'an app host that hands out the file': { [composition]: `${safe[composition]}backend.WithEnvironment("ConnectionStrings__Cratis", file);\n` },
    'Entity Framework in the web application': { 'web/web.csproj': '<PackageReference Include="Cratis.Arc.EntityFrameworkCore" />' },
    'a connection string in the web application': { 'web/appsettings.json': '{ "ConnectionStrings": { "Cratis": "Data Source=chronicle.db" } }' },
    'Entity Framework in the Aspire backend': { 'aspire/Shop/Shop/Shop.csproj': '<PackageReference Include="Cratis.Arc.EntityFrameworkCore" />' }
};

for (const [name, changes] of Object.entries(unsafe)) {
    test(`${name} fails`, t => assert.equal(failuresFor(t, changes).length, 1));
}

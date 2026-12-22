// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const packages = ['cratis.templates', 'cratis.templates.kotlin', 'cratis.templates.java',
    'cratis.templates.typescript', 'cratis.templates.extensions'];
const commit = '1'.repeat(40);
const otherCommit = '2'.repeat(40);
const hours = 60 * 60 * 1000;
const tags = { 'v1.2.3': commit, 'v1.2.2': otherCommit };
const release = (tag_name, age = 4, changes = {}) => ({
    tag_name, draft: false, published_at: new Date(Date.now() - age * hours).toISOString(), ...changes
});
const versions = ['1.2.3', '1.2.2'];
const failingPackage = 'cratis.templates.kotlin';
const packageRead = (packageId, version) => `NUGET ${packageId} ${version}`;

function confirm({ pages = [[release('v1.2.3')]], listing = JSON.stringify(pages), listingFails, commits = tags, response } = {}) {
    const fixture = String.raw`
        $fixture = ConvertFrom-Json $env:NUGET_CONFIRMATION_FIXTURE -AsHashtable
        function gh {
            $global:LASTEXITCODE = 1
            if ($args[0] -cne 'api') { throw 'Unexpected gh command.' }
            if ($args[1] -ceq 'repos/Cratis/Templates/releases?per_page=100' -and
                $args -ccontains '--paginate' -and $args -ccontains '--slurp') {
                if (-not $fixture.listingFails) { $global:LASTEXITCODE = 0 }
                $fixture.listing
            } elseif ($args[1] -cmatch '^repos/Cratis/Templates/commits/tags%2F(.+)$' -and $args[-1] -ceq '.sha') {
                $tag = $Matches[1]
                Write-Host "TAG $tag"
                if ($fixture.commits.ContainsKey($tag)) {
                    $global:LASTEXITCODE = 0
                    $fixture.commits[$tag]
                }
            } else { throw 'Unexpected GitHub request.' }
        }
        function Invoke-WebRequest($Uri, $MaximumRedirection, [switch]$SkipHttpErrorCheck, $ConnectionTimeoutSeconds, $OperationTimeoutSeconds) {
            if ($Uri -cnotmatch '^https://api\.nuget\.org/v3-flatcontainer/(cratis\.templates(?:\.[a-z]+)?)/([^/]+)/\1\.nuspec$') {
                throw 'Unexpected NuGet request.'
            }
            $id, $version = $Matches[1], $Matches[2]
            Write-Host "NUGET $id $version"
            $sha = $fixture.commits["v$version"]
            $status = 200
            $content = $null
            $manifestId = $id
            $manifestVersion = $version
            $answer = $fixture.response
            if ($answer -and $id -ceq '${failingPackage}' -and $version -ceq '1.2.3') {
                if ($answer.noResponse) { throw [System.TimeoutException]::new() }
                if ($answer.status) { $status = $answer.status }
                if ($answer.commit) { $sha = $answer.commit }
                if ($answer.version) { $manifestVersion = $answer.version }
                if ($answer.id) { $manifestId = $answer.id }
                $content = $answer.content
            }
            if ($null -eq $content) {
                $content = "<package xmlns='http://schemas.microsoft.com/packaging/2013/05/nuspec.xsd'><metadata><id>$manifestId</id><version>$manifestVersion</version><repository commit='$sha'/></metadata></package>"
            }
            @{ StatusCode = $status; Content = $content }
        }
        & ./.github/scripts/confirm-nuget.ps1
    `;
    const result = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', fixture], {
        cwd: new URL('../../', import.meta.url),
        encoding: 'utf8',
        timeout: 10000,
        env: { ...process.env, NUGET_CONFIRMATION_FIXTURE: JSON.stringify({ listing, listingFails, commits, response }) }
    });
    assert.ifError(result.error);
    return result;
}

function assertReads(result, expectedVersions, expectedTags = expectedVersions.map(version => `v${version}`)) {
    const reads = result.stdout.split(/\r?\n/);
    assert.deepEqual(reads.filter(line => line.startsWith('TAG ')).sort(), expectedTags.map(tag => `TAG ${tag}`).sort());
    assert.deepEqual(reads.filter(line => line.startsWith('NUGET ')).sort(),
        expectedVersions.flatMap(version => packages.map(id => packageRead(id, version))).sort());
}

test('confirms all five packages of each due release across pages and skips drafts and releases outside the window', () => {
    const result = confirm({ pages: [
        [release('v1.2.5', 2), release('v1.2.1', 8 * 24), release('v1.2.3')],
        [release('v1.2.4', 5, { draft: true, published_at: null }), release('v1.2.2')]
    ] });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assertReads(result, versions);
});

test('matches an annotated release tag to its resolved commit, not its tag object or target branch', () => {
    const result = confirm({ pages: [[release('v1.2.3', 4, { target_commitish: otherCommit })]] });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assertReads(result, ['1.2.3']);
});

for (const [scenario, response] of [
    ['is missing', { status: 404 }],
    ['was packed from another commit', { commit: otherCommit }],
    ['has a wrong version', { version: '1.0.0' }],
    ['has a wrong id', { id: 'Cratis.Other' }],
    ['has an unreadable manifest', { content: '<package>' }],
    ['returns a server error', { status: 503 }],
    ['does not respond', { noResponse: true }]
]) {
    test(`fails when a package ${scenario}, naming it and still checking every other package and release`, () => {
        const result = confirm({ pages: [[release('v1.2.3'), release('v1.2.2')]], response });
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.deepEqual(result.stdout.match(/^::error::\S+ \S+/gm), [`::error::${failingPackage} 1.2.3`]);
        assertReads(result, versions);
    });
}

for (const [scenario, fixture] of [
    ['fails after returning a page', { listingFails: true }],
    ['returns malformed JSON', { listing: '[{' }],
    ['returns an object instead of a page', { pages: [{ release: release('v1.2.3') }] }],
    ['returns no releases', { pages: [[]] }]
]) {
    test(`fails without confirming anything when the GitHub listing ${scenario}`, () => {
        const result = confirm(fixture);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assertReads(result, []);
    });
}

test('fails when a tag cannot be resolved but still checks the other releases', () => {
    const result = confirm({ pages: [[release('v1.2.3'), release('v1.2.2')]], commits: { 'v1.2.2': otherCommit } });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.deepEqual(result.stdout.match(/^::error::\S+ \S+/gm), ['::error::Release v1.2.3']);
    assertReads(result, ['1.2.2'], ['v1.2.3', 'v1.2.2']);
});

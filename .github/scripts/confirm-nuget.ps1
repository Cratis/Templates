# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.

# Confirms every release published more than 3 hours and less than 7 days ago.
# PowerShell rather than Node, because Node has no built-in XML parser for the package manifest.
$ErrorActionPreference = 'Stop'
$repository = 'Cratis/Templates'
$packages = 'cratis.templates', 'cratis.templates.kotlin', 'cratis.templates.java',
    'cratis.templates.typescript', 'cratis.templates.extensions'

function Get-NuGetManifest($package, $version) {
    $source = "$package $version on nuget.org"
    $uri = "https://api.nuget.org/v3-flatcontainer/$package/$version/$package.nuspec"
    try {
        $response = Invoke-WebRequest -Uri $uri -MaximumRedirection 0 -SkipHttpErrorCheck -ConnectionTimeoutSeconds 20 -OperationTimeoutSeconds 20
    } catch {
        throw "Could not read the package manifest for $source (no usable response)."
    }
    if ($response.StatusCode -ne 200) { throw "Could not read the package manifest for $source (HTTP $($response.StatusCode))." }

    try {
        $settings = [System.Xml.XmlReaderSettings]::new()
        $settings.MaxCharactersInDocument = 1MB
        $reader = [System.Xml.XmlReader]::Create([System.IO.StringReader]::new($response.Content), $settings)
        try {
            $manifest = [System.Xml.XmlDocument]::new()
            $manifest.Load($reader)
        } finally {
            $reader.Dispose()
        }
    } catch {
        throw "The package manifest for $source is not readable XML."
    }
    $manifest
}

function Confirm-NuGetPackage($package, $version, $commit) {
    $source = "$package $version on nuget.org"
    $manifest = Get-NuGetManifest $package $version
    $metadata = $manifest.SelectNodes("/*[local-name()='package']/*[local-name()='metadata']")
    if ($metadata.Count -ne 1) { throw "The package manifest for $source does not have exactly one metadata element." }
    $ids = $metadata[0].SelectNodes("*[local-name()='id']")
    if ($ids.Count -ne 1 -or $ids[0].InnerText -ne $package) { throw "The package id for $source does not match $package." }
    $versions = $metadata[0].SelectNodes("*[local-name()='version']")
    if ($versions.Count -ne 1 -or $versions[0].InnerText -ne $version) { throw "The package version for $source does not match $version." }
    $repositories = $metadata[0].SelectNodes("*[local-name()='repository']")
    if ($repositories.Count -ne 1 -or $repositories[0].GetAttribute('commit') -cne $commit) {
        throw "The repository commit for $source does not match $commit."
    }
    Write-Host "Confirmed $package $version at the release commit."
}

# Read every page: the listing is not ordered by publication time.
function Get-GitHubReleases {
    $json = gh api "repos/$repository/releases?per_page=100" --paginate --slurp
    if ($LASTEXITCODE -ne 0) { throw 'Could not list the GitHub releases.' }
    try {
        $pages = ConvertFrom-Json ($json -join "`n") -AsHashtable -NoEnumerate
    } catch {
        throw 'The GitHub release listing is unreadable.'
    }
    if ($pages -isnot [array]) { throw 'The GitHub release listing is unreadable.' }
    foreach ($page in $pages) {
        if ($page -isnot [array]) { throw 'The GitHub release listing has an unreadable page.' }
        $page
    }
}

# The commits endpoint follows annotated tags. A release's target_commitish may be a branch that has moved.
function Resolve-TagCommit($tag) {
    $sha = gh api "repos/$repository/commits/$([Uri]::EscapeDataString("tags/$tag"))" --jq .sha
    if ($LASTEXITCODE -ne 0 -or "$sha" -cnotmatch '\A[0-9a-f]{40}\z') { throw "Could not resolve the commit for tag $tag." }
    "$sha"
}

function Write-Failure($subject, $message, $repair) {
    $detail = "$subject could not be confirmed: $message $repair" -replace '[\r\n]+', ' '
    Write-Host "::error::$detail"
}

function Test-ReleaseDue($release, $now) {
    if ($release.draft -isnot [bool]) { throw 'The GitHub release listing has a release without a draft status.' }
    if ($release.draft) { return $false }
    if ($release.tag_name -isnot [string] -or -not $release.tag_name -or $release.published_at -isnot [DateTime]) {
        throw 'The GitHub release listing has a published release without a tag or publication time.'
    }
    $age = $now - $release.published_at.ToUniversalTime()
    $age -gt [TimeSpan]::FromHours(3) -and $age -lt [TimeSpan]::FromDays(7)
}

function Confirm-Release($tag) {
    if ($tag -cnotmatch '\Av[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?\z') { throw "Expected a v-prefixed release version, not $tag." }
    $commit = Resolve-TagCommit $tag
    $version = $tag.Substring(1).ToLowerInvariant()
    $failed = 0
    foreach ($package in $packages) {
        try {
            Confirm-NuGetPackage $package $version $commit
        } catch {
            Write-Failure "$package $version" $_.Exception.Message "To repair: investigate any commit mismatch; if artifacts are missing, build and pack at the exact release tag $tag with the release's notes, push the missing .nupkg files with --skip-duplicate, then run this workflow again."
            $failed++
        }
    }
    $failed
}

function Confirm-RecentRelease {
    try {
        $releases = @(Get-GitHubReleases)
        if (-not $releases.Count) { throw 'The GitHub release listing is empty, although this repository has releases.' }
    } catch {
        Write-Failure 'GitHub release listing' $_.Exception.Message 'Check GitHub API access, then run this workflow again.'
        throw
    }

    $now = [DateTime]::UtcNow
    $due = 0
    $failed = 0
    foreach ($release in $releases) {
        try {
            if (-not (Test-ReleaseDue $release $now)) { continue }
            $due++
            $failed += Confirm-Release $release.tag_name
        } catch {
            Write-Failure "Release $($release.tag_name)" $_.Exception.Message 'Check the release and its tag, then run this workflow again.'
            $failed++
        }
    }
    Write-Host "Read $($releases.Count) releases; $due due for confirmation."
    if ($failed) { throw "NuGet publication could not be confirmed ($failed failure(s))." }
    if (-not $due) { Write-Host 'No release was published more than 3 hours and less than 7 days ago; nothing to confirm.' }
}

Confirm-RecentRelease

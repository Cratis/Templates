#!/usr/bin/env bash
# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.
set -euo pipefail

# The templates generate TypeScript proxies at build time and those proxies import from the @cratis/arc npm packages,
# so a scaffolded frontend only compiles when the generator and the npm packages belong together:
# - .NET templates: the proxy generator ships in the NuGet Arc packages, which share their major with @cratis/arc.
#   NuGet must name it as "<major>.*" or an exact version, in the project or in Directory.Packages.props.
# - JVM templates: the proxies come from the io.cratis.arc Gradle plugin, versioned on its own. Its version must name
#   a major ("<major>.+" or an exact version), and GRADLE_PLUGIN_ARC_NPM_MAJOR below records the @cratis/arc major
#   the Arc.Kotlin contract tests run that plugin major against (ContractTests/TypeScript/package.json).
# - TypeScript templates: Arc.TypeScript backend packages have their own version. The npm proxy generator
#   major maps to the frontend npm major covered by Arc.TypeScript's client contract tests.
# npm must name a major as "^<major>.<minor>.<patch>" or an exact version. A floating "*" or "latest.release" would
# pick up the next major on its own.
# Usage: ./verify-arc-major.sh [template-directory]...
# Defaults to every template that ships a frontend.
# Usage: ./verify-arc-major.sh --generated <source.csproj|props> <generated.csproj|props> [generated...]...
# Compares the declared Arc references after scaffold post-actions have run.

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ $# -eq 0 ]]; then
    set -- "$repo_root/Templates/Cratis" "$repo_root/Templates/CratisAspire/CratisAspire" \
        "$repo_root/Templates/Cratis.Java" "$repo_root/Templates/Cratis.Kotlin" \
        "$repo_root/Templates/Cratis.TypeScript"
fi

python3 - "$@" <<'PY'
import json, pathlib, re, sys
import xml.etree.ElementTree as ElementTree

# io.cratis.arc Gradle plugin major -> @cratis/arc npm major its generated proxies are contract-tested against.
GRADLE_PLUGIN_ARC_NPM_MAJOR = {7: 22}
TYPESCRIPT_GENERATOR_ARC_NPM_MAJOR = {1: 22}

NUGET_PACKAGE = re.compile(r'^Cratis(\.Arc(\..+)?)?$')
NPM_PACKAGE = re.compile(r'^@cratis/(arc(\..+)?|eslint-plugin-arc)$')
TYPESCRIPT_BACKEND = re.compile(r'^@cratis/arc\.(core|chronicle|mongodb|testing|express|proxygenerator)$')
TYPESCRIPT_GENERATOR = '@cratis/arc.proxygenerator'
NUGET_VERSION = re.compile(r'^\[?(\d+)\.(\*|\d+\.(\*|\d+))\]?$')
NPM_VERSION = re.compile(r'^[\^~]?(\d+)\.\d+\.\d+$')
GRADLE_PLUGIN = re.compile(r'id\("io\.cratis\.arc"\)\s+version\s+"([^"]*)"')
GRADLE_VERSION = re.compile(r'^(\d+)\.(\+|\d+\.\d+)$')

failures = []

def typescript_backend_errors(package_json, manifest):
    # The Arc.TypeScript backend packages are versioned apart from the Arc frontend, so they share a major
    # among themselves rather than with @cratis/arc.
    errors = []
    majors = {}
    for section in ('dependencies', 'devDependencies'):
        for name, version in manifest.get(section, {}).items():
            if not TYPESCRIPT_BACKEND.match(name):
                continue
            match = NPM_VERSION.match(version)
            if not match:
                # arc_npm_references reports the generator's own version format.
                if name != TYPESCRIPT_GENERATOR:
                    errors.append(f'{package_json}: npm {name} version "{version}" does not name an Arc.TypeScript major (use "^<major>.<minor>.<patch>")')
                continue
            majors[f'npm {name} {version}'] = int(match.group(1))
    if len(set(majors.values())) > 1:
        errors.append(f'{package_json}: Arc.TypeScript backend majors differ ({", ".join(map(str, sorted(set(majors.values()))))}):\n    ' + '\n    '.join(majors))
    return errors

def arc_npm_references(template):
    references = {}
    generator = {}
    package_json = template / 'package.json'
    if not package_json.is_file():
        return references, generator
    manifest = json.loads(package_json.read_text())
    failures.extend(typescript_backend_errors(package_json, manifest))
    for section in ('dependencies', 'devDependencies'):
        for name, version in manifest.get(section, {}).items():
            if name == TYPESCRIPT_GENERATOR:
                match = NPM_VERSION.match(version)
                if not match:
                    failures.append(f'{package_json}: npm {name} version "{version}" does not name a generator major (use "^<major>.<minor>.<patch>")')
                    continue
                major = int(match.group(1))
                if major not in TYPESCRIPT_GENERATOR_ARC_NPM_MAJOR:
                    failures.append(f'{package_json}: npm {name} major {major} has no known @cratis/arc major; add it to TYPESCRIPT_GENERATOR_ARC_NPM_MAJOR in verify-arc-major.sh')
                    continue
                frontend_major = TYPESCRIPT_GENERATOR_ARC_NPM_MAJOR[major]
                generator[f'package.json: npm {name} {version} (generates for @cratis/arc {frontend_major})'] = frontend_major
            elif NPM_PACKAGE.match(name) and not TYPESCRIPT_BACKEND.match(name):
                match = NPM_VERSION.match(version)
                if not match:
                    failures.append(f'{package_json}: npm {name} version "{version}" does not name an Arc major (use "^<major>.<minor>.<patch>")')
                    continue
                references[f'package.json: npm {name} {version}'] = int(match.group(1))
    return references, generator

def arc_nuget_references(root):
    # A project that manages versions centrally declares them as PackageVersion in Directory.Packages.props
    # and its PackageReference carries none; a PackageReference with a Version names it itself.
    for reference in root.iter():
        if reference.tag not in ('PackageReference', 'PackageVersion'):
            continue
        name = reference.get('Include', '')
        if NUGET_PACKAGE.match(name) and (reference.tag == 'PackageVersion' or 'Version' in reference.attrib):
            yield name, reference.get('Version', '')

def dotnet_generator_references(template):
    references = {}
    for project in sorted([*template.glob('*.csproj'), *template.glob('Directory.Packages.props')]):
        for name, version in arc_nuget_references(ElementTree.parse(project).getroot()):
            match = NUGET_VERSION.match(version)
            if not match:
                failures.append(f'{project}: NuGet {name} version "{version}" does not name an Arc major (use "<major>.*")')
                continue
            references[f'{project.name}: NuGet {name} {version}'] = int(match.group(1))
    return references

def gradle_generator_references(template):
    references = {}
    for build_file in sorted(template.glob('build.gradle*')):
        for version in GRADLE_PLUGIN.findall(build_file.read_text()):
            match = GRADLE_VERSION.match(version)
            if not match:
                failures.append(f'{build_file}: io.cratis.arc plugin version "{version}" does not name a major (use "<major>.+")')
                continue
            plugin_major = int(match.group(1))
            if plugin_major not in GRADLE_PLUGIN_ARC_NPM_MAJOR:
                failures.append(f'{build_file}: io.cratis.arc plugin major {plugin_major} has no known @cratis/arc major; add it to GRADLE_PLUGIN_ARC_NPM_MAJOR in verify-arc-major.sh')
                continue
            references[f'{build_file.name}: io.cratis.arc plugin {version} (generates for @cratis/arc {GRADLE_PLUGIN_ARC_NPM_MAJOR[plugin_major]})'] = GRADLE_PLUGIN_ARC_NPM_MAJOR[plugin_major]
    return references

def generated_reference_error(expected, actual):
    if not expected:
        return 'expected Arc NuGet references in the source project'
    # A same-major exact version is also a regression if the source floats within that major.
    if sorted(expected) != sorted(actual):
        return f'expected Arc NuGet references {expected}, found {actual}'
    return None

if sys.argv[1:] == ['--self-test']:
    original = '<Project><ItemGroup><PackageReference Include="Cratis.Arc.MongoDB" Version="25.*" /></ItemGroup></Project>'
    expected = list(arc_nuget_references(ElementTree.fromstring(original)))
    if generated_reference_error(expected, expected) is not None:
        sys.exit('Self-test rejected an unchanged Arc NuGet reference')
    for version in ('25.1.0', '26.0.0', ''):
        actual = list(arc_nuget_references(ElementTree.fromstring(original.replace('25.*', version))))
        if generated_reference_error(expected, actual) is None:
            sys.exit(f'Self-test accepted rewritten version {version!r}')
    backend = {'dependencies': {'@cratis/arc.core': '^1.10.0'}, 'devDependencies': {'@cratis/arc.proxygenerator': '^1.10.0'}}
    if typescript_backend_errors('package.json', backend):
        sys.exit('Self-test rejected matching Arc.TypeScript backend versions')
    for core in ('*', '1.10.0-beta.1', '^2.0.0'):
        rewritten = {**backend, 'dependencies': {'@cratis/arc.core': core}}
        if not typescript_backend_errors('package.json', rewritten):
            sys.exit(f'Self-test accepted Arc.TypeScript backend version {core!r}')
    print('Checked 3 rewritten Arc NuGet versions, 3 rewritten Arc.TypeScript backend versions and unchanged references')
    sys.exit(0)

if sys.argv[1] == '--generated':
    if len(sys.argv) < 4:
        print('Usage: ./verify-arc-major.sh --generated <source.csproj|props> <generated.csproj|props> [generated...]...', file=sys.stderr)
        sys.exit(2)
    source, *projects = sys.argv[2:]
    try:
        expected = list(arc_nuget_references(ElementTree.parse(source).getroot()))
        for project in projects:
            actual = list(arc_nuget_references(ElementTree.parse(project).getroot()))
            error = generated_reference_error(expected, actual)
            if error:
                failures.append(f'{project}: {error} (source: {source})')
            else:
                print(f'{project}: preserved {len(expected)} Arc NuGet references')
    except (OSError, ElementTree.ParseError) as error:
        print(f'::error::{error}')
        sys.exit(2)
    for failure in failures:
        print(f'::error::{failure}')
    sys.exit(1 if failures else 0)

for template in map(pathlib.Path, sys.argv[1:]):
    npm, typescript = arc_npm_references(template)
    generator = {**dotnet_generator_references(template), **gradle_generator_references(template), **typescript}
    if not generator or not npm:
        failures.append(f'{template}: expected a proxy generator reference (NuGet Arc, the io.cratis.arc Gradle plugin, or @cratis/arc.proxygenerator) and @cratis/arc in package.json')
    found = {**generator, **npm}
    majors = sorted(set(found.values()))
    if len(majors) > 1:
        failures.append(f'{template}: Arc majors differ ({", ".join(map(str, majors))}):\n    ' + '\n    '.join(found))
    elif majors:
        print(f'{template}: Arc major {majors[0]} in {len(found)} references')

for failure in failures:
    print(f'::error::{failure}')
sys.exit(1 if failures else 0)
PY

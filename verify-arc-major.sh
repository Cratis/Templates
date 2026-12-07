#!/usr/bin/env bash
# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.
set -euo pipefail

# The .NET templates generate TypeScript proxies with the Arc proxy generator from NuGet, and those proxies import
# from the @cratis/arc npm packages. A scaffolded app only builds when both come from the same Arc major, so every
# Arc reference in a template must name one major explicitly: NuGet as "<major>.*" or an exact version, npm as
# "^<major>.<minor>.<patch>" or an exact version. A floating "*" would pick up the next major on its own.
# Usage: ./verify-arc-major.sh [template-directory]...
# Defaults to the .NET templates that ship a frontend.

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ $# -eq 0 ]]; then
    set -- "$repo_root/Templates/Cratis" "$repo_root/Templates/CratisAspire/CratisAspire"
fi

python3 - "$@" <<'PY'
import json, pathlib, re, sys
import xml.etree.ElementTree as ElementTree

NUGET_PACKAGE = re.compile(r'^Cratis(\.Arc(\..+)?)?$')
NPM_PACKAGE = re.compile(r'^@cratis/(arc(\..+)?|eslint-plugin-arc)$')
NUGET_VERSION = re.compile(r'^\[?(\d+)\.(\*|\d+\.(\*|\d+))\]?$')
NPM_VERSION = re.compile(r'^[\^~]?(\d+)\.\d+\.\d+$')

failures = []
for template in map(pathlib.Path, sys.argv[1:]):
    found = {}
    for project in sorted(template.glob('*.csproj')):
        for reference in ElementTree.parse(project).getroot().iter('PackageReference'):
            name, version = reference.get('Include', ''), reference.get('Version', '')
            if NUGET_PACKAGE.match(name):
                match = NUGET_VERSION.match(version)
                if not match:
                    failures.append(f'{project}: NuGet {name} version "{version}" does not name an Arc major (use "<major>.*")')
                    continue
                found[f'{project.name}: NuGet {name} {version}'] = int(match.group(1))
    package_json = template / 'package.json'
    if package_json.is_file():
        manifest = json.loads(package_json.read_text())
        for section in ('dependencies', 'devDependencies'):
            for name, version in manifest.get(section, {}).items():
                if NPM_PACKAGE.match(name):
                    match = NPM_VERSION.match(version)
                    if not match:
                        failures.append(f'{package_json}: npm {name} version "{version}" does not name an Arc major (use "^<major>.<minor>.<patch>")')
                        continue
                    found[f'package.json: npm {name} {version}'] = int(match.group(1))
    if not any('NuGet' in key for key in found) or not any('npm' in key for key in found):
        failures.append(f'{template}: expected Arc references in both a .csproj and package.json')
    majors = sorted(set(found.values()))
    if len(majors) > 1:
        failures.append(f'{template}: Arc majors differ ({", ".join(map(str, majors))}):\n    ' + '\n    '.join(found))
    elif majors:
        print(f'{template}: Arc major {majors[0]} in {len(found)} references')

for failure in failures:
    print(f'::error::{failure}')
sys.exit(1 if failures else 0)
PY

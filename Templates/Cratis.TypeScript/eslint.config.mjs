// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import cratis from '@cratis/eslint-config';
import arc from '@cratis/eslint-plugin-arc';
import components from '@cratis/eslint-plugin-components';

export default [
    // Global ignore (a config object holding only `ignores`): generated AI tooling is not application source.
    { ignores: ['.cratis/**', 'dist/**', 'build/generated/**', 'Features/generatedMetadata.ts'] },
    ...cratis.configs.consumer,
    ...arc.configs.recommended,
    ...components.configs.recommended,
];

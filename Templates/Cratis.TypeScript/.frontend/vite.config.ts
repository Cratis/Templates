// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { EmitMetadataPlugin } from '@cratis/arc.vite';
import tailwindcss from '@tailwindcss/vite';

const backend = `http://127.0.0.1:${process.env.PORT ?? 8080}`;

export default defineConfig({
    root: fileURLToPath(new URL('./', import.meta.url)),
    optimizeDeps: {
        exclude: ['tslib'],
    },
    build: {
        outDir: '../dist/wwwroot',
        emptyOutDir: true,
        modulePreload: false,
        target: 'esnext',
        minify: false,
        cssCodeSplit: false,
    },
    plugins: [
        react(),
        tailwindcss(),
        EmitMetadataPlugin({ tsconfigPath: fileURLToPath(new URL('./tsconfig.json', import.meta.url)) }) as PluginOption,
    ],
    server: {
        host: '127.0.0.1',
        port: 9000,
        open: true,
        proxy: {
            '/.cratis': {
                target: backend,
                ws: true
            },
            '/api': {
                target: backend,
                ws: true
            },
        }
    },
    resolve: {
        alias: {
            'Api': fileURLToPath(new URL('../build/generated/arc-proxies', import.meta.url)),
        }
    }
});

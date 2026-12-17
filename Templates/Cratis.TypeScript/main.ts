// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ArcApplication } from '@cratis/arc.core';
import { withChronicle } from '@cratis/arc.chronicle';
import { withMongoDB } from '@cratis/arc.mongodb';
import { Author } from './Features/Authors/Listing/Listing.js';
import { metadata } from './Features/generatedMetadata.js';

const builder = ArcApplication.createBuilder({
    development: process.env.NODE_ENV !== 'production',
    tenancy: { resolve: () => 'Default' },
    generatedApis: { routePrefix: 'api', segmentsToSkipForRoute: 0 }
});
builder.useGeneratedMetadata(metadata);
withChronicle(builder, process.env.CHRONICLE_URL ? { connectionString: process.env.CHRONICLE_URL } : {});
withMongoDB(builder, {
    server: process.env.MONGODB_URL ?? 'mongodb://127.0.0.1:27017',
    database: 'EVENT_STORE_NAME',
    readModels: [Author]
});
await builder.discover(new URL('./Features/', import.meta.url));
const application = await builder.build();
const frontend = fileURLToPath(new URL('../wwwroot/', import.meta.url));
const serveFrontend = !process.env.VITE_DEV_SERVER && existsSync(frontend);
await application.run({
    host: '127.0.0.1',
    port: Number(process.env.PORT ?? 8080),
    ...(serveFrontend ? { staticFiles: { root: frontend }, fallback: 'index.html' } : {})
});

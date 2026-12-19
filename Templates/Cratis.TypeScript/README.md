# CratisApp

This full-stack TypeScript application uses Arc on Node.js, Chronicle with MongoDB, and React with Vite. Open the demo to register an author and watch the listing update.

## Run locally

Install Node.js `^22.19.0` or `>=24` (ESLint 10 does not support Node 23), Corepack, and Docker with the Compose plugin. Node.js 22 and 24 bundle Corepack; on later releases install it with `npm install -g corepack`. Run `./run.sh` to install dependencies, start the infrastructure, and launch the app. To run the steps manually:

```bash
corepack enable
yarn install
docker compose up -d
yarn dev
```

`package.json` declares Yarn 4.18.0, which Corepack runs as `yarn`. Yarn holds back package versions younger than a day, so a package published minutes ago is not installed. `.yarnrc.yml` exempts `@cratis/*` packages, which ship together with this template, and sets `nodeLinker: node-modules`. The first install writes `yarn.lock`; commit it, so later installs resolve the same versions.

Open <http://127.0.0.1:9000/demo>. Vite proxies `/.cratis` and `/api` to Arc on port 8080. To use another backend port, set `PORT` before running `yarn dev`.

To run without the Vite dev server, use `yarn build` and `yarn start`. Arc serves the built frontend at <http://127.0.0.1:8080/demo>. Stop Compose with `docker compose down` when finished.

## Follow the Authors slice

- `Features/Authors/Registration/Registration.ts` handles `RegisterAuthor` and appends `AuthorRegistered` to Chronicle.
- `Features/Authors/Listing/Listing.ts` projects the registered names into an `Author` read model and exposes an observable query.
- `Authors/` contains the React dialog and listing. They import proxies using the `Api/` alias. `yarn generate-proxies` reads the backend source and writes proxies under `build/generated/arc-proxies` and discovery metadata under `Features/`. Do not edit the generated files.

`appsettings.json` configures the event store. The local stack uses MongoDB, the supported database for this template. Override `CHRONICLE_URL` or `MONGODB_URL` when connecting to a different development instance. The sample exposes its commands without authentication on loopback for local development; configure authentication and authorization before making it available to other users.

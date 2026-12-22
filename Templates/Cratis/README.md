# CratisApp

A full-stack web application built with Cratis Arc and Chronicle: an ASP.NET Core backend with model-bound commands and queries, Chronicle for event sourcing, and a React + Vite frontend using generated TypeScript proxies.

Read protection is `On` by default: supported read models taken by commands and validators guard the command's append. To measure without enforcing protection, set `<CratisReadProtection>Measure</CratisReadProtection>` in `CratisApp.csproj`; set it to `Off` to disable it. See [read protection and its limits](https://www.cratis.io/arc/backend/csharp/chronicle/consistency/).

## Documentation and help

Read the [Cratis documentation](https://www.cratis.io), or join the [Cratis Discord](https://discord.gg/kt4AMpV8WV) to ask questions and get help from the Cratis team and other developers.

## Prerequisites

- .NET 11 SDK (the project targets `net11.0`)
- Docker with the Compose plugin (`docker compose`)
- Node.js `^20.19.0`, `^22.13.0` or `>=24` (ESLint 10 does not support Node 22.12 or 23)
- The package manager you chose when scaffolding (yarn, pnpm, or npm)

## Getting started

1. Start the infrastructure:

   ```bash
   docker compose up -d
   ```

   This starts the Chronicle development image, with MongoDB bundled, on port 35000 (MongoDB on 27017), and an Aspire dashboard on `http://localhost:18888`. Chronicle is ready when `curl --insecure https://localhost:35000/health` prints `Healthy`.

2. Install the frontend dependencies, if the scaffold did not already do it:

   ```bash
   PACKAGE_MGR_INSTALL
   ```

3. Run the backend:

   ```bash
   dotnet run
   ```

4. In a second terminal, start the frontend development server:

   ```bash
   PACKAGE_MGR_DEV
   ```

Vite opens `http://localhost:9000` in your browser and forwards `/api`, `/.cratis`, and `/swagger` to the backend. Open **Demo**, select **Register**, and enter a name: the backend logs `Registered: <name>` and the name appears in the list.

| What | Where |
| --- | --- |
| Frontend (Vite dev server) | `http://localhost:9000` |
| Backend API | `http://localhost:5000` |
| Swagger UI | `http://localhost:5000/swagger` |
| Chronicle Workbench | `https://localhost:35000` (self-signed development certificate) |
| Aspire dashboard | `http://localhost:18888` |

The Workbench uses the development account described in the [Chronicle Workbench development guide](https://www.cratis.io/chronicle/workbench/development/).

To stop, press Ctrl+C in both terminals and run `docker compose down`. With MongoDB, the events and read models live inside the Chronicle container and are removed with it; use `docker compose stop` to keep them. With SQLite, they are on the `chronicle-data` Docker volume, which `docker compose down` keeps and `docker compose down -v` deletes.

> [!CAUTION]
> The compose file publishes its ports on every network interface, and Chronicle runs with well-known development credentials. Use it only on a trusted machine, or prefix each port mapping with `127.0.0.1:` to keep it local.

### Non-interactive scaffolding

When creating this project in a script or with closed stdin, always pass `--allow-scripts yes` or `--allow-scripts no` to `dotnet new cratis`. Without an explicit choice, some SDK versions repeatedly prompt. `no` skips script actions; SDK 11.0.100 reports exit code 105 for a skipped action even though it creates the project. Use `--packageManager none --allow-scripts no` to omit the frontend install action altogether, then install dependencies manually.

### Yarn 2 and later

When Yarn is selected during scaffolding, `package.json` declares Yarn 4.18.0. Run `corepack enable` before installing (install Corepack first if needed), so the `yarn` command uses that release. Keep the TypeScript compatibility alias rather than forcing installation.

The project's `.yarnrc.yml` sets `nodeLinker: node-modules`, because the TypeScript 7 compiler used by the frontend build cannot resolve Yarn's default Plug'n'Play installs. Keep it if you use Yarn 2 or later; npm, pnpm, and Yarn 1 ignore it.

## Choosing a database

MongoDB is the default. To use another database, pass `--Database` when you create the project:

```bash
dotnet new cratis --Database PostgreSQL
dotnet new cratis --Database MsSql
dotnet new cratis --Database SQLite
```

The choice determines:

- How the backend reads read models: `Cratis.Arc.MongoDB` for MongoDB, `Cratis.Arc.EntityFrameworkCore` for PostgreSQL and SQL Server, and through Chronicle itself for SQLite.
- How the Chronicle container in `docker-compose.yml` stores its data: its embedded MongoDB, a PostgreSQL or SQL Server container, or SQLite files on the `chronicle-data` Docker volume.
- Where the read models live. With a SQL database, `Cratis:Chronicle:DefaultSinkTypeId` is `SQL`, and Chronicle projects a `Listings` table into the `chronicle+EVENT_STORE_NAME` database. With PostgreSQL and SQL Server, `ConnectionStrings:Cratis` points Entity Framework Core at it. With SQLite, the database is a file that only Chronicle may open. Do not mount it into your machine or read it from your application: file locks do not cross Docker Desktop's virtual machine boundary, and the data gets lost or corrupted.


## AI assistance

This project ships with a `.cratis/ai.json` that selects its Cratis AI profiles, languages, and coding-agent harnesses.

1. Make sure the Cratis CLI is installed; see [https://www.cratis.io/cli/](https://www.cratis.io/cli/).
2. Run:

   ```bash
   cratis ai update
   ```

This installs the Cratis-managed AI rules, skills, and harness integration for the selected coding agents, such as `AGENTS.md` and the `.claude/`, `.cursor/`, `.github/`, `.opencode/`, and `.pi/` folders, and records everything it installed in `.cratis/ai.manifest.json`. Commit the installed content with your project. If you scaffolded with `cratis new`, this step has already run.

Run `cratis ai update` again whenever you want the latest guidance; it only touches Cratis-managed files, never yours. `cratis ai status` shows what is installed and whether a newer revision is available.

## Project structure

```shell
CratisApp.csproj          - .NET project file, including proxy generation settings
Directory.Build.props     - Shared build settings: target framework, nullable, analyzers, warnings as errors
Directory.Packages.props  - Central package versions, as major ranges such as 25.*
.editorconfig             - Code style rules
Program.cs                - Application entry point
GlobalUsings.cs           - Global using directives
CratisAppDbContext.cs     - Entity Framework Core context (PostgreSQL and SQL Server only)
appsettings.json          - Chronicle, database, and route configuration
package.json              - Frontend dependencies and scripts
tsconfig.json             - TypeScript configuration
eslint.config.mjs         - Lint configuration
docker-compose.yml        - Local Chronicle and Aspire dashboard
App.tsx, Home.tsx         - Root React component and home page
.frontend/                - Frontend shell
  index.html              - HTML entry point
  main.tsx                - React entry point
  index.css               - Global styles
  vite.config.ts          - Vite configuration, dev server port and proxies
<Module>/                 - A domain module
  <Feature>/              - A feature
    <Feature>.tsx         - React composition page
    index.ts              - TypeScript barrel export
    <Slice>/              - A vertical slice: C# and TypeScript side by side
      when_<action>/      - Specifications for the slice, compiled in Debug only
      ...
```

## Vertical slices

Backend and frontend code for a behavior live side by side in the same folder. `SomeModule/SomeFeature/Registration/` holds the `Register` command, the `Registered` event, and a reactor in `Registration.cs`, the generated `Registration.ts` proxy, and the `RegisterDialog.tsx` component. You work on a feature in one place instead of across `Controllers/`, `Services/`, and `Components/`.

Run `dotnet build` after backend changes to regenerate the TypeScript proxies the frontend uses.

## Running the specs

Specifications live beside the slice they specify, in `when_*` folders (see `SomeModule/SomeFeature/Registration/when_registering/`). They compile into the application in Debug only, so a Release build, and the app you publish, carry neither the specs nor the test packages.

```bash
dotnet test
```

Package versions live in `Directory.Packages.props`. They name a major (`25.*`), so a new restore picks up the latest release of that major; `CentralPackageFloatingVersionsEnabled` allows that. Do not add `Version` attributes to `PackageReference` items in the project file.

## TypeScript proxy generation

The `Cratis` package brings in `Cratis.Arc.ProxyGenerator.Build`, which regenerates the TypeScript proxies for your commands and queries on every `dotnet build`. The project file configures it like this:

```xml
<CratisProxiesOutputPath>$(MSBuildThisFileDirectory)</CratisProxiesOutputPath>
<CratisProxiesSegmentsToSkip>$([System.String]::Copy('$(RootNamespace)').Split('.').Length)</CratisProxiesSegmentsToSkip>
<CratisProxiesSkipOutputDeletion>true</CratisProxiesSkipOutputDeletion>
<CratisProxiesSkipCommandNameInRoute>true</CratisProxiesSkipCommandNameInRoute>
<CratisProxiesUseSourceFileAsOutputFile>true</CratisProxiesUseSourceFileAsOutputFile>
```

Each proxy is written next to the C# file that declares it, so `Registration.cs` produces `Registration.ts`.

Arc maps the backend routes from `Cratis:Arc:GeneratedApis` in `appsettings.json`, with the segment count set by `PostConfigure<ArcOptions>` in `Program.cs`. The proxies must call the same routes. Keep these pairs in step:

| Runtime route configuration | `.csproj` | This project |
| --- | --- | --- |
| `RoutePrefix` | `CratisProxiesApiPrefix` | `api` for both (the defaults) |
| `SegmentsToSkipForRoute` (`Program.cs`) | `CratisProxiesSegmentsToSkip` | Number of segments in the root namespace for both |
| `IncludeCommandNameInRoute` | `CratisProxiesSkipCommandNameInRoute` (inverted) | `false` / `true` |
| `IncludeQueryNameInRoute` | `CratisProxiesSkipQueryNameInRoute` (inverted) | defaults: `true` / `false` |

MSBuild counts the segments of `RootNamespace` for the proxies. After `AddCratis`, `Program.cs` post-configures the route count from the same dotted namespace, so a name like `Contoso.Shop` gets `2`, with no fixed segment limit. If you change the root namespace, update both `RootNamespace` in the project file and the namespace string in `Program.cs`.

With these settings the `Register` command in `CratisApp.SomeModule.SomeFeature.Registration` is served at `/api/some-module/some-feature/registration`. If the pairs drift apart, the generated proxies call routes the backend does not map.

## Learn more

- [Cratis Arc documentation](https://www.cratis.io/arc/)
- [Arc ASP.NET Core configuration](https://www.cratis.io/arc/backend/csharp/asp-net-core/configuration/)
- [Arc proxy generator configuration](https://www.cratis.io/arc/backend/csharp/proxy-generation/configuration/)
- [Arc model-bound commands](https://www.cratis.io/arc/backend/csharp/commands/model-bound/)
- [Arc model-bound queries](https://www.cratis.io/arc/backend/csharp/queries/model-bound/)
- [Chronicle documentation](https://www.cratis.io/chronicle/)
- [Cratis templates documentation](https://www.cratis.io/templates/)

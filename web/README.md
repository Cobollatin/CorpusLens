# CorpusLens web

The CorpusLens Angular app. This folder is a standalone [Nx](https://nx.dev) workspace with one project, `web`. Its targets are in `project.json`.

Run every command from this folder, after `npm ci`.

| Command                | What it does                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| `npm start`            | Serves the app at `http://localhost:4200/` and reloads on changes    |
| `npm run build`        | Writes `public/config.js`, then builds to `dist/web/browser`         |
| `npm test`             | Runs the unit tests once with Vitest and jsdom                       |
| `npm run lint`         | Runs ESLint with typescript-eslint and angular-eslint, warnings fail |
| `npm run typecheck`    | Type-checks the app, its templates and the specs                     |
| `npm run format`       | Formats the folder with Prettier                                     |
| `npm run format:check` | Fails if a file is not formatted                                     |
| `npm run check`        | Runs the format check, lint, typecheck, tests and build, as CI does  |

`CORPUSLENS_API_BASE_URL` sets the API address at build time. It must be an HTTPS address ending in `/api/v1`, or `/api/v1` itself. Nx includes it in the build cache key, so a changed address always gives a new build.

Nx caches results in `.nx/cache`. Add `--skip-nx-cache` to run a target again, for example `npx nx test web --skip-nx-cache`. Nx Cloud and usage analytics are off in `nx.json`.

## Docker gate

`docker compose run --build --rm gate` installs the locked dependencies in the image, then runs `npm run check` as a non-root user with no network access. `Dockerfile` and `compose.yaml` here are only for this check and do not deploy anything.

## Deployment and `vercel.json`

Vercel builds and serves this app. OCI runs only the API and the worker, as described in [deploy/oci](../deploy/oci/README.md), so nothing in this folder is copied to the OCI images.

`vercel.json` applies when the Vercel project's root directory is `web`. It sets three things:

- `buildCommand`: `npm run build`, which runs the Nx `web:build` target.
- `outputDirectory`: `dist/web/browser`. Keep it the same as `outputPath` in `project.json` plus `/browser`.
- `rewrites`: every path without a matching file serves `index.html`, so `/en` and `/es` load directly.

Set `CORPUSLENS_API_BASE_URL` in the Vercel project for the build. The API must also allow the exact Vercel origin through `Cors__AllowedOrigins__0`.

## Dependency overrides

`package.json` overrides two development tools that Angular 20.3 and Vitest 3 pin to versions with critical advisories:

- `vite` to 7.3.8 or a later 7.3 patch.
- `tinypool` to 2.1.2 or later.

Remove both when the app moves to Angular 22.

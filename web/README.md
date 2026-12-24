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

# CorpusLens web

The CorpusLens web app: a static export of the Next.js App Router. This folder is a standalone [Nx](https://nx.dev) workspace with one project, `web`. Its targets are in `project.json`. The reasons are in [decision 1](../docs/adr/0001-nextjs-static-export.md).

Run every command from this folder, after `npm ci`. Node 22.22 or later is needed.

| Command                | What it does                                                                |
| ---------------------- | --------------------------------------------------------------------------- |
| `npm start`            | Serves the app at `http://localhost:3000/en` and reloads on changes         |
| `npm run build`        | Writes the site to `out/`                                                   |
| `npm test`             | Checks that the API types are current, then runs the unit tests with Vitest |
| `npm run lint`         | Runs ESLint with typed rules, warnings fail                                 |
| `npm run typecheck`    | Type-checks the app and the tests                                           |
| `npm run generate`     | Makes the API types again from `openapi/corpuslens.v1.json`                 |
| `npm run format`       | Formats the folder with Prettier                                            |
| `npm run format:check` | Fails if a file is not formatted                                            |
| `npm run check`        | Runs the format check, lint, type check, tests and build, as CI does        |

`CORPUSLENS_API_BASE_URL` sets the API address at build time. It must be an HTTPS address ending in `/api/v1`, or `/api/v1` itself when the site and the API share a host. Nx includes it in the build cache key.

Nx caches results in `.nx/cache`. Add `--skip-nx-cache` to run a target again. Nx Cloud and usage analytics are off in `nx.json`.

## Layers

| Folder               | Holds                                                             | May use                               |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `src/domain`         | Languages, queries, passages, the search in the address           | Nothing else                          |
| `src/infrastructure` | The API client, its generated types and the check of each answer  | `domain`                              |
| `src/i18n`           | All texts of the interface, in both languages                     | `domain`                              |
| `src/components/ui`  | shadcn/ui components                                              | `lib`                                 |
| `src/features`       | The search page and the page frame                                | `domain`, `i18n`, `components`, `lib` |
| `src/app`            | Routes, theme, fonts, and the place where the API joins the pages | Everything                            |

ESLint refuses an import that goes the other way.

## Addresses

`/en` and `/es` are the two pages, and `/` leads to one of them by the browser's language. The search is in the fragment: `/en#q=John+3:16&mode=words&view=both`. `mode` is `both` (left out), `meaning` or `words`. `view=both` shows both languages. A browser does not send the fragment to the site.

## Components

`components.json` is set up for the shadcn/ui command line tool. The components in `src/components/ui` are the "new-york" ones on Radix, cut down to the parts that the app uses. Each one imports its own `@radix-ui/react-*` package, the form that the shared UI check looks for, and not the bundle `radix-ui`. Colors are CSS variables in `src/app/globals.css`, once for each theme.

## Docker gates

- `docker compose run --build --rm gate` installs the locked dependencies in the image, then runs `npm run check` as a non-root user with no network access.
- `docker compose -f compose.verify.yaml run --build --rm web-e2e`, from the repository root, opens the exported site in Chromium: both languages, both themes, and 360, 390 and 1440 pixels wide. axe has to find nothing. `e2e/server.mjs` applies the redirects and headers of `vercel.json` and answers with the recorded responses in `testing/api/`. Screenshots are written to `test-results/` and not committed.

## Deployment

Vercel serves the site when the project's root directory is `web`. `vercel.json` sets the build command, the redirects from `/` and the security headers. A push deploys nothing by itself. The release itself, the switch that keeps it off and the private preview are in [the deployment guide](../docs/DEPLOYMENT.md). The API must allow the exact origin of the site through `Cors__AllowedOrigins__0`.

# Build and quality gates

Bazel is the one entry point for every check. It drives the tools that were already here: the Nx workspace in `web/` and the MSBuild solution `CorpusLens.sln`. Those stay the real build definitions, so there is no BUILD file per project and nothing is described twice.

## Run every gate

The only requirement is Docker:

```sh
docker compose -f compose.verify.yaml run --build --rm gate
```

The image has Bazel, Node, the .NET SDK and all locked packages. The gates then run as a non-root user with no network. CI runs the same command on every pushed branch, and so does the pre-push hook.

## Targets

| Target | What it checks |
| --- | --- |
| `//:web` | Nx in `web/`: Prettier, ESLint, type check, the generated API types and Vitest |
| `//:dotnet` | `dotnet format`, then a locked restore, a build where warnings fail, and the xUnit suite |
| `//:repo` | Public hygiene, the tests of the hooks and release scripts, ShellCheck, PowerShell syntax and actionlint |
| `//:check` | All of the above |
| `//:release` | `web_bundle.tar`, the Nx production build, and `api_publish.tar`, the published API |

With Bazel or Bazelisk, Node 22 and the .NET 10 SDK on your machine, the same targets run without Docker. Install the packages first with `npm ci` in `web/` and `dotnet restore CorpusLens.sln --locked-mode`.

```sh
bazel test //:web
bazel test //:dotnet_test
```

A missing tool fails only the targets that need it. ShellCheck and actionlint are easiest to get from the Docker gate.

## How it works

- Each target copies the files that it declares into an empty folder and runs there. A file that is not declared is not in the copy, so a gap in `BUILD.bazel` fails at once. The source tree is never changed.
- `tools/bazel/host_tools.bzl` finds Node and .NET, checks their versions, and checks `web/node_modules` against `package-lock.json`. Its result is an input of every target, so a tool update runs the gates again.
- Bazel keeps results. A second run repeats only what a change affects.
- `CORPUSLENS_API_BASE_URL` is compiled into the web bundle and is part of its cache key.
- `.bazelversion` and `MODULE.bazel.lock` pin Bazel and its modules. After a Bazel update, run `bazel build --nobuild --lockfile_mode=update //...` and commit the lock.

## The API contract

`tests/CorpusLens.UnitTests/ApiContractTests.cs` compares the API with the files that the web app is built and tested with: the OpenAPI document in `web/openapi/` and the recorded responses in `web/testing/api/`. The responses come from a small sample corpus that was written for the tests. After a deliberate change of the API, update both and commit them:

```sh
CORPUSLENS_UPDATE_CONTRACT=yes dotnet test tests/CorpusLens.UnitTests --filter ApiContractTests
cd web && npm run generate
```

## Git hooks

Turn them on once per clone:

```sh
git config core.hooksPath .githooks
```

- **pre-commit** takes seconds and reads only what is staged: public hygiene, then Prettier and ESLint for web files and whitespace format for C# files.
- **pre-push** checks every new commit for private material, then runs the Docker gate on the exact commit that is pushed. Uncommitted edits have no effect on it.

## Public hygiene

This repository is public, so `tools/quality/public-hygiene.mjs` refuses keys and tokens, passwords in connection strings and URLs, private addresses and host names, paths from a personal machine, and files such as `.env`, wallets and EPUBs. It names the rule and the line, and never prints the value.

- A deliberate exception goes in `public-hygiene.allow.json` with a reason. It covers one value in one file. An exception that is no longer needed fails the gate.
- To check for terms that must not be written here at all, put them in a file outside the repository, one per line, and set `CORPUSLENS_HYGIENE_DENYLIST` to its path.
- Removing a secret in a later commit does not help once it is pushed. Replace the secret first.

## Browser interaction and accessibility

The existing Bazel targets remain the frontend and backend build/test gates. The CI workflow also runs a separate network-disabled Docker browser gate that exercises the exported site at desktop and phone sizes in both languages and themes:

```sh
docker compose -f compose.verify.yaml run --build --rm web-e2e
```

A small server applies the redirects and headers of `web/vercel.json` and answers with recorded API responses. The tests check the interactions, accessibility and horizontal overflow, and fail on any request that leaves the machine. They do not use a database, API provider, or real corpus.

Screenshots are not committed. They are named `<page>-<language>-<width>x<height>[-dark].png`, the form that the shared UI check reads. To keep them, name the container and copy them out:

```sh
docker compose -f compose.verify.yaml run --build --name corpuslens-web-e2e web-e2e
docker cp corpuslens-web-e2e:/app/test-results/ui web/test-results/ui
docker rm corpuslens-web-e2e
```

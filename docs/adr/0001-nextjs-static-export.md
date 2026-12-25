# 1. The web app is a static export of Next.js

- Status: accepted for review
- Date: 2026-12-25
- Replaces: the Angular decision in [STACK-DECISIONS.md](../STACK-DECISIONS.md) and the "Angular SPA" of [ARCHITECTURE.md](../ARCHITECTURE.md)

## Context

Angular 20 left support in November 2026. The web app had one screen, one language per page load, and no way to read a passage in both languages. The team's standard for apps on Vercel is Next.js with shadcn/ui. The app has to stay within Vercel's free plan and keep its load off the API host.

## Decision

1. **Next.js App Router with `output: 'export'`.** The build writes `en.html`, `es.html` and `404.html`. Vercel serves them as files. There is no function, so there is nothing to run, to secure or to pay for. The release script refuses an output that has a function.
2. **A root layout per language.** `/en` and `/es` are separate documents, so each has the right `lang`, title and texts before any script runs. `/` leads to one of them by the browser's language.
3. **The search is in the fragment**, as in `/en#q=John+3:16&mode=words&view=both`. Back, reload and shared links work, and a browser does not send the fragment, so what somebody looks for is in no server log of the site. The API still receives the query in the body of its request.
4. **Types from the API's own OpenAPI document.** The .NET tests keep `web/openapi/corpuslens.v1.json` and the recorded responses in `web/testing/api/` equal to what the API answers. `openapi-typescript` turns the document into types, and the build fails when they are out of date. Zod checks each answer against them, with limits on sizes and link hosts, before anything is shown.
5. **Four layers** in `web/src`: `domain`, `infrastructure`, `features` and `app`. ESLint enforces who may import whom.
6. **shadcn/ui components on Radix and Tailwind CSS 4**, kept in `web/src/components/ui`. The fonts are files of this repository, so a build needs no network and a visit contacts no font service.

## Consequences

- Both languages of a passage come from the existing chapter endpoint. The page asks for a chapter only when somebody opens a comparison and the passage is near the screen, because the API allows 60 requests a minute.
- There is no reader for whole chapters. The review of the rights to display the text is still open in [STATE.md](../../STATE.md), and a search needs only passages.
- The content policy allows inline scripts, because the export holds its data in them. A stricter policy needs a hash per page and build.
- `globalNotFound` is an experimental option of Next.js 16. It affects only the 404 page.
- Next.js 16 needs TypeScript 5.9 or 6.0 for its ESLint rules, and those need ESLint 9.

## Alternatives

- **Upgrade Angular.** It keeps the code, but not the team's choice for apps on Vercel.
- **Render on the server or at the edge.** The first results would be in the page, but each search would run a function on Vercel in front of the same API, and the search would be in the address.
- **The search in the query string.** Common, but it writes every search into the logs of the host.
- **Hand-written types.** They drift from the API without a test that notices.

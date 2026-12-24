# Quality gate for the web app: format check, lint, typecheck, unit tests and production build.
# It is not a deployment image. Vercel builds and serves the app.
# Dependencies are installed at build time, so the gate itself runs without network access.
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
FROM ${NODE_IMAGE} AS gate

ENV CI=true NX_DAEMON=false NG_CLI_ANALYTICS=false
RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .

CMD ["npm", "run", "check"]

FROM gate AS browser-build
RUN CORPUSLENS_API_BASE_URL=/api/v1 npm run build

FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199 AS e2e
WORKDIR /app
COPY --from=browser-build --chown=pwuser:pwuser /app/dist ./dist
COPY --from=browser-build --chown=pwuser:pwuser /app/e2e ./e2e
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/@playwright ./node_modules/@playwright
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/playwright ./node_modules/playwright
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/playwright-core ./node_modules/playwright-core
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/@axe-core ./node_modules/@axe-core
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/axe-core ./node_modules/axe-core
RUN chown pwuser:pwuser /app
USER pwuser
ENV CI=true
CMD ["node", "node_modules/@playwright/test/cli.js", "test", "-c", "e2e/playwright.config.mjs"]

FROM gate AS verification
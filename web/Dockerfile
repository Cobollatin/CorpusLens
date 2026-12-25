# Quality gate for the web app: format check, lint, typecheck, unit tests and production build.
# The `preview` target serves the export behind a sign-in gateway. Vercel serves the public site.
# Dependencies are installed at build time, so the gate itself runs without network access.
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
FROM ${NODE_IMAGE} AS gate

ENV CI=true NX_DAEMON=false NEXT_TELEMETRY_DISABLED=1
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
COPY --from=browser-build --chown=pwuser:pwuser /app/package.json /app/vercel.json ./
COPY --from=browser-build --chown=pwuser:pwuser /app/out ./out
COPY --from=browser-build --chown=pwuser:pwuser /app/e2e ./e2e
COPY --from=browser-build --chown=pwuser:pwuser /app/testing/api ./testing/api
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/@playwright ./node_modules/@playwright
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/playwright ./node_modules/playwright
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/playwright-core ./node_modules/playwright-core
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/@axe-core ./node_modules/@axe-core
COPY --from=browser-build --chown=pwuser:pwuser /app/node_modules/axe-core ./node_modules/axe-core
RUN chown pwuser:pwuser /app
USER pwuser
ENV CI=true
CMD ["node", "node_modules/@playwright/test/cli.js", "test", "-c", "e2e/playwright.config.ts"]

FROM nginxinc/nginx-unprivileged:1.30-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS preview
COPY preview.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=browser-build /app/out /usr/share/nginx/html

FROM gate AS verification

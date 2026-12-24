# Quality gate for the web app: format check, lint, typecheck, unit tests and production build.
# It is not a deployment image. Vercel builds and serves the app.
# Dependencies are installed at build time, so the gate itself runs without network access.
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
FROM ${NODE_IMAGE}

ENV CI=true NX_DAEMON=false NG_CLI_ANALYTICS=false
RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .

CMD ["npm", "run", "check"]

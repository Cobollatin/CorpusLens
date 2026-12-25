#!/usr/bin/env node
// Builds the web app with the pinned Vercel CLI and releases it.
//
//   node deploy/vercel/deploy-web.mjs check    build and inspect the output. No account is used.
//   node deploy/vercel/deploy-web.mjs deploy   build, upload without a domain, test, then promote
//
// A deployment gets the production domain only after its own address passes the tests, so a failed
// release never replaces the live site. docs/DEPLOYMENT.md lists the variables.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = process.cwd();
const env = process.env;
const CLI = env.VERCEL_CLI ?? join(here, 'node_modules/@vercel/vc-native-linux-x64/bin/vercel');
const attempts = Number(env.RELEASE_CHECK_ATTEMPTS ?? 20);
const delayMs = Number(env.RELEASE_CHECK_DELAY_MS ?? 3000);

function fail(message) {
  throw new Error(message);
}

function required(name, pattern) {
  const value = env[name]?.trim();
  if (!value) fail(`${name} is not set.`);
  if (!pattern.test(value)) fail(`${name} has the wrong format.`);
  return value;
}

/** The token reaches the CLI through the environment, so it never shows in a process list. */
function vercel(...args) {
  console.log(`vercel ${args.join(' ')}`);
  const result = spawnSync(CLI, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...env, CI: 'true', VERCEL_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(result.stdout);
    fail(`vercel ${args[0]} failed.`);
  }
  return result.stdout;
}

const PAGES = ['/en', '/es'];

/** Returns the two pages of the build, after it has the expected shape and API address. */
function checkOutput(apiBaseUrl) {
  const output = join(root, '.vercel/output');
  const assets = join(output, 'static');
  if (existsSync(join(output, 'functions')))
    fail('The build output has a function. The site has to be plain files.');
  const { routes = [] } = JSON.parse(readFileSync(join(output, 'config.json'), 'utf8'));
  if (!routes.some(({ src, headers }) => src === '^/$' && headers?.Location === '/en'))
    fail('The build output does not lead from / to a language.');

  const pages = new Map();
  for (const page of PAGES) {
    const path = join(assets, `${page}.html`);
    if (!existsSync(path)) fail(`The build output has no page for ${page}.`);
    pages.set(page, readFileSync(path, 'utf8'));
  }
  const scripts = readdirSync(assets, { recursive: true }).filter((path) => path.endsWith('.js'));
  if (!scripts.some((path) => readFileSync(join(assets, path), 'utf8').includes(`"${apiBaseUrl}"`)))
    fail('The build output does not use CORPUSLENS_API_BASE_URL.');
  return pages;
}

const open = (url, headers) =>
  fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(10000) });

/** Returns why the site is not the expected release, or an empty string. */
async function difference(origin, pages, headers = {}) {
  try {
    const start = await open(`${origin}/`, headers);
    if (start.status !== 307) return `/ answered ${start.status}`;
    for (const [path, expected] of pages) {
      const page = await open(origin + path, headers);
      if (page.status !== 200) return `${path} answered ${page.status}`;
      // The page names its scripts by their content, so an equal page has the same scripts.
      if ((await page.text()) !== expected) return `${path} is not this build`;
    }
    return '';
  } catch (error) {
    return error.message;
  }
}

async function waitFor(origin, ...expected) {
  let problem;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    problem = await difference(origin, ...expected);
    if (!problem) return;
    if (attempt < attempts) await sleep(delayMs);
  }
  fail(`${origin}: ${problem}.`);
}

async function main(mode) {
  const apiBaseUrl = required('CORPUSLENS_API_BASE_URL', /^https:\/\/[a-z0-9.-]+\/api\/v1$/);

  if (mode === 'check') {
    if (!existsSync(join(root, '.vercel/project.json'))) {
      // Stands in for `vercel pull`, which needs an account.
      mkdirSync(join(root, '.vercel'), { recursive: true });
      const settings = { framework: 'nextjs', rootDirectory: 'web', nodeVersion: '22.x' };
      writeFileSync(
        join(root, '.vercel/project.json'),
        JSON.stringify({ projectId: 'check-only', orgId: 'check-only', settings }),
      );
    }
    vercel('build', '--prod', '--yes');
    checkOutput(apiBaseUrl);
    console.log('The web build is ready to deploy. Nothing was uploaded.');
    return;
  }
  if (mode !== 'deploy') fail('Use check or deploy.');

  required('VERCEL_TOKEN', /^\S+$/);
  required('VERCEL_ORG_ID', /^\w+$/);
  required('VERCEL_PROJECT_ID', /^\w+$/);
  const webOrigin = required(
    'WEB_ORIGIN',
    env.RELEASE_ALLOW_HTTP ? /^http/ : /^https:\/\/[a-z0-9.-]+$/,
  );
  const bypass = env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();

  vercel('pull', '--yes', '--environment=production');
  vercel('build', '--prod', '--yes');
  const pages = checkOutput(apiBaseUrl);

  const uploaded = vercel('deploy', '--prebuilt', '--prod', '--skip-domain', '--yes');
  const staged = uploaded.match(
    env.RELEASE_ALLOW_HTTP ? /http:\/\/[\w.:]+/ : /https:\/\/[a-z0-9-]+\.vercel\.app/,
  )?.[0];
  if (!staged) fail('vercel deploy did not return an address.');

  await waitFor(staged, pages, bypass ? { 'x-vercel-protection-bypass': bypass } : {});
  console.log(`${staged} passed. Promoting it.`);
  vercel('promote', staged, '--yes');
  await waitFor(webOrigin, pages);
  console.log(`${webOrigin} serves this release.`);
}

try {
  await main(process.argv[2]);
} catch (error) {
  console.error(`Web release stopped: ${error.message}`);
  process.exitCode = 1;
}

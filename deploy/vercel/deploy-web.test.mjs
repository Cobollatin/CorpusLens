import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./deploy-web.mjs', import.meta.url));
const API = 'https://api.example.com/api/v1';
const work = mkdtempSync(join(tmpdir(), 'deploy-web-'));
const log = join(work, 'calls.log');
const cli = join(work, 'vercel');

// Records its arguments and writes the build output that `vercel build` would.
writeFileSync(
  cli,
  `#!/usr/bin/env node
const { appendFileSync, mkdirSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n');
if (args[0] === process.env.FAKE_FAIL) process.exit(1);
if (args[0] === 'build') {
  mkdirSync('.vercel/output/static', { recursive: true });
  writeFileSync('.vercel/output/config.json', JSON.stringify({ routes: [{ dest: '/index.html' }] }));
  writeFileSync('.vercel/output/static/index.html', 'new build');
  writeFileSync('.vercel/output/static/config.js', JSON.stringify(process.env.FAKE_API ?? process.env.CORPUSLENS_API_BASE_URL));
}
if (args[0] === 'deploy') console.log(JSON.stringify({ deployment: { url: process.env.FAKE_STAGED } }));
`,
);
chmodSync(cli, 0o755);

const site = { index: 'new build', headers: {} };
const server = createServer((request, response) => {
  site.headers = request.headers;
  response.end(request.url === '/config.js' ? JSON.stringify(API) : site.index);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
after(() => {
  server.close();
  rmSync(work, { recursive: true, force: true });
});
beforeEach(() => {
  rmSync(log, { force: true });
  rmSync(join(work, '.vercel'), { recursive: true, force: true });
  site.index = 'new build';
});

const calls = () =>
  existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => line.split(' ')[0])
    : [];
const secrets = {
  VERCEL_TOKEN: 'made-up-token',
  VERCEL_ORG_ID: 'team_x',
  VERCEL_PROJECT_ID: 'prj_x',
};
const run = (mode, extra = {}) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, mode], {
      cwd: work,
      env: {
        PATH: process.env.PATH,
        VERCEL_CLI: cli,
        CORPUSLENS_API_BASE_URL: API,
        WEB_ORIGIN: origin,
        FAKE_STAGED: origin,
        RELEASE_ALLOW_HTTP: '1',
        RELEASE_CHECK_ATTEMPTS: '2',
        RELEASE_CHECK_DELAY_MS: '1',
        ...extra,
      },
    });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('close', (status) => resolve({ status, output }));
  });

test('check builds without an account and uploads nothing', async () => {
  const { status, output } = await run('check');
  assert.equal(status, 0, output);
  assert.deepEqual(calls(), ['build']);
});

test('deploy tests the new deployment before it promotes it', async () => {
  const { status, output } = await run('deploy', {
    ...secrets,
    VERCEL_AUTOMATION_BYPASS_SECRET: 'bypass',
  });
  assert.equal(status, 0, output);
  assert.deepEqual(calls(), ['pull', 'build', 'deploy', 'promote']);
  assert.match(readFileSync(log, 'utf8'), /deploy --prebuilt --prod --skip-domain/);
  assert.ok(!(output + readFileSync(log, 'utf8')).includes(secrets.VERCEL_TOKEN));
  assert.equal(
    site.headers['x-vercel-protection-bypass'],
    undefined,
    'the live site never gets the bypass',
  );
});

test('a deployment that fails its tests is never promoted', async () => {
  site.index = 'old build';
  const { status, output } = await run('deploy', secrets);
  assert.equal(status, 1);
  assert.match(output, /is not this build/);
  assert.deepEqual(calls(), ['pull', 'build', 'deploy']);
});

test('a build with another API address is never uploaded', async () => {
  const { status } = await run('deploy', {
    ...secrets,
    FAKE_API: 'https://other.example.com/api/v1',
  });
  assert.equal(status, 1);
  assert.deepEqual(calls(), ['pull', 'build']);
});

test('a failed upload stops the release', async () => {
  assert.equal((await run('deploy', { ...secrets, FAKE_FAIL: 'deploy' })).status, 1);
  assert.deepEqual(calls(), ['pull', 'build', 'deploy']);
});

for (const [name, value] of [
  ['VERCEL_TOKEN', ''],
  ['VERCEL_ORG_ID', ''],
  ['VERCEL_PROJECT_ID', 'a b'],
  ['CORPUSLENS_API_BASE_URL', 'http://api.example.com/api/v1'],
]) {
  test(`stops before any call when ${name} is ${value ? 'wrong' : 'missing'}`, async () => {
    const { status, output } = await run('deploy', { ...secrets, [name]: value });
    assert.equal(status, 1);
    assert.match(output, new RegExp(name));
    assert.deepEqual(calls(), []);
  });
}

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyAllowlist, scan } from './public-hygiene.mjs';

const SCRIPT = fileURLToPath(new URL('./public-hygiene.mjs', import.meta.url));
const rules = (text, path = 'src/file.txt', denylist) =>
  scan(path, Buffer.from(text), denylist).map(({ rule }) => rule);

// The samples are joined at run time so that this file passes its own check.
const join_ = (...parts) => parts.join('');

const BLOCKED = {
  'private-key': join_('-----BEGIN OPENSSH ', 'PRIVATE KEY-----'),
  token: join_('sk', '-proj-', 'a1B2'.repeat(8)),
  'cloud-id': join_('ocid1', '.tenancy.oc1..', 'a'.repeat(40)),
  'connection-password': join_('User Id=app;Pass', 'word=Hunter2hunter2;Data Source=x'),
  'url-password': join_('https://', 'user:', 'pass@example.com'),
  'private-address': join_('http://192', '.168.1.20:8080'),
  'private-host': join_('build01', '.corp'),
  'local-path': join_('D', ':\\Work\\notes'),
  'conflict-marker': join_('<<<<', '<<< HEAD'),
};
for (const [rule, text] of Object.entries(BLOCKED)) {
  test(`blocks ${rule}`, () => assert.deepEqual(rules(`first line\n${text}\n`), [rule]));
}

for (const text of [
  '172.16.0.0/12 and 198.51.100.7',
  'version 10.0.1 and 1.10.0.0.5',
  'Password=${ORACLE_PASSWORD};',
  'Password=<your password>;',
  'https://example.com:8443/a@b',
  '/home/node/app and https://example.com/home/user',
  'host.docker.internal',
  'const url = `a:${value}`;',
]) {
  test(`allows ${text}`, () => assert.deepEqual(rules(text), []));
}

for (const path of [
  '.env',
  'web/.env.local',
  'data/Wallet_X.zip',
  'a/cwallet.sso',
  'x/id_ed25519',
  'notes/audit/a.md',
]) {
  test(`blocks the file ${path}`, () => assert.ok(rules('', path).length > 0));
}
for (const path of [
  'deploy/oci/.env.example',
  'data/manifests/nwt-audit-manifest.json',
  'src/Audit.cs',
]) {
  test(`allows the file ${path}`, () => assert.deepEqual(rules('', path), []));
}

test('reports the line and finds denylist terms in any case', () => {
  const [problem] = scan('a.md', Buffer.from('one\ntwo\nThe Secret-Box host\n'), ['secret-box']);
  assert.equal(problem.rule, 'denylist');
  assert.equal(problem.line, 3);
});

test('an exception covers one value in one file, and an unneeded one is reported', () => {
  const problems = [
    { rule: 'local-path', path: 'a', match: 'x' },
    { rule: 'local-path', path: 'a', match: 'y' },
  ];
  const allow = [
    { rule: 'local-path', path: 'a', match: 'x' },
    { rule: 'token', path: 'a' },
  ];
  assert.deepEqual(applyAllowlist(problems, allow), {
    remaining: [problems[1]],
    unused: [allow[1]],
  });
});

const repo = mkdtempSync(join(tmpdir(), 'hygiene-'));
after(() => rmSync(repo, { recursive: true, force: true }));
const git = (...args) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd: repo,
  });
const check = (...args) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo, encoding: 'utf8' });

test('checks the index and every pushed commit, and never prints the value', () => {
  git('init', '--quiet', '--initial-branch=main');
  git('commit', '--quiet', '--allow-empty', '-m', 'start');
  writeFileSync(join(repo, 'notes.txt'), BLOCKED.token);
  git('add', '.');

  const staged = check('--staged');
  assert.equal(staged.status, 1);
  assert.match(staged.stderr, /notes\.txt:1: token/);
  assert.ok(!staged.stderr.includes(BLOCKED.token));

  // A later commit removes the value, but the push would still publish it.
  git('commit', '--quiet', '-m', 'add');
  git('rm', '--quiet', 'notes.txt');
  git('commit', '--quiet', '-m', 'remove');
  assert.equal(check('--staged').status, 0);
  assert.equal(check('--range', 'HEAD', '--not', 'HEAD~2').status, 1);
  assert.equal(check('--range', 'HEAD', '--not', 'HEAD~1').status, 0);
});

test('checks commit messages', () => {
  git(
    'commit',
    '--quiet',
    '--allow-empty',
    '-m',
    `note\n\n${join_('Co-', 'authored-by: A <a@example.com>')}`,
  );
  assert.match(check('--range', 'HEAD', '--not', 'HEAD~1').stderr, /commit-trailer/);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));
const SHA = 'a'.repeat(40);
const IMAGE = `corpuslens-api:${SHA}`;
const work = mkdtempSync(join(tmpdir(), 'release-'));
const bin = join(work, 'bin');
const log = join(work, 'calls.log');
mkdirSync(bin);
writeFileSync(join(work, '.env'), '');

// Each fake writes its call to one log. BAD_IMAGE names an image that starts but is not healthy.
const fakes = {
  docker: `
case "$*" in
  *" ps --quiet api") [ -n "$NO_CONTAINER" ] || echo container1 ;;
  "inspect --format"*) echo sha256:old ;;
  "image inspect --format"*) echo sha256:new ;;
  "image inspect "*) [ -z "$NO_PREVIOUS" ] || [ "$3" != corpuslens-api:previous ] ;;
  "image ls "*) printf '${SHA}\\nprevious\\nolder\\n' ;;
  *" exec -T caddy "*) [ "$(cat "$FAKE_STATE")" != "$BAD_IMAGE" ] ;;
  *" up "*) echo "$API_IMAGE" >"$FAKE_STATE"; echo "up $API_IMAGE" >>"$FAKE_LOG" ;;
  *) echo "docker $*" >>"$FAKE_LOG" ;;
esac`,
  ssh: `for last; do :; done
printf 'ssh %s\\n' "$last" >>"$FAKE_LOG"
printf '%s\\n' "$*" >>"$FAKE_LOG.options"
case "$last" in *"$FAIL_REMOTE"*) [ -z "$FAIL_REMOTE" ] || exit 1 ;; esac
case "$last" in mkdir*|gunzip*) cat >/dev/null ;; esac`,
  curl: `echo "curl" >>"$FAKE_LOG"; exit "\${FAKE_CURL:-0}"`,
};
for (const [name, body] of Object.entries(fakes)) {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}
after(() => rmSync(work, { recursive: true, force: true }));
beforeEach(() => {
  for (const file of [log, `${log}.options`]) rmSync(file, { force: true });
  writeFileSync(join(work, 'state'), '');
});

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n') : []);
const run = (name, args, env = {}) => {
  const result = spawnSync('bash', [script(name), ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      TMPDIR: work,
      CORPUSLENS_ROOT: work,
      FAKE_LOG: log,
      FAKE_STATE: join(work, 'state'),
      RELEASE_CHECK_ATTEMPTS: '2',
      RELEASE_CHECK_DELAY: '0',
      ...env,
    },
  });
  return { status: result.status, output: result.stdout + result.stderr, calls: read(log) };
};

test('start keeps the running image, starts the new one and removes older ones', () => {
  const { status, output, calls } = run('release-api.sh', ['start', IMAGE]);
  assert.equal(status, 0, output);
  assert.deepEqual(calls, [
    'docker tag sha256:old corpuslens-api:previous',
    `up ${IMAGE}`,
    'docker image rm corpuslens-api:older',
  ]);
});

test('start goes back when the new image is not healthy', () => {
  const { status, calls } = run('release-api.sh', ['start', IMAGE], { BAD_IMAGE: IMAGE });
  assert.equal(status, 1);
  assert.deepEqual(calls.slice(1), [`up ${IMAGE}`, 'up corpuslens-api:previous']);
});

test('the first release has nothing to go back to and says so', () => {
  const env = { BAD_IMAGE: IMAGE, NO_CONTAINER: '1', NO_PREVIOUS: '1' };
  const { status, output, calls } = run('release-api.sh', ['start', IMAGE], env);
  assert.equal(status, 1);
  assert.match(output, /no earlier image/);
  assert.deepEqual(calls, [`up ${IMAGE}`]);
});

const secrets = {
  RELEASE_SHA: SHA,
  OCI_HOST: 'a1.example.com',
  OCI_SSH_USER: 'deploy',
  OCI_SSH_PRIVATE_KEY: ['-----BEGIN', 'PRIVATE KEY-----', 'made-up-key'].join(' '),
  OCI_SSH_KNOWN_HOSTS: 'a1.example.com ssh-ed25519 AAAA',
  API_ORIGIN: 'https://api.example.com',
};
const remote = (calls) =>
  calls.filter((call) => call.startsWith('ssh')).map((call) => call.split(' ').slice(1).join(' '));

test('check builds for arm64 and contacts no host', () => {
  const { status, calls } = run('publish-api.sh', ['check'], { RELEASE_SHA: SHA });
  assert.equal(status, 0);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /buildx build --platform linux\/arm64/);
});

test('deploy sends the image, starts it and checks the public address', () => {
  const { status, output, calls } = run('publish-api.sh', ['deploy'], secrets);
  assert.equal(status, 0, output);
  const commands = remote(calls);
  assert.equal(commands.length, 3);
  assert.match(commands[2], new RegExp(`release-api.sh start ${IMAGE}$`));
  assert.equal(calls.at(-1), 'curl');
  for (const options of read(`${log}.options`)) assert.match(options, /StrictHostKeyChecking=yes/);
  assert.ok(!output.includes('made-up-key'));
});

test('deploy goes back when the public address fails', () => {
  const { status, calls } = run('publish-api.sh', ['deploy'], { ...secrets, FAKE_CURL: '22' });
  assert.equal(status, 1);
  assert.match(remote(calls).at(-1), /release-api.sh rollback$/);
});

test('deploy stops when the host refuses the new image', () => {
  const { status, calls } = run('publish-api.sh', ['deploy'], { ...secrets, FAIL_REMOTE: 'start' });
  assert.notEqual(status, 0);
  assert.ok(!calls.includes('curl'));
});

for (const [name, value] of [
  ['OCI_HOST', ''],
  ['OCI_HOST', '-oProxyCommand=x'],
  ['OCI_SSH_KNOWN_HOSTS', ''],
  ['OCI_SSH_PRIVATE_KEY', ''],
  ['API_ORIGIN', 'http://api.example.com'],
  ['RELEASE_SHA', 'main; reboot'],
]) {
  test(`stops before any call when ${name} is "${value}"`, () => {
    const { status, output, calls } = run('publish-api.sh', ['deploy'], {
      ...secrets,
      [name]: value,
    });
    assert.equal(status, 1);
    assert.match(output, new RegExp(name));
    assert.deepEqual(calls, []);
  });
}

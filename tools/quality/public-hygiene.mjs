#!/usr/bin/env node
// Stops private material from reaching this public repository.
//
//   --tracked          every file that Git tracks, as it is on disk
//   --staged           the files in the index, before a commit
//   --range <args...>  every file version and message in the commits, before a push
//   --files <list>     the files named in a list, one path per line (used by Bazel, without Git)
//
// Deliberate exceptions, each with a reason, are in public-hygiene.allow.json. To check for terms
// that must not be written here at all, such as internal host names, put them in a file outside the
// repository, one per line, and set CORPUSLENS_HYGIENE_DENYLIST to its path.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_BYTES = 1024 * 1024;
const ALLOW_PATH = join(dirname(fileURLToPath(import.meta.url)), 'public-hygiene.allow.json');

const octet = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const CONTENT_RULES = [
  ['private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g],
  [
    'token',
    /\b(?:AKIA[0-9A-Z]{16}|gh[oprsu]_[A-Za-z0-9]{36,}|github_pat_\w{40,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{35}|npm_[A-Za-z0-9]{36}|vc[a-z]_[A-Za-z0-9]{24,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,})/g,
  ],
  ['cloud-id', /\bocid1\.[a-z0-9]+\.[a-z0-9]+\.[a-z0-9-]*\.[a-z0-9]{8,}/g],
  [
    'connection-password',
    /\b(?:password|pwd)\s*=\s*(?![\s"'`]*(?:[<${;*)]|$))[^\s;"'`]{4,}\s*;/gim,
  ],
  ['url-password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"'`{}$<>]+:[^\s/@"'`{}$<>]+@/gi],
  [
    'private-address',
    new RegExp(
      `(?<![\\d.])(?:10\\.${octet}|192\\.168|172\\.(?:1[6-9]|2\\d|3[01])|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.${octet}\\.${octet}(?![\\d.])`,
      'g',
    ),
  ],
  [
    'private-host',
    /(?<![\w.-])(?!host\.docker\.internal\b)(?:[a-z0-9][a-z0-9-]*\.)+(?:internal|lan|corp|localdomain|home\.arpa|ts\.net)\b(?![\w(])/g,
  ],
  ['local-path', /(?<![A-Za-z0-9])[A-Za-z]:(?:\\{1,2}|\/(?!\/))[\w.$-]+(?:[\\/]|\b)/g],
  ['local-path', /(?<![\w.}/-])\/(?:home|Users)\/(?!node\b|app\b|runner\b)[a-z][\w.-]*/gi],
  ['conflict-marker', /^(?:<{7}|>{7}) /gm],
];
const PATH_RULES = [
  ['private-file', /(?:^|\/)\.env(?!\.example$)[^/]*$/i],
  [
    'private-file',
    /\.(?:pem|key|pfx|p12|sso|jks|keystore|kdbx|epub|jsonl|bak|dump|sqlite3?|log)$/i,
  ],
  [
    'private-file',
    /(?:^|\/)(?:id_(?:rsa|dsa|ecdsa|ed25519)|known_hosts|tnsnames\.ora|sqlnet\.ora|\.npmrc)$/i,
  ],
  [
    'private-file',
    /(?:^|\/)(?:wallet_[^/]*|[^/]*wallet[^/]*\.zip|[^/]*\.snapshot\.json|[^/]*secrets?\.json)$/i,
  ],
  ['internal-file', /(?:^|\/)(?:\.ralph|\.vercel|_?internal|_?private|_standards|audit|audits)\//i],
  [
    'internal-file',
    /(?:^|\/)(?:policy\.json|check_deps\.py|[^/]*(?:tech-debt|audit-report|internal-audit)[^/]*)$/i,
  ],
];

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Returns the problems in one file. The matched text is never part of a problem. */
export function scan(path, content, denylist = []) {
  const problems = [];
  for (const [rule, pattern] of PATH_RULES) {
    if (pattern.test(path)) problems.push({ rule, path, line: 0, match: path });
  }
  if (content.length > MAX_BYTES) problems.push({ rule: 'large-file', path, line: 0, match: path });

  const text = content.toString('utf8');
  for (const term of denylist) {
    if (path.toLowerCase().includes(term)) {
      problems.push({ rule: 'denylist', path, line: 0, match: term });
    }
  }
  if (content.subarray(0, 8000).includes(0)) return problems;

  for (const [rule, pattern] of CONTENT_RULES) {
    for (const found of text.matchAll(pattern)) {
      const after = text.slice(found.index + found[0].length);
      // A network such as x.x.0.0/16 names a range, not a machine.
      if (rule === 'private-address' && found[0].endsWith('.0') && /^\/\d/.test(after)) continue;
      problems.push({ rule, path, line: lineOf(text, found.index), match: found[0] });
    }
  }
  const lower = text.toLowerCase();
  for (const term of denylist) {
    const index = lower.indexOf(term);
    if (index >= 0)
      problems.push({ rule: 'denylist', path, line: lineOf(text, index), match: term });
  }
  return problems;
}

/** Splits problems into real ones and the exceptions that were not needed. */
export function applyAllowlist(problems, allow) {
  const used = new Set();
  const remaining = problems.filter((problem) => {
    const entry = allow.find(
      (candidate) =>
        candidate.rule === problem.rule &&
        candidate.path === problem.path &&
        (candidate.match === undefined || candidate.match === problem.match),
    );
    if (entry) used.add(entry);
    return !entry;
  });
  return { remaining, unused: allow.filter((entry) => !used.has(entry)) };
}

const git = (args, input) =>
  execFileSync('git', args, {
    input,
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
const names = (output) => output.toString('utf8').split('\0').filter(Boolean);

function readBlobs(entries) {
  if (entries.length === 0) return [];
  const output = git(['cat-file', '--batch'], entries.map(({ id }) => `${id}\n`).join(''));
  const files = [];
  let offset = 0;
  for (const { path } of entries) {
    const end = output.indexOf(10, offset);
    const [, type, size] = output.toString('utf8', offset, end).split(' ');
    const start = end + 1;
    offset = start + Number(size) + 1;
    if (type === 'blob') files.push([path, output.subarray(start, start + Number(size))]);
  }
  return files;
}

function collect(mode, args) {
  switch (mode) {
    case '--files':
      return readFileSync(args[0], 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((path) => [path, readFileSync(path)]);
    case '--tracked':
      return names(git(['ls-files', '-z']))
        .filter((path) => existsSync(path))
        .map((path) => [path, readFileSync(path)]);
    case '--staged': {
      const changed = names(git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']));
      return readBlobs(changed.map((path) => ({ id: `:${path}`, path })));
    }
    case '--range': {
      const objects = git(['rev-list', '--objects', ...args])
        .toString('utf8')
        .split('\n');
      return readBlobs(
        objects
          .filter((line) => line.includes(' '))
          .map((line) => ({
            id: line.slice(0, line.indexOf(' ')),
            path: line.slice(line.indexOf(' ') + 1),
          })),
      );
    }
    default:
      throw new Error('Use --tracked, --staged, --range <rev-list arguments> or --files <list>.');
  }
}

function messageProblems(args, denylist) {
  const log = git(['log', '--format=%H%x00%B%x00', ...args])
    .toString('utf8')
    .split('\0');
  const problems = [];
  for (let index = 0; index + 1 < log.length; index += 2) {
    const path = `commit ${log[index].trim().slice(0, 12)}`;
    problems.push(...scan(path, Buffer.from(log[index + 1]), denylist));
    if (/^co-authored-by:/im.test(log[index + 1])) {
      problems.push({ rule: 'commit-trailer', path, line: 0, match: path });
    }
  }
  return problems;
}

function main([mode, ...args]) {
  const denylistPath = process.env.CORPUSLENS_HYGIENE_DENYLIST;
  const denylist = denylistPath
    ? readFileSync(denylistPath, 'utf8')
        .split(/\r?\n/)
        .map((term) => term.trim().toLowerCase())
        .filter((term) => term && !term.startsWith('#'))
    : [];
  const files = collect(mode, args);
  const problems = files.flatMap(([path, content]) => scan(path, content, denylist));
  if (mode === '--range') problems.push(...messageProblems(args, denylist));

  const allow = JSON.parse(readFileSync(ALLOW_PATH, 'utf8'));
  const { remaining, unused } = applyAllowlist(problems, allow);
  for (const { rule, path, line } of remaining)
    console.error(`${path}${line ? `:${line}` : ''}: ${rule}`);
  const stale = mode === '--tracked' || mode === '--files' ? unused : [];
  for (const { rule, path } of stale)
    console.error(`${path}: the ${rule} exception is not needed any more`);

  if (remaining.length + stale.length > 0) {
    console.error(
      '\nPublic hygiene check failed. Remove the private value, or add an exception with a reason to' +
        ' tools/quality/public-hygiene.allow.json. If a secret was ever pushed, replace it first.',
    );
    return 1;
  }
  console.log(`Public hygiene check passed: ${files.length} files.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}

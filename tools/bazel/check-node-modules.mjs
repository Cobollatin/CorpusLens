// Fails when an installed node_modules folder does not hold the versions in package-lock.json.
// Usage: node check-node-modules.mjs <package-lock.json> <node_modules/.package-lock.json>
import { readFileSync } from 'node:fs';

const [lockPath, installedPath] = process.argv.slice(2);
const read = (path) => JSON.parse(readFileSync(path, 'utf8')).packages ?? {};
const locked = read(lockPath);
const installed = read(installedPath);
const problems = [];

for (const [name, entry] of Object.entries(locked)) {
  // The root project is not a package. npm leaves out optional packages for other platforms.
  if (name === '' || (entry.optional && !installed[name])) continue;
  if (!installed[name]) problems.push(`${name} is not installed`);
  else if (installed[name].version !== entry.version)
    problems.push(`${name} is ${installed[name].version}, the lock has ${entry.version}`);
}
for (const name of Object.keys(installed)) {
  if (!locked[name]) problems.push(`${name} is not in the lock`);
}

if (problems.length > 0) {
  console.error(problems.slice(0, 5).join('; '));
  process.exit(1);
}

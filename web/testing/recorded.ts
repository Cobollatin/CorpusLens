import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A response of the real API to the sample corpus. ApiContractTests.cs keeps these files current. */
export function recorded(name: string): unknown {
  return JSON.parse(readFileSync(join(process.cwd(), 'testing/api', `${name}.json`), 'utf8'));
}

export function json(body: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  return new Response(JSON.stringify(body), { ...init, headers });
}

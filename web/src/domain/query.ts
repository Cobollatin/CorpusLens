export const maxQueryLength = 500;

/** The API's own limits, applied before a request is sent. Its length limit counts UTF-16 units. */
export function isValidQuery(query: string): boolean {
  return query.length <= maxQueryLength && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(withoutSpaces(query));
}

/** Tab, carriage return and newline are spaces to the API, not control characters. */
function withoutSpaces(query: string): string {
  return query.replace(/[\t\r\n]/g, '');
}

/** Two spellings that the API treats as one query share one address and one cached result. */
export function normalizeQuery(query: string): string {
  return query.normalize('NFC').trim().replace(/\s+/g, ' ');
}

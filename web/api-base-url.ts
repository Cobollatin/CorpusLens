const production = 'https://api.corpuslens.cobollatin.com/api/v1';

/** Accepts an HTTPS address that ends in /api/v1, or that path alone when both share a host. */
export function apiBaseUrl(value: string | undefined): string {
  const address = (value?.trim() ? value.trim() : production).replace(/\/$/, '');
  if (!/^(?:https:\/\/[a-z0-9.-]+(?::\d+)?)?\/api\/v1$/.test(address))
    throw new Error('CORPUSLENS_API_BASE_URL must be an HTTPS address that ends in /api/v1.');
  return address;
}

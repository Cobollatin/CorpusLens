import { describe, expect, it } from 'vitest';

import { apiBaseUrl } from './api-base-url';

describe('apiBaseUrl', () => {
  it.each([undefined, '', '  '])('uses the production API when it is %j', (value) => {
    expect(apiBaseUrl(value)).toBe('https://api.corpuslens.cobollatin.com/api/v1');
  });

  it.each([
    ['https://api.example.com/api/v1', 'https://api.example.com/api/v1'],
    ['https://api.example.com/api/v1/', 'https://api.example.com/api/v1'],
    ['https://api.example.com:8443/api/v1', 'https://api.example.com:8443/api/v1'],
    ['/api/v1', '/api/v1'],
  ])('accepts %s', (value, expected) => {
    expect(apiBaseUrl(value)).toBe(expected);
  });

  it.each([
    'http://api.example.com/api/v1',
    'https://api.example.com',
    'https://user@api.example.com/api/v1',
    'https://api.example.com/api/v1?x=1',
    'javascript:alert(1)',
  ])('refuses %s', (value) => {
    expect(() => apiBaseUrl(value)).toThrow(/CORPUSLENS_API_BASE_URL/);
  });
});

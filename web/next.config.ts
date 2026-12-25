import type { NextConfig } from 'next';

import { apiBaseUrl } from './api-base-url.ts';

export default {
  // Plain files: Vercel serves them from its edge and there is no function to run or pay for.
  output: 'export',
  // The address is compiled in, so a build talks to exactly one API.
  env: {
    CORPUSLENS_API_BASE_URL: apiBaseUrl(process.env.CORPUSLENS_API_BASE_URL),
  },
  // The same sources give the same files. Each file that can change has a hash in its name.
  generateBuildId: () => 'corpuslens',
  reactStrictMode: true,
  poweredByHeader: false,
  // Both languages have their own root layout, so the 404 page has none to use.
  experimental: { globalNotFound: true },
} satisfies NextConfig;

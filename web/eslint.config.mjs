// @ts-check
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * Who may import whom, from the inside out. The domain knows nothing of React, the API or Next.js,
 * and only the app joins the features to the real API.
 * @param {string} layer
 * @param {string[]} forbidden
 */
const layer = (layer, forbidden) => ({
  files: [`src/${layer}/**/*.{ts,tsx}`],
  ignores: ['**/*.test.{ts,tsx}'],
  rules: {
    'no-restricted-imports': /** @type {const} */ ([
      'error',
      {
        patterns: [
          { group: forbidden, message: `src/${layer} may not depend on this. See web/README.md.` },
        ],
      },
    ]),
  },
});

export default defineConfig(
  globalIgnores([
    '.next/',
    '.nx/',
    '.vercel/',
    'coverage/',
    'next-env.d.ts',
    'out/',
    'src/infrastructure/api/schema.ts',
    'test-results/',
  ]),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  nextVitals,
  nextTypescript,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'inline-type-imports', prefer: 'type-imports' },
      ],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    // Kept as shadcn/ui writes them, so that its updates apply cleanly.
    files: ['src/components/ui/**'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    // Both pages have their own root layout, and the fragment has to go along, so these are links
    // between documents.
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },
  { files: ['e2e/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } },
  layer('domain', ['@/*', 'react', 'react-dom', 'next', 'next/*', 'zod', 'openapi-fetch']),
  layer('infrastructure', [
    '@/app/*',
    '@/components/*',
    '@/features/*',
    '@/i18n/*',
    'react',
    'next/*',
  ]),
  layer('i18n', ['@/app/*', '@/components/*', '@/features/*', '@/infrastructure/*']),
  layer('components', ['@/app/*', '@/domain/*', '@/features/*', '@/i18n/*', '@/infrastructure/*']),
  layer('features', ['@/app/*', '@/infrastructure/*']),
  prettier,
);

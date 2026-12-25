import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

// The exported site in a real browser, in each language, theme and size. server.mjs answers with
// recorded responses, so these tests need no API and no network.

export interface PageOptions {
  language: 'en' | 'es';
}

const texts = {
  en: {
    field: 'Search the Bible',
    preview: /^Preview \d/,
    citation: 'John 3:16',
    words: 'love that never ends',
    wordsMode: 'Words',
    fallback: 'anxious about tomorrow',
    fallbackNotice: 'Results by words only',
    passages: '5 passages',
    compareAll: 'Show Spanish side by side',
    otherText: /^Dios sintió tanto amor/,
    empty: 'No passage found',
    wait: 'You can try again in 7 seconds.',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
  },
  es: {
    field: 'Buscar en la Biblia',
    preview: /^Vista previa \d/,
    citation: 'Juan 3:16',
    words: 'amor de Dios por el mundo',
    wordsMode: 'Palabras',
    fallback: 'angustia por el mañana',
    fallbackNotice: 'Resultados solo por palabras',
    passages: '5 pasajes',
    compareAll: 'Mostrar también en inglés',
    otherText: /^God felt such love/,
    empty: 'No se encontró ningún pasaje',
    wait: 'Puedes intentarlo de nuevo en 7 segundos.',
    theme: 'Tema',
    light: 'Claro',
    dark: 'Oscuro',
  },
};

const test = base.extend<PageOptions & { t: (typeof texts)['en']; problems: string[] }>({
  language: ['en', { option: true }],
  t: async ({ language }, use) => use(texts[language]),
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        // The browser reports each expected 404 and 429 of the API by itself.
        if (message.type() === 'error' && !message.location().url.includes('/api/v1/'))
          problems.push(message.text());
      });
      page.on('request', (request) => {
        if (!request.url().startsWith('http://127.0.0.1:8891/')) problems.push(request.url());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** Nothing sticks out sideways, and the accessibility checker finds nothing at all. */
async function looksRight(page: Page, name: string) {
  // Cards fade in, and half-faded text has too little contrast for a moment.
  await page.waitForFunction(() =>
    document.getAnimations().every(({ playState }) => playState !== 'running'),
  );
  const overflow = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  // The shared UI check reads these names: page, size and "-dark".
  const size = page.viewportSize();
  if (!size) throw new Error('the page has no size');
  const language = (await page.locator('html').getAttribute('lang')) ?? '';
  const dark = test.info().project.use.colorScheme === 'dark' ? '-dark' : '';
  await page.screenshot({
    path: `test-results/ui/${name}-${language}-${size.width}x${size.height}${dark}.png`,
    animations: 'disabled',
  });
}

test('the start page', async ({ page, language, colorScheme, t }) => {
  await page.goto(`/${language}`);
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
  await expect(page.getByRole('searchbox', { name: t.field })).toBeEmpty();
  await expect(page.getByText(t.preview)).toBeVisible();
  await looksRight(page, 'start');
});

test('a search by words, from the keyboard', async ({ page, language, t }) => {
  await page.goto(`/${language}`);
  await page.getByRole('radio', { name: t.wordsMode }).click();
  await page.keyboard.press('/');
  await page.keyboard.type(t.words);
  const sent = page.waitForRequest('**/api/v1/search');
  await page.keyboard.press('Enter');
  expect((await sent).postDataJSON()).toEqual({
    query: t.words,
    language: language === 'en' ? 'E' : 'S',
    edition: null,
    limit: 10,
    mode: 'Lexical',
  });
  await expect(page.getByRole('article')).toHaveCount(5);
  await expect(page.getByText(t.passages)).toBeVisible();
  await looksRight(page, 'results');

  await page.goBack();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: t.field })).toBeEmpty();
});

test('a shared link to a verse in both languages', async ({ page, language, t }) => {
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  await page.goto(`/${language}#q=${encodeURIComponent(t.citation)}&view=both`);
  await expect(page.getByRole('article', { name: t.citation })).toBeVisible();
  await expect(page.getByText(t.otherText)).toBeVisible();
  await expect(page.getByRole('switch', { name: t.compareAll })).toBeChecked();
  // What somebody looks for is never part of an address that a server sees.
  expect(addresses.filter((address) => /John|Juan/.test(new URL(address).search))).toEqual([]);
  await looksRight(page, 'both-languages');
});

test('results by words only, no result and too many searches', async ({ page, language, t }) => {
  await page.goto(`/${language}#q=${encodeURIComponent(t.fallback)}`);
  await expect(page.getByText(t.fallbackNotice)).toBeVisible();
  await looksRight(page, 'words-only');

  const field = page.getByRole('searchbox', { name: t.field });
  await field.fill('zygote');
  await field.press('Enter');
  await expect(page.getByRole('heading', { name: t.empty })).toBeVisible();
  await looksRight(page, 'empty');

  await page.route('**/api/v1/search', (route) =>
    route.fulfill({ status: 429, headers: { 'Retry-After': '7' }, json: {} }),
  );
  await field.fill('again');
  await field.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: t.wait })).toBeVisible();
  await looksRight(page, 'too-many');
});

test('the theme is remembered', async ({ page, language, colorScheme, t }) => {
  const [other, name] = colorScheme === 'dark' ? ['light', t.light] : ['dark', t.dark];
  await page.goto(`/${language}`);
  await page.getByRole('button', { name: t.theme }).click();
  await page.getByRole('menuitemradio', { name }).click();
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${other}\\b`));
  await page.reload();
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${other}\\b`));
});

test('the first address and a wrong one', async ({ page, request, language }) => {
  const start = await request.get('/', {
    maxRedirects: 0,
    headers: { 'Accept-Language': language === 'es' ? 'es-PE,es;q=0.9,en;q=0.8' : 'de,en;q=0.8' },
  });
  expect(start.status()).toBe(307);
  expect(start.headers()['location']).toBe(`/${language}`);

  const missing = await request.get('/nowhere');
  expect(missing.status()).toBe(404);
  await page.setContent(await missing.text());
  await expect(page.locator(`a[href="/${language}"]`)).toBeVisible();
});

test('the browser enforces the content policy', async ({ request }) => {
  const { 'content-security-policy': policy, 'x-content-type-options': sniffing } = (
    await request.get('/en')
  ).headers();
  expect(policy).toContain("frame-ancestors 'none'");
  expect(sniffing).toBe('nosniff');
});

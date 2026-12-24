import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('bilingual search, accessibility, theme, and API contract', async ({ page }, info) => {
  const { locale, theme } = info.project.metadata;
  const spanish = locale === 'es';
  const search = spanish ? 'Buscar' : 'Search';
  const query = spanish ? 'consulta sintética' : 'synthetic query';
  const label = spanish ? 'Buscar en la Biblia' : 'Search the Bible';
  const problems = [];
  const sent = [];
  let state = 'result';
  let resume = () => {};
  const pending = new Promise((resolve) => {
    resume = resolve;
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('429'))
      problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.route('**/api/v1/search', async (route) => {
    expect(route.request().method()).toBe('POST');
    sent.push(route.request().postDataJSON());
    if (state === 'empty') return route.fulfill({ json: { results: [] } });
    if (state === 'error')
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '7' },
        json: { error: 'Rate limited', retryAfter: 7 },
      });
    await pending;
    return route.fulfill({
      json: {
        degradedToLexicalOnly: true,
        results: [
          {
            reference: spanish ? 'Pasaje de ejemplo 1' : 'Example passage 1',
            section: spanish ? 'Sección de ejemplo' : 'Example section',
            verses: [
              {
                id: 'synthetic-1',
                number: 1,
                text: spanish
                  ? 'Contenido sintético de verificación.'
                  : 'Synthetic verification content.',
                isPrimaryHighlight: true,
                jwLink: 'https://example.org/source',
                wolLink: 'https://example.org/reference',
              },
            ],
          },
        ],
      },
    });
  });
  const screenshot = async (name) => {
    const size = page.viewportSize();
    if (!size) throw new Error('Viewport not configured');
    expect(
      await page.locator('html').evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(0);
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      report.violations
        .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
        .map((violation) => ({
          id: violation.id,
          nodes: violation.nodes.map((node) => node.target),
        })),
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(
        [locale, name, size.width + 'x' + size.height].join('-') +
          (theme === 'dark' ? '-dark' : '') +
          '.png',
      ),
      animations: 'disabled',
    });
  };
  await page.goto('/' + locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  const primary = await page
    .locator('html')
    .evaluate((element) =>
      element.ownerDocument.defaultView
        .getComputedStyle(element)
        .getPropertyValue('--mat-sys-primary')
        .trim(),
    );
  expect(primary).toBe(theme === 'dark' ? '#a6e4cc' : '#28594e');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('CorpusLens');
  const input = page.getByRole('searchbox', { name: label });
  const submit = page.getByRole('button', { name: search, exact: true });
  await expect(input).toBeVisible();
  await expect(submit).toBeDisabled();
  await screenshot('initial');
  await page.keyboard.press('/');
  await expect(input).toBeFocused();
  await input.fill(query);
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('');
  await input.fill(query);
  await submit.click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await screenshot('loading');
  resume();
  await expect(
    page.getByRole('heading', { name: spanish ? 'Pasaje de ejemplo 1' : 'Example passage 1' }),
  ).toBeVisible();
  await expect(page.locator('.lexical-fallback')).toBeVisible();
  await expect(page.locator('.result-count')).toHaveText(spanish ? '1 resultado' : '1 result');
  await expect(page.getByRole('link', { name: 'JW.org ↗' })).toHaveAttribute(
    'href',
    'https://example.org/source',
  );
  await expect(page.getByRole('link', { name: 'WOL ↗' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  expect(sent[0]).toEqual({
    query,
    language: spanish ? 'S' : 'E',
    edition: null,
    limit: 10,
    mode: 'Hybrid',
  });
  await screenshot('result');
  state = 'empty';
  await input.fill(query + ' 2');
  await submit.click();
  await expect(page.locator('.empty')).toBeVisible();
  await expect(page.locator('.result-count')).toHaveText(spanish ? '0 resultados' : '0 results');
  await screenshot('empty');
  state = 'error';
  await input.fill(query + ' 3');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText(spanish ? '7 segundos' : '7 seconds');
  await screenshot('error');
  const toggle = page.getByRole('button', {
    name: spanish ? 'Cambiar entre tema claro y oscuro' : 'Toggle dark or light theme',
  });
  const alternate = theme === 'dark' ? 'light' : 'dark';
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', alternate);
  await expect(toggle).toHaveAttribute('aria-pressed', String(alternate === 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', alternate);
  await expect(page.getByRole('searchbox', { name: label })).toBeVisible();
  expect(problems).toEqual([]);
});

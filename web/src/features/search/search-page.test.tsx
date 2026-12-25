import { json, recorded } from '@testing/recorded';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Providers } from '@/app/providers';
import type { Language } from '@/domain/language';
import { previewVersion } from '@/features/shell/preview-version';
import { SiteHeader } from '@/features/shell/site-header';

import { SearchPage } from './search-page';

// The page with the real client. Only the network is replaced, by recorded answers.

let requests: { url: string; body: unknown }[] = [];
let answer: (url: string) => Response | Promise<Response>;

beforeEach(() => {
  requests = [];
  answer = (url) =>
    url.endsWith('/search')
      ? json(recorded('search-keyword-en'))
      : json(recorded('chapter-S-46-13'));
  vi.stubGlobal('fetch', async (request: Request) => {
    const body: unknown = request.method === 'POST' ? await request.json() : null;
    requests.push({ url: request.url, body });
    return answer(request.url);
  });
});

const searches = () => requests.filter(({ url }) => url.endsWith('/search'));

function open(address = '/en', language: Language = 'en') {
  window.history.replaceState(null, '', address);
  render(
    <Providers language={language}>
      <SiteHeader />
      <SearchPage />
    </Providers>,
  );
  return userEvent.setup();
}

const field = () => screen.getByRole('searchbox', { name: 'Search the Bible' });

describe('searching', () => {
  it('sends nothing until somebody asks', () => {
    open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/passage you have in mind/);
    expect(screen.getByText(`Preview ${previewVersion}`)).toBeVisible();
    expect(requests).toEqual([]);
  });

  it('shows the passages, puts the search in the address and keeps the focus', async () => {
    const user = open();
    await user.type(field(), 'love that never ends{Enter}');
    const passage = await screen.findByRole('article', { name: '1 Corinthians 13:4-8' });
    expect(within(passage).getByText('Same words')).toBeVisible();
    expect(within(passage).getByText(/Love never comes to an end/)).toHaveTextContent(
      /^Best match/,
    );
    expect(screen.getByText('5 passages')).toBeVisible();
    expect(window.location.hash).toBe('#q=love+that+never+ends');
    expect(field()).toHaveFocus();
    expect(searches()).toHaveLength(1);
  });

  it('starts an example with one press, in the mode that it shows', async () => {
    const user = open();
    await user.click(screen.getByRole('button', { name: 'love never fails' }));
    expect(await screen.findAllByRole('article')).toHaveLength(5);
    expect(field()).toHaveValue('love never fails');
    expect(searches()[0]?.body).toMatchObject({ query: 'love never fails', mode: 'Lexical' });
  });

  it('opens a shared address', async () => {
    open('/en#q=John+3:16&mode=meaning');
    await screen.findAllByRole('article');
    expect(field()).toHaveValue('John 3:16');
    expect(screen.getByRole('radio', { name: 'Meaning' })).toBeChecked();
    expect(searches()[0]?.body).toMatchObject({ query: 'John 3:16', mode: 'Semantic' });
  });

  it('searches again when the mode changes, and not twice for the same search', async () => {
    const user = open('/en#q=love');
    await screen.findAllByRole('article');
    await user.click(screen.getByRole('radio', { name: 'Words' }));
    await screen.findAllByRole('article');
    await user.click(screen.getByRole('radio', { name: 'All' }));
    await screen.findAllByRole('article');
    expect(searches().map(({ body }) => (body as { mode: string }).mode)).toEqual([
      'Hybrid',
      'Lexical',
    ]);
  });

  it('follows the Back button', async () => {
    const user = open('/en#q=love');
    await screen.findAllByRole('article');
    act(() => {
      window.history.replaceState(null, '', '/en#q=faith');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(field()).toHaveValue('faith');
    await user.clear(field());
    expect(field()).toHaveValue('');
  });

  it('does not send invisible characters', async () => {
    const user = open();
    await user.click(field());
    await user.paste('love\u202e');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(/500 characters/);
    expect(field()).toBeInvalid();
    expect(requests).toEqual([]);
  });

  it('does not send a shared address that breaks the limits', async () => {
    open(`/en#q=${'a'.repeat(501)}`);
    expect((await screen.findAllByText(/500 characters/)).length).toBeGreaterThan(0);
    expect(requests).toEqual([]);
  });

  it('shows markup in a passage as text', async () => {
    const response = recorded('search-citation-en') as {
      results: { verses: { text: string }[] }[];
    };
    const verse = response.results[0]?.verses[0];
    if (verse) verse.text = '<img src=x onerror=alert(1)>';
    answer = () => json(response);
    open('/en#q=x');
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('the keyboard', () => {
  it('goes to the field with / and empties it with Escape', async () => {
    const user = open();
    await user.keyboard('/');
    expect(field()).toHaveFocus();
    await user.keyboard('a/b');
    expect(field()).toHaveValue('a/b');
    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
  });

  it('keeps the search when somebody skips to the content', async () => {
    const user = open('/en#q=love');
    await screen.findAllByRole('article');
    await user.click(screen.getByRole('link', { name: 'Skip to the content' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('#q=love');
  });
});

describe('results by words only', () => {
  it('are announced when meaning was asked for', async () => {
    answer = () => json(recorded('search-fallback-en'));
    open('/en#q=anxious+about+tomorrow');
    expect(await screen.findByText('Results by words only')).toBeVisible();
  });

  it('are not announced for a reference, which they do not change', async () => {
    answer = () => json(recorded('search-citation-en'));
    open('/en#q=John+3:16');
    expect(await screen.findByText('Your reference')).toBeVisible();
    expect(screen.queryByText('Results by words only')).toBeNull();
  });
});

describe('no passage', () => {
  it('offers another mode and the other language, with the same search', async () => {
    answer = () => json(recorded('search-empty'));
    const user = open('/en#q=zygote&mode=words');
    expect(await screen.findByRole('heading', { name: 'No passage found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Search in Spanish' })).toHaveAttribute(
      'href',
      '/es#q=zygote&mode=words',
    );
    await user.click(screen.getByRole('button', { name: 'Search by meaning and words' }));
    expect(window.location.hash).toBe('#q=zygote');
  });
});

describe('failures', () => {
  it('can be tried again', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'));
    const user = open('/en#q=love');
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not get an answer/);
    answer = () => json(recorded('search-keyword-en'));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('article')).toHaveLength(5);
  });

  it('say how long to wait, and hold the button until then', async () => {
    answer = () => json({}, { status: 429, headers: { 'Retry-After': '1' } });
    open('/en#q=love');
    expect(await screen.findByRole('alert')).toHaveTextContent('again in 1 second.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
    await vi.waitFor(
      () => expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled(),
      { timeout: 2000 },
    );
  });

  it('are in Spanish on the Spanish page', async () => {
    answer = () => json({ error: 'English text of the server' }, { status: 500 });
    open('/es#q=amor', 'es');
    expect(await screen.findByRole('alert')).toHaveTextContent(/no está disponible/);
    expect(screen.queryByText(/English text/)).toBeNull();
  });
});

describe('both languages side by side', () => {
  it('loads the other text only when a card asks for it, and pairs it by verse', async () => {
    const user = open('/en#q=love');
    const [passage] = await screen.findAllByRole('article');
    if (!passage) throw new Error('The recording has passages.');
    expect(requests).toHaveLength(1);
    await user.click(within(passage).getByRole('button', { name: 'Compare in Spanish' }));
    const spanish = await within(passage).findByText('El amor nunca llega a su fin.');
    expect(spanish).toHaveAttribute('lang', 'es');
    expect(spanish.closest('li')).toHaveTextContent('Love never comes to an end.');
    expect(requests[1]?.url).toBe('https://api.example/api/v1/chapters/S/46/13');
    await user.click(within(passage).getByRole('button', { name: 'Hide Spanish' }));
    expect(within(passage).queryByText('El amor nunca llega a su fin.')).toBeNull();
  });

  it('can be turned on for every passage, and the address remembers it', async () => {
    const user = open('/en#q=love');
    await screen.findAllByRole('article');
    await user.click(screen.getByRole('switch', { name: 'Show Spanish side by side' }));
    expect(await screen.findByText('El amor nunca llega a su fin.')).toBeVisible();
    expect(window.location.hash).toBe('#q=love&view=both');
    expect(screen.getAllByRole('button', { name: 'Hide Spanish' })).toHaveLength(5);
  });

  it('says so when the other edition has no such verse', async () => {
    answer = (url) =>
      url.endsWith('/search')
        ? json(recorded('search-citation-en'))
        : json(recorded('chapter-missing'), { status: 404 });
    open('/en#q=John+3:16&view=both');
    expect(await screen.findByText('The Spanish edition does not have this verse.')).toBeVisible();
  });

  it('keeps the passage when the other text does not load', async () => {
    let broken = true;
    answer = (url) => {
      if (url.endsWith('/search')) return json(recorded('search-citation-en'));
      return broken ? json({}, { status: 500 }) : json(recorded('chapter-S-43-3'));
    };
    const user = open('/en#q=John+3:16&view=both');
    expect(await screen.findByText('The Spanish text did not load.')).toBeVisible();
    expect(screen.getByText(/God felt such love/)).toBeVisible();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^Dios sintió/)).toBeVisible();
  });
});

describe('a passage', () => {
  it('links to its verse on both sites, in a new tab that knows nothing of this one', async () => {
    answer = () => json(recorded('search-citation-en'));
    open('/en#q=John+3:16');
    const jw = await screen.findByRole('link', { name: /^JW.org: John 3:16/ });
    expect(jw).toHaveAttribute('href', expect.stringContaining('bible=43003016'));
    expect(jw).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: /^WOL: John 3:16/ })).toHaveAttribute(
      'href',
      expect.stringContaining('v=43:3:16'),
    );
  });

  it('picks out no verse when all of them were asked for', async () => {
    answer = () => json(recorded('search-citation-en'));
    open('/en#q=John+3:16');
    expect(await screen.findByText(/God felt such love/)).not.toHaveTextContent(/Best match/);
  });

  it('can be copied with its reference and its link', async () => {
    answer = () => json(recorded('search-citation-en'));
    const user = open('/en#q=John+3:16');
    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toMatch(/^God felt such love[^\n]+\n\(John 3:16\)\nhttps:\/\/www\.jw\.org\//);
    expect(await screen.findByText('Passage copied')).toBeInTheDocument();
  });
});

it('takes the search along to the other language', async () => {
  open('/en#q=John+3:16&view=both');
  await screen.findAllByRole('article');
  expect(screen.getByRole('link', { name: 'Español' })).toHaveAttribute(
    'href',
    '/es#q=John+3:16&view=both',
  );
  expect(screen.getByRole('link', { name: 'English' })).toHaveAttribute('aria-current', 'page');
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { App, copy, languageFromPath } from './app';

describe('App Component', () => {
  let fixture: ComponentFixture<App>;
  let component: App;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(App);
    component = fixture.componentInstance;
    httpTesting = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
  });

  describe('Initialization and Language Selection', () => {
    it('should create the component and default to English copy when pathname is root/en', () => {
      expect(component).toBeTruthy();
      expect(component.language).toBe('E');
      expect(component.t.search).toBe('Search');
      expect(component.t.empty).toBe(copy.E.empty);

      const searchBtn = fixture.nativeElement.querySelector('button[type="submit"]');
      expect(searchBtn.textContent.trim()).toBe('Search');
      expect(searchBtn.getAttribute('aria-label')).toBe('Search');

      const input = fixture.nativeElement.querySelector('input#query');
      expect(input.getAttribute('placeholder')).toBe(copy.E.placeholder);
      expect(input.getAttribute('aria-label')).toBe(copy.E.label);
    });

    it('should reactively provide Spanish copy when language is set to S', () => {
      component.language = 'S';
      fixture.detectChanges();

      expect(component.t.search).toBe('Buscar');
      expect(component.t.empty).toBe(copy.S.empty);
      expect(component.t.networkError).toBe(copy.S.networkError);
      expect(component.t.rateLimit).toBe(copy.S.rateLimit);
      expect(component.t.lexicalFallback).toBe(copy.S.lexicalFallback);

      const searchBtn = fixture.nativeElement.querySelector('button[type="submit"]');
      expect(searchBtn.textContent.trim()).toBe('Buscar');
      expect(searchBtn.getAttribute('aria-label')).toBe('Buscar');

      const input = fixture.nativeElement.querySelector('input#query');
      expect(input.getAttribute('placeholder')).toBe(copy.S.placeholder);
      expect(input.getAttribute('aria-label')).toBe(copy.S.label);
    });
  });

  describe('Keyboard Shortcuts and Accessibility', () => {
    it("should focus the search input when '/' is pressed and activeElement is not an input", () => {
      const input = fixture.nativeElement.querySelector('input#query') as HTMLInputElement;
      vi.spyOn(input, 'focus');

      // Dispatch '/' on window from a neutral target (body)
      const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
      window.dispatchEvent(event);

      expect(input.focus).toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
    });

    it("should not hijack '/' when active element is already an input or textarea", () => {
      const input = fixture.nativeElement.querySelector('input#query') as HTMLInputElement;
      input.focus();

      const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
      input.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });

    it("should not hijack '/' when modifier keys (Ctrl/Meta/Alt) are held", () => {
      const input = fixture.nativeElement.querySelector('input#query') as HTMLInputElement;
      vi.spyOn(input, 'focus');

      const ctrlEvent = new KeyboardEvent('keydown', {
        key: '/',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(ctrlEvent);
      expect(input.focus).not.toHaveBeenCalled();

      const metaEvent = new KeyboardEvent('keydown', {
        key: '/',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(metaEvent);
      expect(input.focus).not.toHaveBeenCalled();
    });

    it('should clear query on Escape keydown', () => {
      component.query = 'John 3:16';
      fixture.detectChanges();

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(event);

      expect(component.query).toBe('');
    });

    it('should reflect theme state in aria-label and aria-pressed attributes', () => {
      const toggle = fixture.nativeElement.querySelector(
        'button.theme-toggle',
      ) as HTMLButtonElement;
      expect(toggle.getAttribute('aria-label')).toBe(component.t.theme);
      expect(toggle.getAttribute('aria-pressed')).toBe(component.dark ? 'true' : 'false');

      const initialDark = component.dark;
      toggle.click();
      fixture.detectChanges();

      expect(component.dark).toBe(!initialDark);
      expect(toggle.getAttribute('aria-pressed')).toBe(!initialDark ? 'true' : 'false');
    });
  });

  describe('Inline States: Empty State', () => {
    it('should render the minimal empty state in English when results are empty', () => {
      component.language = 'E';
      component.response = { results: [] };
      fixture.detectChanges();

      const emptyEl = fixture.nativeElement.querySelector('p.empty');
      expect(emptyEl).toBeTruthy();
      expect(emptyEl.textContent.trim()).toBe(copy.E.empty);

      const countEl = fixture.nativeElement.querySelector('p.result-count');
      expect(countEl.textContent.trim()).toBe('0 results');
    });

    it('should render the minimal empty state in Spanish when results are empty', () => {
      component.language = 'S';
      component.response = { results: [] };
      fixture.detectChanges();

      const emptyEl = fixture.nativeElement.querySelector('p.empty');
      expect(emptyEl).toBeTruthy();
      expect(emptyEl.textContent.trim()).toBe(copy.S.empty);

      const countEl = fixture.nativeElement.querySelector('p.result-count');
      expect(countEl.textContent.trim()).toBe('0 resultados');
    });
  });

  describe('Inline States: Lexical Fallback', () => {
    it('should render lexical fallback notice in English when degradedToLexicalOnly is true', () => {
      component.language = 'E';
      component.response = {
        results: [
          {
            reference: 'Genesis 1:1',
            verses: [
              {
                id: 'E:01001001',
                number: 1,
                text: 'In the beginning...',
                isPrimaryHighlight: true,
              },
            ],
          },
        ],
        degradedToLexicalOnly: true,
      };
      fixture.detectChanges();

      const fallbackNotice = fixture.nativeElement.querySelector('.lexical-fallback');
      expect(fallbackNotice).toBeTruthy();
      expect(fallbackNotice.getAttribute('role')).toBe('status');
      expect(fallbackNotice.textContent.trim()).toBe(copy.E.lexicalFallback);
    });

    it('should render lexical fallback notice in Spanish when degradedToLexicalOnly is true', () => {
      component.language = 'S';
      component.response = {
        results: [],
        degradedToLexicalOnly: true,
      };
      fixture.detectChanges();

      const fallbackNotice = fixture.nativeElement.querySelector('.lexical-fallback');
      expect(fallbackNotice).toBeTruthy();
      expect(fallbackNotice.textContent.trim()).toBe(copy.S.lexicalFallback);
    });

    it('should not render lexical fallback notice when degradedToLexicalOnly is false or undefined', () => {
      component.response = {
        results: [
          {
            reference: 'John 3:16',
            verses: [
              {
                id: 'E:43003016',
                number: 16,
                text: 'For God loved the world...',
                isPrimaryHighlight: true,
              },
            ],
          },
        ],
        degradedToLexicalOnly: false,
      };
      fixture.detectChanges();

      const fallbackNotice = fixture.nativeElement.querySelector('.lexical-fallback');
      expect(fallbackNotice).toBeNull();
    });
  });

  describe('Inline States: Network / Timeout and 429 Retry Hint', () => {
    it('should display network/timeout error in English on status 0', () => {
      component.language = 'E';
      component.query = 'test query';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      fixture.detectChanges();

      expect(component.loading).toBe(false);
      expect(component.error).toBe(copy.E.networkError);

      const errorEl = fixture.nativeElement.querySelector('p.error');
      expect(errorEl).toBeTruthy();
      expect(errorEl.getAttribute('role')).toBe('alert');
      expect(errorEl.textContent.trim()).toBe(copy.E.networkError);
    });

    it('should display network/timeout error in Spanish on status 0', () => {
      component.language = 'S';
      component.query = 'consulta de prueba';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      fixture.detectChanges();

      expect(component.loading).toBe(false);
      expect(component.error).toBe(copy.S.networkError);

      const errorEl = fixture.nativeElement.querySelector('p.error');
      expect(errorEl.textContent.trim()).toBe(copy.S.networkError);
    });

    it('should display network/timeout error on status 504 gateway timeout', () => {
      component.language = 'E';
      component.query = 'timeout query';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush({ error: 'Gateway Timeout' }, { status: 504, statusText: 'Gateway Timeout' });
      fixture.detectChanges();

      expect(component.error).toBe(copy.E.networkError);
    });

    it('should display 429 retry hint without header in English', () => {
      component.language = 'E';
      component.query = 'fast queries';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush('Too many requests', { status: 429, statusText: 'Too Many Requests' });
      fixture.detectChanges();

      expect(component.loading).toBe(false);
      expect(component.error).toBe(copy.E.rateLimit);

      const errorEl = fixture.nativeElement.querySelector('p.error');
      expect(errorEl.textContent.trim()).toBe(copy.E.rateLimit);
    });

    it('should display 429 retry hint with Retry-After seconds in English', () => {
      component.language = 'E';
      component.query = 'burst requests';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush('Too many requests', {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '30' },
      });
      fixture.detectChanges();

      expect(component.error).toBe('Too many requests. Please retry in 30 seconds.');
    });

    it('should display 429 retry hint with Retry-After seconds in Spanish', () => {
      component.language = 'S';
      component.query = 'peticiones frecuentes';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush('Demasiadas solicitudes', {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '15' },
      });
      fixture.detectChanges();

      expect(component.error).toBe('Demasiadas solicitudes. Vuelve a intentarlo en 15 segundos.');
    });

    it('should display API error message when provided by server on 400', () => {
      component.query = 'invalid query';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush({ error: 'Query syntax invalid.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();

      expect(component.error).toBe('Query syntax invalid.');
    });

    it('should not leak English server messages into the Spanish UI', () => {
      component.language = 'S';
      component.query = 'consulta';
      component.search();

      const req = httpTesting.expectOne(`${component.api}/search`);
      req.flush({ error: 'Query syntax invalid.' }, { status: 400, statusText: 'Bad Request' });

      expect(component.error).toBe(copy.S.error);
    });

    it('should only select Spanish for /es or /es/ paths', () => {
      expect(languageFromPath('/es')).toBe('S');
      expect(languageFromPath('/es/')).toBe('S');
      expect(languageFromPath('/es/search')).toBe('S');
      expect(languageFromPath('/en')).toBe('E');
      expect(languageFromPath('/')).toBe('E');
      expect(languageFromPath('/escape')).toBe('E');
      expect(languageFromPath('/estonia/es')).toBe('E');
    });
  });

  describe('Query boundary and literal results', () => {
    it('rejects oversized programmatic input before a request', () => {
      component.query = 'x'.repeat(501);
      component.search();
      httpTesting.expectNone(`${component.api}/search`);
      expect(component.loading).toBe(false);
      expect(component.error).toBeTruthy();
    });

    it('rejects invisible formatting controls before a request', () => {
      component.query = 'sample\u202esignal';
      component.search();
      httpTesting.expectNone(`${component.api}/search`);
      expect(component.loading).toBe(false);
      expect(component.error).toBeTruthy();
    });

    it('rejects malformed result arrays without rendering a stale response', () => {
      component.query = 'invented fixture';
      component.response = { results: [] };
      component.search();
      httpTesting.expectOne(`${component.api}/search`).flush({ results: null });
      expect(component.response).toBeUndefined();
      expect(component.error).toBeTruthy();
      expect(component.loading).toBe(false);
      fixture.detectChanges();
    });

    it('rejects oversized and invalid nested result data', () => {
      const malformed = [
        { results: Array.from({ length: 51 }, () => ({ reference: 'Sample', verses: [] })) },
        {
          results: [
            {
              reference: 'Sample',
              verses: [{ id: 'fixture', number: -1, text: 'sample', isPrimaryHighlight: false }],
            },
          ],
        },
      ];
      for (const response of malformed) {
        component.query = 'invented fixture';
        component.search();
        httpTesting.expectOne(`${component.api}/search`).flush(response);
        expect(component.response).toBeUndefined();
        expect(component.error).toBeTruthy();
      }
    });

    it('rejects unsafe link destinations in otherwise literal results', () => {
      component.query = 'invented fixture';
      component.search();
      httpTesting.expectOne(`${component.api}/search`).flush({
        results: [
          {
            reference: 'Sample',
            verses: [
              {
                id: '01001001',
                number: 1,
                text: 'fixture',
                isPrimaryHighlight: true,
                jwLink: 'http://example.test/fixture',
              },
            ],
          },
        ],
      });
      expect(component.response).toBeUndefined();
      expect(component.error).toBeTruthy();
    });
    it('renders invented markup as literal text, with the explicit existing request window', () => {
      component.query = 'señal nácar';
      component.search();
      const req = httpTesting.expectOne(`${component.api}/search`);
      expect(req.request.body.limit).toBe(10);
      expect(req.request.body.edition).toBeNull();
      req.flush({
        results: [
          {
            reference: 'Sample',
            verses: [
              { id: '01001001', number: 1, text: '<fixture>&literal', isPrimaryHighlight: true },
            ],
          },
        ],
      });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('article.card .verse p').textContent).toBe(
        '<fixture>&literal',
      );
      expect(fixture.nativeElement.querySelector('fixture')).toBeNull();
    });
  });
  it('preserves literal Unicode verse text and whole-verse primary highlights in order', () => {
    component.query = 'senal';
    component.search();
    const req = httpTesting.expectOne(`${component.api}/search`);
    expect(req.request.body.limit).toBe(10);
    const words = ['Sen\u0303al \u{10400} <sample>', 'N\u00e1car! \u{10401}'];
    req.flush({
      results: [
        {
          reference: 'Sample',
          verses: words.map((text, index) => ({
            id: `0100100${index + 1}`,
            number: index + 1,
            text,
            isPrimaryHighlight: index === 1,
          })),
        },
      ],
    });
    fixture.detectChanges();
    const verses: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('article.card .verse'),
    );
    expect(verses.map((verse) => verse.querySelector('p')?.textContent)).toEqual(words);
    expect(verses.map((verse) => verse.classList.contains('primary'))).toEqual([false, true]);
    expect(fixture.nativeElement.querySelector('article.card sample')).toBeNull();
  });
  describe('Search and Example chip interactions', () => {
    it('should ignore search invocation if query is empty or whitespace', () => {
      component.query = '   ';
      component.search();
      httpTesting.expectNone(`${component.api}/search`);
      expect(component.loading).toBe(false);
    });

    it('should set query and initiate search when an example chip is clicked', () => {
      const exampleText = component.t.examples[0];
      component.searchExample(exampleText);

      expect(component.query).toBe(exampleText);
      const req = httpTesting.expectOne(`${component.api}/search`);
      expect(req.request.body.query).toBe(exampleText);
      expect(req.request.body.language).toBe(component.language);

      req.flush({
        results: [
          {
            reference: 'Proverbs 12:25',
            section: 'Wisdom',
            verses: [
              {
                id: 'E:20012025',
                number: 25,
                text: 'Anxiety in a man’s heart weighs it down...',
                isPrimaryHighlight: true,
              },
            ],
          },
        ],
      });
      fixture.detectChanges();

      expect(component.loading).toBe(false);
      expect(component.response?.results.length).toBe(1);

      const card = fixture.nativeElement.querySelector('article.card');
      expect(card).toBeTruthy();
      expect(card.querySelector('h2').textContent.trim()).toBe('Proverbs 12:25');
    });
  });
});

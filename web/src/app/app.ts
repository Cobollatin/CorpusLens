import { Component, ElementRef, HostListener, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { timeout } from 'rxjs';

export interface Verse {
  id: string;
  number: number;
  text: string;
  isPrimaryHighlight: boolean;
  jwLink?: string | null;
  wolLink?: string | null;
}

export interface Result {
  reference: string;
  section?: string | null;
  verses: Verse[];
}

export interface SearchResponse {
  results: Result[];
  citation?: unknown;
  degradedToLexicalOnly?: boolean;
  cacheState?: string | null;
  coverageStatus?: string | null;
  mode?: string | null;
}

const maxQueryLength = 500;
const searchLimit = 10;

function validQuery(query: string): boolean {
  return (
    query.length <= maxQueryLength &&
    !Array.from(query).some((character) => {
      const code = character.codePointAt(0) ?? 0;
      const control =
        (code < 32 && code !== 9 && code !== 10 && code !== 13) || (code >= 127 && code <= 159);
      const unpairedSurrogate = code >= 0xd800 && code <= 0xdfff;
      return control || unpairedSurrogate || /\p{Cf}/u.test(character);
    })
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function optionalText(value: unknown, max: number): boolean {
  return value === undefined || value === null || boundedText(value, max);
}

function safeLink(value: unknown, host: string): boolean {
  if (value === undefined || value === null) return true;
  if (!boundedText(value, 2048)) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === host &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
}

function validVerse(value: unknown): value is Verse {
  if (!record(value)) return false;
  const id = value['id'];
  const number = value['number'];
  return (
    boundedText(id, 128) &&
    id.length > 0 &&
    typeof number === 'number' &&
    Number.isInteger(number) &&
    number > 0 &&
    number <= 999 &&
    boundedText(value['text'], 32768) &&
    typeof value['isPrimaryHighlight'] === 'boolean' &&
    safeLink(value['jwLink'], 'www.jw.org') &&
    safeLink(value['wolLink'], 'wol.jw.org')
  );
}

function validResult(value: unknown): value is Result {
  if (!record(value)) return false;
  const reference = value['reference'];
  const verses = value['verses'];
  return (
    boundedText(reference, 256) &&
    reference.length > 0 &&
    optionalText(value['section'], 2048) &&
    Array.isArray(verses) &&
    verses.length > 0 &&
    verses.length <= 10 &&
    verses.every(validVerse)
  );
}

function validSearchResponse(value: unknown): value is SearchResponse {
  if (!record(value)) return false;
  const results = value['results'];
  const degraded = value['degradedToLexicalOnly'];
  return (
    Array.isArray(results) &&
    results.length <= searchLimit &&
    results.every(validResult) &&
    (degraded === undefined || typeof degraded === 'boolean') &&
    optionalText(value['cacheState'], 256) &&
    optionalText(value['coverageStatus'], 256) &&
    optionalText(value['mode'], 32)
  );
}
export interface AppCopy {
  placeholder: string;
  search: string;
  searching: string;
  results: string;
  oneResult: string;
  empty: string;
  error: string;
  invalidQuery: string;
  networkError: string;
  rateLimit: string;
  rateLimitWithSeconds: (seconds: string | number) => string;
  lexicalFallback: string;
  label: string;
  theme: string;
  clear: string;
  examples: string[];
}

export const copy: Record<'E' | 'S', AppCopy> = {
  E: {
    placeholder: 'Search by meaning, words, or verse (e.g. John 3:16)...',
    search: 'Search',
    searching: 'Searching...',
    results: 'results',
    oneResult: 'result',
    empty: 'No matching passages found. Try a different phrase or reference.',
    error: 'Search is unavailable. Check the API connection.',
    invalidQuery: 'Use at most 500 characters without unsupported control characters.',
    networkError: 'Network error or timeout. Please check your connection and try again.',
    rateLimit: 'Too many requests. Please wait a moment before trying again.',
    rateLimitWithSeconds: (s) => `Too many requests. Please retry in ${s} seconds.`,
    lexicalFallback: 'Semantic search is temporarily unavailable. Showing keyword results.',
    label: 'Search the Bible',
    theme: 'Toggle dark or light theme',
    clear: 'Clear search query',
    examples: [
      'how to deal with anxiety about money',
      'why does God allow suffering',
      'parable of the prodigal son',
      'John 3:16',
      'Romans 8:31-39',
    ],
  },
  S: {
    placeholder: 'Buscar por significado, palabras o versículo (ej. Juan 3:16)...',
    search: 'Buscar',
    searching: 'Buscando...',
    results: 'resultados',
    oneResult: 'resultado',
    empty: 'No se encontraron pasajes. Prueba otra frase o referencia.',
    error: 'La búsqueda no está disponible. Comprueba la conexión con la API.',
    invalidQuery: 'Usa hasta 500 caracteres sin caracteres de control no admitidos.',
    networkError:
      'Error de red o tiempo de espera agotado. Comprueba tu conexión e inténtalo de nuevo.',
    rateLimit: 'Demasiadas solicitudes. Espera un momento antes de volver a intentarlo.',
    rateLimitWithSeconds: (s) => `Demasiadas solicitudes. Vuelve a intentarlo en ${s} segundos.`,
    lexicalFallback:
      'La búsqueda semántica no está disponible temporalmente. Mostrando resultados por palabras clave.',
    label: 'Buscar en la Biblia',
    theme: 'Cambiar entre tema claro y oscuro',
    clear: 'Borrar búsqueda',
    examples: [
      'cómo lidiar con la ansiedad por el dinero',
      'por qué permite Dios el sufrimiento',
      'parábola del hijo pródigo',
      'Juan 3:16',
      'Romanos 8:31-39',
    ],
  },
};

/** Strict locale routing: only `/es` or `/es/...` selects Spanish; everything else (incl. `/escape`) is English. */
export function languageFromPath(pathname: string): 'E' | 'S' {
  return /^\/es(\/|$)/i.test(pathname) ? 'S' : 'E';
}

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatToolbarModule,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly http = inject(HttpClient);
  readonly api =
    (globalThis as { CORPUSLENS_API_BASE_URL?: string }).CORPUSLENS_API_BASE_URL || '/api/v1';
  language: 'E' | 'S' = languageFromPath(typeof location !== 'undefined' ? location.pathname : '/');

  constructor() {
    if (typeof document !== 'undefined')
      document.documentElement.lang = this.language === 'S' ? 'es' : 'en';
  }

  get t(): AppCopy {
    return copy[this.language];
  }

  query = '';
  response?: SearchResponse;
  loading = false;
  error = '';
  dark = typeof document !== 'undefined' && document.documentElement.dataset['theme'] === 'dark';

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  @HostListener('window:keydown', ['$event'])
  handleKeydown(event: KeyboardEvent) {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      const isInput =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active as HTMLElement)?.isContentEditable;
      if (!isInput) {
        event.preventDefault();
        this.focusSearch();
      }
    } else if (event.key === 'Escape') {
      this.clear();
    }
  }

  focusSearch() {
    this.searchInput?.nativeElement?.focus();
  }

  clear() {
    this.query = '';
  }

  toggleTheme() {
    this.dark = !this.dark;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset['theme'] = this.dark ? 'dark' : 'light';
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('corpuslens-theme', this.dark ? 'dark' : 'light');
    }
  }

  searchExample(example: string) {
    this.query = example;
    this.search();
  }

  search() {
    if (!this.query.trim() || this.loading) return;
    if (!validQuery(this.query)) {
      this.response = undefined;
      this.error = this.t.invalidQuery;
      return;
    }
    this.loading = true;
    this.error = '';
    this.http
      .post<unknown>(`${this.api}/search`, {
        query: this.query,
        language: this.language,
        edition: null,
        limit: searchLimit,
        mode: 'Hybrid',
      })
      .pipe(timeout(15000))
      .subscribe({
        next: (response) => {
          if (!validSearchResponse(response)) {
            this.response = undefined;
            this.error = this.t.error;
            this.loading = false;
            return;
          }
          this.response = response;
          this.loading = false;
        },
        error: (error) => {
          if (error?.status === 429) {
            const retry = error?.headers?.get?.('Retry-After') || error?.error?.retryAfter;
            this.error = retry ? this.t.rateLimitWithSeconds(retry) : this.t.rateLimit;
          } else if (
            error?.status === 0 ||
            error?.status === 504 ||
            error?.name === 'TimeoutError'
          ) {
            this.error = this.t.networkError;
          } else {
            // Server messages are English-only; never leak them into the Spanish UI.
            this.error = (this.language === 'E' && error?.error?.error) || this.t.error;
          }
          this.loading = false;
        },
      });
  }
}

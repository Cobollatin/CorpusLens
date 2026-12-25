import { z } from 'zod';

import type { components } from './schema';

// The generated types say what the API promises. These schemas check that an answer keeps the
// promise, within the limits below, before any of it is shown. `satisfies` ties the two together, so
// a changed contract fails the type check here.

type Schemas = components['schemas'];

const text = (max: number) => z.string().max(max);

/** A link may only lead to the site that it is labelled with. */
const linkTo = (host: string) =>
  text(2048)
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const { protocol, hostname, port, username, password } = new URL(value);
      return protocol === 'https:' && hostname === host && !port && !username && !password;
    })
    .nullable();

const verseId = z.string().regex(/^\d{8}$/);
const verseNumber = z.int().min(1).max(999);

const verse = z.object({
  id: verseId,
  number: verseNumber,
  text: text(32_768),
  isPrimaryHighlight: z.boolean(),
  jwLink: linkTo('www.jw.org'),
  wolLink: linkTo('wol.jw.org'),
}) satisfies z.ZodType<Schemas['PassageVerse']>;

const citation = z.object({
  book: z.int().min(1).max(66),
  chapter: verseNumber,
  startVerse: verseNumber,
  endVerse: verseNumber,
  bookName: text(64),
  verseIds: z.array(verseId).max(101),
}) satisfies z.ZodType<Schemas['Citation']>;

const result = z.object({
  reference: text(256).min(1),
  bookName: text(128),
  chapter: verseNumber,
  section: text(2048).nullable(),
  score: z.number(),
  denseRrf: z.number(),
  lexicalRrf: z.number(),
  layers: z.array(text(64)).max(8),
  verses: z.array(verse).min(1).max(10),
}) satisfies z.ZodType<Schemas['SearchResult']>;

export const searchResponse = (limit: number) =>
  z.object({
    results: z.array(result).max(limit),
    citation: citation.nullable(),
    degradedToLexicalOnly: z.boolean(),
    cacheState: text(256),
    coverageStatus: text(256),
    mode: text(32),
  }) satisfies z.ZodType<Schemas['SearchResponse']>;

export const chapterResponse = z.object({
  language: text(8),
  book: z.int(),
  chapter: z.int(),
  verses: z
    .array(
      z.object({
        id: verseId,
        number: verseNumber,
        text: text(32_768),
        bookName: text(128),
        jwLink: text(2048),
        wolLink: text(2048),
      }),
    )
    .min(1)
    .max(200),
}) satisfies z.ZodType<Schemas['ChapterResponse']>;

export type SearchResponse = z.infer<ReturnType<typeof searchResponse>>;

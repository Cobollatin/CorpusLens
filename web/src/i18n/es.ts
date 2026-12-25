import type { Dictionary } from './dictionary';

export const es: Dictionary = {
  metadata: {
    title: 'CorpusLens: busca en la Biblia en español e inglés',
    description:
      'Encuentra un pasaje por su significado, sus palabras o su cita, y léelo en español e inglés lado a lado.',
  },
  skipToContent: 'Ir al contenido',
  home: 'Inicio de CorpusLens',
  preview: (version) => `Vista previa ${version}`,
  languageMenu: 'Idioma',
  languageNames: { en: 'inglés', es: 'español' },
  theme: {
    label: 'Tema',
    light: 'Claro',
    dark: 'Oscuro',
    system: 'Igual que el dispositivo',
  },
  hero: {
    title: 'Encuentra el pasaje que tienes en mente',
    subtitle: 'Busca en la Biblia por significado, por palabras o por cita, en español e inglés.',
  },
  search: {
    label: 'Buscar en la Biblia',
    placeholder: 'Idea, frase o versículo',
    submit: 'Buscar',
    clear: 'Borrar la búsqueda',
    shortcut: 'Pulsa / para buscar',
    searching: 'Buscando',
    modeLabel: 'Buscar por',
    modes: { both: 'Todo', meaning: 'Significado', words: 'Palabras' },
    modeHints: {
      both: 'Pasajes sobre la misma idea y pasajes con las mismas palabras.',
      meaning: 'Pasajes sobre la misma idea, aunque usen otras palabras.',
      words: 'Pasajes que usan las palabras que escribes.',
    },
  },
  examples: {
    label: 'Búsquedas de ejemplo',
    groups: [
      {
        title: 'Por significado',
        hint: 'Pregunta con tus propias palabras',
        mode: 'both',
        queries: [
          'cómo lidiar con la ansiedad por el dinero',
          '¿por qué permite Dios el sufrimiento?',
        ],
      },
      {
        title: 'Por palabras',
        hint: 'Usa lo que recuerdas',
        mode: 'words',
        queries: ['el amor nunca falla', 'valle de sombra'],
      },
      {
        title: 'Por cita',
        hint: 'Ve directo a un versículo',
        mode: 'both',
        queries: ['Juan 3:16', 'Romanos 8:31-39'],
      },
    ],
  },
  results: {
    title: 'Resultados',
    count: (count) => (count === 1 ? '1 pasaje' : `${count} pasajes`),
    reasons: {
      reference: 'Tu cita',
      meaning: 'Significado parecido',
      words: 'Mismas palabras',
    },
    wordsOnlyTitle: 'Resultados solo por palabras',
    wordsOnlyText: 'La búsqueda por significado no está disponible en este momento.',
    match: 'Mejor coincidencia',
    copy: 'Copiar',
    copied: 'Pasaje copiado',
    copyFailed: 'El navegador no permitió copiar.',
    openJw: 'JW.org',
    openWol: 'WOL',
    newTab: 'se abre en otra pestaña',
    emptyTitle: 'No se encontró ningún pasaje',
    emptyText: 'Prueba con menos palabras, otra frase o una cita como Juan 3:16.',
    tryBoth: 'Buscar por significado y palabras',
    tryOtherLanguage: 'Buscar en inglés',
  },
  compare: {
    all: 'Mostrar también en inglés',
    show: 'Comparar en inglés',
    hide: 'Ocultar el inglés',
    loading: 'Cargando el texto en inglés',
    missingVerse: 'La edición en inglés no tiene este versículo.',
    failed: 'El texto en inglés no se cargó.',
  },
  errors: {
    invalidQuery: 'Usa como máximo 500 caracteres, sin caracteres de control invisibles.',
    network: 'La búsqueda no recibió respuesta. Revisa tu conexión e inténtalo de nuevo.',
    unavailable: 'La búsqueda no está disponible en este momento. Inténtalo en un momento.',
    rateLimit: 'Demasiadas búsquedas en poco tiempo. Espera un momento e inténtalo de nuevo.',
    rateLimitSeconds: (seconds) =>
      `Demasiadas búsquedas en poco tiempo. Puedes intentarlo de nuevo en ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}.`,
    retry: 'Intentar de nuevo',
  },
  footer: 'Cada pasaje enlaza con su lugar en JW.org y en la Biblioteca en Línea Watchtower.',
};

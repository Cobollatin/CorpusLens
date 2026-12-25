import localFont from 'next/font/local';

// Stored here so that a build needs no network and a visit contacts no font service.

const inter = localFont({
  src: '../assets/fonts/inter-latin-variable.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-inter',
});

const literata = localFont({
  src: '../assets/fonts/literata-latin-variable.woff2',
  weight: '200 900',
  display: 'swap',
  variable: '--font-literata',
});

export const fontVariables = `${inter.variable} ${literata.variable}`;

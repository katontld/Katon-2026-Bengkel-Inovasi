import type { Lang } from './ui';

/** Alamat dengan awalan bahasa: Indonesia di "/…", Inggris di "/en/…" */
export const withLang = (lang: Lang, path: string): string => {
  const p = path.startsWith('/') ? path : `/${path}`;
  if (lang === 'id') return p;
  return p === '/' ? '/en/' : `/en${p}`;
};

/** Buang awalan "/en" dari pathname. */
export const stripLang = (pathname: string): string => pathname.replace(/^\/en(?=\/|$)/, '') || '/';

/** Alamat halaman yang sama dalam bahasa lain. */
export const altPath = (pathname: string, lang: Lang): string => withLang(lang, stripLang(pathname));

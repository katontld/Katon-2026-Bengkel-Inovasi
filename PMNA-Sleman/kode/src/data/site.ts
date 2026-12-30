// Isi situs yang dikelola dari CMS (Pengaturan). Sumber: src/data/cms/site.json
import site from './cms/site.json';
import type { SiteData } from '../cms/site';
import { withDefaults } from '../cms/site';

export const SITE: SiteData = withDefaults(site as unknown as Partial<SiteData>);

/** Teks dua bahasa: bila English kosong, pakai Indonesia. */
export const pickBi = (v: { id: string; en: string }, lang: 'id' | 'en') => (lang === 'en' && v.en ? v.en : v.id);
export const pickList = (v: { id: string[]; en: string[] }, lang: 'id' | 'en') => (lang === 'en' && v.en.length ? v.en : v.id);

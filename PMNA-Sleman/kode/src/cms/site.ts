// Isi situs yang bisa diubah dari Pengaturan CMS (kontak, mesin pencari, teks halaman, pelantikan, mitra).
// Tersimpan di src/data/cms/site.json (lokal) atau Supabase (produksi, kunci "site").
import seed from '../data/cms/site.json';

export interface Bi { id: string; en: string }
export interface BiList { id: string[]; en: string[] }
export interface OrgTeks { vision: Bi; missions: BiList }
export interface PelantikanItem { ranting: string; sk: string; foto: string }
export interface PelantikanOrg { utama: string; items: PelantikanItem[] }
export interface MitraItem { nama: Bi; catatan: Bi; ikon: string }

export interface SiteData {
  kontak: { whatsapp: string; email: string; alamat: string; petaUrl: string; petaKoordinat: string; instagram: string[] };
  mesinPencari: { izinkanIndeks: boolean };
  teks: { heroLead: Bi; siapaKami: BiList; orgs: { pm: OrgTeks; na: OrgTeks } };
  pelantikan: { pm: PelantikanOrg; na: PelantikanOrg };
  mitra: { tampil: boolean; items: MitraItem[] };
}

export const SECTIONS = ['kontak', 'mesinPencari', 'teks', 'pelantikan', 'mitra'] as const;
export type Section = (typeof SECTIONS)[number];

export const MITRA_IKON = ['handshake', 'diversity_3', 'school', 'mosque', 'groups', 'storefront', 'volunteer_activism', 'corporate_fare', 'menu_book', 'rocket_launch'];

export class SiteError extends Error {}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '');
const bi = (v: any, max: number): Bi => ({ id: clean(v?.id, max), en: clean(v?.en, max) });
const list = (v: unknown, max: number, maxItems: number): string[] =>
  (Array.isArray(v) ? v : []).map((x) => clean(x, max)).filter(Boolean).slice(0, maxItems);
const biList = (v: any, max: number, maxItems: number): BiList => ({ id: list(v?.id, max, maxItems), en: list(v?.en, max, maxItems) });
const fileName = (v: unknown) => { const s = clean(v, 120); return /^[a-z0-9][a-z0-9._-]*$/i.test(s) && !s.includes('..') ? s : ''; };

/** Gabungkan data tersimpan dengan bawaan repo supaya bagian baru yang belum pernah disimpan tetap terisi. */
export function withDefaults(stored: Partial<SiteData> | null | undefined): SiteData {
  const d = seed as unknown as SiteData;
  const s = (stored ?? {}) as Partial<SiteData>;
  return {
    kontak: { ...d.kontak, ...(s.kontak ?? {}) },
    mesinPencari: { ...d.mesinPencari, ...(s.mesinPencari ?? {}) },
    teks: { ...d.teks, ...(s.teks ?? {}), orgs: { ...d.teks.orgs, ...(s.teks?.orgs ?? {}) } },
    pelantikan: { ...d.pelantikan, ...(s.pelantikan ?? {}) },
    mitra: { ...d.mitra, ...(s.mitra ?? {}) },
  };
}

export function sanitizeSection<S extends Section>(section: S, input: any): SiteData[S] {
  switch (section) {
    case 'kontak': {
      const wa = clean(input?.whatsapp, 20).replace(/[^\d]/g, '').replace(/^0/, '62');
      const email = clean(input?.email, 120);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SiteError('Alamat email tidak valid.');
      const petaUrl = clean(input?.petaUrl, 400);
      if (petaUrl && !/^https:\/\//i.test(petaUrl)) throw new SiteError('Tautan peta harus diawali https://');
      const koord = clean(input?.petaKoordinat, 40);
      if (koord && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(koord)) throw new SiteError('Koordinat peta berbentuk: -7.716,110.355');
      const ig = (Array.isArray(input?.instagram) ? input.instagram : []).map((x: unknown) => clean(x, 60).replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '')).filter((x: string) => /^[a-z0-9._]+$/i.test(x)).slice(0, 20);
      return { whatsapp: wa, email, alamat: clean(input?.alamat, 300), petaUrl, petaKoordinat: koord.replace(/\s+/g, ''), instagram: ig } as SiteData[S];
    }
    case 'mesinPencari':
      return { izinkanIndeks: input?.izinkanIndeks === true } as SiteData[S];
    case 'teks': {
      const org = (o: any): OrgTeks => ({ vision: bi(o?.vision, 600), missions: biList(o?.missions, 500, 12) });
      const hero = bi(input?.heroLead, 1200);
      const sk = biList(input?.siapaKami, 2000, 6);
      if (!hero.id) throw new SiteError('Teks hero (Indonesia) wajib diisi.');
      if (!sk.id.length) throw new SiteError('Teks Siapa Kami (Indonesia) wajib diisi.');
      return { heroLead: hero, siapaKami: sk, orgs: { pm: org(input?.orgs?.pm), na: org(input?.orgs?.na) } } as SiteData[S];
    }
    case 'pelantikan': {
      const org = (o: any): PelantikanOrg => ({
        utama: fileName(o?.utama),
        items: (Array.isArray(o?.items) ? o.items : []).slice(0, 40).map((it: any) => ({ ranting: clean(it?.ranting, 60), sk: clean(it?.sk, 60), foto: fileName(it?.foto) })).filter((it: PelantikanItem) => it.ranting),
      });
      return { pm: org(input?.pm), na: org(input?.na) } as SiteData[S];
    }
    case 'mitra':
      return {
        tampil: input?.tampil === true,
        items: (Array.isArray(input?.items) ? input.items : []).slice(0, 40).map((m: any) => ({
          nama: bi(m?.nama, 120), catatan: bi(m?.catatan, 240), ikon: MITRA_IKON.includes(m?.ikon) ? m.ikon : 'handshake',
        })).filter((m: MitraItem) => m.nama.id),
      } as SiteData[S];
    default:
      throw new SiteError('Bagian tidak dikenal.');
  }
}

// Isi halaman detail tiap program. Dibaca dari src/data/cms/programs.json (diisi lewat CMS di /admin).
import type { Lang } from '../i18n/ui';
import type { L } from './program';
import cms from './cms/programs.json';

export interface Detail {
  intro: L;                          // paragraf pengantar (deskripsi)
  nilai: L;                          // makna / nilai dakwah
  tujuan: Record<Lang, string[]>;    // daftar tujuan kegiatan
  tempat?: L;
  mitra?: L;
}

const norm = (v: { id?: string; en?: string } | undefined): L => ({ id: v?.id ?? '', en: v?.en || v?.id || '' });
const opt = (v: { id?: string; en?: string } | undefined): L | undefined => (v?.id || v?.en ? norm(v) : undefined);
const list = (v: { id?: string[]; en?: string[] } | undefined): Record<Lang, string[]> => ({
  id: v?.id ?? [],
  en: v?.en && v.en.length ? v.en : v?.id ?? [],
});

export const DETAIL: Record<string, Detail> = Object.fromEntries(
  cms.programs.map((p) => [
    p.id,
    { intro: norm(p.deskripsi), nilai: norm(p.makna), tujuan: list(p.tujuan), tempat: opt(p.tempat), mitra: opt(p.mitra) } satisfies Detail,
  ])
);

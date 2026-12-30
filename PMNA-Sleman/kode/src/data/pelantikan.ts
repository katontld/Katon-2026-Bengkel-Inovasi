// Pelantikan PRPM & PRNA di Sleman. Diatur lewat CMS: Pengaturan > Pelantikan (data di src/data/cms/site.json).
// Foto: src/assets/galeri/pelantikan/<nama>.webp. Ranting tanpa foto otomatis tampil "Foto menyusul".
import type { ImageMetadata } from 'astro';
import { SITE } from './site';

const files = import.meta.glob<{ default: ImageMetadata }>('../assets/galeri/pelantikan/*.{jpg,jpeg,webp,png}', { eager: true });
const find = (name: string): ImageMetadata | undefined => {
  if (!name) return undefined;
  const hit = Object.entries(files).find(([k]) => k.split('/').pop() === name);
  return hit?.[1].default;
};

export interface Pelantikan { nama: string; sk: string; foto?: ImageMetadata }
export interface PelantikanOrg { utama?: ImageMetadata; items: Pelantikan[] }

const build = (o: 'pm' | 'na'): PelantikanOrg => ({
  utama: find(SITE.pelantikan[o].utama),
  items: SITE.pelantikan[o].items.map((it) => ({ nama: `${o === 'pm' ? 'PRPM' : 'PRNA'} ${it.ranting}`, sk: it.sk, foto: find(it.foto) })),
});

export const PELANTIKAN: Record<'pm' | 'na', PelantikanOrg> = { pm: build('pm'), na: build('na') };

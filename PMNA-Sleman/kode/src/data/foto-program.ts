import type { ImageMetadata } from 'astro';
import cms from './cms/programs.json';

// Foto per program: src/assets/galeri/<id-program>/<nama>.webp. Urutan & daftar mengikuti programs.json (diatur lewat CMS).
const all = import.meta.glob<{ default: ImageMetadata }>('../assets/galeri/*/*.{jpg,webp}', { eager: true });

export interface FotoItem {
  prog: string;
  n: number;
  name: string;
  img: ImageMetadata;
}

const items: FotoItem[] = [...cms.programs]
  .sort((a, b) => a.order - b.order)
  .flatMap((p) =>
    (p.fotos as string[])
      .map((name, i) => ({ prog: p.id, n: i + 1, name, img: all[`../assets/galeri/${p.id}/${name}`]?.default }))
      .filter((x): x is FotoItem => !!x.img)
  );

/** Semua foto, urut menurut program lalu urutan di CMS. */
export const semuaFoto = (): FotoItem[] => items;

/** Foto satu program (kosong jika belum ada). */
export const fotoProgram = (id: string): FotoItem[] => items.filter((x) => x.prog === id);

import type { ImageMetadata } from 'astro';
import { PROGRAM, FOTO_PROGRAM } from './program';
import type { Lang } from '../i18n/ui';

// Semua foto di src/assets/foto, dibaca otomatis
const all = import.meta.glob<{ default: ImageMetadata }>('../assets/foto/*.{jpg,webp}', { eager: true });

export const program = (id: string) => PROGRAM.find((p) => p.id === id)!;
export const namaProgram = (id: string, lang: Lang) => program(id).nama[lang];

export interface Foto {
  key: string;
  img: ImageMetadata;
  prog: string;
  caption: string;
}

/** Semua foto beserta keterangan program, urut abjad menurut nama program. */
export const galeri = (lang: Lang): Foto[] =>
  Object.entries(all)
    .map(([path, mod]) => {
      const key = path.split('/').pop()!.replace(/\.(jpg|webp)$/, '');
      const prog = FOTO_PROGRAM[key] ?? 'takbir';
      return { key, img: mod.default, prog, caption: namaProgram(prog, lang) };
    })
    .sort((a, b) => a.caption.localeCompare(b.caption));

export const fotoByKey = (lang: Lang) => Object.fromEntries(galeri(lang).map((g) => [g.key, g])) as Record<string, Foto>;

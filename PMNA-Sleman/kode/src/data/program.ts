import type { ImageMetadata } from 'astro';
import type { Lang } from '../i18n/ui';
import cms from './cms/programs.json';
import { fotoProgram } from './foto-program';

export type Sayap = 'pm' | 'na' | 'bersama';
export type Jalur = 'komunitas' | 'edukasi' | 'kreatif' | 'kajian' | 'youthpreneur' | 'masjid' | 'sosial';

/** Teks dua bahasa */
export type L = Record<Lang, string>;
const L = (id: string, en: string): L => ({ id, en });

export interface Program {
  id: string;
  nama: L;
  kepanjangan?: L;
  sayap: Sayap;
  jalur: Jalur;
  ringkas: L;
  waktu: L;
  foto?: ImageMetadata;
  ikon: string; // Material Symbols name
}

export const SAYAP: Record<Sayap, { label: L; singkat: L; intro: L }> = {
  pm: {
    label: L('Pemuda Muhammadiyah', 'Muhammadiyah Youth'),
    singkat: L('PM', 'PM'),
    intro: L(
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
    ),
  },
  na: {
    label: L('Nasyiatul Aisyiyah', 'Nasyiatul Aisyiyah'),
    singkat: L('NA', 'NA'),
    intro: L(
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
    ),
  },
  bersama: {
    label: L('Kegiatan Bersama', 'Joint Activities'),
    singkat: L('Bersama', 'Joint'),
    intro: L(
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
    ),
  },
};

export const JALUR: Record<Jalur, { label: L; ikon: string }> = {
  kreatif: { label: L('Dakwah Kreatif', 'Creative Da’wah'), ikon: 'auto_awesome' },
  edukasi: { label: L('Dakwah Edukasi', 'Educational Da’wah'), ikon: 'school' },
  kajian: { label: L('Kajian dan Kaderisasi', 'Study & Cadre Training'), ikon: 'menu_book' },
  komunitas: { label: L('Dakwah Komunitas', 'Community Da’wah'), ikon: 'diversity_3' },
  masjid: { label: L('Masjid Movement', 'Masjid Movement'), ikon: 'mosque' },
  youthpreneur: { label: L('Muhammadiyah Youthpreneur', 'Muhammadiyah Youthpreneur'), ikon: 'rocket_launch' },
  sosial: { label: L('Sosial dan Kesehatan', 'Social & Health'), ikon: 'volunteer_activism' },
};

const norm = (v: { id?: string; en?: string } | undefined): L => ({ id: v?.id ?? '', en: v?.en || v?.id || '' });

export const PROGRAM: Program[] = [...cms.programs]
  .filter((p) => p.published !== false)
  .sort((a, b) => a.order - b.order)
  .map((p) => ({
    id: p.id,
    nama: norm(p.judul),
    kepanjangan: p.subjudul?.id || p.subjudul?.en ? norm(p.subjudul) : undefined,
    sayap: p.sayap as Sayap,
    jalur: p.jalur as Jalur,
    ringkas: norm(p.ringkas),
    waktu: norm(p.waktu),
    foto: fotoProgram(p.id)[0]?.img,
    ikon: p.icon || JALUR[p.jalur as Jalur]?.ikon,
  }));

/** Nama file foto di src/assets/foto → id program (untuk keterangan galeri) */
export const FOTO_PROGRAM: Record<string, string> = {
  'amm-mengajar': 'amm-mengajar', 'amm-mengajar-grup': 'amm-mengajar', 'amm-mengajar-santri': 'amm-mengajar',
  'bakti-sosial': 'bakti-sosial', fasi: 'fasi', 'jatam-grup': 'jatam', 'jatam-panen': 'jatam',
  journaling: 'journaling', kaidah: 'kaidah', kamana: 'kamana', kokam: 'kokam',
  mewarnai: 'mewarnai', 'mewarnai-milad': 'mewarnai', 'olahraga-lari': 'olahraga', 'olahraga-tim': 'olahraga',
  pashmina: 'pashmina', peternakan: 'peternakan', 'takbir-panggung': 'takbir', 'takbir-panitia': 'takbir',
  'takbir-pelepasan': 'takbir', 'takbir-tari': 'takbir', upgrading: 'upgrading', 'upgrading-grup': 'upgrading',
};

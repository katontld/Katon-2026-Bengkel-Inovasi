// Bentuk data program di CMS + validasi/pembersihan input dari formulir admin.

export const SAYAP_OPTIONS = [
  { value: 'pm', label: 'Pemuda Muhammadiyah (PM)' },
  { value: 'na', label: 'Nasyiatul Aisyiyah (NA)' },
  { value: 'bersama', label: 'Gabungan (Kegiatan Bersama)' },
] as const;

export const JALUR_OPTIONS = [
  { value: 'kreatif', label: 'Dakwah Kreatif' },
  { value: 'edukasi', label: 'Dakwah Edukasi' },
  { value: 'kajian', label: 'Kajian dan Kaderisasi' },
  { value: 'komunitas', label: 'Dakwah Komunitas' },
  { value: 'masjid', label: 'Masjid Movement' },
  { value: 'youthpreneur', label: 'Muhammadiyah Youthpreneur' },
  { value: 'sosial', label: 'Sosial dan Kesehatan' },
] as const;

export const ICON_BY_JALUR: Record<string, string> = {
  komunitas: 'diversity_3', edukasi: 'school', kreatif: 'auto_awesome', kajian: 'menu_book', youthpreneur: 'rocket_launch', masjid: 'mosque', sosial: 'volunteer_activism',
};

export interface Bi { id: string; en: string }
export interface BiList { id: string[]; en: string[] }

export interface CmsProgram {
  id: string;
  order: number;
  published: boolean;
  sayap: 'pm' | 'na' | 'bersama';
  jalur: 'komunitas' | 'edukasi' | 'kreatif' | 'kajian' | 'youthpreneur' | 'masjid' | 'sosial';
  icon: string;
  judul: Bi;       // Judul
  subjudul: Bi;    // Subjudul (kepanjangan)
  deskripsi: Bi;   // Deskripsi
  ringkas: Bi;     // ringkasan satu kalimat untuk kartu
  waktu: Bi;
  makna: Bi;
  tujuan: BiList;
  tempat: Bi;
  mitra: Bi;
  fotos: string[]; // Dokumentasi: nama berkas, urutan = urutan tampil
}

export interface CmsData { version: number; programs: CmsProgram[] }
export interface PublishEntry { t: string; changes: string[] }
export interface CmsMeta { updatedAt?: string; publishedAt?: string; pending?: string[]; history?: PublishEntry[] }

export const RESERVED_IDS = ['new', 'baru', 'admin', 'api', 'struktur', 'order'];

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const bi = (v: any, max: number): Bi => ({ id: str(v?.id, max), en: str(v?.en, max) });
const lines = (v: unknown, maxItems: number, maxLen: number): string[] => {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [];
  return arr.map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems);
};

export class ValidationError extends Error {
  field?: string;
  constructor(message: string, field?: string) { super(message); this.field = field; }
}

/** Bersihkan & validasi input formulir. `existing` dipakai untuk menjaga foto, urutan, dan id. */
export function sanitizeProgram(input: any, existing?: CmsProgram, nextOrder = 99): CmsProgram {
  const sayap = String(input?.sayap ?? '');
  const jalur = String(input?.jalur ?? '');
  if (!SAYAP_OPTIONS.some((o) => o.value === sayap)) throw new ValidationError('Pilih sayap.', 'sayap');
  if (!JALUR_OPTIONS.some((o) => o.value === jalur)) throw new ValidationError('Pilih kategori.', 'jalur');

  const judul = bi(input?.judul, 120);
  if (!judul.id) throw new ValidationError('Judul (Indonesia) wajib diisi.', 'judul');

  const id = existing?.id ?? slugify(str(input?.id, 60) || judul.id);
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id) || RESERVED_IDS.includes(id)) throw new ValidationError('Alamat (slug) tidak valid. Pakai huruf kecil, angka, dan tanda hubung.', 'id');

  return {
    id,
    order: existing?.order ?? nextOrder,
    published: input?.published === false ? false : true,
    sayap: sayap as CmsProgram['sayap'],
    jalur: jalur as CmsProgram['jalur'],
    icon: str(input?.icon, 40) || existing?.icon || ICON_BY_JALUR[jalur],
    judul,
    subjudul: bi(input?.subjudul, 200),
    deskripsi: bi(input?.deskripsi, 6000),
    ringkas: bi(input?.ringkas, 300),
    waktu: bi(input?.waktu, 120),
    makna: bi(input?.makna, 4000),
    tujuan: { id: lines(input?.tujuan?.id, 20, 400), en: lines(input?.tujuan?.en, 20, 400) },
    tempat: bi(input?.tempat, 200),
    mitra: bi(input?.mitra, 200),
    fotos: existing?.fotos ?? [],
  };
}

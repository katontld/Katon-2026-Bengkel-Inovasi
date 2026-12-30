import { SITE } from './site';

// Diatur lewat CMS: Pengaturan > Kontak & Media Sosial. Kosong = tampil "Menyusul".
export const KONTAK = {
  whatsapp: SITE.kontak.whatsapp, // nomor internasional tanpa +
  instagram: SITE.kontak.instagram[0] ?? '', // akun utama; daftar lengkap di IG_AKUN
  email: SITE.kontak.email,
  alamat: SITE.kontak.alamat,
  petaUrl: SITE.kontak.petaUrl, // kosong = pencarian otomatis dari alamat
  petaKoordinat: SITE.kontak.petaKoordinat,
};

/** Semua akun Instagram (tanpa @). Dua pertama = pimpinan cabang. */
export const IG_AKUN: string[] = SITE.kontak.instagram;
export const igHref = (h: string) => `https://instagram.com/${h}`;

export type Kanal = 'whatsapp' | 'instagram' | 'email' | 'alamat';

/** Tampilan teks kanal, atau null jika belum diisi. */
export const kontakTeks = (k: Kanal): string | null => {
  const v = KONTAK[k];
  if (!v) return null;
  if (k === 'whatsapp') return `+${v}`;
  if (k === 'instagram') return `@${v}`;
  return v;
};

/** Tautan kanal, atau null jika belum diisi. */
export const kontakHref = (k: Kanal): string | null => {
  const v = KONTAK[k];
  if (!v) return null;
  if (k === 'whatsapp') return `https://wa.me/${v}`;
  if (k === 'instagram') return `https://instagram.com/${v}`;
  if (k === 'email') return `mailto:${v}`;
  return KONTAK.petaUrl || `https://www.google.com/maps/search/${encodeURIComponent(v)}`;
};

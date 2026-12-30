// ============================================================
//  PENGATURAN SITUS
// ============================================================

// Sembunyikan situs dari Google dan mesin pencari lain selama masa review.
//
//   true  = TERSEMBUNYI. Menambah <meta robots noindex>, robots.txt "Disallow: /",
//           dan header X-Robots-Tag di Netlify. Tag canonical/hreflang juga dimatikan
//           karena alamat aslinya belum ada.
//   false = TERBUKA untuk mesin pencari. Ubah ke false SAAT LAUNCHING, lalu build ulang.
//
// Ini satu-satunya tempat yang perlu diubah.
import site from './data/cms/site.json';
// Diatur lewat CMS: Pengaturan > Mesin Pencari (saklar "izinkan Google mengindeks situs").
export const NOINDEX = site?.mesinPencari?.izinkanIndeks !== true;

// ------------------------------------------------------------
//  CMS (panel admin di /admin)
// ------------------------------------------------------------
// true  = di komputer lokal (npm run dev) panel admin TIDAK meminta login (bypass sementara).
// false = login selalu diminta.
// Di server produksi (Netlify) bypass TIDAK aktif sama sekali, kecuali variabel lingkungan
// CMS_BYPASS_AUTH=1 diisi dengan sengaja. Login produksi memakai CMS_ADMIN_EMAIL,
// CMS_ADMIN_PASSWORD, dan CMS_SESSION_SECRET (lihat CMS-README.md).
export const CMS_BYPASS_IN_DEV = true;

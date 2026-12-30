// Semua gambar yang masuk lewat CMS diubah otomatis ke WebP (dan dikecilkan) di server.
import sharp from 'sharp';

export type ImageKind = 'jpeg' | 'png' | 'webp';

/** Kenali format dari byte awal (bukan dari nama berkas). */
export function sniff(buf: Uint8Array): ImageKind | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return 'webp';
  return null;
}

/** Ubah JPEG/PNG/WebP menjadi WebP: dikecilkan (sisi terpanjang maks `maxSide`), orientasi EXIF dirapikan, metadata dibuang. */
export async function toWebp(buf: Uint8Array, opts: { maxSide?: number; quality?: number } = {}): Promise<Uint8Array> {
  const { maxSide = 2000, quality = 84 } = opts;
  const out = await sharp(buf, { failOn: 'none' })
    .rotate() // ikuti orientasi EXIF lalu hapus
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer();
  return new Uint8Array(out);
}

export const newName = (ext = 'webp') => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`;

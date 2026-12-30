import { createLocalClient } from './localDb';

// Gunakan Local Database Provider yang di-load langsung dari dump 20261019_021818.sql.gz
// karena backend InsForge sebelumnya telah diblokir / 503.
// Jika di masa depan ingin menghubungkan ke Supabase, tinggal ganti client di sini.
export const insforge: any = createLocalClient();

export const NUM_FEATURES = 12;

// Urutan fitur HARUS konsisten: [R,S,T,U,V,W, colorR,colorG,colorB,colorC, temp, hum]
export const FEATURE_LABELS = [
  'R', 'S', 'T', 'U', 'V', 'W',
  'colR', 'colG', 'colB', 'colC', 'Suhu', 'RH',
];

export interface Sample {
  id: number;
  mangga_id: number | null;
  nir_r: number; nir_s: number; nir_t: number;
  nir_u: number; nir_v: number; nir_w: number;
  color_r: number; color_g: number; color_b: number; color_c: number;
  temperature: number; humidity: number;
  created_at: string;
}

export interface Mangga {
  id: number;
  name: string;
  notes: string | null;
  vitc_lab: number | null;
  created_at: string;
}

export interface Calibration {
  coefficients: number[];
  intercept: number;
  mape: number;
}

// Format kalibrasi v2 (bisa linear / bpnn) — dipakai di overview & halaman mangga
export interface CalibrationV2 {
  coefficients?: number[] | null;
  intercept?: number | null;
  mape: number;
  modelType: 'linear' | 'bpnn';
  modelData?: unknown | null;
}

// MAPE label model
export const MODEL_LABELS: Record<string, string> = {
  linear: 'Linear',
  bpnn: 'BPNN Ensemble',
};

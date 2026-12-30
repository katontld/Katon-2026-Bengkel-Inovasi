import type { CmsProgram } from './schema';

const RANK: Record<string, number> = { pm: 0, na: 1, bersama: 2 };
const rank = (s: string) => RANK[s] ?? 2;

/** Taruh program di akhir kelompok sayapnya (PM, lalu NA, lalu Gabungan), lalu beri nomor urut 1..n yang rapi. */
export function placeInGroup(programs: CmsProgram[], p: CmsProgram): CmsProgram[] {
  const sorted = programs.filter((x) => x.id !== p.id).sort((a, b) => a.order - b.order);
  const r = rank(p.sayap);
  let at = 0;
  for (let i = sorted.length - 1; i >= 0; i--) { if (rank(sorted[i].sayap) <= r) { at = i + 1; break; } }
  sorted.splice(at, 0, p);
  sorted.forEach((x, i) => { x.order = i + 1; });
  return sorted;
}

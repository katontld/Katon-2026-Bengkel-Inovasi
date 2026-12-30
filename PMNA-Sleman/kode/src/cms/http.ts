import { readData, readMeta } from './storage';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export const fail = (message: string, status = 400, field?: string) => json({ error: message, field }, status);

export async function findProgram(id: string) {
  const data = await readData();
  return { data, index: data.programs.findIndex((p) => p.id === id) };
}

export { readData, readMeta };

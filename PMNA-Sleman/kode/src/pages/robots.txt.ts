import type { APIRoute } from 'astro';
import { NOINDEX } from '../config.js';

export const GET: APIRoute = () => {
  const body = NOINDEX
    ? '# Situs masih tahap review: jangan diindeks.\nUser-agent: *\nDisallow: /\n'
    : 'User-agent: *\nAllow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};

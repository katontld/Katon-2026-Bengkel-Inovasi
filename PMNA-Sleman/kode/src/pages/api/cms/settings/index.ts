import type { APIRoute } from 'astro';
import { readSettings } from '../../../../cms/storage';
import { json } from '../../../../cms/http';

export const prerender = false;

export const GET: APIRoute = async () => json(await readSettings());

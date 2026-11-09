import type { APIRoute } from 'astro';
import { events, games, streamers } from '../../config';
import type { RegistryFile } from '../../lib/forms';

// Se genera en el build: los formularios de alta lo leen para no proponer algo que ya existe.
export const GET: APIRoute = () =>
  Response.json({
    games: games.map((g) => ({ id: g.id, name: g.name })),
    streamers: streamers.map((s) => s.id),
    events: events.map((e) => e.slug),
  } satisfies RegistryFile);

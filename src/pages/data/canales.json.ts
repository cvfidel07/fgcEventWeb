import type { APIRoute } from 'astro';
import { allTwitchLogins } from '../../config';
import type { ChannelsFile } from '../../lib/live-types';

// Se genera en el build: /api/live lo lee para saber qué canales consultar en Twitch.
export const GET: APIRoute = () => Response.json({ logins: allTwitchLogins } satisfies ChannelsFile);

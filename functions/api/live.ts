import config from '../../event.config.json';
import { getAvatars, getLiveStreams, type TwitchEnv } from '../../server/twitch';
import type { LiveResponse } from '../../src/lib/live-types';

const LIVE_TTL_S = 60;
const AVATARS_TTL_MS = 24 * 60 * 60 * 1000;

// La config ya se valida en el build de Astro; aquí solo se normalizan los logins.
const logins = [
  ...new Set(
    [...config.participants.map((p) => p.twitch), ...[config.event.officialTwitch ?? []].flat()]
      .filter((l): l is string => Boolean(l))
      .map((l) => l.toLowerCase()),
  ),
];

// Caché en memoria de la instancia. La Cache API del edge se usa además cuando está disponible.
let memo: { body: LiveResponse; expiresAt: number } | null = null;
let avatarsMemo: { value: Record<string, string>; expiresAt: number } | null = null;

const json = (body: unknown, status: number, maxAge: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

async function edgeCache(): Promise<Cache | null> {
  try {
    return caches.default;
  } catch {
    return null;
  }
}

export const onRequestGet: PagesFunction<TwitchEnv> = async ({ request, env, waitUntil }) => {
  if (memo && memo.expiresAt > Date.now()) return json(memo.body, 200, LIVE_TTL_S);

  const cache = await edgeCache();
  const cacheKey = new Request(new URL('/api/live', request.url).toString());
  const cached = await cache?.match(cacheKey);
  if (cached) return cached;

  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) {
    return json({ error: 'Faltan las credenciales de Twitch en el servidor' }, 500, 0);
  }

  try {
    const [streams, avatars] = await Promise.all([
      getLiveStreams(env, logins),
      avatarsMemo && avatarsMemo.expiresAt > Date.now()
        ? avatarsMemo.value
        : getAvatars(env, logins).then((value) => {
            avatarsMemo = { value, expiresAt: Date.now() + AVATARS_TTL_MS };
            return value;
          }),
    ]);

    const body: LiveResponse = { updatedAt: new Date().toISOString(), streams, avatars };
    memo = { body, expiresAt: Date.now() + LIVE_TTL_S * 1000 };

    const res = json(body, 200, LIVE_TTL_S);
    if (cache) waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (err) {
    console.error(err);
    return json({ error: 'No se pudo consultar Twitch' }, 502, 0);
  }
};

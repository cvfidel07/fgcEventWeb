import { updateLastLive, type LastLiveEnv } from '../../server/last-live';
import { getLiveStreams, getUsers, type TwitchUser } from '../../server/twitch';
import type { ChannelsFile, LiveResponse } from '../../src/lib/live-types';

interface Env extends LastLiveEnv {
  ASSETS: Fetcher;
}

const LIVE_TTL_S = 60;
const USERS_TTL_MS = 24 * 60 * 60 * 1000;

// La lista de canales la genera el build (ya validada) en /data/canales.json.
// No cambia hasta el siguiente despliegue, así que se lee una vez por instancia.
let logins: string[] | null = null;

async function getLogins(env: Env, request: Request): Promise<string[]> {
  if (!logins) {
    const res = await env.ASSETS.fetch(new URL('/data/canales.json', request.url));
    if (!res.ok) throw new Error(`/data/canales.json: HTTP ${res.status}`);
    logins = ((await res.json()) as ChannelsFile).logins;
  }
  return logins;
}

// Caché en memoria de la instancia. La Cache API del edge se usa además cuando está disponible.
let memo: { body: LiveResponse; expiresAt: number } | null = null;
let usersMemo: { value: Record<string, TwitchUser>; expiresAt: number } | null = null;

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

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  if (memo && memo.expiresAt > Date.now()) return json(memo.body, 200, LIVE_TTL_S);

  const cache = await edgeCache();
  const cacheKey = new Request(new URL('/api/live', request.url).toString());
  const cached = await cache?.match(cacheKey);
  if (cached) return cached;

  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) {
    return json({ error: 'Faltan las credenciales de Twitch en el servidor' }, 500, 0);
  }

  try {
    const logins = await getLogins(env, request);
    const [streams, users] = await Promise.all([
      getLiveStreams(env, logins),
      usersMemo && usersMemo.expiresAt > Date.now()
        ? usersMemo.value
        : getUsers(env, logins).then((value) => {
            usersMemo = { value, expiresAt: Date.now() + USERS_TTL_MS };
            return value;
          }),
    ]);
    const lastLive = await updateLastLive(env, logins, Object.keys(streams), users, waitUntil);

    const body: LiveResponse = {
      updatedAt: new Date().toISOString(),
      streams,
      avatars: Object.fromEntries(Object.entries(users).map(([login, u]) => [login, u.avatar])),
      lastLive,
    };
    memo = { body, expiresAt: Date.now() + LIVE_TTL_S * 1000 };

    const res = json(body, 200, LIVE_TTL_S);
    if (cache) waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (err) {
    console.error(err);
    return json({ error: 'No se pudo consultar Twitch' }, 502, 0);
  }
};

// Registro de la última vez que se vio en directo a cada canal.
// Twitch no da ese dato, así que se apunta lo que ve /api/live y se completa con los VOD.
// Se guarda en Cloudflare KV (binding LAST_LIVE); sin él, solo vive en la memoria de la instancia.
import { getLastBroadcastEnd, type TwitchEnv, type TwitchUser } from './twitch';

export interface LastLiveEnv extends TwitchEnv {
  LAST_LIVE?: KVNamespace;
}

interface State {
  /** Login → última vez visto en directo (ISO). */
  lastLive: Record<string, string>;
  /** Login → cuándo se consultaron sus VOD por última vez (ms). */
  checked: Record<string, number>;
  /** Canales en directo en la última escritura en KV. */
  live: string[];
  writtenAt: number;
}

const KV_KEY = 'last-live';
// KV gratuito admite 1.000 escrituras al día: se escribe solo cuando alguien empieza o termina
// un directo, y como mucho cada 15 minutos mientras haya alguien en directo.
const HEARTBEAT_MS = 15 * 60 * 1000;
// Los VOD se consultan de uno en uno, así que se reparten entre refrescos.
const BACKFILL_PER_REFRESH = 5;
const BACKFILL_RETRY_MS = 24 * 60 * 60 * 1000;

let state: State | null = null;

async function load(env: LastLiveEnv): Promise<State> {
  if (state) return state;
  let stored: State | null = null;
  try {
    stored = (await env.LAST_LIVE?.get<State>(KV_KEY, 'json')) ?? null;
  } catch (err) {
    console.error('KV last-live:', err);
  }
  state = stored ?? { lastLive: {}, checked: {}, live: [], writtenAt: 0 };
  return state;
}

/**
 * Actualiza el registro con los canales en directo ahora y devuelve la última emisión de cada login.
 * Lo que haya que guardar en KV se entrega a `waitUntil` para no retrasar la respuesta.
 */
export async function updateLastLive(
  env: LastLiveEnv,
  logins: string[],
  liveNow: string[],
  users: Record<string, TwitchUser>,
  waitUntil: (p: Promise<unknown>) => void,
): Promise<Record<string, string>> {
  const s = await load(env);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let dirty = false;

  for (const login of liveNow) s.lastLive[login] = nowIso;

  // Relleno con el último VOD para quien todavía no tiene dato.
  const pending = logins
    .filter((l) => !s.lastLive[l] && users[l] && now - (s.checked[l] ?? 0) > BACKFILL_RETRY_MS)
    .slice(0, BACKFILL_PER_REFRESH);
  await Promise.all(
    pending.map(async (login) => {
      try {
        const end = await getLastBroadcastEnd(env, users[login].id);
        if (end) s.lastLive[login] = end;
        s.checked[login] = now;
        dirty = true;
      } catch (err) {
        console.error(`VOD de ${login}:`, err);
      }
    }),
  );

  const live = [...liveNow].sort();
  const liveChanged = live.join() !== s.live.join();
  const heartbeat = live.length > 0 && now - s.writtenAt > HEARTBEAT_MS;

  if (env.LAST_LIVE && (dirty || liveChanged || heartbeat)) {
    s.live = live;
    s.writtenAt = now;
    waitUntil(env.LAST_LIVE.put(KV_KEY, JSON.stringify(s)).catch((err) => console.error('KV last-live:', err)));
  }

  return Object.fromEntries(logins.filter((l) => s.lastLive[l]).map((l) => [l, s.lastLive[l]]));
}

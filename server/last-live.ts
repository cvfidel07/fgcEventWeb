// Registro de la última vez que se vio en directo a cada canal.
// Twitch no da ese dato, así que se apunta lo que ve /api/live y se completa con los VOD.
// Se guarda en Cloudflare KV (binding LAST_LIVE); sin él, solo vive en la memoria de la instancia.
//
// /api/live solo ve los directos mientras alguien tiene la web abierta. Por eso los VOD se vuelven a
// consultar cada pocas horas para todos los canales: así se recupera un directo que nadie vio en la
// web (siempre que el canal guarde sus directos en Twitch).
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
// KV gratuito admite 1.000 escrituras al día: se escribe cuando alguien empieza o termina un
// directo, cuando se han consultado VOD y, como mucho cada 15 minutos, mientras haya alguien en
// directo.
const HEARTBEAT_MS = 15 * 60 * 1000;
// Los VOD se consultan de uno en uno, así que se reparten entre refrescos.
const VODS_PER_REFRESH = 5;
const VOD_RECHECK_MS = 6 * 60 * 60 * 1000;

const empty = (): State => ({ lastLive: {}, checked: {}, live: [], writtenAt: 0 });
const later = (a: string | undefined, b: string | undefined) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);

/** Junta dos registros quedándose con el dato más reciente de cada canal. */
function merge(into: State, from: State): State {
  for (const [login, at] of Object.entries(from.lastLive ?? {})) into.lastLive[login] = later(into.lastLive[login], at)!;
  for (const [login, at] of Object.entries(from.checked ?? {})) into.checked[login] = Math.max(into.checked[login] ?? 0, at);
  if ((from.writtenAt ?? 0) > into.writtenAt) {
    into.live = from.live ?? [];
    into.writtenAt = from.writtenAt;
  }
  return into;
}

let state: State | null = null;

/**
 * Estado de esta instancia junto con lo que haya en KV. Se relee en cada refresco: si no, una
 * instancia que lleva tiempo viva escribiría en KV su copia vieja y borraría lo que han apuntado
 * otras.
 */
async function load(env: LastLiveEnv): Promise<State> {
  state ??= empty();
  try {
    const stored = await env.LAST_LIVE?.get<State>(KV_KEY, 'json');
    if (stored) merge(state, stored);
  } catch (err) {
    console.error('KV last-live:', err);
  }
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

  // Último VOD de los canales que no están en directo, empezando por los que hace más que no se miran.
  const pending = logins
    .filter((l) => !liveNow.includes(l) && users[l] && now - (s.checked[l] ?? 0) > VOD_RECHECK_MS)
    .sort((a, b) => (s.checked[a] ?? 0) - (s.checked[b] ?? 0))
    .slice(0, VODS_PER_REFRESH);
  await Promise.all(
    pending.map(async (login) => {
      try {
        const end = await getLastBroadcastEnd(env, users[login].id);
        if (end) s.lastLive[login] = later(s.lastLive[login], end)!;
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

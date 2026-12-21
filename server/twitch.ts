// Cliente mínimo de la API Helix de Twitch con token de aplicación (client credentials).
// Solo se ejecuta en el servidor: las credenciales nunca llegan al navegador.
import type { LiveStream } from '../src/lib/live-types';

export interface TwitchEnv {
  TWITCH_CLIENT_ID: string;
  TWITCH_CLIENT_SECRET: string;
}

interface HelixStream {
  user_login: string;
  title: string;
  game_id: string;
  game_name: string;
  viewer_count: number;
  started_at: string;
  thumbnail_url: string;
}

interface HelixUser {
  id: string;
  login: string;
  display_name: string;
  profile_image_url: string;
}

interface HelixVideo {
  created_at: string;
  /** Formato "3h2m1s". */
  duration: string;
}

export interface TwitchUser {
  id: string;
  avatar: string;
  /** Nombre con mayúsculas tal como lo muestra Twitch. */
  displayName: string;
}

const HELIX_PAGE_SIZE = 100;
const THUMBNAIL_SIZE = { width: 440, height: 248 };

// Se conserva mientras viva la instancia de la función; si se recicla, se pide otro.
let token: { value: string; expiresAt: number } | null = null;

async function getToken(env: TwitchEnv, refresh: boolean): Promise<string> {
  if (!refresh && token && token.expiresAt > Date.now() + 60_000) return token.value;

  const res = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Twitch token: HTTP ${res.status}`);

  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return token.value;
}

async function helixGet<T>(env: TwitchEnv, url: URL): Promise<T[]> {
  // Un 401 significa token caducado o revocado: se renueva y se reintenta una vez.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: {
        'Client-Id': env.TWITCH_CLIENT_ID,
        Authorization: `Bearer ${await getToken(env, attempt > 0)}`,
      },
    });
    if (res.status === 401 && attempt === 0) continue;
    if (!res.ok) throw new Error(`Twitch ${url.pathname}: HTTP ${res.status}`);
    return ((await res.json()) as { data: T[] }).data;
  }
}

async function helix<T>(env: TwitchEnv, path: string, logins: string[], param: string): Promise<T[]> {
  const results: T[] = [];

  for (let i = 0; i < logins.length; i += HELIX_PAGE_SIZE) {
    const url = new URL(`https://api.twitch.tv/helix/${path}`);
    url.searchParams.set('first', String(HELIX_PAGE_SIZE));
    for (const login of logins.slice(i, i + HELIX_PAGE_SIZE)) url.searchParams.append(param, login);
    results.push(...(await helixGet<T>(env, url)));
  }

  return results;
}

/** Streams en directo de los logins dados, indexados por login. */
export async function getLiveStreams(env: TwitchEnv, logins: string[]): Promise<Record<string, LiveStream>> {
  const streams = await helix<HelixStream>(env, 'streams', logins, 'user_login');
  return Object.fromEntries(
    streams.map((s) => [
      s.user_login.toLowerCase(),
      {
        title: s.title,
        game: s.game_name,
        gameId: s.game_id,
        viewers: s.viewer_count,
        startedAt: s.started_at,
        thumbnail: s.thumbnail_url
          .replace('{width}', String(THUMBNAIL_SIZE.width))
          .replace('{height}', String(THUMBNAIL_SIZE.height)),
      },
    ]),
  );
}

/** Id de usuario y foto de perfil de cada login. */
export async function getUsers(env: TwitchEnv, logins: string[]): Promise<Record<string, TwitchUser>> {
  const users = await helix<HelixUser>(env, 'users', logins, 'login');
  return Object.fromEntries(
    users.map((u) => [u.login.toLowerCase(), { id: u.id, avatar: u.profile_image_url, displayName: u.display_name }]),
  );
}

const durationToMs = (d: string) =>
  [...d.matchAll(/(\d+)([hms])/g)].reduce(
    (ms, [, n, unit]) => ms + Number(n) * { h: 3_600_000, m: 60_000, s: 1000 }[unit as 'h' | 'm' | 's'],
    0,
  );

/**
 * Fin del último directo guardado (VOD) de un usuario, o null si no guarda directos.
 * Va de uno en uno: Twitch no admite varios usuarios en esta consulta.
 */
export async function getLastBroadcastEnd(env: TwitchEnv, userId: string): Promise<string | null> {
  const url = new URL('https://api.twitch.tv/helix/videos');
  url.searchParams.set('user_id', userId);
  url.searchParams.set('type', 'archive');
  url.searchParams.set('first', '1');
  const [video] = await helixGet<HelixVideo>(env, url);
  if (!video) return null;
  return new Date(Date.parse(video.created_at) + durationToMs(video.duration)).toISOString();
}

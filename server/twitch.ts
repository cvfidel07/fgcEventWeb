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
  game_name: string;
  viewer_count: number;
  started_at: string;
  thumbnail_url: string;
}

interface HelixUser {
  login: string;
  profile_image_url: string;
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

async function helix<T>(env: TwitchEnv, path: string, logins: string[], param: string): Promise<T[]> {
  const results: T[] = [];

  for (let i = 0; i < logins.length; i += HELIX_PAGE_SIZE) {
    const url = new URL(`https://api.twitch.tv/helix/${path}`);
    url.searchParams.set('first', String(HELIX_PAGE_SIZE));
    for (const login of logins.slice(i, i + HELIX_PAGE_SIZE)) url.searchParams.append(param, login);

    // Un 401 significa token caducado o revocado: se renueva y se reintenta una vez.
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        headers: {
          'Client-Id': env.TWITCH_CLIENT_ID,
          Authorization: `Bearer ${await getToken(env, attempt > 0)}`,
        },
      });
      if (res.status === 401 && attempt === 0) continue;
      if (!res.ok) throw new Error(`Twitch ${path}: HTTP ${res.status}`);
      results.push(...((await res.json()) as { data: T[] }).data);
      break;
    }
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
        viewers: s.viewer_count,
        startedAt: s.started_at,
        thumbnail: s.thumbnail_url
          .replace('{width}', String(THUMBNAIL_SIZE.width))
          .replace('{height}', String(THUMBNAIL_SIZE.height)),
      },
    ]),
  );
}

/** URL de la foto de perfil de cada login. */
export async function getAvatars(env: TwitchEnv, logins: string[]): Promise<Record<string, string>> {
  const users = await helix<HelixUser>(env, 'users', logins, 'login');
  return Object.fromEntries(users.map((u) => [u.login.toLowerCase(), u.profile_image_url]));
}

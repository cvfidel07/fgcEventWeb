// Piezas comunes de los formularios de alta: protección contra bots, registro, formato y avisos.
import type { FormResponse, RegistryFile } from '../src/lib/forms';
import type { GitHubEnv } from './github';
import type { TwitchEnv } from './twitch';

export { formatJson } from './json-format';

export interface FormsEnv extends GitHubEnv, TwitchEnv {
  ASSETS: Fetcher;
  TURNSTILE_SECRET?: string;
  /** Webhook de un canal de Discord donde avisar de cada solicitud. Sin él, no se avisa. */
  DISCORD_WEBHOOK_URL?: string;
  /** ID numérico de la cuenta de Discord a la que mencionar en cada aviso (para que haga ping). */
  DISCORD_MENTION_USER_ID?: string;
  /** Webhook del canal de Discord donde llega el feedback de la web. Sin él, no se puede enviar. */
  DISCORD_WEBHOOK_FEEDBACK?: string;
  /** "1" en local: en vez de abrir la pull request, devuelve los archivos. */
  FORMS_DRY_RUN?: string;
}

/** Error con un mensaje apto para quien rellena el formulario. */
export class FormError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// Nombre de cada campo tal como aparece en los formularios.
const LABELS: Record<string, string> = {
  name: 'Nombre',
  twitch: 'Canal de Twitch',
  x: 'Usuario de Twitter',
  description: 'Descripción',
  game: 'Juego',
  gameName: 'Juego',
  startDate: 'Fecha de inicio',
  endDate: 'Fecha de fin',
  timezone: 'Zona horaria',
  location: 'Lugar',
  format: 'Formato',
  officialTwitch: 'Canal oficial',
  label: 'Texto del enlace',
  url: 'Dirección del enlace',
  date: 'Fecha clave',
  time: 'Hora',
  title: 'Qué pasa ese día',
  streamer: 'Participante',
};

/** Errores del esquema en lenguaje del formulario: "Fecha de fin: no puede ser anterior…". */
export function friendlyError(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return error.issues
    .map((issue) => {
      const key = [...issue.path].reverse().find((p) => typeof p === 'string') as string | undefined;
      const message = issue.message.replace('endDate no puede ser anterior a startDate', 'no puede ser anterior a la de inicio');
      // Sin repetir el nombre si el mensaje ya empieza por él ("Usuario de Twitter no válido…").
      return key && LABELS[key] && !message.startsWith(LABELS[key]) ? `${LABELS[key]}: ${message}` : message;
    })
    .join('\n');
}

export const respond = (body: FormResponse, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/** Cuerpo JSON de la solicitud. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // Se trata abajo.
  }
  throw new FormError('La solicitud no es válida.');
}

/** Texto recortado; cualquier otra cosa, cadena vacía. */
export const text = (value: unknown, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Lista de objetos (o de textos) con un máximo de elementos. */
export function list<T = Record<string, unknown>>(value: unknown, max: number, what: string): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new FormError('La solicitud no es válida.');
  if (value.length > max) throw new FormError(`Como mucho ${max} ${what} por solicitud.`);
  return value as T[];
}

/** Acepta "login", "@login" o la URL del canal. */
export const twitchLoginFrom = (input: string) =>
  input
    .trim()
    .replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];

/** Acepta "usuario", "@usuario" o la URL del perfil en Twitter o X. */
export const xHandleFrom = (input: string) =>
  input
    .trim()
    .replace(/^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];

/** Nombre con el que se guarda un canal: el de Twitch si solo cambia en mayúsculas, si no el login. */
export const twitchName = (displayName: string, login: string) =>
  displayName.toLowerCase() === login ? displayName : login;

/** "La Perrera 2XKO" → "la-perrera-2xko". */
export const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

/**
 * Contacto de quien envía la solicitud: un usuario de Discord o un email. No se publica: solo va
 * en el aviso de Discord, nunca en la pull request (el repositorio es público).
 */
export function contactFrom(input: unknown): string {
  const contact = text(input, 120).replace(/^@/, '');
  if (!contact) throw new FormError('Déjanos tu usuario de Discord o tu email por si tenemos dudas.');
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  const isDiscord = /^[a-z0-9_.]{2,32}$/i.test(contact);
  if (!isEmail && !isDiscord) throw new FormError('El contacto debe ser un usuario de Discord o un email.');
  return contact;
}

/** Captcha de Cloudflare, antes de tocar nada más. */
export async function guard(request: Request, env: FormsEnv, token: unknown): Promise<void> {
  if (!env.TURNSTILE_SECRET) throw new FormError('Los formularios no están configurados.', 500);
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET,
      response: text(token, 4096),
      remoteip: request.headers.get('CF-Connecting-IP') ?? '',
    }),
  });
  if (!((await check.json()) as { success: boolean }).success) {
    throw new FormError('No se ha podido comprobar que no eres un bot. Vuelve a intentarlo.', 403);
  }
}

export async function loadRegistry(env: FormsEnv, request: Request): Promise<RegistryFile> {
  const res = await env.ASSETS.fetch(new URL('/data/registro.json', request.url));
  if (!res.ok) throw new Error(`/data/registro.json: HTTP ${res.status}`);
  return (await res.json()) as RegistryFile;
}

export const isDryRun = (env: FormsEnv) => env.FORMS_DRY_RUN === '1';

/** Comprueba que GitHub está configurado (salvo en modo de prueba). */
export function requireGitHub(env: FormsEnv): void {
  if (!isDryRun(env) && (!env.GITHUB_TOKEN || !env.GITHUB_REPO)) {
    throw new FormError('Los formularios no están configurados.', 500);
  }
}

/**
 * Texto de la pull request de una solicitud. El repositorio es público: el contacto y el comentario
 * de quien la envía no van aquí, solo en el aviso de Discord.
 */
export const pullRequestBody = (intro: string, summary: string[]) =>
  [intro, '', ...summary, '', 'El contacto y el comentario de quien la envía están en el aviso de Discord.'].join('\n');

/** Rama única para solicitudes que pueden repetirse (p. ej. varias tandas de participantes). */
export const uniqueBranch = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;

/**
 * Mensaje a un canal de Discord por su webhook, con un embed. Si está DISCORD_MENTION_USER_ID, el
 * mensaje menciona a esa cuenta para que le haga ping. Devuelve si Discord lo ha aceptado.
 */
export async function postDiscord(env: FormsEnv, webhook: string, ping: string, embed: Record<string, unknown>): Promise<boolean> {
  // Las menciones solo hacen ping con el ID numérico y fuera del embed, en "content".
  const mention = env.DISCORD_MENTION_USER_ID?.trim();
  const userId = mention && /^\d{17,20}$/.test(mention) ? mention : null;
  if (mention && !userId) console.error('DISCORD_MENTION_USER_ID no es un ID numérico de Discord.');
  const res = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'FGC España Live',
      ...(userId ? { content: `<@${userId}> ${ping}` } : {}),
      // Solo se permite mencionar a esa cuenta: nada de lo que escriba quien envía el formulario
      // puede mencionar a nadie más (@everyone, roles…).
      allowed_mentions: { parse: [], users: userId ? [userId] : [] },
      embeds: [embed],
    }),
  });
  if (!res.ok) console.error(`Discord: HTTP ${res.status} ${await res.text()}`);
  return res.ok;
}

/**
 * Aviso en Discord de una solicitud nueva, con el enlace a su pull request y el contacto.
 * Si falla, no se le dice nada a quien envía el formulario: la pull request ya está abierta.
 */
export async function notifyDiscord(
  env: FormsEnv,
  notice: { title: string; url: string; summary: string[]; contact: string; comment: string },
): Promise<void> {
  if (!env.DISCORD_WEBHOOK_URL) return;
  await postDiscord(env, env.DISCORD_WEBHOOK_URL, 'nueva solicitud', {
    title: notice.title.slice(0, 256),
    url: notice.url,
    description: notice.summary.join('\n').slice(0, 3000),
    color: 0x9146ff,
    fields: [
      { name: 'Contacto', value: notice.contact, inline: true },
      ...(notice.comment ? [{ name: 'Comentario', value: notice.comment.slice(0, 1000) }] : []),
    ],
  });
}

/** Respuesta común: en modo de prueba devuelve lo que se habría hecho. */
export function dryRun(title: string, body: string, files: { path: string; content: string }[]): Response {
  return respond({ ok: true, message: 'Modo de prueba: no se ha abierto ninguna pull request.', dryRun: { title, body, files } });
}

/** Errores conocidos con su mensaje; el resto, uno genérico (y al log). */
export function failure(err: unknown, duplicate: string): Response {
  if (err instanceof FormError) return respond({ ok: false, message: err.message }, err.status);
  if (err instanceof Error && err.name === 'BranchExistsError') return respond({ ok: false, message: duplicate }, 409);
  console.error(err);
  return respond({ ok: false, message: 'No se ha podido enviar la solicitud. Vuelve a intentarlo más tarde.' }, 502);
}

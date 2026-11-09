import { z } from 'astro/zod';
import { addDays, zonedTimeToUtc } from '../lib/time';
import {
  eventFileSchema,
  gameSchema,
  slug,
  streamerSchema,
  type EventFile,
  type Game,
  type Participant,
  type Streamer,
} from './schema';
import { otrosTab } from './tabs';

export type { Game, Participant, Streamer, Theme } from './schema';

z.config(z.locales.es());

// Cada archivo de config/ es una entrada; su id es el nombre del archivo.
const gameFiles = import.meta.glob('/config/games/*.json', { eager: true, import: 'default' });
const streamerFiles = import.meta.glob('/config/streamers/*.json', { eager: true, import: 'default' });
const eventFiles = import.meta.glob('/config/events/*.json', { eager: true, import: 'default' });

const errors: string[] = [];

function load<T>(files: Record<string, unknown>, schema: z.ZodType<T>, idSchema: z.ZodType<string>) {
  const entries: (T & { id: string })[] = [];
  for (const [path, raw] of Object.entries(files)) {
    const file = path.slice(1);
    const id = path.split('/').pop()!.replace(/\.json$/, '');
    const idCheck = idSchema.safeParse(id);
    if (!idCheck.success) {
      errors.push(`${file}: nombre de archivo no válido. ${z.prettifyError(idCheck.error)}`);
      continue;
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${file}:\n${z.prettifyError(parsed.error)}`);
      continue;
    }
    entries.push({ ...parsed.data, id });
  }
  return entries;
}

// Los streamers se nombran como su canal de Twitch: así no puede haber dos con el mismo.
const streamerId = z.string().regex(/^[a-z0-9_]{3,25}$/, 'Usa el login de Twitch en minúsculas');

export const games: Game[] = load(gameFiles, gameSchema, slug).sort(
  (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name, 'es'),
);
export const streamers: Streamer[] = load(streamerFiles, streamerSchema, streamerId);
const eventEntries: (EventFile & { id: string })[] = load(eventFiles, eventFileSchema, slug);

for (const s of streamers) {
  if (s.twitch !== s.id) {
    errors.push(`config/streamers/${s.id}.json: el archivo debe llamarse como el canal ("${s.twitch}.json")`);
  }
}

const gamesById = new Map(games.map((g) => [g.id, g]));
const streamersById = new Map(streamers.map((s) => [s.id, s]));

function resolveParticipants(file: string, entries: EventFile['participants']): Participant[] {
  const resolved: Participant[] = [];
  const seen = new Set<string>();

  entries.forEach((p, i) => {
    let participant: Participant;
    if ('streamer' in p) {
      const s = streamersById.get(p.streamer);
      if (!s) {
        errors.push(`${file}: participants[${i}]: no existe el streamer "${p.streamer}" en config/streamers`);
        return;
      }
      participant = { id: s.id, name: s.name, twitch: s.twitch, x: s.x, avatar: s.avatar, champions: p.champions };
    } else {
      participant = { ...p, id: `sin-canal-${p.name.toLowerCase()}` };
    }

    if (seen.has(participant.id)) {
      errors.push(`${file}: participants[${i}]: "${participant.name}" está repetido`);
      return;
    }
    seen.add(participant.id);
    resolved.push(participant);
  });

  return resolved.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
}

export const events = eventEntries.map(({ id, event, participants }) => {
  const file = `config/events/${id}.json`;
  const game = event.game ? gamesById.get(event.game) : undefined;
  if (event.game && event.gameName) {
    errors.push(`${file}: event.gameName solo se usa en eventos sin "game"; el nombre sale de config/games`);
  }
  if (event.game && !game) errors.push(`${file}: event.game: no existe el juego "${event.game}" en config/games`);

  return {
    slug: id,
    event,
    game,
    /** Pestaña a la que pertenece: su juego o, si no tiene, "otros". */
    tab: event.game ?? 'otros',
    /** Nombre del juego: el configurado o el texto libre de los eventos de "Otros". */
    gameName: game?.name ?? event.gameName,

    /** Tema de su juego (o el de "Otros"), con el color de acento propio del evento si lo tiene. */
    theme: { ...(game ? game.theme : otrosTab.theme), ...(event.accentColor && { accent: event.accentColor }) },

    /** Inicio y fin del evento (fin = medianoche tras endDate, en la zona del evento). */
    window: {
      start: zonedTimeToUtc(event.startDate, '00:00', event.timezone),
      end: zonedTimeToUtc(addDays(event.endDate, 1), '00:00', event.timezone),
    },

    // Los actos sin hora se ordenan al principio de su día.
    schedule: event.schedule
      .map((item) => ({ ...item, at: zonedTimeToUtc(item.date, item.time ?? '00:00', event.timezone) }))
      .sort((a, b) => a.at.getTime() - b.at.getTime()),

    participants: resolveParticipants(file, participants),

    /** Canales oficiales con el nombre del streamer si lo es; si no, el login. */
    officialChannels: event.officialTwitch.map((login) => ({
      login,
      name: streamersById.get(login)?.name ?? login,
    })),
  };
});

export type ResolvedEvent = (typeof events)[number];

/** Eventos de una pestaña: en "todos", todos; en "otros", los que no tienen juego; si no, los de ese juego. */
export const eventsForTab = (tab: string) => (tab === 'todos' ? events : events.filter((e) => e.tab === tab));

if (errors.length > 0) {
  // Hace fallar el build con un mensaje legible: Cloudflare no publicará la versión rota.
  throw new Error(`La configuración no es válida:\n\n${errors.join('\n\n')}`);
}

/** Todos los streamers del registro como tarjetas, en orden alfabético. */
export const streamerCards: Participant[] = streamers
  .map((s) => ({ id: s.id, name: s.name, twitch: s.twitch, x: s.x, avatar: s.avatar, champions: [] }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

/** Categorías de Twitch de todos los juegos configurados: lo que no esté aquí va a "Otros". */
export const configuredCategories = [...new Set(games.flatMap((g) => g.twitchCategories))];

/** Todos los canales que hay que consultar en Twitch: streamers y canales oficiales. */
export const allTwitchLogins = [
  ...new Set([...streamers.map((s) => s.twitch), ...events.flatMap((e) => e.event.officialTwitch)]),
].sort();

export const twitchUrl = (login: string) => `https://www.twitch.tv/${login}`;
export const xUrl = (handle: string) => `https://x.com/${handle}`;

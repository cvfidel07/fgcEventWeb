import { z } from 'astro/zod';
import raw from '../../event.config.json';
import { addDays, zonedTimeToUtc } from '../lib/time';
import { configSchema } from './schema';

z.config(z.locales.es());

const parsed = configSchema.safeParse(raw);

if (!parsed.success) {
  // Hace fallar el build con un mensaje legible: Cloudflare no publicará la versión rota.
  throw new Error(`event.config.json no es válido:\n${z.prettifyError(parsed.error)}`);
}

const { event, participants } = parsed.data;

export { event };

/** Inicio y fin del evento (fin = medianoche tras endDate, en la zona del evento). */
export const eventWindow = {
  start: zonedTimeToUtc(event.startDate, '00:00', event.timezone),
  end: zonedTimeToUtc(addDays(event.endDate, 1), '00:00', event.timezone),
};

// Los actos sin hora se ordenan al principio de su día.
export const schedule = event.schedule
  .map((item) => ({ ...item, at: zonedTimeToUtc(item.date, item.time ?? '00:00', event.timezone) }))
  .sort((a, b) => a.at.getTime() - b.at.getTime());

export const sortedParticipants = [...participants].sort((a, b) =>
  a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
);

/** Canales oficiales con el nombre del participante si lo es; si no, el login. */
export const officialChannels = event.officialTwitch.map((login) => ({
  login,
  name: participants.find((p) => p.twitch === login)?.name ?? login,
}));

export const twitchUrl = (login: string) => `https://www.twitch.tv/${login}`;
export const xUrl = (handle: string) => `https://x.com/${handle}`;

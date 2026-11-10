import { z } from 'astro/zod';
import { titleFonts, type TitleFont } from './fonts';

const isoDate = z.iso.date({ error: 'Usa el formato AAAA-MM-DD' });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usa el formato HH:MM (24 h)');

const timezone = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat('es-ES', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { error: 'Zona horaria IANA no válida (p. ej. "Europe/Madrid")' },
);

/** Ids de juegos y eventos: salen del nombre del archivo. */
export const slug = z.string().regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones');

// Twitch admite logins de 4 a 25 caracteres; algunas cuentas antiguas tienen 3.
const twitchLogin = z
  .string()
  .regex(/^[A-Za-z0-9_]{3,25}$/, 'Login de Twitch no válido (solo letras, números y _)')
  .transform((s) => s.toLowerCase());

const xHandle = z
  .string()
  .transform((s) => s.replace(/^@/, ''))
  .pipe(z.string().regex(/^[A-Za-z0-9_]{1,15}$/, 'Usuario de Twitter no válido (sin @, máx. 15 caracteres)'));

const link = z.object({
  label: z.string().min(1),
  url: z.url({ error: 'Dirección no válida (tiene que empezar por https://)' }),
});

const scheduleItem = z.object({
  date: isoDate,
  // Opcional: sin hora (o con "") el acto se muestra solo con el día.
  time: z
    .union([hhmm, z.literal('')])
    .optional()
    .transform((t) => t || undefined),
  title: z.string().min(1),
});

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color hexadecimal como "#e8457c"');

/** Colores de un tema; los que falten toman el valor por defecto de la web (src/styles/global.css). */
const themeSchema = z.strictObject({
  /** "light" para temas de fondo claro: rótulos en color de texto y controles del navegador claros. */
  scheme: z.enum(['dark', 'light']).optional(),
  /** Fuente de los títulos de sección, parecida a la del logo (ver src/config/fonts.ts). */
  titleFont: z.enum(Object.keys(titleFonts) as [TitleFont, ...TitleFont[]]).optional(),
  accent: hexColor.optional(),
  /** Texto sobre el color de acento (botones rellenos). */
  accentInk: hexColor.optional(),
  bg: hexColor.optional(),
  surface: hexColor.optional(),
  surface2: hexColor.optional(),
  border: hexColor.optional(),
  text: hexColor.optional(),
  textMuted: hexColor.optional(),
  /** Resplandor de la cabecera, arriba a la derecha. Sin él, no hay. */
  glow: hexColor.optional(),
  /** Color del degradado de la cabecera, arriba a la izquierda. Sin él, el acento. */
  glowLeft: hexColor.optional(),
});

export type Theme = z.infer<typeof themeSchema>;

/** config/games/<id>.json */
export const gameSchema = z.strictObject({
  name: z.string().min(1),
  /** Posición en las pestañas (de menor a mayor). Sin él, el juego va al final, por nombre. */
  order: z.number().int().optional(),
  /** Imagen de fondo de la cabecera en su pestaña, desde public/ (p. ej. "/logos/2xko.png"). */
  headerImage: z.string().startsWith('/', 'Ruta dentro de public/, empezando por "/"').optional(),
  /** Opacidad de la imagen de la cabecera, de 0 a 1 (por defecto 0.22). */
  headerImageOpacity: z.number().min(0).max(1).optional(),
  /** Icono pequeño de su pestaña, desde public/ (p. ej. "/logos/2xko-icon.png"). */
  icon: z.string().startsWith('/', 'Ruta dentro de public/, empezando por "/"').optional(),
  theme: themeSchema.default({}),
  /** Aviso legal que exige su editora; se muestra al pie de su pestaña y de sus eventos. */
  legal: z.string().min(1).optional(),
  /** Ids de categoría de Twitch que cuentan como este juego. */
  twitchCategories: z.array(z.string().regex(/^\d+$/, 'Id de categoría de Twitch no válido')).min(1),
});

/** config/streamers/<login de twitch>.json */
export const streamerSchema = z.strictObject({
  name: z.string().min(1),
  twitch: twitchLogin,
  x: xHandle.optional(),
  avatar: z.url().optional(),
});

// Un participante es un streamer del registro o, si no tiene canal, uno "suelto" con sus datos.
const participantRef = z.strictObject({
  streamer: z.string().min(1),
  champions: z.array(z.string().min(1)).default([]),
});

const participantInline = z.strictObject({
  name: z.string().min(1),
  twitch: z
    .never({ error: 'Quien tiene Twitch va en config/streamers/<canal>.json y aquí se pone { "streamer": "<canal>" }' })
    .optional(),
  x: xHandle.optional(),
  avatar: z.url().optional(),
  champions: z.array(z.string().min(1)).default([]),
});

// Se valida contra una forma u otra según lleve "streamer", para dar errores concretos
// en vez del genérico de una unión.
const participantEntry = z.unknown().transform((value, ctx) => {
  const isRef = typeof value === 'object' && value !== null && 'streamer' in value;
  const parsed = (isRef ? participantRef : participantInline).safeParse(value);
  if (parsed.success) return parsed.data as z.output<typeof participantRef> | z.output<typeof participantInline>;
  for (const issue of parsed.error.issues) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
  }
  return z.NEVER;
});

/** config/events/<slug>.json */
export const eventFileSchema = z
  .object({
    event: z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      /** Id de un juego de config/games. Sin él, el evento va a la pestaña "Otros". */
      game: slug.optional(),
      /** Nombre libre del juego para los eventos de "Otros" (sin `game`), p. ej. "Marvel vs. Capcom 3". */
      gameName: z.string().min(1).optional(),
      startDate: isoDate,
      endDate: isoDate,
      timezone,
      location: z.string().min(1),
      format: z.string().optional(),
      /** Marca el evento como terminado: la cabecera muestra el cierre en lugar del calendario. */
      closed: z.boolean().default(false),
      closedMessage: z.string().min(1).default('¡Gracias a todos por participar! Nos vemos en el próximo evento.'),
      /** Uno o varios canales oficiales (texto o lista). */
      officialTwitch: z
        .union([twitchLogin, z.array(twitchLogin)])
        .optional()
        .transform((v) => (v === undefined ? [] : [v].flat())),
      /** Sustituye el color de acento del tema de su juego. */
      accentColor: hexColor.optional(),
      logo: z.string().optional(),
      /** Cada cuántos segundos consulta el navegador quién está en directo. */
      refreshSeconds: z.number().int().min(30).max(600).default(60),
      links: z.array(link).default([]),
      schedule: z.array(scheduleItem).default([]),
    }),
    /** Puede empezar vacía: los participantes se añaden después desde la página del evento. */
    participants: z.array(participantEntry).default([]),
  })
  .superRefine((cfg, ctx) => {
    // Solo si las dos fechas son válidas: si no, ya hay un error de formato.
    const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (isDate(cfg.event.startDate) && isDate(cfg.event.endDate) && cfg.event.endDate < cfg.event.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['event', 'endDate'],
        message: 'endDate no puede ser anterior a startDate',
      });
    }

    cfg.event.officialTwitch.forEach((login, i, all) => {
      if (all.indexOf(login) !== i) {
        ctx.addIssue({
          code: 'custom',
          path: ['event', 'officialTwitch', i],
          message: `"${login}" está repetido`,
        });
      }
    });
  });

export type Game = z.infer<typeof gameSchema> & { id: string };
export type Streamer = z.infer<typeof streamerSchema> & { id: string };
export type EventFile = z.infer<typeof eventFileSchema>;

/** Participante ya resuelto: lo que pinta la tarjeta, venga del registro o no. */
export interface Participant {
  id: string;
  name: string;
  twitch?: string;
  x?: string;
  avatar?: string;
  champions: string[];
}

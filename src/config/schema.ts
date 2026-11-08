import { z } from 'astro/zod';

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

// Twitch admite logins de 4 a 25 caracteres; algunas cuentas antiguas tienen 3.
const twitchLogin = z
  .string()
  .regex(/^[A-Za-z0-9_]{3,25}$/, 'Login de Twitch no válido (solo letras, números y _)')
  .transform((s) => s.toLowerCase());

const xHandle = z
  .string()
  .transform((s) => s.replace(/^@/, ''))
  .pipe(z.string().regex(/^[A-Za-z0-9_]{1,15}$/, 'Usuario de X no válido (sin @, máx. 15 caracteres)'));

const link = z.object({
  label: z.string().min(1),
  url: z.url(),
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

const participant = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'El id solo admite minúsculas, números y guiones'),
  name: z.string().min(1),
  twitch: twitchLogin.optional(),
  x: xHandle.optional(),
  champions: z.array(z.string().min(1)).default([]),
  avatar: z.url().optional(),
});

export const configSchema = z
  .object({
    event: z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      startDate: isoDate,
      endDate: isoDate,
      timezone,
      location: z.string().min(1),
      format: z.string().optional(),
      /** Uno o varios canales oficiales (texto o lista). */
      /** Marca el evento como terminado: la cabecera muestra el cierre en lugar del calendario. */
      closed: z.boolean().default(false),
      closedMessage: z.string().min(1).default('¡Gracias a todos por participar! Nos vemos en el próximo evento.'),
      officialTwitch: z
        .union([twitchLogin, z.array(twitchLogin)])
        .optional()
        .transform((v) => (v === undefined ? [] : [v].flat())),
      accentColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color hexadecimal como "#e8457c"')
        .optional(),
      logo: z.string().optional(),
      /** Cada cuántos segundos consulta el navegador quién está en directo. */
      refreshSeconds: z.number().int().min(30).max(600).default(60),
      links: z.array(link).default([]),
      schedule: z.array(scheduleItem).default([]),
    }),
    participants: z.array(participant).min(1, 'Debe haber al menos un participante'),
  })
  .superRefine((cfg, ctx) => {
    cfg.event.officialTwitch.forEach((login, i, all) => {
      if (all.indexOf(login) !== i) {
        ctx.addIssue({
          code: 'custom',
          path: ['event', 'officialTwitch', i],
          message: `"${login}" está repetido`,
        });
      }
    });

    if (cfg.event.endDate < cfg.event.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['event', 'endDate'],
        message: 'endDate no puede ser anterior a startDate',
      });
    }

    const seen = { id: new Set<string>(), twitch: new Set<string>() };
    cfg.participants.forEach((p, i) => {
      for (const key of ['id', 'twitch'] as const) {
        const value = p[key];
        if (value === undefined) continue;
        if (seen[key].has(value)) {
          ctx.addIssue({
            code: 'custom',
            path: ['participants', i, key],
            message: `"${value}" está repetido`,
          });
        }
        seen[key].add(value);
      }
    });
  });

export type EventConfig = z.infer<typeof configSchema>;
export type Participant = EventConfig['participants'][number];

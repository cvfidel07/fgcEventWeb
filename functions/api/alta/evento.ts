// POST /api/alta/evento: propuesta de un evento. Abre una pull request con config/events/<slug>.json,
// sin participantes: se añaden después desde la página del evento.
import { z } from 'astro/zod';
import { eventFileSchema } from '../../../src/config/schema';
import type { EventRequest } from '../../../src/lib/forms';
import { getUsers } from '../../../server/twitch';
import { branchExists, openPullRequest } from '../../../server/github';
import {
  FormError,
  contactFrom,
  dryRun,
  failure,
  formatJson,
  friendlyError,
  guard,
  isDryRun,
  list,
  loadRegistry,
  notifyDiscord,
  quote,
  readBody,
  requireGitHub,
  respond,
  slugify,
  text,
  twitchLoginFrom,
  type FormsEnv,
} from '../../../server/forms';

z.config(z.locales.es());

export const onRequestPost: PagesFunction<FormsEnv> = async ({ request, env, waitUntil }) => {
  try {
    const body = (await readBody(request)) as Partial<Record<keyof EventRequest, unknown>>;
    requireGitHub(env);
    const contact = contactFrom(body.contact);
    await guard(request, env, body.token);
    const registry = await loadRegistry(env, request);

    const name = text(body.name, 80);
    const gameId = text(body.game, 60);
    const otherGame = gameId === 'otro';
    if (!otherGame && !registry.games.some((g) => g.id === gameId)) throw new FormError('Elige el juego del evento.');
    const gameName = otherGame ? text(body.gameName, 60) : '';

    // Canales oficiales: sin vacíos ni repetidos, y todos tienen que existir en Twitch.
    const official = [
      ...new Set(list<string>(body.officialTwitch, 10, 'canales oficiales').map((l) => twitchLoginFrom(text(l, 100)).toLowerCase()).filter(Boolean)),
    ];
    const users = official.length ? await getUsers(env, official) : {};
    const missing = official.filter((l) => !users[l]);
    if (missing.length) throw new FormError(`Estos canales no existen en Twitch: ${missing.join(', ')}.`);

    const links = list<{ label?: unknown; url?: unknown }>(body.links, 20, 'enlaces')
      .map((l) => ({ label: text(l?.label, 40), url: text(l?.url, 500) }))
      .filter((l) => l.label || l.url);
    const schedule = list<{ date?: unknown; time?: unknown; title?: unknown }>(body.schedule, 30, 'fechas clave')
      .map((s) => ({ date: text(s?.date, 10), time: text(s?.time, 5), title: text(s?.title, 80) }))
      .filter((s) => s.date || s.title)
      .map((s) => ({ date: s.date, ...(s.time && { time: s.time }), title: s.title }));

    // Solo lo que se ha rellenado: el resto lo completa el esquema con sus valores por defecto.
    const description = text(body.description, 300);
    const format = text(body.format, 80);
    const event = {
      name,
      ...(description && { description }),
      ...(otherGame ? (gameName ? { gameName } : {}) : { game: gameId }),
      startDate: text(body.startDate, 10),
      endDate: text(body.endDate, 10),
      timezone: text(body.timezone, 60) || 'Europe/Madrid',
      location: text(body.location, 80),
      ...(format && { format }),
      ...(official.length && { officialTwitch: official.length === 1 ? official[0] : official }),
      ...(links.length && { links }),
      ...(schedule.length && { schedule }),
    };
    const file = { event, participants: [] };
    const parsed = eventFileSchema.safeParse(file);
    if (!parsed.success) throw new FormError(friendlyError(parsed.error));

    // Slug a partir del nombre; si ya existe, se le añade el año.
    const base = slugify(name);
    if (!base) throw new FormError('El nombre del evento necesita letras o números.');
    const year = event.startDate.slice(0, 4);
    const taken = async (s: string) => registry.events.includes(s) || (!isDryRun(env) && (await branchExists(env, `alta/evento-${s}`)));
    let slug = base;
    if (await taken(slug)) slug = base.endsWith(year) ? '' : `${base}-${year}`;
    if (!slug || (await taken(slug))) throw new FormError('Ya existe (o está pendiente) un evento con ese nombre.', 409);

    const files = [{ path: `config/events/${slug}.json`, content: formatJson(file) }];
    const title = `Alta de evento: ${name}`;
    const comment = text(body.comment, 1000);
    const summary = [
      `- **Evento:** ${name} (\`/eventos/${slug}\`)`,
      `- **Juego:** ${otherGame ? `Otros${gameName ? ` (${gameName})` : ''}` : registry.games.find((g) => g.id === gameId)?.name}`,
      `- **Fechas:** ${event.startDate} → ${event.endDate} (${event.timezone})`,
      `- **Lugar:** ${event.location}`,
    ];
    const prBody = ['Solicitud enviada desde el formulario de eventos.', '', ...summary, '', `**Contacto:** ${contact}`, ...quote(comment)].join('\n');

    if (isDryRun(env)) return dryRun(title, prBody, files);
    const url = await openPullRequest(env, { branch: `alta/evento-${slug}`, title, body: prBody, files });
    waitUntil(notifyDiscord(env, { title, url, summary, contact, comment }));

    return respond({
      ok: true,
      message: `¡Gracias! "${name}" está enviado y aparecerá en la web cuando se revise. Después podréis apuntar a los participantes desde su página.`,
    });
  } catch (err) {
    return failure(err, 'Ya hay una solicitud pendiente para ese evento.');
  }
};

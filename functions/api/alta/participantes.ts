// POST /api/alta/participantes: añade participantes a un evento publicado. Abre una pull request
// que cambia config/events/<slug>.json y da de alta a los streamers que aún no estén.
import { z } from 'astro/zod';
import { eventFileSchema, streamerSchema } from '../../../src/config/schema';
import type { ParticipantsRequest } from '../../../src/lib/forms';
import { getUsers } from '../../../server/twitch';
import { getFile, openPullRequest, type RepoFile } from '../../../server/github';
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
  text,
  twitchLoginFrom,
  twitchName,
  uniqueBranch,
  xHandleFrom,
  type FormsEnv,
} from '../../../server/forms';

z.config(z.locales.es());

const MAX_PARTICIPANTS = 50;

type Entry = { streamer: string } | { name: string; x?: string };

/** Id con el que el build detecta participantes repetidos (ver src/config/index.ts). */
const entryId = (p: Entry) => ('streamer' in p ? p.streamer : `sin-canal-${p.name.toLowerCase()}`);

export const onRequestPost: PagesFunction<FormsEnv> = async ({ request, env, waitUntil }) => {
  try {
    const body = await readBody(request);
    if (!env.GITHUB_TOKEN && isDryRun(env)) throw new FormError('En modo de prueba hace falta GITHUB_TOKEN para leer el evento.', 500);
    requireGitHub(env);
    const contact = contactFrom(body.contact);
    await guard(request, env, body.token);

    const registry = await loadRegistry(env, request);
    const slug = text(body.event, 80);
    if (!registry.events.includes(slug)) throw new FormError('Ese evento no existe.', 404);

    const raw = list<ParticipantsRequest['participants'][number]>(body.participants, MAX_PARTICIPANTS, 'participantes');

    // Canales de Twitch que no están en el registro: se comprueban todos de una vez.
    const loginOf = (p: (typeof raw)[number]) => {
      const chosen = text(p?.streamer, 30).toLowerCase();
      if (chosen && registry.streamers.includes(chosen)) return chosen;
      return twitchLoginFrom(text(p?.twitch, 100)).toLowerCase();
    };
    const toCheck = [...new Set(raw.map(loginOf).filter((l) => l && !registry.streamers.includes(l)))];
    const users = toCheck.length ? await getUsers(env, toCheck) : {};
    const missing = toCheck.filter((l) => !users[l]);
    if (missing.length) throw new FormError(`Estos canales no existen en Twitch: ${missing.join(', ')}.`);

    const added: Entry[] = [];
    const newStreamers: { login: string; streamer: z.input<typeof streamerSchema> }[] = [];
    for (const p of raw) {
      const name = text(p?.name, 60);
      const login = loginOf(p);
      const x = xHandleFrom(text(p?.x, 100));
      if (!name && !login) continue;

      if (login) {
        if (users[login] && !newStreamers.some((s) => s.login === login)) {
          newStreamers.push({
            login,
            streamer: { name: name || users[login].displayName, twitch: twitchName(users[login].displayName, login), ...(x && { x }) },
          });
        }
        added.push({ streamer: login });
      } else {
        added.push({ name, ...(x && { x }) });
      }
    }
    if (added.length === 0) throw new FormError('Añade al menos un participante.');

    const current = await getFile(env, `config/events/${slug}.json`);
    const file = JSON.parse(current.content) as { event: { name: string }; participants: Entry[] };
    const present = new Set(file.participants.map(entryId));
    const label = (p: Entry) => ('streamer' in p ? p.streamer : p.name);
    const already = added.filter((p) => present.has(entryId(p)));
    if (already.length) throw new FormError(`Ya participan en el evento: ${already.map(label).join(', ')}.`, 409);
    const unique = added.filter((p, i) => added.findIndex((q) => entryId(q) === entryId(p)) === i);

    file.participants.push(...unique);
    const parsed = eventFileSchema.safeParse(file);
    if (!parsed.success) throw new FormError(friendlyError(parsed.error));
    for (const { login, streamer } of newStreamers) {
      const check = streamerSchema.safeParse(streamer);
      if (!check.success) throw new FormError(`${login}: ${friendlyError(check.error)}`);
    }

    const files: RepoFile[] = [
      { path: current.path, content: formatJson(file), sha: current.sha },
      ...newStreamers.map(({ login, streamer }) => ({ path: `config/streamers/${login}.json`, content: formatJson(streamer) })),
    ];

    const eventName = file.event.name;
    const title = `Participantes para ${eventName}: ${unique.map(label).join(', ')}`.slice(0, 200);
    const comment = text(body.comment, 1000);
    const summary = [
      `- **Evento:** ${eventName} (\`/eventos/${slug}\`)`,
      `- **Participantes nuevos:** ${unique.map(label).join(', ')}`,
      ...(newStreamers.length ? [`- **Streamers nuevos en el registro:** ${newStreamers.map((s) => s.login).join(', ')}`] : []),
    ];
    const prBody = ['Solicitud enviada desde el formulario de participantes.', '', ...summary, '', `**Contacto:** ${contact}`, ...quote(comment)].join('\n');

    if (isDryRun(env)) return dryRun(title, prBody, files);
    const url = await openPullRequest(env, { branch: uniqueBranch(`alta/participantes-${slug}`), title, body: prBody, files });
    waitUntil(notifyDiscord(env, { title, url, summary, contact, comment }));

    return respond({
      ok: true,
      message: `¡Gracias! ${unique.length === 1 ? 'El participante aparecerá' : `Los ${unique.length} participantes aparecerán`} en el evento cuando se revise la solicitud.`,
    });
  } catch (err) {
    return failure(err, 'Ya hay una solicitud pendiente igual.');
  }
};

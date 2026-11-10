// POST /api/alta/cuenta: añade el canal de Twitch o el Twitter que le falta a un participante de un
// evento. Abre una pull request que:
// - a un participante sin canal le pone Twitch: lo da de alta como streamer (config/streamers/,
//   salvo que ya esté) y en el evento pasa a ser una referencia a ese streamer;
// - a un participante sin canal le pone solo Twitter: lo guarda en su entrada del evento;
// - a un streamer sin Twitter se lo pone en su archivo de config/streamers/ (en toda la web). Es lo
//   único que se puede hacer sin evento, desde las tarjetas de las pestañas.
import type { z } from 'astro/zod';
import { eventFileSchema, streamerSchema } from '../../../src/config/schema';
import type { AccountRequest } from '../../../src/lib/forms';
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
  loadRegistry,
  notifyDiscord,
  quote,
  readBody,
  requireGitHub,
  respond,
  slugify,
  text,
  twitchLoginFrom,
  twitchName,
  uniqueBranch,
  xHandleFrom,
  type FormsEnv,
} from '../../../server/forms';

type Entry = { streamer: string; champions?: string[] } | { name: string; x?: string };
type StreamerFile = z.input<typeof streamerSchema>;

/** Id con el que el build identifica a cada participante (ver src/config/index.ts). */
const entryId = (p: Entry) => ('streamer' in p ? p.streamer : `sin-canal-${p.name.toLowerCase()}`);

export const onRequestPost: PagesFunction<FormsEnv> = async ({ request, env, waitUntil }) => {
  try {
    const body = (await readBody(request)) as Partial<AccountRequest>;
    if (!env.GITHUB_TOKEN && isDryRun(env)) throw new FormError('En modo de prueba hace falta GITHUB_TOKEN para leer el evento.', 500);
    requireGitHub(env);
    const contact = contactFrom(body.contact);
    await guard(request, env, body.token);

    const registry = await loadRegistry(env, request);
    // Sin evento: un streamer desde las pestañas (solo puede faltarle el Twitter).
    const slug = text(body.event, 80);
    if (slug && !registry.events.includes(slug)) throw new FormError('Ese evento no existe.', 404);

    const login = twitchLoginFrom(text(body.twitch, 100)).toLowerCase();
    const x = xHandleFrom(text(body.x, 100));
    if (!login && !x) throw new FormError('Escribe el canal de Twitch o el usuario de Twitter.');

    const id = text(body.participant, 100);
    let file: { event: { name: string }; participants: Entry[] } | null = null;
    let eventFile: RepoFile | null = null;
    let entry: Entry;
    let index = -1;
    if (slug) {
      eventFile = await getFile(env, `config/events/${slug}.json`);
      file = JSON.parse(eventFile.content) as { event: { name: string }; participants: Entry[] };
      index = file.participants.findIndex((p) => entryId(p) === id);
      if (index === -1) throw new FormError('Esa persona ya no está en el evento. Recarga la página.', 404);
      entry = file.participants[index];
    } else {
      if (!registry.streamers.includes(id)) throw new FormError('Ese streamer no existe. Recarga la página.', 404);
      entry = { streamer: id };
    }

    const files: RepoFile[] = [];
    const changes: string[] = [];
    let who: string;

    if ('streamer' in entry) {
      // Streamer del registro: ya tiene Twitch; solo se le puede poner el Twitter.
      who = entry.streamer;
      if (login) throw new FormError(`${who} ya tiene canal de Twitch.`);
      const path = `config/streamers/${entry.streamer}.json`;
      const current = await getFile(env, path);
      const streamer = JSON.parse(current.content) as StreamerFile;
      who = streamer.name;
      if (streamer.x) throw new FormError(`${who} ya tiene Twitter (@${streamer.x}).`, 409);
      streamer.x = x;
      const check = streamerSchema.safeParse(streamer);
      if (!check.success) throw new FormError(friendlyError(check.error));
      files.push({ path, content: formatJson(streamer), sha: current.sha });
      changes.push(`Twitter @${x} (en toda la web)`);
    } else if (file && eventFile) {
      who = entry.name;
      if (x && entry.x) throw new FormError(`${who} ya tiene Twitter (@${entry.x}).`, 409);

      if (login) {
        // Pasa a ser un streamer del registro.
        if (file.participants.some((p, i) => i !== index && entryId(p) === login)) {
          throw new FormError(`El canal ${login} ya participa en el evento con otro nombre.`, 409);
        }
        if (registry.streamers.includes(login)) {
          changes.push(`Twitch ${login} (ya estaba en la web)`);
        } else {
          const users = await getUsers(env, [login]);
          const user = users[login];
          if (!user) throw new FormError(`El canal ${login} no existe en Twitch.`);
          const handle = x || entry.x;
          const streamer: StreamerFile = { name: who, twitch: twitchName(user.displayName, login), ...(handle && { x: handle }) };
          const check = streamerSchema.safeParse(streamer);
          if (!check.success) throw new FormError(friendlyError(check.error));
          files.push({ path: `config/streamers/${login}.json`, content: formatJson(streamer) });
          changes.push(`Twitch ${login} (nuevo streamer en la web)`);
          if (x) changes.push(`Twitter @${x}`);
        }
        file.participants[index] = { streamer: login };
      } else {
        file.participants[index] = { ...entry, x };
        changes.push(`Twitter @${x}`);
      }

      const parsed = eventFileSchema.safeParse(file);
      if (!parsed.success) throw new FormError(friendlyError(parsed.error));
      files.unshift({ path: eventFile.path, content: formatJson(file), sha: eventFile.sha });
    } else {
      throw new FormError('Esa persona ya no está en el evento. Recarga la página.', 404);
    }

    const eventName = file?.event.name;
    const title = `Cuentas de ${who}${eventName ? ` en ${eventName}` : ''}: ${changes.join(', ')}`.slice(0, 200);
    const comment = text(body.comment, 1000);
    const summary = [
      ...(eventName ? [`- **Evento:** ${eventName} (\`/eventos/${slug}\`)`] : []),
      `- **${eventName ? 'Participante' : 'Streamer'}:** ${who}`,
      ...changes.map((c) => `- **Añade:** ${c}`),
    ];
    const prBody = [`Solicitud enviada desde el botón de añadir cuenta de ${eventName ? 'un participante' : 'un streamer'}.`, '', ...summary, '', `**Contacto:** ${contact}`, ...quote(comment)].join('\n');

    if (isDryRun(env)) return dryRun(title, prBody, files);
    const url = await openPullRequest(env, { branch: uniqueBranch(`alta/cuenta-${slug || 'streamer'}-${slugify(who).slice(0, 30)}`), title, body: prBody, files });
    waitUntil(notifyDiscord(env, { title, url, summary, contact, comment }));

    return respond({ ok: true, message: `¡Gracias! Las cuentas de ${who} aparecerán cuando se revise la solicitud.` });
  } catch (err) {
    return failure(err, 'Ya hay una solicitud pendiente igual.');
  }
};

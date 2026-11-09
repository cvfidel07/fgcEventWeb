// POST /api/alta/streamers: alta de uno o varios streamers. Abre una sola pull request con un
// config/streamers/<canal>.json por cada uno para que el admin la revise.
import { z } from 'astro/zod';
import { streamerSchema } from '../../../src/config/schema';
import type { StreamersRequest } from '../../../src/lib/forms';
import { getUsers } from '../../../server/twitch';
import { openPullRequest } from '../../../server/github';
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

const MAX_STREAMERS = 50;

export const onRequestPost: PagesFunction<FormsEnv> = async ({ request, env, waitUntil }) => {
  try {
    const body = await readBody(request);
    requireGitHub(env);
    const contact = contactFrom(body.contact);
    await guard(request, env, body.token);

    // Sin canales vacíos ni repetidos (el último gana).
    const entries = new Map<string, StreamersRequest['streamers'][number]>();
    for (const s of list<StreamersRequest['streamers'][number]>(body.streamers, MAX_STREAMERS, 'streamers')) {
      const login = twitchLoginFrom(text(s?.twitch, 100)).toLowerCase();
      if (login) entries.set(login, s);
    }
    if (entries.size === 0) throw new FormError('Añade al menos un canal de Twitch.');
    const logins = [...entries.keys()];

    const registry = await loadRegistry(env, request);
    const known = logins.filter((l) => registry.streamers.includes(l));
    if (known.length) throw new FormError(`Ya están en FGC España Live: ${known.join(', ')}.`, 409);

    const users = await getUsers(env, logins);
    const missing = logins.filter((l) => !users[l]);
    if (missing.length) throw new FormError(`Estos canales no existen en Twitch: ${missing.join(', ')}.`);

    const streamers = logins.map((login) => {
      const entry = entries.get(login)!;
      const user = users[login];
      const x = xHandleFrom(text(entry.x, 100));
      const streamer = { name: text(entry.name, 60) || user.displayName, twitch: twitchName(user.displayName, login), ...(x && { x }) };
      const parsed = streamerSchema.safeParse(streamer);
      if (!parsed.success) throw new FormError(`${login}: ${friendlyError(parsed.error)}`);
      return { login, streamer };
    });

    const names = streamers.map((s) => s.streamer.name);
    const title = names.length === 1 ? `Alta de streamer: ${names[0]}` : `Alta de ${names.length} streamers: ${names.join(', ')}`.slice(0, 200);
    const files = streamers.map(({ login, streamer }) => ({ path: `config/streamers/${login}.json`, content: formatJson(streamer) }));
    const comment = text(body.comment, 1000);
    const summary = streamers.map(
      ({ login, streamer }) => `- **${streamer.name}**: https://www.twitch.tv/${login}${streamer.x ? ` · https://x.com/${streamer.x}` : ''}`,
    );
    const prBody = ['Solicitud enviada desde el formulario de alta de streamers.', '', ...summary, '', `**Contacto:** ${contact}`, ...quote(comment)].join('\n');

    if (isDryRun(env)) return dryRun(title, prBody, files);
    const url = await openPullRequest(env, { branch: uniqueBranch(`alta/streamers-${logins[0]}`), title, body: prBody, files });
    waitUntil(notifyDiscord(env, { title, url, summary, contact, comment }));

    return respond({
      ok: true,
      message:
        names.length === 1
          ? `¡Gracias! La solicitud para ${names[0]} está enviada y aparecerá en la web cuando se revise.`
          : `¡Gracias! La solicitud para ${names.length} streamers está enviada y aparecerán en la web cuando se revise.`,
    });
  } catch (err) {
    return failure(err, 'Ya hay una solicitud pendiente igual.');
  }
};

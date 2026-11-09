// Rehace las solicitudes de participantes pendientes sobre el main actual.
//
// Cada solicitud añade participantes al final de la lista de un evento. Si hay dos pendientes del
// mismo evento, al fusionar una la otra queda en conflicto (las dos tocan el mismo sitio). Este
// script, que lanza la acción "Rehacer solicitudes de participantes" tras cada cambio en main,
// vuelve a crear cada rama alta/participantes-* desde main con los mismos participantes añadidos.
//
// Uso: node scripts/rehacer-participantes.mjs (necesita git y gh con GH_TOKEN).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { formatJson } from '../server/json-format.ts';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts });
const git = (...args) => run('git', args).trim();
/** Contenido de un archivo en una revisión, o null si no existe. */
const show = (rev, path) => {
  try {
    return run('git', ['show', `${rev}:${path}`], { stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
};
/** Mismo id que usa el build para detectar participantes repetidos (src/config/index.ts). */
const key = (p) => ('streamer' in p ? p.streamer : `sin-canal-${p.name.toLowerCase()}`);

const prs = JSON.parse(run('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,headRefName']));
const pending = prs.filter((pr) => pr.headRefName.startsWith('alta/participantes-'));
console.log(`${pending.length} solicitudes de participantes abiertas.`);

git('fetch', 'origin', 'main');
const main = git('rev-parse', 'origin/main');

for (const pr of pending) {
  const branch = pr.headRefName;
  const label = `#${pr.number} (${branch})`;
  git('fetch', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`);
  const head = `origin/${branch}`;
  const base = git('merge-base', 'origin/main', head);
  if (base === main) {
    console.log(`${label}: ya está al día.`);
    continue;
  }

  const changed = git('diff', '--name-only', base, head).split('\n').filter(Boolean);
  const unexpected = changed.filter((f) => !/^config\/(events|streamers)\/[^/]+\.json$/.test(f));
  const events = changed.filter((f) => f.startsWith('config/events/'));
  if (unexpected.length || events.length !== 1) {
    console.log(`${label}: cambios que no son de una solicitud de participantes; se deja como está.`);
    continue;
  }

  git('checkout', '--quiet', '-B', 'rehacer', 'origin/main');

  // Participantes que añadía la solicitud, sobre la lista que hay ahora en main.
  const [eventPath] = events;
  const before = JSON.parse(show(base, eventPath));
  const after = JSON.parse(show(head, eventPath));
  const current = show('origin/main', eventPath);
  if (current === null) {
    console.log(`${label}: el evento ya no existe en main; se deja como está.`);
    continue;
  }
  const now = JSON.parse(current);
  const had = new Set(before.participants.map(key));
  const present = new Set(now.participants.map(key));
  const added = after.participants.filter((p) => !had.has(key(p)) && !present.has(key(p)));
  now.participants.push(...added);
  writeFileSync(eventPath, formatJson(now));

  // Streamers nuevos de la solicitud, salvo los que ya estén en main.
  for (const file of changed.filter((f) => f.startsWith('config/streamers/'))) {
    if (show('origin/main', file) === null) writeFileSync(file, show(head, file));
  }

  if (!git('status', '--porcelain', '--', 'config')) {
    console.log(`${label}: todos sus participantes ya están en main; se cierra.`);
    run('gh', ['pr', 'close', String(pr.number), '--delete-branch', '--comment', 'Todos estos participantes ya están en el evento.']);
    continue;
  }

  // Antes de publicar la rama rehecha, se comprueba que la web sigue construyendo.
  try {
    run('npm', ['run', 'build'], { stdio: 'ignore', shell: process.platform === 'win32' });
  } catch {
    console.log(`${label}: la versión rehecha no pasa el build; se deja como está.`);
    git('checkout', '--quiet', '--', '.');
    git('clean', '--quiet', '-fd', 'config');
    continue;
  }

  git('add', 'config');
  run('git', [
    '-c', 'user.name=github-actions[bot]',
    '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit', '--quiet', '-m', `Rehace la solicitud #${pr.number} sobre main`,
  ]);
  git('push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${branch}`);
  console.log(`${label}: rehecha sobre main.`);
}

// Rehace las solicitudes de participantes y de cuentas pendientes sobre el main actual.
//
// Las solicitudes de participantes añaden participantes al final de la lista de un evento, y las de
// cuentas cambian la entrada de un participante (o el archivo de un streamer). Si hay dos pendientes
// del mismo evento, al fusionar una la otra puede quedar en conflicto (tocan el mismo sitio). Este
// script, que lanza la acción "Rehacer solicitudes de participantes" tras cada cambio en main,
// vuelve a crear cada rama alta/participantes-* y alta/cuenta-* desde main con los mismos cambios.
//
// Uso: node scripts/rehacer-participantes.mjs (necesita git y gh con GH_TOKEN).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { formatJson } from '../server/json-format.ts';

const PREFIXES = ['alta/participantes-', 'alta/cuenta-'];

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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Cambios de la solicitud que no se pueden rehacer sin pisar algo que ha cambiado en main. */
class Clash extends Error {}

/** Vuelve a aplicar sobre main los cambios del evento entre `base` y `head`. */
function redoEvent(path, base, head) {
  const before = JSON.parse(show(base, path));
  const after = JSON.parse(show(head, path));
  const current = show('origin/main', path);
  if (current === null) throw new Clash('el evento ya no existe en main');
  const now = JSON.parse(current);

  // Entradas cambiadas (p. ej. un participante sin canal que pasa a ser streamer).
  const replaced = [];
  before.participants.forEach((old, i) => {
    const updated = after.participants[i];
    if (updated && !same(old, updated)) replaced.push({ old, updated });
  });
  for (const { old, updated } of replaced) {
    const at = now.participants.findIndex((p) => key(p) === key(old));
    if (at !== -1 && same(now.participants[at], updated)) continue;
    if (at === -1 || !same(now.participants[at], old)) throw new Clash(`${key(old)} ha cambiado en main`);
    if (now.participants.some((p, i) => i !== at && key(p) === key(updated))) throw new Clash(`${key(updated)} ya está en el evento`);
    now.participants[at] = updated;
  }

  // Participantes añadidos al final, salvo los que ya estén.
  const had = new Set(before.participants.map(key));
  const present = new Set(now.participants.map(key));
  const added = after.participants.slice(before.participants.length).filter((p) => !had.has(key(p)) && !present.has(key(p)));
  now.participants.push(...added);
  writeFileSync(path, formatJson(now));
}

/** Streamer nuevo o cambiado: se copia si main no lo ha tocado. */
function redoStreamer(path, base, head) {
  const now = show('origin/main', path);
  const wanted = show(head, path);
  if (now === wanted) return;
  if (now !== null && now !== show(base, path)) throw new Clash(`${path} ha cambiado en main`);
  writeFileSync(path, wanted);
}

const prs = JSON.parse(run('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,headRefName']));
const pending = prs.filter((pr) => PREFIXES.some((p) => pr.headRefName.startsWith(p)));
console.log(`${pending.length} solicitudes de participantes o cuentas abiertas.`);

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
  if (unexpected.length || events.length > 1 || changed.some((f) => show(head, f) === null)) {
    console.log(`${label}: cambios que no son de una solicitud de participantes o cuentas; se deja como está.`);
    continue;
  }

  git('checkout', '--quiet', '-B', 'rehacer', 'origin/main');
  const undo = () => {
    git('checkout', '--quiet', '--', '.');
    git('clean', '--quiet', '-fd', 'config');
  };

  try {
    for (const path of events) redoEvent(path, base, head);
    for (const path of changed.filter((f) => f.startsWith('config/streamers/'))) redoStreamer(path, base, head);
  } catch (err) {
    if (!(err instanceof Clash)) throw err;
    console.log(`${label}: ${err.message}; se deja como está.`);
    undo();
    continue;
  }

  if (!git('status', '--porcelain', '--', 'config')) {
    console.log(`${label}: todos sus cambios ya están en main; se cierra.`);
    run('gh', ['pr', 'close', String(pr.number), '--delete-branch', '--comment', 'Estos cambios ya están en la web.']);
    continue;
  }

  // Antes de publicar la rama rehecha, se comprueba que la web sigue construyendo.
  try {
    run('npm', ['run', 'build'], { stdio: 'ignore', shell: process.platform === 'win32' });
  } catch {
    console.log(`${label}: la versión rehecha no pasa el build; se deja como está.`);
    undo();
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

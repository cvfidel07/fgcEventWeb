// Cliente mínimo de la API de GitHub para abrir pull requests con archivos nuevos o cambiados.
// El token (GITHUB_TOKEN) solo vive en el servidor: necesita permiso de escritura en el
// contenido y en las pull requests de este repositorio, y nada más.

export interface GitHubEnv {
  GITHUB_TOKEN?: string;
  /** "propietario/repositorio". */
  GITHUB_REPO?: string;
}

export class BranchExistsError extends Error {
  name = 'BranchExistsError';
}

export interface RepoFile {
  path: string;
  content: string;
  /** Solo para cambiar un archivo que ya existe: su sha en main. */
  sha?: string;
}

async function api(env: GitHubEnv, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fgc-espana-live',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

async function ok(res: Response, what: string): Promise<Response> {
  if (!res.ok) throw new Error(`GitHub ${what}: HTTP ${res.status} ${await res.text()}`);
  return res;
}

/** UTF-8 a base64 (la API de contenidos de GitHub lo pide así). */
function toBase64(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(base64: string): string {
  const binary = atob(base64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export async function branchExists(env: GitHubEnv, branch: string): Promise<boolean> {
  const res = await api(env, `/git/ref/heads/${branch}`);
  if (res.status === 404) return false;
  await ok(res, 'consultar rama');
  return true;
}

/** Lee un archivo de main (contenido y sha, que hace falta para cambiarlo). */
export async function getFile(env: GitHubEnv, path: string): Promise<RepoFile> {
  const res = await ok(await api(env, `/contents/${path}?ref=main`), `leer ${path}`);
  const file = (await res.json()) as { content: string; sha: string };
  return { path, content: fromBase64(file.content), sha: file.sha };
}

/**
 * Crea la rama desde main, escribe los archivos (los nuevos sin sha; si alguno ya existe, falla) y
 * abre la pull request. Devuelve su URL. Si algo falla a medias, borra la rama para no dejar restos.
 */
export async function openPullRequest(
  env: GitHubEnv,
  pr: { branch: string; title: string; body: string; files: RepoFile[] },
): Promise<string> {
  const main = (await (await ok(await api(env, '/git/ref/heads/main'), 'leer main')).json()) as { object: { sha: string } };

  const created = await api(env, '/git/refs', {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${pr.branch}`, sha: main.object.sha }),
  });
  if (created.status === 422) throw new BranchExistsError(pr.branch);
  await ok(created, 'crear rama');

  try {
    for (const file of pr.files) {
      await ok(
        await api(env, `/contents/${file.path}`, {
          method: 'PUT',
          body: JSON.stringify({
            message: `${pr.title}: ${file.path}`,
            content: toBase64(file.content),
            branch: pr.branch,
            ...(file.sha && { sha: file.sha }),
          }),
        }),
        `escribir ${file.path}`,
      );
    }
    const res = await ok(
      await api(env, '/pulls', {
        method: 'POST',
        body: JSON.stringify({ title: pr.title, head: pr.branch, base: 'main', body: pr.body }),
      }),
      'abrir pull request',
    );
    return ((await res.json()) as { html_url: string }).html_url;
  } catch (err) {
    await api(env, `/git/refs/heads/${pr.branch}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}

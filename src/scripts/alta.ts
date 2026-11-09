// Modales de los formularios de alta: abrir y cerrar, captcha de Turnstile, listas de filas
// dinámicas y envío en JSON a su Function (/api/alta/*).
import type { FormResponse } from '../lib/forms';

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  getResponse(id: string): string | undefined;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

// El script de Turnstile solo se carga al abrir el primer formulario.
let turnstileReady: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  turnstileReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      turnstileReady = null;
      reject(new Error('turnstile'));
    };
    document.head.append(script);
  });
  return turnstileReady;
}

export interface ModalForm {
  /** Datos propios del formulario, o un texto con lo que falta. */
  collect(form: HTMLFormElement): Record<string, unknown> | string;
  /** Deja el formulario como recién abierto (tras un envío correcto). */
  reset?(): void;
  /** Al abrir la modal. */
  onOpen?(): void;
}

const field = (form: HTMLFormElement, name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim() ?? '';

/** Prepara una modal [data-alta-modal] con su formulario. */
export function setupModal(dialog: HTMLDialogElement, handlers: ModalForm): void {
  const form = dialog.querySelector<HTMLFormElement>('form')!;
  const result = dialog.querySelector<HTMLElement>('[data-alta-result]')!;
  const submit = dialog.querySelector<HTMLButtonElement>('[data-alta-submit]')!;
  const captcha = dialog.querySelector<HTMLElement>('[data-alta-captcha]')!;
  let widget: string | null = null;

  const show = (message: string, state: 'ok' | 'error') => {
    result.textContent = message;
    result.dataset.state = state;
    result.hidden = false;
    result.scrollIntoView({ block: 'nearest' });
  };

  dialog.addEventListener('alta:open', () => {
    result.hidden = true;
    handlers.onOpen?.();
    if (widget === null) {
      loadTurnstile()
        .then((t) => {
          widget ??= t.render(captcha, {
            sitekey: captcha.dataset.sitekey,
            theme: document.body.dataset.scheme === 'light' ? 'light' : 'dark',
            language: 'es',
            size: 'flexible',
          });
        })
        .catch(() => show('No se ha podido cargar la comprobación anti-bots. Revisa tu conexión.', 'error'));
    }
  });

  // Cerrar: botón ✕, "Cancelar" o clic fuera del cuadro.
  dialog.querySelectorAll('[data-alta-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = handlers.collect(form);
    if (typeof data === 'string') return show(data, 'error');

    const token = widget !== null ? window.turnstile?.getResponse(widget) : '';
    if (!token) return show('Espera a que termine la comprobación anti-bots (abajo) y vuelve a enviar.', 'error');

    submit.disabled = true;
    result.hidden = true;
    let response: FormResponse;
    try {
      const res = await fetch(dialog.dataset.endpoint!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, token, contact: field(form, 'contact'), comment: field(form, 'comment') }),
      });
      response = (await res.json()) as FormResponse;
    } catch {
      response = { ok: false, message: 'No se ha podido conectar. Revisa tu conexión y vuelve a intentarlo.' };
    }

    let message = response.message;
    if (response.dryRun) {
      const { title, body, files } = response.dryRun;
      message += `\n\n${title}\n\n${body}\n\n${files.map((f) => `${f.path}\n${f.content}`).join('\n')}`;
    }
    show(message, response.ok ? 'ok' : 'error');
    if (response.ok && !response.dryRun) {
      form.reset();
      handlers.reset?.();
    }

    // Cada envío gasta el captcha: se renueva para el siguiente.
    if (widget !== null) window.turnstile?.reset(widget);
    submit.disabled = false;
  });
}

/** Botones [data-open-modal="<id>"] que abren su modal. */
export function bindOpeners(): void {
  document.querySelectorAll<HTMLElement>('[data-open-modal]').forEach((button) => {
    if (button.dataset.bound) return;
    button.dataset.bound = '';
    button.addEventListener('click', () => {
      const dialog = document.getElementById(button.dataset.openModal!) as HTMLDialogElement | null;
      if (!dialog) return;
      dialog.showModal();
      dialog.dispatchEvent(new Event('alta:open'));
    });
  });
}

/**
 * Lista de filas [data-rows] con un <template data-row>, un contenedor [data-rows-list] y un
 * botón [data-add-row]. Cada fila tiene campos [data-key] y un botón [data-remove-row].
 */
export function setupRows(root: HTMLElement) {
  const list = root.querySelector<HTMLElement>('[data-rows-list]')!;
  const template = root.querySelector<HTMLTemplateElement>('template[data-row]')!;
  const add = root.querySelector<HTMLButtonElement>('[data-add-row]')!;
  const max = Number(root.dataset.max ?? 50);
  const initial = list.innerHTML;

  const sync = () => {
    add.hidden = list.children.length >= max;
  };
  add.addEventListener('click', () => {
    list.append(template.content.cloneNode(true));
    sync();
    list.lastElementChild?.querySelector<HTMLElement>('input, select')?.focus();
  });
  list.addEventListener('click', (e) => {
    const remove = (e.target as HTMLElement).closest('[data-remove-row]');
    if (remove) {
      remove.closest('[data-row-item]')?.remove();
      sync();
    }
  });
  sync();

  return {
    /** Valores de cada fila, por su data-key. */
    values: () =>
      [...list.querySelectorAll<HTMLElement>('[data-row-item]')].map((row) =>
        Object.fromEntries([...row.querySelectorAll<HTMLInputElement>('[data-key]')].map((i) => [i.dataset.key!, i.value.trim()])),
      ),
    reset: () => {
      list.innerHTML = initial;
      sync();
    },
  };
}

/** Para comparar nombres sin mayúsculas ni acentos. */
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

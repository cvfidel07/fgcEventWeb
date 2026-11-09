import type { LiveResponse, LiveStream } from '../lib/live-types';

const viewersFmt = new Intl.NumberFormat('es-ES');
const relativeFmt = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' });

/** "hace 5 minutos", "ayer", "hace 3 semanas"… */
function timeAgo(iso: string): string {
  const min = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (min > -60) return relativeFmt.format(Math.min(min, -1), 'minute');
  const h = Math.round(min / 60);
  if (h > -24) return relativeFmt.format(h, 'hour');
  const d = Math.round(h / 24);
  if (d > -14) return relativeFmt.format(d, 'day');
  if (d > -60) return relativeFmt.format(Math.round(d / 7), 'week');
  return relativeFmt.format(Math.round(d / 30), 'month');
}

function duration(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function streamMeta(s: LiveStream): string {
  const viewers = `${viewersFmt.format(s.viewers)} ${s.viewers === 1 ? 'espectador' : 'espectadores'}`;
  const uptime = duration(Date.now() - Date.parse(s.startedAt));
  return [s.game, viewers, uptime].filter(Boolean).join(' · ');
}

export function startLiveStatus(): void {
  const grid = document.querySelector<HTMLElement>('[data-grid]');
  if (!grid) return;

  const cards = [...grid.querySelectorAll<HTMLElement>('[data-participant]')];
  const baseOrder = new Map(cards.map((card, i) => [card, i]));
  const counter = document.querySelector<HTMLElement>('[data-live-count]');
  const filter = document.querySelector<HTMLButtonElement>('[data-live-filter]');
  const notice = document.querySelector<HTMLElement>('[data-live-notice]');
  const empty = document.querySelector<HTMLElement>('[data-live-empty]');
  const banner = document.querySelector<HTMLElement>('[data-official-banner]');
  const intervalMs = Number(grid.dataset.refresh || 60) * 1000;
  const byLastLive = grid.dataset.sort === 'last-live';
  const scope = grid.dataset.scope ?? 'all';
  const categories = new Set((grid.dataset.categories ?? '').split(',').filter(Boolean));

  let data: LiveResponse | null = null;
  let lastSuccess = 0;
  let timer: number | undefined;
  let officialIndex = 0;
  let officialTimer: number | undefined;

  const officialChannels: { login: string; name: string }[] = JSON.parse(banner?.dataset.channels ?? '[]');
  const OFFICIAL_ROTATE_MS = 5000;

  const isLive = (card: HTMLElement) => Boolean(data?.streams[card.dataset.twitch ?? '']);
  // En las pestañas de juego y "Otros" solo cuenta quien está en directo, según su categoría.
  const inScope = (card: HTMLElement) => {
    if (scope === 'all') return true;
    const stream = data?.streams[card.dataset.twitch ?? ''];
    if (!stream) return false;
    return categories.has(stream.gameId) === (scope === 'game');
  };
  const lastLive = (card: HTMLElement) => Date.parse(data?.lastLive?.[card.dataset.twitch ?? ''] ?? '') || 0;

  function renderCard(card: HTMLElement): void {
    const login = card.dataset.twitch;
    if (!login) return; // Participante sin canal de Twitch: nunca está en directo.
    const stream = data?.streams[login];

    card.toggleAttribute('data-live', Boolean(stream));
    card.querySelector<HTMLElement>('[data-live-badge]')!.hidden = !stream;

    const info = card.querySelector<HTMLElement>('[data-live-info]')!;
    info.hidden = !stream;
    if (stream) {
      const thumb = info.querySelector<HTMLImageElement>('[data-live-thumb]')!;
      // Twitch regenera la miniatura cada pocos minutos; el parámetro evita la versión cacheada.
      const src = `${stream.thumbnail}?t=${Math.floor(Date.parse(data!.updatedAt) / 300_000)}`;
      if (thumb.getAttribute('src') !== src) thumb.src = src;
      info.querySelector('[data-live-title]')!.textContent = stream.title;
      info.querySelector('[data-live-meta]')!.textContent = streamMeta(stream);
    }

    const last = card.querySelector<HTMLElement>('[data-last-live]');
    const lastIso = data?.lastLive?.[login];
    if (last) {
      last.hidden = Boolean(stream) || !lastIso;
      if (!last.hidden) last.textContent = `Último directo ${timeAgo(lastIso!)}`;
    }

    // Solo se sustituyen las iniciales: un avatar puesto en la config tiene prioridad.
    const slot = card.querySelector<HTMLElement>('[data-avatar-slot]');
    const avatar = data?.avatars[login];
    if (slot && avatar) {
      const img = document.createElement('img');
      img.className = 'card__avatar';
      img.src = avatar;
      img.alt = '';
      img.width = img.height = 56;
      // Las clases con scope de Astro dependen de este atributo.
      for (const attr of slot.getAttributeNames()) {
        if (attr.startsWith('data-astro-cid')) img.setAttribute(attr, '');
      }
      slot.replaceWith(img);
    }
  }

  function render(): void {
    cards.forEach(renderCard);

    // En directo primero; los offline, por última emisión si se pide. Si no, orden alfabético.
    const sorted = [...cards].sort(
      (a, b) =>
        Number(isLive(b)) - Number(isLive(a)) ||
        (byLastLive && !isLive(a) ? lastLive(b) - lastLive(a) : 0) ||
        baseOrder.get(a)! - baseOrder.get(b)!,
    );
    const current = [...grid!.children];
    if (sorted.some((card, i) => current[i] !== card)) grid!.append(...sorted);

    applyFilter();

    renderOfficial();
  }

  // Si emiten varios canales oficiales a la vez, el aviso los va alternando.
  function renderOfficial(rotate = false): void {
    if (!banner) return;
    const live = officialChannels.filter((c) => data?.streams[c.login]);
    banner.hidden = live.length === 0;

    window.clearTimeout(officialTimer);
    if (live.length === 0) return;
    if (rotate) officialIndex++;
    const channel = live[officialIndex % live.length];
    const stream = data!.streams[channel.login];

    const text = banner.querySelector<HTMLElement>('[data-official-text]')!;
    const label = `Canal oficial · ${channel.name}${stream.title ? ` · ${stream.title}` : ''}`;
    if (text.textContent !== label) {
      text.textContent = label;
      if (rotate) {
        text.removeAttribute('data-swap');
        void text.offsetWidth; // Reinicia la animación de entrada.
        text.setAttribute('data-swap', '');
      }
    }
    banner.setAttribute('href', `https://www.twitch.tv/${channel.login}`);

    if (live.length > 1) officialTimer = window.setTimeout(() => renderOfficial(true), OFFICIAL_ROTATE_MS);
  }

  function applyFilter(): void {
    const onlyLive = filter?.getAttribute('aria-pressed') === 'true';
    const liveCount = cards.filter(isLive).length;
    const shown = cards.filter(inScope);

    cards.forEach((card) => (card.hidden = !inScope(card) || (onlyLive && !isLive(card))));

    if (empty) {
      // Sin datos todavía, las pestañas filtradas no pueden decir que no hay nadie.
      if (scope !== 'all' && !data) {
        empty.hidden = Boolean(lastSuccess === 0 && notice && !notice.hidden);
      } else {
        empty.textContent = empty.dataset.emptyText ?? '';
        empty.hidden = scope === 'all' ? cards.length > 0 && !(onlyLive && liveCount === 0) : shown.length > 0;
      }
    }
    if (counter && data) {
      counter.textContent =
        scope === 'all' ? `${liveCount} de ${cards.length} en directo` : `${shown.length} en directo`;
      counter.hidden = false;
    }
  }

  function showNotice(failed: boolean): void {
    if (!notice) return;
    notice.hidden = !failed;
    if (!failed) return;
    notice.textContent = lastSuccess
      ? `No se ha podido actualizar el estado de Twitch. Datos de hace ${duration(Date.now() - lastSuccess)}.`
      : 'No se ha podido comprobar quién está en directo. Se volverá a intentar en breve.';
  }

  async function refresh(): Promise<void> {
    window.clearTimeout(timer);
    try {
      const res = await fetch('/api/live', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = (await res.json()) as LiveResponse;
      lastSuccess = Date.now();
      showNotice(false);
    } catch {
      showNotice(true);
    }
    render();
    if (!document.hidden) timer = window.setTimeout(refresh, intervalMs);
  }

  filter?.addEventListener('click', () => {
    filter.setAttribute('aria-pressed', String(filter.getAttribute('aria-pressed') !== 'true'));
    applyFilter();
  });

  // Con la pestaña oculta no se consulta nada; al volver se actualiza si los datos han caducado.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      window.clearTimeout(timer);
    } else if (Date.now() - lastSuccess >= intervalMs) {
      refresh();
    } else {
      timer = window.setTimeout(refresh, intervalMs - (Date.now() - lastSuccess));
    }
  });

  refresh();
}

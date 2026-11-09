// Estado de un evento según la hora del visitante. Se calcula en el navegador para que
// un evento "próximo" pase a "en curso" sin esperar a un nuevo despliegue.

export type EventState = 'upcoming' | 'live' | 'ended';

export function eventState(start: number, end: number, closed: boolean, now = Date.now()): EventState {
  if (closed || now >= end) return 'ended';
  return now < start ? 'upcoming' : 'live';
}

/** "3 d 4 h", "5 h 20 min", "12 min". */
export function remaining(ms: number): string {
  const min = Math.ceil(ms / 60_000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/** Diferencia en ms entre la hora local de `timeZone` y UTC en el instante `at`. */
function offsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - at.getTime();
}

/** Convierte una fecha y hora de reloj en `timeZone` al instante UTC correspondiente. */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d, hh, mm);
  // Segunda pasada para acertar el offset en los días de cambio de hora.
  const first = wallAsUtc - offsetMs(new Date(wallAsUtc), timeZone);
  return new Date(wallAsUtc - offsetMs(new Date(first), timeZone));
}

/** Suma días a una fecha AAAA-MM-DD. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Fechas a mediodía UTC para que no se desplacen de día al formatear.
const atNoon = (date: string) => new Date(`${date}T12:00:00Z`);
const longDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "26 de octubre – 8 de noviembre de 2026". */
export const formatDateRange = (start: string, end: string) => longDate.formatRange(atNoon(start), atNoon(end));

/** "8 de noviembre de 2026". */
export const formatDate = (date: string) => longDate.format(atNoon(date));

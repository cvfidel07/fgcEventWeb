// JSON con el mismo formato que los archivos de config/. Lo usan las Functions de alta y
// scripts/rehacer-participantes.ts, así que no importa nada.

// Mismo formato que los JSON de config/: los objetos cortos (hasta 4 campos simples) en una línea.
const isSimple = (v: unknown) => v === null || typeof v !== 'object' || (Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object'));
const isInline = (v: unknown) =>
  isSimple(v) || (!Array.isArray(v) && Object.keys(v as object).length <= 4 && Object.values(v as object).every(isSimple));

function format(v: unknown, indent: string): string {
  const top = indent === '' && v !== null && typeof v === 'object' && !Array.isArray(v);
  if (isInline(v) && !top) {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${JSON.stringify(x).replace(/","/g, '", "')}`).join(', ')} }`;
    }
    return JSON.stringify(v).replace(/","/g, '", "');
  }
  const inner = indent + '  ';
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + format(x, inner)).join(',\n')}\n${indent}]` : '[]';
  return `{\n${Object.entries(v as object).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${format(x, inner)}`).join(',\n')}\n${indent}}`;
}

export const formatJson = (value: unknown) => format(value, '') + '\n';

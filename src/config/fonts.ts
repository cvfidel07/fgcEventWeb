// Fuentes para los títulos de cada juego, parecidas a las de sus logos. Se cargan en Base.astro;
// el navegador solo descarga la que usa cada página.

export const titleFonts = {
  anton: { family: "'Anton', sans-serif", weight: 400, style: 'normal' },
  'big-shoulders': { family: "'Big Shoulders Display', sans-serif", weight: 900, style: 'normal' },
  'titan-one': { family: "'Titan One', sans-serif", weight: 400, style: 'normal' },
  'exo-2': { family: "'Exo 2', sans-serif", weight: 900, style: 'italic' },
  'permanent-marker': { family: "'Permanent Marker', cursive", weight: 400, style: 'normal' },
  /** La de la marca (public/fonts/mokoto.woff2, cargada en global.css): Todos, Otros y formularios. */
  mokoto: { family: 'var(--font-brand)', weight: 400, style: 'normal' },
} as const;

export type TitleFont = keyof typeof titleFonts;

/**
 * Variables CSS de la fuente de títulos. Sin fuente, con `reset` se vuelve a la de la marca 2XKO
 * (para un elemento dentro de una página que tiene otra, como una tarjeta de evento en "Todos").
 */
export function titleFontVars(name: TitleFont | undefined, reset = false): string[] {
  const font = name ? titleFonts[name] : undefined;
  if (font) return [`--font-title: ${font.family}`, `--font-title-weight: ${font.weight}`, `--font-title-style: ${font.style}`];
  return reset ? ['--font-title: var(--font-display)', '--font-title-weight: 900', '--font-title-style: italic'] : [];
}

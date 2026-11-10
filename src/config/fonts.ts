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

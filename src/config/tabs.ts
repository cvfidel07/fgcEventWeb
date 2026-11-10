// Pestañas que no son un juego de config/games: su cabecera y sus colores.
import type { Theme } from './schema';

export interface TabHeader {
  image?: string;
  imageOpacity?: number;
  /** Ancho CSS de la imagen (por defecto el de los logos). */
  imageWidth?: string;
  /** En lugar de imagen, el punto rojo de "en directo", parpadeando. */
  rec?: boolean;
}

/** "Todos": negro con el rojo de "en directo" y acentos en el morado de Twitch (como "Ver en Twitch"). */
export const todosTab: { header: TabHeader; theme: Theme } = {
  header: { rec: true },
  theme: {
    accent: '#9146ff',
    accentInk: '#ffffff',
    glowLeft: '#eb0400',
    bg: '#0a0a0a',
    surface: '#141414',
    surface2: '#1c1c1c',
    border: '#2a2a2a',
    text: '#f2f2f2',
    textMuted: '#a3a3a3',
    titleFont: 'mokoto',
  },
};

/**
 * "Otros": juegos no configurados y eventos sin juego. La máquina recreativa es pequeña y
 * vertical: se muestra más estrecha que los logos para que su pantalla quepa en la cabecera.
 */
export const otrosTab: { header: TabHeader; theme: Theme } = {
  header: { image: '/logos/otros.webp', imageOpacity: 0.4, imageWidth: '180px' },
  theme: { accent: '#f02b85', accentInk: '#160b22', glow: '#000000', glowLeft: '#7b32c8', titleFont: 'mokoto' },
};

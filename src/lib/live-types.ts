// Contrato de GET /api/live, compartido por la función y el navegador.

export interface LiveStream {
  title: string;
  game: string;
  /** Id de la categoría de Twitch: con él se clasifica por juego. */
  gameId: string;
  viewers: number;
  startedAt: string;
  thumbnail: string;
}

export interface LiveResponse {
  updatedAt: string;
  /** Solo los logins que están en directo, en minúsculas. */
  streams: Record<string, LiveStream>;
  /** Foto de perfil de Twitch por login. */
  avatars: Record<string, string>;
  /** Última vez que se vio en directo a cada login (ISO), si se sabe. */
  lastLive: Record<string, string>;
}

/** /data/canales.json: canales de Twitch que consulta /api/live. */
export interface ChannelsFile {
  logins: string[];
}

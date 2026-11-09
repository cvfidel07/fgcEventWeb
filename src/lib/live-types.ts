// Contrato de GET /api/live, compartido por la función y el navegador.

export interface LiveStream {
  title: string;
  game: string;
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
}

/** /data/canales.json: canales de Twitch que consulta /api/live. */
export interface ChannelsFile {
  logins: string[];
}

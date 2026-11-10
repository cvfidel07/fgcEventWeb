// Contrato entre los formularios de alta (navegador) y sus Functions (/api/alta/*).

/** /data/registro.json: lo que ya existe, para que las Functions no dupliquen nada. */
export interface RegistryFile {
  games: { id: string; name: string }[];
  /** Ids de streamer (login de Twitch en minúsculas). */
  streamers: string[];
  /** Slugs de evento. */
  events: string[];
}

/** Lo que comparten todas las solicitudes. */
export interface BaseRequest {
  /** Respuesta del captcha de Turnstile. */
  token: string;
  /** Usuario de Discord o email de quien envía, por si hay dudas. No se publica. */
  contact: string;
  comment?: string;
}

/** POST /api/alta/streamers */
export interface StreamersRequest extends BaseRequest {
  streamers: { twitch: string; name?: string; x?: string }[];
}

/** POST /api/alta/participantes */
export interface ParticipantsRequest extends BaseRequest {
  event: string;
  /** `streamer`: id de un streamer del registro elegido de las sugerencias. */
  participants: { name: string; streamer?: string; twitch?: string; x?: string }[];
}

/** POST /api/alta/cuenta: el Twitch o el Twitter que le falta a un participante. */
export interface AccountRequest extends BaseRequest {
  event: string;
  /** Id del participante en el evento (id de streamer o "sin-canal-<nombre>"). */
  participant: string;
  twitch?: string;
  x?: string;
}

/** POST /api/feedback: va directo a Discord, sin pull request. */
export interface FeedbackRequest extends BaseRequest {
  message: string;
  /** Ruta de la página desde la que se envía. */
  page?: string;
}

/** POST /api/alta/evento */
export interface EventRequest extends BaseRequest {
  name: string;
  /** Id de un juego configurado u "otro". */
  game: string;
  gameName?: string;
  startDate: string;
  endDate: string;
  timezone: string;
  location: string;
  format?: string;
  description?: string;
  officialTwitch: string[];
  links: { label: string; url: string }[];
  schedule: { date: string; time?: string; title: string }[];
}

export interface FormResponse {
  ok: boolean;
  message: string;
  /** Solo en modo de prueba (FORMS_DRY_RUN): la pull request que se habría abierto. */
  dryRun?: { title: string; body: string; files: { path: string; content: string }[] };
}

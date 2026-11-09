# FGC España Live

Web de referencia de la FGC: qué streamers están en directo en Twitch, por juego, y las páginas de los eventos de la comunidad.

- Plan de trabajo: [docs/plan-plataforma.md](docs/plan-plataforma.md)
- Especificación original (La Perrera 2XKO): [docs/especificacion.md](docs/especificacion.md)
- Plan de despliegue: [docs/plan-despliegue.md](docs/plan-despliegue.md)

## Editar los datos

Todo el contenido sale de la carpeta [config/](config/), con un archivo JSON por entrada. El nombre del archivo es su id. Para añadir o cambiar algo, edita o crea el archivo y haz push.

```
config/
  games/<id>.json          juegos (id: minúsculas, números y guiones)
  streamers/<canal>.json   streamers (se llama como su canal de Twitch, en minúsculas)
  events/<slug>.json       eventos, publicados en /eventos/<slug>
```

**Juego** (`config/games/street-fighter-6.json`):

| Campo | Obligatorio | Ejemplo |
| --- | --- | --- |
| `name` | Sí | `"Street Fighter 6"` |
| `headerImage` | No | `"/logos/2xko.png"` (imagen de fondo de la cabecera, desde `public/`) |
| `headerImageOpacity` | No | `0.5` (opacidad de esa imagen, de 0 a 1; por defecto 0.22) |
| `icon` | No | `"/icons/sf6.webp"` (icono cuadrado de su pestaña, desde `public/`) |
| `theme` | No | Colores de su pestaña y sus eventos (`accent`, `bg`, `surface`, `glow`, `glowLeft`, `scheme`…) y `titleFont`, la fuente de los títulos (opciones en [src/config/fonts.ts](src/config/fonts.ts)) |
| `legal` | No | Aviso legal que pide su editora (p. ej. el de Riot para 2XKO); sale al pie de su pestaña y sus eventos |
| `order` | No | `2` (posición en las pestañas; sin él, va al final por nombre) |
| `twitchCategories` | Sí | `["55453844"]` (ids de categoría de Twitch) |

**Streamer** (`config/streamers/ft_axore.json`):

| Campo | Obligatorio | Ejemplo |
| --- | --- | --- |
| `name` | Sí | `"Axore"` |
| `twitch` | Sí | `"FT_Axore"` (el archivo se llama `ft_axore.json`) |
| `x` | No | `"jugador_uno"` (sin @) |
| `avatar` | No | URL de una imagen (si no, se usa la foto de Twitch) |

**Evento** (`config/events/la-perrera-2xko.json`): un objeto `event` con los datos del evento (`name`, `game` con el id de un juego —si no se pone, el evento va a la pestaña "Otros" y puede llevar `gameName` con el nombre del juego en texto libre—, fechas, `timezone`, `schedule`, `links`, `officialTwitch`, `closed`…) y una lista `participants`. Cada participante es una de estas dos cosas:

- un streamer del registro: `{ "streamer": "ft_axore" }`;
- alguien sin canal de Twitch: `{ "name": "Txatxe", "x": "Txatxenegger" }`.

Los dos admiten `champions` (`["Ahri", "Darius"]`). Las horas de `schedule` se escriben en la zona `timezone` del evento; cada visitante las ve convertidas a la suya.

Si algún archivo tiene un error, `npm run build` falla y dice qué archivo y qué campo corregir, así que una config rota nunca llega a publicarse.

## Desarrollo

Requiere Node 22.23 o superior.

```sh
npm install
npm run dev        # solo la web, en http://localhost:4321 (sin estado en directo)
npm run dev:full   # web + función /api/live (con KV simulado), en http://localhost:8788
npm run build      # genera dist/ y valida la config
npm run check      # comprobación de tipos (web y función)
```

El estado en directo lo da la función [functions/api/live.ts](functions/api/live.ts) (Cloudflare Pages Functions), que consulta la API de Twitch. Para `npm run dev:full` hace falta un archivo `.dev.vars` en la raíz, que no se sube al repo:

```
TWITCH_CLIENT_ID=...
TWITCH_CLIENT_SECRET=...
```

La función saca la lista de canales de `/data/canales.json`, que genera el build a partir de `config/`. En cada evento, `event.refreshSeconds` (por defecto 60) controla cada cuánto consulta el navegador.

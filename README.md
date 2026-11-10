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

## Formularios de alta

Cualquiera puede pedir altas desde la web, en modales que se abren desde la barra de cada listado:

- **Añadir streamer** (en las pestañas): uno o varios canales de Twitch.
- **Proponer evento** (con el listado de eventos a la vista): se crea sin participantes.
- **Añadir participante** (en la página de un evento): con o sin canal de Twitch; si ya están en la web, se eligen de las sugerencias.
- **Twitter** (en la tarjeta de un streamer sin Twitter, en las pestañas): se lo añade en su archivo de `config/streamers/`.
- **Twitch / Twitter** (en la tarjeta de un participante al que le falta alguno): añade su canal de Twitch, que lo da de alta como streamer en `config/streamers/` y el evento pasa a enlazarlo, o su Twitter (en la entrada del evento o, si es un streamer, en su archivo, para toda la web).

Nada se publica directamente: cada solicitud abre una pull request en este repositorio con los cambios en `config/`, y se publica al fusionarla. Quien la envía deja su Discord o email, que solo aparece en la pull request y en el aviso de Discord.

Antes de abrirla, las Functions de [functions/api/alta/](functions/api/alta/) comprueban:

- el captcha de Cloudflare Turnstile;
- los datos, con los mismos esquemas que el build;
- que los canales existen en Twitch;
- que no están ya registrados ni pendientes en otra pull request.

Si se apuntan a un evento participantes con canal que aún no están en el registro, la misma pull request los da de alta. Cada solicitud se avisa en Discord con el enlace a su pull request. En cada pull request, la acción [Validar configuración](.github/workflows/validar-config.yml) construye la web: si algo no pasa la validación, sale en rojo. Y como todas las solicitudes de participantes y de cuentas de un evento tocan la misma lista, al fusionar una la acción [Rehacer solicitudes de participantes](.github/workflows/rehacer-participantes.yml) vuelve a crear las demás sobre `main` para que no queden en conflicto (si alguien ha cambiado en `main` la misma entrada, la deja como está para revisarla a mano).

Configuración:

| Dónde | Qué |
| --- | --- |
| [src/config/site.ts](src/config/site.ts) | `TURNSTILE_SITE_KEY`, la clave pública del widget de Turnstile |
| Secretos del proyecto en Cloudflare | `TURNSTILE_SECRET` (clave secreta del widget), `GITHUB_TOKEN` (token con permiso de escritura en el contenido y las pull requests de este repositorio) y `DISCORD_WEBHOOK_URL` (webhook del canal de avisos; sin él, no se avisa). `DISCORD_WEBHOOK_FEEDBACK` (webhook del canal donde llega el botón «Enviar feedback» del pie; sin él, ese formulario da error). Opcional: `DISCORD_MENTION_USER_ID`, el ID numérico de la cuenta de Discord a la que mencionar en cada aviso para que le haga ping (Ajustes → Avanzado → Modo desarrollador; luego clic derecho en tu nombre → Copiar ID de usuario) |
| [wrangler.toml](wrangler.toml) | `GITHUB_REPO`, el repositorio donde se abren las pull requests |

En local, `FORMS_DRY_RUN=1` en `.dev.vars` hace que el formulario muestre la pull request que habría abierto en vez de abrirla (añadir participantes necesita aun así `GITHUB_TOKEN` para leer el evento). Para que el captcha funcione en `localhost`, añade `localhost` a los dominios del widget en Cloudflare.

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

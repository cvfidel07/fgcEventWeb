# FGC España Live — Plan de trabajo

9 nov 2026 · @cvfidel07 · Estado: en producción desde el 9 nov 2026 (fases 0-5)

## Resumen

La web de La Perrera 2XKO pasa a ser **FGC España Live** (`fgcspainlive.pages.dev`), una web de referencia de la FGC con varios juegos.

- **Todos (inicio):** todos los streamers configurados, con el filtro "Solo en directo" que ya existe. Primero los que están en directo y después los offline, ordenados por su última emisión, de la más reciente a la más antigua.
- **Pestaña por juego configurado:** solo los streamers que están en directo en esa categoría de Twitch.
- **Pestaña "Otros":** solo los que están en directo en una categoría que no es ninguno de los juegos configurados.
- **Offline:** solo aparecen en "Todos", nunca en las pestañas de juego ni en "Otros".
- **Eventos:** cada pestaña de juego tiene un botón "Eventos", parecido al de "En directo", que muestra los eventos de ese juego. Al elegir uno se abre la vista que tenemos ahora, con la configuración de ese evento. En esa vista salen todos los participantes del evento, emitan el juego que emitan, igual que ahora.

Primero se hace una capa común con un estilo por defecto. Después cada juego configurado recibe su propia estética. Al final, en una fase aparte, llegan los formularios para pedir altas de streamers y de eventos.

**Viabilidad:** es completamente viable con lo que ya tenemos (Astro estático + Cloudflare Pages + una Function para Twitch) y sigue costando 0 USD al mes, formularios incluidos. La mayor parte del trabajo es reorganizar los datos y las páginas, no tecnología nueva.

## Qué se reaprovecha

| Pieza actual | Qué pasa con ella |
| --- | --- |
| `/api/live` (Twitch, caché de 60 s, avatares) | Se mantiene. Se añade el `game_id` de cada directo y se consultan todos los streamers de todos los eventos |
| Validación con Zod en el build | Se mantiene y se amplía a juegos, streamers y eventos. La usarán también los formularios |
| `ParticipantCard`, filtro "Solo en directo", contador, orden "en directo primero" | Se reutilizan en inicio, pestañas y eventos |
| Vista del evento (cabecera, calendario, canales oficiales, modo finalizado) | Pasa a ser la página `/eventos/<slug>`, sin cambios visibles |
| Estilos y tokens de color | Se convierten en el tema por defecto. Los temas de cada juego sobrescriben los tokens |
| Polling del navegador (pausa con pestaña oculta, aviso de error) | Se reutiliza tal cual |

## Modelo de datos

Hoy todo está en un único `event.config.json`. Se separa en tres tipos de archivo, todos validados en el build:

```
config/
  games/
    2xko.json              un archivo por juego
  streamers/
    ft_axore.json          un archivo por streamer, con el nombre de su canal
  events/
    la-perrera-2xko.json   un archivo por evento (formato actual + campo "game")
```

Un archivo por entrada, y no una lista en un único JSON, para que las altas que lleguen por formulario no choquen entre sí (ver fase 6). Astro carga todos los archivos de cada carpeta con `import.meta.glob`.

**Juego**

```json
{
  "id": "2xko",
  "name": "2XKO",
  "twitchCategories": ["774680424"],
  "theme": { "accent": "#bcf254", "bg": "#0a0d0b" }
}
```

La clasificación usa el **id de categoría** de Twitch, no el nombre. Los nombres cambian o tienen variantes, y el id no. Un script de ayuda busca el id a partir del nombre para que nadie tenga que buscarlo a mano.

`twitchCategories` es una lista para dejar abierta la decisión de las subpestañas. Hoy cada juego tiene una sola categoría. Si más adelante se quiere una pestaña "Street Fighter" que reúna SF6, SFV y III: 3rd Strike, basta con poner sus ids en la misma lista, sin tocar código. Las subpestañas propiamente dichas serían una mejora posterior sobre esto.

**Juegos iniciales** (ids comprobados en la API de Twitch el 9 nov 2026):

| Juego | Categoría en Twitch | Id |
| --- | --- | --- |
| 2XKO | 2XKO | 774680424 |
| Street Fighter 6 | Street Fighter 6 | 55453844 |
| Guilty Gear Strive | GUILTY GEAR -STRIVE- | 517159 |
| Marvel Tōkon | MARVEL TŌKON: Fighting Souls | 630009802 |
| Tekken 8 | TEKKEN 8 | 538054672 |
| Avatar Legends | Avatar Legends: The Fighting Game | 2030977008 |

**Streamer**

```json
{ "name": "Axore", "twitch": "FT_Axore", "x": "..." }
```

El archivo se llama como el canal de Twitch en minúsculas (`ft_axore.json`), y ese es su id. Como dos archivos no pueden llamarse igual, es imposible registrar dos veces el mismo canal, algo útil para los formularios de la fase 6.

**Evento:** el JSON actual más un campo `game`. Los participantes pasan a ser una de dos cosas:

- una referencia a un streamer del registro, `{ "streamer": "ft_axore" }`, para no repetir sus datos en cada evento;
- un participante "suelto", para quien no tiene canal de Twitch: `{ "name": "Txatxe", "x": "..." }` (en La Perrera hay 6). Quien tiene canal tiene que estar en el registro.

## Páginas

| Ruta | Contenido |
| --- | --- |
| `/` (Todos) | Todos los streamers: en directo primero, offline por última emisión. Filtro "Solo en directo" |
| `/juegos/<id>` | Streamers en directo en ese juego + botón "Eventos" con el listado de eventos del juego |
| `/otros` | Streamers en directo en categorías no configuradas |
| `/eventos/<slug>` | La vista actual del evento, con todos sus participantes sea cual sea su categoría |

Las pestañas se muestran como navegación fija arriba, en todas las páginas.

**Cómo se reparten los streamers.** En qué pestaña sale cada streamer depende de qué está emitiendo en cada momento, así que no se puede decidir en el build. Cada página se genera con todas las tarjetas, y el script, al recibir `/api/live`, muestra solo las que tocan, igual que hace hoy el filtro. Con la misma respuesta de la API se rellenan todas las pestañas, así que no hay más peticiones a Twitch por tener más pestañas.

Mientras llega la primera respuesta, las pestañas de juego no pueden saber quién va en ellas. Mostrarán un estado de "Cargando…" en lugar de una lista vacía. Si nadie está emitiendo ese juego, la pestaña muestra un mensaje como "Ahora mismo nadie está emitiendo 2XKO".

## Última emisión

Twitch no tiene un campo "última vez en directo" en su API pública, así que hay que reunir el dato de dos fuentes:

1. **Lo que ve nuestra propia API.** Cada vez que `/api/live` detecta a un streamer en directo, guarda la fecha en **Cloudflare KV**, un almacén clave-valor gratuito (no es una base de datos de tablas, es como un diccionario persistente). Solo se escribe al empezar y terminar cada directo, no en cada consulta, así que se queda muy lejos del límite gratuito de 1.000 escrituras al día.
2. **Los vídeos guardados en Twitch.** Para los directos que la web no ha visto (por ejemplo, de antes de existir o de ratos sin visitas), se consulta `GET /helix/videos?type=archive` de cada streamer, una vez al día como mucho. Solo funciona si el streamer guarda sus VODs.

`/api/live` devuelve también `lastLive` por streamer, y el navegador ordena con eso. Los que no tienen ningún dato van al final, en orden alfabético.

Limitación: `helix/videos` va de uno en uno, no de 100 en 100. Con cientos de streamers hay que repartir esas consultas a lo largo del día en lugar de hacerlas todas a la vez.

**Listado de eventos de un juego.** Ordenados en tres grupos: en curso, próximos y finalizados. Cada evento se muestra con nombre, fechas y estado.

## Plan por fases

Cada fase se hace en una rama propia que sale de `feat/plataforma-multijuego` y vuelve a ella. `main` no se toca hasta que la plataforma esté lista, así que La Perrera sigue publicada como está.

**Cómo se prueba.** Las vistas previas de ramas están **desactivadas** en Cloudflare para no gastar builds. Cada fase se prueba en local con `npm run dev:full`, que levanta la web con las Functions y los secretos de `.dev.vars`, y simula KV cuando haga falta.

> **Antes de subir a producción un cambio que queramos ver en Cloudflare:** activar la vista previa en el proyecto `fgcspainlive` → **Settings → Builds → Branch control** → vistas previas en **Custom branches**, solo con la rama a probar (por ejemplo `feat/plataforma-multijuego`). Su URL será `<rama-con-guiones>.fgcspainlive.pages.dev`. Comprobar que los secretos de Twitch están también en el entorno **Preview**. Al terminar, volver a desactivarla.

### Fase 0 — Preparación

- ~~Secretos de Twitch en producción.~~ Hecho y comprobado (`/api/live` responde 200). Los de **Preview** se comprueban la primera vez que se active una vista previa.
- ~~Crear un proyecto de Pages nuevo conectado al mismo repositorio, con sus propios secretos de Twitch.~~ Hecho: proyecto `fgcspainlive` (`fgcspainlive.pages.dev`). El subdominio de un proyecto no se puede renombrar, por eso se creó uno nuevo.
- Juegos iniciales e ids de categoría: hecho, ver la tabla del modelo de datos.

### Fase 1 — Modelo de datos y migración ✅

- Esquemas Zod de juegos, streamers y eventos, con validación cruzada: que cada referencia apunte a un streamer existente, que el juego de un evento esté configurado y que no haya ids repetidos.
- Migrar La Perrera a `config/events/la-perrera-2xko.json` y sus streamers al registro.
- Refactorizar los componentes del evento. Hoy importan directamente la config global; pasarán a recibir el evento como parámetro. Es el cambio de código más grande de la migración.
- Página `/eventos/[slug]` generada para cada evento.
- **Hecho cuando:** `/eventos/la-perrera-2xko` se ve y funciona igual que la web actual.
- **Resultado:** HTML de la vista del evento idéntico al de antes de migrar. `/api/live` lee los canales de `/data/canales.json`, generado en el build. La portada `/` es provisional (lista de eventos) hasta la fase 2.

### Fase 2 — API e inicio ✅

- `/api/live` consulta a todos los streamers del registro y devuelve el `game_id` de cada directo.
- Registro de la última emisión en KV, con relleno inicial desde `helix/videos`.
- Página "Todos" con todos los streamers, offline ordenados por última emisión, y el filtro "Solo en directo".
- **Hecho cuando:** "Todos" muestra a todos, con su estado en directo en menos de 2 minutos, como ahora, y los offline en orden de última emisión.
- **Resultado:** `/api/live` devuelve `gameId` y `lastLive`. La última emisión se guarda en KV (binding `LAST_LIVE`) solo cuando alguien empieza o termina un directo, y como mucho cada 15 minutos mientras haya alguien en directo. Los VOD se consultan a 5 streamers por refresco. Sin el binding, el registro vive solo en memoria. En local, `npm run dev:full` simula KV.

### Fase 3 — Pestañas por juego y "Otros" ✅

- Navegación por pestañas.
- `/juegos/<id>`: clasificación en el navegador por `game_id`.
- `/otros`: en directo en categorías no configuradas.
- **Hecho cuando:** un streamer cambia de categoría en Twitch y en el siguiente refresco aparece en la pestaña correcta.
- **Resultado:** barra de pestañas fija en todas las páginas (en un evento, marcada la de su juego). Las pestañas de juego y "Otros" generan todas las tarjetas ocultas y el script muestra las que tocan; mientras llega la primera respuesta, "Cargando…". Probado con datos reales y con una respuesta simulada.

### Fase 4 — Eventos dentro de cada juego ✅

- Botón "Eventos" en cada pestaña de juego, con el mismo estilo que el de "En directo".
- Listado de eventos agrupados por estado (en curso, próximos, finalizados), con enlace a `/eventos/<slug>`.
- Los eventos finalizados siguen en el listado, mostrando su fecha de finalización.
- **Resultado:** el botón cambia la rejilla por el listado y la vista queda en la URL (`/juegos/2xko#eventos`). El estado de cada evento se calcula en el navegador, así que un evento pasa de "próximo" a "en curso" sin redesplegar. Probado con eventos de prueba en los tres estados.

### Fase 5 — Temas por juego y pulido ✅

**Hecho:** campo `theme` en cada juego (colores que sustituyen a los de la web; los que falten toman el valor por defecto), tema del juego en sus pestañas y en sus eventos (con prioridad para el `accentColor` del evento), campo `icon` para el logo de cada pestaña, `headerImage` para el fondo de la cabecera y aviso legal en el pie de todas las páginas.

**Pestañas con tema y logo de cabecera** (los colores de "Todos" y "Otros" están en sus propias páginas, no en `config/games`):

| Juego | Logo (`headerImage`) | Colores |
| --- | --- | --- |
| 2XKO | `/logos/2xko.png` | Negro verdoso y lima |
| Street Fighter 6 | `/logos/sf6.png` | Azul marino, acento naranja `#f96b05` y resplandor índigo `#3556e1` (de la portada de SF6) |
| Guilty Gear Strive | `/logos/ggst.png` | Marrón casi negro `#161110` (de la carátula de Steam), acentos en blanco y resplandor rojo oscuro `#7a0a10` |
| Marvel Tōkon | `/logos/tokon.webp` (opacidad 0.7) | Tema claro: fondo crema `#dfd7cb`, acento azul `#1a74b0`, degradado rojo `#db1e24` a la izquierda (`glowLeft`) |
| Tekken 8 | `/logos/tekken8.png` (letras negras pasadas a blanco azulado) | Azul marino casi negro `#050b16`, acento rosa del "8" `#d43d5d`, fuego `#f0532b` a la izquierda y halo azul `#4f7fc0` a la derecha |
| Avatar Legends | `/logos/avatar-legends.webp` | Fondo de fuego oscuro `#2a1607`, azul `#5aa8ff` a la izquierda, fuego `#e89c2c` a la derecha y acento azul cielo `#76c8f4` (de la carátula) |
| Todos (no es juego) | Punto rojo de "en directo" (CSS), 5 s encendido y un parpadeo | Fondo negro, rojo de directo a la izquierda y acento morado de Twitch `#9146ff` |
| Otros (no es juego) | `/logos/otros.webp` (máquina recreativa, 180 px) | Morado `#7b32c8` a la izquierda, negro a la derecha y acento rosa `#f02b85` |

**Pendiente de material o decisiones:** texto de descripción de la cabecera. Ya están los iconos de las pestañas y el logo de FGC España Live (versiones de letras blancas y negras en public/brand/, el mando como favicon). Las texturas de fondo pasan a la fase 7, después del pase a producción.

**Texturas o fondos por juego → fase 7.** Se probó una primera versión (SVG generados por código: papel, pintura, trama de cómic, cadenas y símbolos de los elementos, con opacidad de 0.05 a 0.08) y no convenció, así que se deshizo. Las ideas siguen aquí para retomarlas.

**Idea original.** Los colores lisos quedan sosos, así que cada juego podrá llevar un fondo detrás de todo el contenido. Dos formas, combinables:

1. **Imagen por juego:** un campo nuevo en el tema (p. ej. `"texture": "/texturas/ggst.jpg"`) que se pinta detrás del contenido. Puede ser un patrón que se repite (ligero) o una imagen grande atenuada. Para que el texto y las tarjetas se sigan leyendo, va con poca opacidad o con una capa del color de fondo encima. Cada imagen, como mucho unos 100-200 KB.
2. **Patrones generados por CSS:** grano o ruido, líneas diagonales, tramas de puntos, coloreados con el tema. Sin archivos, pero más genéricos.

Ideas por juego:

- **Guilty Gear Strive:** textura de papel rugoso o envejecido, como el fondo de su carátula de Steam.
- **Street Fighter 6:** salpicaduras de pintura, como las de su portada.
- **Tekken 8:** cadenas, como las que flotan rotas alrededor de los personajes en su póster.
- **Avatar Legends:** efectos de los elementos (agua, tierra, fuego, aire) como los de su portada. Referencia: [carátula de Avatar Legends: The Fighting Game](https://static.wikia.nocookie.net/avatar/images/b/bd/Avatar_Legends_The_Fighting_Game.png/revision/latest?cb=20260524062108).
- **Marvel Tōkon:** textura de cómic (trama de puntos, papel de cómic impreso), en línea con el "Marvel comic illustration quality paper" de sus gráficos.
- **2XKO:** el patrón que hay detrás del personaje en [este fondo de pantalla de Ahri](https://cdnb.artstation.com/p/assets/images/images/073/154/067/large/didier-nguyen-2xko-x-3840x2160-desktopwallpaper-ahri.jpg?1709037165), colocado en diagonal un par de veces sobre el fondo. Cvfidel07 intentará conseguir el patrón suelto; falta ver cómo montarlo.

- Tema por defecto para la plataforma y para los juegos sin tema.
- Tema propio por juego configurado: colores mediante los tokens CSS existentes, más tipografía e imagen si se quiere.
- La vista de un evento usa el tema de su juego. El `accentColor` propio de un evento, si lo tiene, tiene prioridad.
- Logo y favicon propios de la plataforma.
- Pie de página con aviso legal: web de la comunidad sin relación oficial con las editoras, y las marcas pertenecen a sus dueños.
- Redirección desde la web antigua: el proyecto `fgc-event-web` pasa a publicar una rama mínima que solo contiene un `_redirects` hacia `fgcspainlive.pages.dev/eventos/la-perrera-2xko`. Así los enlaces compartidos durante el evento siguen llevando a La Perrera.
- ~~**Antes de fusionar:** crear el namespace de KV y enlazarlo como `LAST_LIVE`.~~ Hecho: namespace `fgcspainlive-last-live`, enlazado en `wrangler.toml` (que ahora lleva el nombre del proyecto, `fgcspainlive`).
- ~~Redirección de la web antigua.~~ Hecho: el proyecto `fgc-event-web` publica la rama `redirect/la-perrera`, que envía cualquier dirección a `/eventos/la-perrera-2xko/`.
- **Publicado el 9 nov 2026:** `feat/plataforma-multijuego` fusionada en `main`. A partir de aquí, cada push a `main` publica en `fgcspainlive.pages.dev`.
- **Hecho cuando:** se fusiona en `main` y se publica.

### Fase 6a — Formularios de solicitud, moderados en GitHub ✅

**Hecho (publicado el 10-11-2026, etiqueta `v1.0.0`):**

- Tres formularios en modales, abiertos desde la barra de cada listado:
  - "Añadir streamer", junto al contador de quién está en directo (pestañas);
  - "Proponer evento", al lado de "Eventos" cuando se ve el listado de eventos, con el juego de la pestaña ya marcado;
  - "Añadir participante", junto a "Solo en directo" en la página de cada evento.
- Streamers y participantes van por tandas: "Añadir otro" guarda a la persona en una lista y todas van en una sola pull request (máximo 50). En participantes el nombre es obligatorio y el canal de Twitch opcional; al escribir el nombre se sugieren los streamers que ya están en la web.
- El evento se propone sin participantes: se apuntan después desde su página. Tiene un desplegable de juego con iconos, canales oficiales, enlaces y fechas clave en listas a las que se pueden añadir filas.
- Quien envía deja su Discord o email (obligatorio). No se publica: va en la pull request (repo privado) y en el aviso de Discord.
- Functions en `functions/api/alta/` (`streamers`, `participantes`, `evento`): Turnstile, validación con los esquemas del build, canales comprobados en Twitch y duplicados en el registro. Añadir participantes cambia el JSON del evento (solo se añaden líneas al final de la lista).
- Aviso de cada solicitud en un canal de Discord por webhook (`DISCORD_WEBHOOK_URL`), con el enlace a la pull request y el contacto. Si está `DISCORD_MENTION_USER_ID`, el aviso menciona a esa cuenta para que le haga ping.
- Acción de GitHub que construye la web en cada pull request, y modo de prueba en local (`FORMS_DRY_RUN`).
- Acción "Rehacer solicitudes de participantes": cada vez que cambia un evento en `main`, vuelve a crear desde `main` las demás solicitudes de participantes pendientes ([scripts/rehacer-participantes.mjs](../scripts/rehacer-participantes.mjs)). Así dos solicitudes del mismo evento nunca quedan en conflicto; si todos sus participantes ya están, la cierra.

Sin límite de envíos por IP: con las tandas, alguien que monta un evento puede necesitar muchos envíos seguidos, y ya filtran Turnstile y la revisión humana.

Probado en producción con una alta real de streamer (PR #1).

Después: botón "Twitch / Twitter" en las tarjetas de participantes a los que les falta alguno (`functions/api/alta/cuenta.ts`). Un participante sin canal al que se le pone Twitch pasa a ser streamer del registro; la acción de rehacer cubre también estas solicitudes (`alta/cuenta-*`).

**Borrar o editar algo publicado**, por ejemplo un evento de prueba: de momento se hace a mano en GitHub (abrir el archivo en `config/events/`, borrarlo y hacer commit en `main`). La web se reconstruye sola.

Dos formularios: alta de streamer o participante, y alta de evento. La propuesta mantiene los JSON en el repo y usa **pull requests como cola de moderación**:

1. Alguien rellena el formulario.
2. Una Function valida los datos con los mismos esquemas Zod y comprueba en Twitch que el canal existe.
3. La Function abre una pull request en GitHub con el cambio en el JSON.
4. El admin la revisa y la fusiona. El build y la publicación son los de siempre.

**Moderación en esta fase.** Solo modera el admin (cvfidel07), directamente en GitHub: revisa cada pull request y la fusiona o la cierra. No se dan permisos del repo a nadie más. Con un repo privado en el plan gratuito de GitHub, la protección de ramas no se aplica, así que cualquier colaborador con escritura podría fusionar cualquier cosa o borrar archivos.

Esto resuelve la moderación sin base de datos y deja historial de quién añadió qué.

**Varias solicitudes pendientes a la vez.** Si todas las altas añadieran una línea al final del mismo JSON, dos pull requests abiertas a la vez chocarían: al fusionar la primera, la segunda tendría un conflicto, porque las dos tocan el mismo sitio del archivo. Se evita así:

- **Un archivo por entrada.** Cada alta crea un archivo nuevo (`config/streamers/<id>.json`), así que dos altas distintas nunca tocan el mismo archivo y se pueden fusionar en cualquier orden, tarden lo que tarden.
- **Ids repetidos.** El único choque posible es que dos personas pidan el mismo streamer. Antes de abrir la pull request, la Function comprueba que el id o el canal no existen ya en `main` ni en otra solicitud abierta. Si existen, responde que ya está registrado o pendiente.
- **Comprobación automática en cada pull request.** Un GitHub Action ejecuta la validación del build, la misma que hoy impide publicar un config roto. Si algo se cuela, por ejemplo dos solicitudes iguales enviadas a la vez, la segunda sale marcada en rojo y no se fusiona.
- **Ediciones de algo que ya existe**, como cambiar el Twitter de un streamer: sí pueden chocar si hay dos pendientes sobre el mismo streamer. Es raro y, si pasa, el moderador se queda con una y cierra la otra.
- **Builds:** cada fusión en `main` lanza un build. Con un límite de 500 al mes da para muchísimas altas. Si hiciera falta, se pueden aprobar varias de golpe en una sola fusión.

Contra los bots:

- **Cloudflare Turnstile:** el captcha gratuito de Cloudflare, comprobado en la Function.
- **Tandas** en lugar de muchos envíos: varias personas van en una sola solicitud.
- **Validación** de los datos antes de abrir nada.
- **Revisión humana** antes de que nada se publique.

Opcionalmente, un streamer podría darse de alta iniciando sesión con Twitch. Eso demuestra que el canal es suyo y permitiría aprobar esas altas más rápido.

Para los juegos sin configurar, un evento nuevo usa el tema por defecto. Añadir un juego configurado con su tema sigue siendo trabajo de desarrollo.

### Fase 6b — Panel de administración y moderación con Cloudflare Access (siguiente paso para escalar)

**Primer paso, solo para el admin:** proteger `/admin` (página y Functions de `/api/admin/`) con una aplicación de Cloudflare Access que solo admite el email del admin. Ahí van las herramientas que no pueden estar a la vista de todos, empezando por **eliminar evento**: lista de eventos con un botón que borra su archivo de `main`. La Function comprueba además la cabecera `Cf-Access-Jwt-Assertion`, para no fiarse solo de la regla de Access. Después se amplía a moderadores como se describe abajo.

Los moderadores no reciben acceso al repositorio ni necesitan cuenta de GitHub. Moderan desde un panel en la propia web:

- **Login:** `/moderar` protegido con Cloudflare Access, que es gratis hasta 50 usuarios. Cada moderador entra con su email y un código que le llega al correo.
- **Roles:** una lista de emails con rol `admin` o `moderador`, que solo gestiona el admin. La Function lee el email verificado que le pasa Access y comprueba el rol.
- **Qué ve un moderador:** las pull requests de solicitudes abiertas, con los datos de cada alta, y dos botones: "Aprobar" y "Rechazar".
- **Solo altas, garantizado:** antes de fusionar, la Function comprueba que la pull request solo **añade archivos nuevos** en `config/streamers/` o `config/events/`. Si borra o modifica cualquier archivo, se niega. Como los moderadores no tienen acceso al repo, no hay otra vía para borrar nada.
- **Admin:** puede hacer todo desde GitHub (editar, borrar, cambios de código) y gestiona la lista de moderadores.
- **Token de GitHub:** la Function fusiona con un token limitado a este repositorio y a los permisos justos (contenido y pull requests), guardado como secreto en Cloudflare, igual que el de Twitch.
- **Sin base de datos:** los datos siguen siendo los JSON del repo.

**Cuándo pasar a base de datos.** Si llegan muchas solicitudes al día, revisar pull requests se vuelve pesado y cada fusión gasta un build. Ahí conviene **Cloudflare D1**, una base de datos SQLite gratuita a esta escala, con un panel de moderación propio. Sería un cambio importante, porque la web dejaría de ser 100 % estática, así que es mejor no adelantarlo.

### Fase 7 — Texturas de fondo (después del pase a producción)

Cada juego con una textura sutil detrás del contenido (ideas y referencias en la fase 5). La primera versión, hecha por código, no convenció: hay que buscar otro enfoque o recursos gráficos propios, empezando por el patrón de 2XKO que está buscando cvfidel07.

## Dificultades y riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Refactor de componentes que leen la config global | Medio: toca casi toda la vista del evento | Hacerlo en la fase 1, con la vista actual como referencia visual |
| Pestañas vacías hasta la primera respuesta de la API | Bajo: un parpadeo de 1 s | Estado de "Cargando…" en vez de lista vacía |
| Muchas tarjetas en cada página si el registro crece | Bajo hasta unos cientos de streamers | Más adelante, pintar las tarjetas desde la API en vez de generarlas todas en el HTML |
| Twitch: 100 canales por petición | Bajo: 500 streamers = 5 peticiones por minuto, con la misma caché de 60 s | Ya contemplado en el código |
| Peticiones a Cloudflare (100.000/día) | Bajo: todas las pestañas comparten una sola API cacheada | Subir el intervalo de refresco si hiciera falta |
| Categorías de Twitch por nombre | Clasificación rota si el nombre cambia | Usar el id de categoría |
| Logos oficiales de los juegos en los temas | Marcas registradas: posible petición de retirada | Uso no comercial, sin aparentar ser oficial, aviso legal en el pie y retirada si lo piden. Revisar la política de contenido de fans de cada editora |
| Última emisión sin datos para algunos streamers | Orden de "Todos" incompleto | Al final, en orden alfabético; se completa con el tiempo |
| Datos personales en los formularios (emails) | Protección de datos | Pedir lo mínimo. El repo es privado, así que las pull requests no son públicas |
| Bloqueos de LaLiga a Cloudflare | La web cae desde España durante los partidos | Conocido; aparcado por ahora |
| Cambio de nombre a `fgcspainlive` | Los enlaces a `fgc-event-web.pages.dev` | El proyecto antiguo redirige a la página del evento (fase 5) |
| Sin protección de `main` (repo privado en el plan gratuito de GitHub; las reglas requieren GitHub Pro o repo público) | Quien tenga el `GITHUB_TOKEN` de Cloudflare podría borrar o reescribir `main` | Las Functions solo crean ramas `alta/…` y abren pull requests; el token es un secreto con caducidad; la copia local y las etiquetas de versión (`v1.0.0`…) permiten restaurar. Pasar a GitHub Pro y activar una regla en `main` si entra más gente |
| Dar acceso al repo a moderadores | En repo privado gratuito no hay protección de ramas: podrían borrar o fusionar cualquier cosa | No se da acceso al repo. Los moderadores usan el panel de la fase 6b, que solo permite aprobar altas |
| Token de GitHub con permiso de escritura en el servidor | Si se filtra, se podría modificar el repo | Token limitado a este repo y a contenido y pull requests, guardado como secreto |

## Decisiones

| Tema | Decisión |
| --- | --- |
| Nombre y URL | FGC España Live, en el proyecto de Pages `fgcspainlive` (`fgcspainlive.pages.dev`) |
| Juegos iniciales | 2XKO, Street Fighter 6, Guilty Gear Strive, Marvel Tōkon, Tekken 8 y Avatar Legends |
| Offline | Solo en "Todos", ordenados por última emisión |
| Vista de evento | Todos los participantes, emitan lo que emitan |
| Moderación | Fase 6a: solo el admin, en GitHub. Fase 6b: panel web con Cloudflare Access y roles admin/moderador; los moderadores solo pueden aprobar o rechazar altas, nunca borrar ni editar |
| Eventos finalizados | Visibles en el listado, con su fecha de finalización |

## Preguntas abiertas

1. Subpestañas por saga (por ejemplo, todos los Street Fighter juntos): se decide más adelante. El modelo de datos ya lo permite.

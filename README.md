# Belingo

Bingo español tradicional de 90 bolas para jugar en familia o con amigos, pensado para proyectarse en un televisor. Se puede jugar con cartones de papel, con cartones digitales en el móvil (uniéndose con un código QR) o con ambos a la vez.

- Bombo 3D (Three.js) con jaula metálica, bolas numeradas con físicas propias, manivela y conducto de salida. Si el dispositivo no tiene WebGL se usa automáticamente un bombo en CSS.
- Secuencia de extracción de unos 2 s: el bombo acelera, las bolas se agitan, una bola sale por el conducto, gira, crece y se presenta de frente con un rebote. Después vuela hasta su casilla del tablero.
- Tablero 1–90 en 9 × 10, con colores por decena, anillo dorado en la última bola y subrayado en el 6 y el 9.
- Modo manual (Espacio) y automático (3, 5, 7, 10 o 15 s) con cuenta atrás circular en el botón principal.
- Locución en español (Web Speech API): voz, volumen, velocidad, repetición y lectura de cifras («El cuarenta y dos. Cuatro, dos»).
- Comprobación de línea y bingo por número de cartón o introduciendo los números, además de validación manual del organizador.
- Celebraciones a pantalla completa para línea y bingo, con resumen de la partida.
- Generador de cartones A4 (2, 4 o 6 por página), cartones sueltos o series de 6 que contienen los 90 números, con líneas de corte e identificador único.
- Guardado automático en LocalStorage: la partida se recupera aunque se cierre el navegador.

## Requisitos

- Node.js 22.13 o superior (usa el SQLite integrado de Node)
- Un navegador moderno en el ordenador (Chrome, Edge, Firefox o Safari)
- Para jugar con móviles: el ordenador y los móviles conectados a la misma wifi. No hace falta Internet.

## Cómo jugar en casa

```bash
npm install
npm run dev
```

Al arrancar, la consola muestra las direcciones disponibles:

```
  BELINGO 90 · desarrollo

  ➜  En este ordenador:  http://localhost:5173/host
  ➜  En la red local:    http://192.168.1.38:5173/
```

1. Abre `http://localhost:5173/host` en el ordenador conectado al televisor y pon la pantalla completa (tecla F).
2. Pulsa **Nueva partida** y elige *Cartones físicos*, *Cartones digitales* o *Ambos a la vez*.
3. Con cartones digitales aparece la sala de espera con un código QR grande, el código de sala y la dirección para escribirla a mano.
4. Cada jugador escanea el QR con la cámara del móvil, escribe su nombre, elige avatar y cuántos cartones quiere. No hay registro ni contraseñas.
5. Cuando estén todos, pulsa **Comenzar partida**.

Si el ordenador tiene varias redes (por ejemplo wifi y cable), la sala de espera permite elegir la dirección IP correcta para el QR. El QR nunca usa `localhost`.

Si los móviles no consiguen conectar, revisa que estén en la misma wifi y que el cortafuegos del ordenador permita conexiones entrantes a Node en el puerto 5173.

### Rutas

| Ruta | Uso |
| --- | --- |
| `/host` | Pantalla principal para el televisor |
| `/play` | Aplicación de los jugadores (pide el código de sala) |
| `/join/:codigo` | Acceso directo desde el código QR |

### Opciones de la sala

- Cartones por persona (1 a 6), máximo de jugadores, cerrar la sala a nuevas incorporaciones y expulsar jugadores (dos pulsaciones sobre la ✕ de su tarjeta).
- Marcado **manual** (por defecto: el jugador marca lo que oye y puede equivocarse), **asistido** (no deja marcar números que no han salido) o **automático** (se marcan solos; aun así hay que pulsar ¡LÍNEA! o ¡BINGO!).
- Ventana de empate (por defecto 5 s): otros cartones que completen el premio con la misma bola comparten el premio.

El servidor es la única fuente de verdad: decide el orden de las bolas, guarda los cartones en SQLite (`data/bingo.sqlite`) y comprueba cada premio contra el cartón original y las bolas extraídas. Nunca envía a los móviles las bolas futuras ni los cartones de otros jugadores. Si un jugador recarga, bloquea el móvil o pierde la conexión, recupera automáticamente sus cartones y marcas.

## Producción

```bash
npm run build      # compila la pantalla del televisor y la de los jugadores en dist/
npm start          # sirve dist/ con el servidor local (puerto 5173)
```

`npm run dev:static` arranca solo la pantalla del televisor con Vite, sin servidor: el modo de cartones físicos funciona igual, pero no se pueden unir móviles.

## Publicarlo en Internet

Para jugar desde cualquier lugar no basta con publicar `dist/`: hacen falta Node.js, Socket.IO y SQLite ejecutándose de forma continua.

### Opción recomendada: Render

El repositorio incluye `render.yaml` y un `Dockerfile`. En Render:

1. Crea un **Web Service** desde este repositorio.
2. Selecciona la detección mediante `render.yaml`.
3. Render creará un disco persistente en `/var/data`, donde se guarda `bingo.sqlite`.
4. Espera al primer despliegue y abre `https://TU-SERVICIO.onrender.com/host`.

El QR pasará automáticamente a usar esa URL HTTPS. Si el proveedor no reenvía bien el host, configura:

```bash
PUBLIC_ORIGIN=https://TU-SERVICIO.onrender.com
TRUST_PROXY=1
```

### Docker / VPS

```bash
docker build -t belingo .
docker run -d \
  --name belingo \
  -p 5173:5173 \
  -v belingo-data:/data \
  -e PUBLIC_ORIGIN=https://belingo.tudominio.es \
  belingo
```

Pon un proxy HTTPS delante (Caddy, nginx o el proxy de tu proveedor) que redirija al puerto 5173. Monta un volumen persistente para `/data`: sin él, reiniciar o redesplegar el contenedor puede borrar las partidas y cartones.

### Variables de producción

| Variable | Descripción |
| --- | --- |
| `PORT` | Puerto HTTP del proceso. Por defecto `5173`. |
| `PUBLIC_ORIGIN` | Dominio público exacto, por ejemplo `https://belingo.tudominio.es`. Debe incluir `https://`. |
| `DATA_DIR` | Carpeta persistente para SQLite. Por defecto `./data`. |
| `BINGO_DB` | Ruta completa alternativa del archivo SQLite. |
| `TRUST_PROXY` | `1` cuando hay un proxy HTTPS delante. |

El servidor crea el QR con la URL pública; si solo detecta una IP local, usa la red local como antes. Internet exige HTTPS para ofrecer una conexión segura y que las capacidades opcionales de navegador funcionen de manera consistente.

## Locutor

En Configuración → Locutor se elige el estilo:

| Estilo | Qué dice |
| --- | --- |
| Clásico | Solo el número: «El quince». |
| Familiar (predeterminado) | El número y una expresión apta para todos: «El quince, la niña bonita». |
| Tradicional | Incluye los dichos populares de toda la vida, también los subidos de tono («El cinco, por el culo te la hinco»). |
| +18 | Una expresión picante para cada uno de los 90 números. Pide confirmación al activarlo. |

La frase aparece bajo la bola en el televisor y en los móviles, sincronizada con la voz. Una extracción nueva espera a que termine la frase anterior.

El repertorio está en `src/data/bingoPhrases.json`. Cada expresión indica si es un dicho tradicional o una rima inventada (`origin`), si es apta para todos los públicos (`family`) y si es para adultos (`adult`). En cada partida se elige al azar una de las alternativas de cada número. Desde Configuración → *Editar expresiones* se pueden escribir bromas familiares o nombres propios (una por línea) y volver a las originales cuando se quiera.

## Sonidos

Los efectos se cargan desde `public/sounds/` con estos nombres (`.mp3`, `.ogg` o `.wav`):

| Archivo | Momento |
| --- | --- |
| `spin` | Giro del bombo |
| `clack` | Choque de bolas |
| `exit` | Salida de una bola |
| `reveal` | Aparición del número |
| `click` | Pulsación de botones |
| `line` | Celebración de línea |
| `bingo` | Celebración de bingo |
| `applause` | Aplausos |

Si falta algún archivo, la aplicación sigue funcionando sin ese sonido.

## Atajos de teclado

| Tecla | Acción |
| --- | --- |
| Espacio | Extraer bola / pausar o reanudar el modo automático |
| A | Cambiar entre modo manual y automático |
| L | Cantar línea |
| B | Cantar bingo |
| R | Repetir el último número |
| H | Historial completo |
| F | Pantalla completa |
| M | Silenciar |
| Escape | Cerrar diálogos |

Los atajos se desactivan mientras se escribe en un campo.

## Pruebas

```bash
npm test             # Vitest: motor, cartones, locutor y protocolo del servidor con clientes reales
npx playwright install chromium   # solo la primera vez
npm run test:e2e     # Playwright: partida individual y partida completa con un anfitrión y diez móviles
npm run screenshots  # capturas en 1920×1080, 1366×768, 1024×768 y 390×844 en test-results/screens
```

Las pruebas multijugador arrancan su propio servidor en modo prueba (puerto 5174, base de datos en memoria) y comprueban: incorporación por QR, cartones únicos, sincronización de bolas, marcado manual, asistido y automático, reconexión y recuperación de cartones, reclamaciones falsas, líneas y bingos válidos, empates, reinicio de partida y que un jugador no puede controlar la partida.

## Estructura

```
server/
  index.js                Express + Socket.IO + Vite; rutas /host, /play, /join/:codigo
  room.js                 Sala: jugadores, cartones, marcas, premios, empates y permisos
  store.js                Persistencia en SQLite
  network.js              Detección de las IP de la red local
play.html                 Aplicación móvil de los jugadores (src/play/)
src/
  main.js                 Pantalla del televisor: inicio, sala de espera, partida
  core/
    BingoEngine.js        Máquina de estados y extracción (crypto.getRandomValues sin sesgo)
    CardGenerator.js      Cartones y series de 6
  components/
    BingoDrum.js          Bombo 3D, físicas y bola presentada
    FallbackDrum.js       Bombo alternativo sin WebGL
    Board.js              Tablero 1–90
    Celebrations.js       Línea y bingo
    CardsView.js          Generador e impresión de cartones
    Dialog.js             Diálogos accesibles
    Settings.js           Panel de configuración
  components/Lobby.js     Sala de espera con QR y jugadores
  core/RemoteGame.js      Partida controlada por el servidor
  data/bingoPhrases.json  Repertorio del locutor
  services/               Audio, voz, locutor, conexión y almacenamiento
  shared/avatars.js       Avatares ilustrados (SVG)
  styles/                 Sistema de diseño por módulos (variables, base, tablero, impresión…)
  utils/                  Colores, texturas de bola e iconos
tests/                    Vitest y Playwright
scripts/                  Capturas de revisión visual
```

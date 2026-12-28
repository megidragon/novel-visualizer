# Novel Visualizer

Convierte una novela en un espectáculo audiovisual. Le das un EPUB, un PDF o un archivo de texto, y una IA lo dirige escena por escena: decorados, personajes con voz propia, cámara, luz, clima y efectos. También puedes dirigirlo tú, sin IA, o retocar lo que ella haya hecho.

![Doce momentos del cuento de muestra, cada uno dibujado en un estilo distinto](docs/cuento.jpg)

*Doce momentos de «La lámpara de Iris», el cuento de muestra que viene con la aplicación.*

La IA no genera imágenes ni vídeo, y tampoco cambia una palabra del texto. Lo que hace es anotarlo: quién está en escena, dónde, a qué hora, con qué gesto y desde dónde lo mira la cámara. Un motor propio dibuja esas anotaciones en el navegador.

Como cada escena son datos, puedes volver a dibujarla al instante en cualquiera de los 16 estilos, retocar un personaje o cambiar un lugar, y nada de eso gasta más IA.

## Empezar

Hace falta [Node.js](https://nodejs.org) 22.18 o posterior.

```sh
npm install
npm start
```

Abre la dirección que aparece en la terminal, normalmente `http://localhost:4321`. La instalación descarga unos 300 MB, casi todo el motor que graba las voces.

La primera vez encontrarás el cuento de muestra ya dirigido, así que puedes verlo sin configurar nada. Para ver un libro tuyo, arrástralo a la ventana y pulsa «Empezar a dirigir». No hay que esperar a que termine: en cuanto están las primeras escenas, ya se puede ver. Si prefieres hacerlo tú, pulsa «Dirigirlo a mano».

## Los capítulos

Al cargar un libro no se usa ninguna IA: se muestra el índice que trae el archivo o, si no trae, el que se deduce de los títulos del texto. La página del libro dice de dónde salió.

Si no hay índice o está mal, «Hacerlo con IA» busca los capítulos con la IA elegida para ese libro. No se le manda el libro entero, sino un esquema con los posibles títulos y el comienzo de algunos párrafos. Los capítulos que quedan iguales conservan sus escenas, y siempre se puede volver al índice anterior.

Los capítulos se dirigen de uno en uno, o varios seguidos: escribe cuántos en «Próximos capítulos» y se van haciendo en orden.

### Varias versiones del mismo capítulo

«Dirigir de nuevo» no borra nada: guarda otra versión del capítulo, hasta 20. Para esa vez se puede elegir otra IA, otro modelo, otro esfuerzo u otro contexto. La nueva es la que se ve en cuanto está lista; si falla o la paras, se queda la que había.

Lo que se hace a mano también es una versión, y dirigir de nuevo con una IA no la toca. Si retocas la que hizo una IA, el cambio se queda en esa misma versión.

En la fila del capítulo eliges cuál se ve y puedes borrar las que no quieras. Debajo pone quién la dirigió, con qué contexto, cuántos tokens gastó y, con OpenRouter, cuánto costó. También se cambia de versión mientras se ve, sin perder el punto.

### Nombre y portada

«Cambiar el nombre o la portada», en la página del libro, cambia el título, el autor y la imagen. Se puede volver a la portada que traía el archivo.

## Quién dirige

Se elige en **Ajustes**, con su modelo y su esfuerzo, y se puede cambiar en cualquier momento. En la página de cada libro se puede elegir otra solo para él: hará el índice y dirigirá sus capítulos.

| Opción | Qué necesita | A tener en cuenta |
|---|---|---|
| **Claude Code** | El comando `claude` instalado y con la sesión iniciada | Usa tu plan, sin claves |
| **Claude Code o Codex, con tu token** | Claude Code, Codex u otro agente que use la terminal, en el equipo de cada persona | Vale también con la aplicación en un servidor, y no se instala nada. [Cómo se usa](#con-tu-token) |
| **API de Claude** | `ant auth login`, o una clave | Se paga por uso |
| **ChatGPT** | [Codex](https://developers.openai.com/codex) instalado y con la sesión iniciada, o `CODEX_API_KEY` en `.env` | Usa tu plan de ChatGPT |
| **Gemini** | [Antigravity CLI](https://antigravity.google/docs/cli/headless) (`agy`) o [Gemini CLI](https://geminicli.com) (`gemini`) con la sesión iniciada, o `GEMINI_API_KEY` en `.env` | Las cuentas personales de Google [ya no funcionan en Gemini CLI](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli). La clave solo vale con Gemini CLI |
| **Grok** | [Grok Build](https://docs.x.ai/build/overview) (`grok`) con la sesión iniciada, o `XAI_API_KEY` en `.env` | Usa tu cuenta de xAI |
| **OpenRouter** | Una clave | Sirve cualquiera de sus modelos. Sin elegir, DeepSeek V4.1 Flash |
| **LM Studio** | Un modelo cargado y su servidor activo, y una clave si la pide | El libro no sale de tu equipo. Cárgalo con 16.000 tokens de contexto o más; a partir de 24.000 recibe instrucciones más completas |
| **Uno tuyo** | La dirección de un servicio compatible con la API de OpenAI y el nombre de un modelo | Se añade en Ajustes. Vale para servicios de internet o de tu red, como Ollama |
| **Sin IA** | Nada | Dirige por palabras clave: es inmediato y más limitado |

Las claves de la API de Claude, OpenRouter, LM Studio y los servicios que añadas se escriben en la propia página, al elegir esa IA. Se comprueban al guardarlas, valen al momento y no se vuelven a mostrar. Quedan en `library/keys.json`, sin cifrar, igual que en un `.env`. También puedes ponerlas en [.env](.env.example), y si una está en los dos sitios manda la de la página.

Para entrar en la API de Claude sin crear una clave:

```sh
ant auth login   # o escribe una clave en Ajustes. CLI «ant»: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

En Windows, si instalas `ant` dentro de WSL, la aplicación solo encontrará esa sesión si también se ejecuta ahí. Si no, usa la clave.

Con la API de Claude se usa por defecto Claude Opus 5.6, que solo está disponible para organizaciones que conservan los datos 30 días. Si la tuya trabaja con retención cero, elige otro modelo en Ajustes. Cuando el modelo rechaza un fragmento por seguridad, la propia API lo pasa a otro, salvo con Haiku.

Mientras ves un capítulo, el siguiente se va dirigiendo solo. Se puede apagar en Ajustes. La página de cada libro muestra cuántas consultas y cuántos tokens lleva gastados.

### Con tu token

Con la aplicación en un servidor, los programas de tu equipo quedan lejos. Para usarlos, cada persona tiene su token:

1. Elige «Claude Code o Codex, con tu token» en el libro o en Ajustes y pulsa «Generar mi token».
2. Copia el token y descarga la documentación, que está justo debajo.
3. Dale las dos cosas a tu agente y pídele lo que quieras: «Dirige los tres próximos capítulos de este libro».

El agente recoge cada encargo, lo resuelve y lo entrega. Las escenas van apareciendo, y las voces se graban en el servidor. También puedes pedir los capítulos en la página y que el agente recoja lo pendiente. Si se queda a medias, pídeselo otra vez y seguirá por el mismo encargo.

- El token se ve tapado, y se puede mostrar y copiar siempre que haga falta. En Ajustes se genera otro, que deja sin valor al anterior, o se anula.
- Solo sirve para la API de agentes: ver tus libros y dirigir los que tengan elegida esta opción. No abre los ajustes, las claves ni los libros de otros. Cambiar la contraseña no lo anula.
- Como se puede volver a ver, se guarda sin cifrar en `library/tokens.json`.
- Lo que gasta sale del plan de quien lo usa. La página solo cuenta las consultas.
- Un libro que espera a su agente no retrasa a los demás, y su capítulo siguiente no se dirige solo.
- Antes de dirigir de nuevo un capítulo hecho a mano, el agente te pregunta. Lo tuyo se guarda como otra versión.
- Si nadie trae la respuesta en un día, o se reinicia la aplicación, hay que volver a pedir el capítulo.

La documentación completa está en [apps/server/src/manual.ts](apps/server/src/manual.ts) y se descarga con la dirección de tu servidor ya puesta.

Con `PUBLIC_URL`, la lista de IA solo muestra los programas que estén instalados en el servidor o en uso.

### Cuánto sabe de la historia

Para dirigir un capítulo, la IA recibe siempre sus líneas, las fichas de personajes y lugares y la última escena del anterior. Con eso basta muchas veces, pero no sabe qué ha pasado antes ni qué viene después. En «Contexto de la historia» se le puede dar más, para todo, para un libro o solo al dirigir de nuevo un capítulo:

- **El capítulo entero y un resumen de lo anterior.** Un capítulo largo se dirige por partes, y así cada parte conoce las demás. El resumen sale de los capítulos que ya están dirigidos.
- **Capítulos enteros antes y después.** Hasta 300 antes y 100 después.

Con más contexto confunde menos a los personajes y entiende mejor cada escena, pero se gasta más: la página calcula cuántos tokens se añaden. Si no cabe todo en el modelo, entran los capítulos más cercanos y se avisa.

## Dirigir a mano

![El editor: el guion a la izquierda, la imagen en el centro y los planos para elegir a la derecha](docs/editor.jpg)

El editor sirve para dirigir un capítulo desde el principio y para cambiar uno que ya tiene escenas, lo haya hecho quien lo haya hecho. Se abre con «Dirigirlo a mano» o «Editar» en la página del libro, con el lápiz de cada capítulo o, mientras lo ves, con la tecla `M`, que te lleva a ese mismo momento.

Un capítulo sin dirigir se puede empezar de dos maneras. «Con un borrador», la aplicación reparte el texto en escenas, reconoce quién habla y pone las cámaras, al instante y sin IA. «Desde cero», todo queda en una sola escena con el escenario vacío.

Después eliges una línea del guion, ves cómo queda y cambias lo que quieras:

| Parte | Qué se puede cambiar |
|---|---|
| **Escena** | El título, el lugar, la hora, el tiempo, la atmósfera, los objetos y dónde está cada uno, si es un recuerdo, un sueño o un cuento, y su estilo de dibujo |
| **Personajes** | Quién está, cuándo entra y cuándo sale, dónde se pone, su postura, su emoción y lo que lleva en la mano |
| **Cámara** | El plano, a quién mira y cómo se mueve. En «Automática» la elige la aplicación |
| **Línea** | Si es narración, diálogo o pensamiento, quién la dice, el silencio de después y el efecto que se ve. También se puede dividir en dos, no mostrarla o añadir un momento sin palabras |

Casi todo se elige viendo la propia escena con cada opción. A los personajes también se los puede pulsar en la imagen, o arrastrar su nombre a otro sitio. Lo que hace cada uno sigue así hasta que lo cambies en otra línea.

Lo hecho a mano es [una versión más del capítulo](#varias-versiones-del-mismo-capítulo). Se edita la que se está viendo, arriba se cambia de una a otra, y con «Empezar otra versión» se deja la de ahora como está.

No hay que guardar: se guarda solo y se puede deshacer. El texto del libro no se pierde nunca, y lo que dejes de mostrar se queda en el guion por si lo quieres recuperar. Cuando llevas unos segundos sin cambiar nada, se graban las voces de las escenas que lo necesiten.

Los personajes, los escenarios y los objetos nuevos se crean desde el editor o desde la página del libro. Los objetos se montan con piezas sencillas, como cajas, cilindros o siluetas dibujadas punto a punto, y también se puede partir de uno que ya exista.

## Qué sabe dibujar

| Parte | Qué hay |
|---|---|
| **Estilos** | 16: tinta china, acuarela, grabado, celuloide, papel recortado, plastilina, píxel, cine negro, cómic, vitral, neón, óleo, ukiyo-e, teatro de sombras, lápices de color y mosaico |
| **Lugares** | 16 relieves, 32 tipos de edificio, 27 estancias, 26 plantas, 199 objetos, 23 suelos y 15 culturas |
| **Ambiente** | 17 momentos del día, 18 estados del tiempo, 14 atmósferas y 16 horizontes |
| **Personajes** | 24 especies, 28 trajes, 20 peinados, 21 tocados, 17 complementos y 33 objetos para llevar en la mano |
| **Actuación** | 30 poses, 16 emociones y 18 efectos |
| **Cámara** | 15 planos y 9 movimientos |

Lo que no está en esas listas se puede montar con piezas simples: un artefacto raro, un monumento, una nave. Lo hace la IA cuando hace falta, o tú en el editor de objetos.

Si el texto habla de una multitud o de un ejército, el fondo se llena de gente vestida según el lugar. El «Sistema» de las novelas de fantasía es una ventana de luz que aparece cuando habla, y los espíritus aparecen y se desvanecen.

Cada libro tiene un estilo principal y otros para los recuerdos, los sueños y los cuentos dentro del cuento. La aplicación entera cambia de aspecto con él. Al elegir el de un libro nuevo, la IA sabe cuáles tienen ya los demás de tu biblioteca, para que dos novelas del mismo género no se parezcan.

## Voces

Cada personaje recibe la suya según su edad, su figura y su especie, y se puede retocar. Se graban en tu equipo con voces de [Piper](https://github.com/OHF-Voice/piper1-gpl), sin instalar nada más: en `models/` hay una de español y otra de inglés.

Para añadir más voces o más idiomas, copia en `models/` el archivo `.onnx` de una [voz de Piper](https://huggingface.co/rhasspy/piper-voices) junto con su `.onnx.json` y reinicia. Si un libro está en un idioma sin voz, lo lee el navegador.

Si a un capítulo le faltan voces, por ejemplo porque cerraste la aplicación mientras se grababan, en su fila aparece «Grabar voces».

[FFmpeg](https://ffmpeg.org) es opcional. Si está instalado, las grabaciones ocupan unas ocho veces menos.

## Teclas

Al ver un capítulo:

| Tecla | Qué hace |
|---|---|
| `Espacio` o `K` | Pausar y seguir |
| `←` `→` | Línea anterior y siguiente |
| `Mayús` + `←` `→` | Escena anterior y siguiente |
| `E` y `Mayús` + `E` | Estilo siguiente y anterior |
| `O` | Volver al estilo del libro |
| `C` | Devolver la cámara después de moverla con el ratón |
| `M` | Cambiar este momento a mano |
| `F` | Pantalla completa |
| `Esc` | Salir |

En el editor:

| Tecla | Qué hace |
|---|---|
| `↑` `↓` | Línea anterior y siguiente. Con `Mayús` se eligen varias |
| `Av Pág` y `Re Pág` | Escena siguiente y anterior |
| `Espacio` | Ver desde esta línea, o parar |
| `R` | Ver solo esta línea |
| `E` | Escribir en el texto |
| `1` a `8`, y `0` | La dice ese personaje de la escena, o ninguno |
| `A` | Cámara automática, o fija |
| `O` | Otra cámara |
| `N` | Empezar otra escena en esta línea |
| `D` | Dividir la línea en dos |
| `S` | Añadir un momento sin palabras |
| `Supr` | No mostrar la línea |
| `Ctrl` + `Z` y `Ctrl` + `Y` | Deshacer y rehacer |

## Cómo funciona

1. **Lectura.** El archivo se convierte en capítulos y líneas: narración, diálogo o pensamiento. Los capítulos salen de su índice o de sus títulos. En los PDF se reconstruyen los párrafos a partir de la posición de las letras.
2. **Estudio.** La IA lee una muestra del libro y prepara su biblia: estilo, personajes y lugares. Los que aparecen después se van sumando.
3. **Dirección.** Cada capítulo se divide en tramos. La IA recibe las líneas numeradas y responde con escenas: qué líneas abarca cada una, quién está y qué pasa en cada línea. Como solo cita números, no puede alterar el texto.
4. **Voces.** Se graba cada escena y se apunta cuándo empieza cada línea, para que la boca, el globo y la cámara vayan a la vez.
5. **Escenario.** El navegador construye el lugar y los personajes con geometría propia, los anima y los pinta en el estilo elegido.

Lo que se dirige a mano se guarda con la misma forma que lo que dirige la IA: escenas con sus anotaciones. Por eso un capítulo que hizo una IA se puede retocar, y uno hecho a mano se puede volver a dirigir con IA, en otra versión.

Si una respuesta llega incompleta o mal escrita, se aprovecha lo que sirve. Si no sirve nada, ese tramo se dirige por palabras clave y el espectáculo no se corta.

```
packages/core    el vocabulario, los esquemas, la dirección sin IA y los cambios a mano
packages/stage   el motor: mundos, personajes, estilos, cámara y efectos (Three.js)
apps/server      lectura de libros, dirección con IA, voces y API (Hono)
apps/web         la aplicación (React)
models           las voces
library          tus libros con sus escenas y sus grabaciones; no se sube a git
```

## Desarrollo

```sh
npm run dev         # se actualiza al guardar
npm test
npm run typecheck
```

Todo lo que se puede dibujar está en [packages/core/src/catalog.ts](packages/core/src/catalog.ts). De ahí salen las instrucciones para la IA, los esquemas que validan sus respuestas y los menús de la aplicación. Para añadir un edificio, una planta, un traje o un estilo, ponlo en esa lista: `npm run typecheck` señalará qué falta por dibujar.

El **Taller** de la aplicación sirve para probar cualquier combinación de personaje, lugar, luz y estilo, sin libro ni IA.

La configuración es opcional y está explicada en [.env.example](.env.example).

## Usuarios

En tu equipo no hace falta entrar con usuario. En cuanto creas uno, para usar la aplicación hay que entrar, y sin usuario solo se ve la biblioteca pública:

```sh
npm run user -- ana            # crea a «ana» o cambia su contraseña
npm run user                   # quién puede entrar
npm run user -- --admin ana    # ana también administra
npm run user -- --remove ana   # la quita
```

La contraseña se pide aparte y no se ve al escribirla. No hace falta reiniciar. Quien entra puede cambiar la suya y cerrar la sesión en Ajustes.

El primer usuario administra la aplicación: suyos son los libros que ya había, las claves del servidor y los programas instalados en él. Los demás tienen su propia biblioteca y sus propios ajustes, y dirigen a mano, con su propio agente, o con OpenRouter o la API de Claude y la clave que pone cada uno. Nadie gasta la de otro ni ve sus libros mientras no los publique. Quien no administra puede tener hasta 20 libros de 40 MB y 20 capítulos en cola.

Quien administra puede dejar que cualquiera cree una cuenta, en Ajustes. Viene apagado.

## Biblioteca pública

Un libro se publica desde su página, en «Biblioteca pública», y desde ahí mismo se quita cuando se quiera. Hace falta haber creado algún usuario.

- **Quien visita** ve los libros publicados sin entrar: los capítulos dirigidos y los que se dirijan después. No recibe el texto de los que están sin dirigir.
- **Quien entra** puede dirigir su propia versión de cualquier capítulo, con su IA o a mano. No toca la de nadie, y se puede ocultar.
- **Cada lector** elige qué versión prefiere, para todo el libro o capítulo a capítulo, y puede cambiarla a mitad de un capítulo.

Al publicar se ve tu nombre de usuario. Si quitas el libro, las versiones de otros dejan de verse y vuelven si lo publicas otra vez; si lo borras, se borran con él. Publica solo libros que puedas compartir: tuyos, de dominio público o con permiso.

## Publicarla en internet

Ponla detrás de un proxy con HTTPS, como nginx, y escribe su dirección en `PUBLIC_URL`. Así nadie entra sin usuario, ni siquiera antes de crear el primero. El proxy debe conservar la cabecera `Host` y poner la dirección de cada visita en `X-Forwarded-For`: con ella se frena a quien prueba contraseñas.

## Privacidad

- Los libros, las escenas y las voces se guardan en `library/`, en tu equipo. Solo los ve quien los subió, salvo los que publique.
- Solo sale el texto que se manda a la IA que hayas elegido. Con LM Studio o sin IA no sale nada.
- Con tu token, el texto pasa por el equipo de tu agente y llega a la empresa que lo hace.
- Los programas de otras empresas, como Codex o Grok Build, pueden guardar su propio historial de lo que se les pide.
- El servidor solo atiende a este equipo, salvo que cambies `HOST` o pongas su dirección en `PUBLIC_URL`. De las contraseñas solo se guarda una huella de la que no se pueden sacar.
- Cuando lee el navegador, se usa una voz instalada en el equipo. Si no hay ninguna de ese idioma, el navegador puede recurrir a una en línea.

## Antes y después

La primera versión dibujaba siempre con la misma cámara y dos estilos. Esta se ha escrito de nuevo sobre la misma idea.

![La primera versión y los 16 estilos de esta](docs/antes-y-despues/4-estilos.jpg)

Más comparaciones: [portada](docs/antes-y-despues/1-portada.jpg), [duelo](docs/antes-y-despues/2-duelo.jpg) y [conversación](docs/antes-y-despues/3-conversacion.jpg).

## Licencias de lo que usa

- espeak-ng, que convierte el texto en fonemas: GPL-3.0 o posterior.
- pdfjs-dist y @anthropic-ai/sdk: Apache-2.0.
- three, react, react-router, zustand, hono, vite, onnxruntime-node, fflate y node-html-parser: MIT.
- Las tipografías vienen de [Fontsource](https://fontsource.org): OFL-1.1, y Special Elite con Apache-2.0.
- Cada voz de Piper tiene su propia licencia.

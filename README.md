# Novel Visualizer

Convierte una novela en un espectáculo audiovisual. Le das un EPUB, un PDF o un archivo de texto, y una IA lo dirige escena por escena: decorados, personajes con voz propia, cámara, luz, clima y efectos.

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

La primera vez encontrarás el cuento de muestra ya dirigido, así que puedes verlo sin configurar nada. Para ver un libro tuyo, arrástralo a la ventana y pulsa «Empezar a dirigir». No hay que esperar a que termine: en cuanto están las primeras escenas, ya se puede ver.

## Quién dirige

Se elige en **Ajustes**, y se puede cambiar en cualquier momento.

| Opción | Qué necesita | A tener en cuenta |
|---|---|---|
| **Claude Code** | El comando `claude` instalado y con la sesión iniciada | Usa tu plan, sin claves |
| **API de Claude** | `ant auth login`, o `ANTHROPIC_API_KEY` en `.env` | Se paga por uso |
| **OpenRouter** | `OPENROUTER_API_KEY` en `.env` | Sirve cualquiera de sus modelos |
| **LM Studio** | Un modelo cargado y su servidor activo | El libro no sale de tu equipo. Cárgalo con 16.000 tokens de contexto o más; a partir de 24.000 recibe instrucciones más completas |
| **Sin IA** | Nada | Dirige por palabras clave: es inmediato y más limitado |

Para entrar en la API de Claude sin crear una clave:

```sh
ant auth login   # o pon ANTHROPIC_API_KEY en .env. CLI «ant»: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

En Windows, si instalas `ant` dentro de WSL, la aplicación solo encontrará esa sesión si también se ejecuta ahí. Si no, usa la clave.

Con la API de Claude se usa por defecto Claude Opus 5.6, que solo está disponible para organizaciones que conservan los datos 30 días. Si la tuya trabaja con retención cero, elige otro modelo en Ajustes. Cuando el modelo rechaza un fragmento por seguridad, la propia API lo pasa a otro, salvo con Haiku.

Mientras ves un capítulo, el siguiente se va dirigiendo solo. Se puede apagar en Ajustes. La página de cada libro muestra cuántas consultas y cuántos tokens lleva gastados.

## Qué sabe dibujar

| Parte | Qué hay |
|---|---|
| **Estilos** | 16: tinta china, acuarela, grabado, celuloide, papel recortado, plastilina, píxel, cine negro, cómic, vitral, neón, óleo, ukiyo-e, teatro de sombras, lápices de color y mosaico |
| **Lugares** | 16 relieves, 32 tipos de edificio, 27 estancias, 26 plantas, 186 objetos, 23 suelos y 15 culturas |
| **Ambiente** | 17 momentos del día, 18 estados del tiempo, 14 atmósferas y 16 horizontes |
| **Personajes** | 24 especies, 28 trajes, 20 peinados, 21 tocados, 17 complementos y 29 objetos para llevar en la mano |
| **Actuación** | 30 poses, 16 emociones y 18 efectos |
| **Cámara** | 15 planos y 9 movimientos |

Lo que no está en esas listas, la IA puede esculpirlo con piezas simples: un artefacto raro, un monumento, una nave.

Cada libro tiene un estilo principal y otros para los recuerdos, los sueños y los cuentos dentro del cuento. La aplicación entera cambia de aspecto con él.

## Voces

Cada personaje recibe la suya según su edad, su figura y su especie, y se puede retocar. Se graban en tu equipo con voces de [Piper](https://github.com/OHF-Voice/piper1-gpl), sin instalar nada más: en `models/` hay una de español y otra de inglés.

Para añadir más voces o más idiomas, copia en `models/` el archivo `.onnx` de una [voz de Piper](https://huggingface.co/rhasspy/piper-voices) junto con su `.onnx.json` y reinicia. Si un libro está en un idioma sin voz, lo lee el navegador.

Si a un capítulo le faltan voces, por ejemplo porque cerraste la aplicación mientras se grababan, en su fila aparece «Grabar voces».

[FFmpeg](https://ffmpeg.org) es opcional. Si está instalado, las grabaciones ocupan unas ocho veces menos.

## Teclas

| Tecla | Qué hace |
|---|---|
| `Espacio` o `K` | Pausar y seguir |
| `←` `→` | Línea anterior y siguiente |
| `Mayús` + `←` `→` | Escena anterior y siguiente |
| `E` y `Mayús` + `E` | Estilo siguiente y anterior |
| `O` | Volver al estilo del libro |
| `C` | Devolver la cámara después de moverla con el ratón |
| `F` | Pantalla completa |
| `Esc` | Salir |

## Cómo funciona

1. **Lectura.** El archivo se convierte en capítulos y líneas: narración, diálogo o pensamiento. En los PDF se reconstruyen los párrafos a partir de la posición de las letras.
2. **Estudio.** La IA lee una muestra del libro y prepara su biblia: estilo, personajes y lugares. Los que aparecen después se van sumando.
3. **Dirección.** Cada capítulo se divide en tramos. La IA recibe las líneas numeradas y responde con escenas: qué líneas abarca cada una, quién está y qué pasa en cada línea. Como solo cita números, no puede alterar el texto.
4. **Voces.** Se graba cada escena y se apunta cuándo empieza cada línea, para que la boca, el globo y la cámara vayan a la vez.
5. **Escenario.** El navegador construye el lugar y los personajes con geometría propia, los anima y los pinta en el estilo elegido.

Si una respuesta llega incompleta o mal escrita, se aprovecha lo que sirve. Si no sirve nada, ese tramo se dirige por palabras clave y el espectáculo no se corta.

```
packages/core    el vocabulario, los esquemas y la dirección sin IA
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

## Privacidad

- Los libros, las escenas y las voces se guardan en `library/`, en tu equipo.
- Solo sale el texto que se manda a la IA que hayas elegido. Con LM Studio o sin IA no sale nada.
- El servidor solo atiende a este equipo, salvo que cambies `HOST`.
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

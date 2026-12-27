/** «La lámpara de Iris»: an original story that travels through as many looks as it can. */
import type { SceneScript } from './script.ts';

export const TITLE = 'La lámpara de Iris';
export const AUTHOR = 'Un cuento de muestra';

export const DESIGN = {
  logline: 'Una niña que siempre se saltaba los finales entra en los cuentos que nadie terminó para devolverles la luz.',
  genre: 'Fantasía',
  era: 'Un faro, y todos los lugares a los que alumbra',
  arts: {
    now: 'watercolor', memory: 'pencil', dream: 'mosaic', tale: 'shadow',
    why: 'La costa de Iris es acuarela; cada cuento en el que entra trae su propia manera de estar dibujado.',
  },
  characters: [
    {
      id: 'iris', name: 'Iris', role: 'Nieta del farero. Lee los finales antes que los principios', figure: 'feminine', age: 'teen', build: 'slim', skin: '#e8bd9b', eyes: '#3f7a5a',
      hair: 'twin-braids', hairColor: '#93401f', outfit: 'coat', colors: ['#e8b41f', '#2f6b62', '#f4e7c3'], accessories: ['scarf', 'satchel'], traits: ['freckles'], held: 'none', pitch: 0.4, pace: 0.2,
    },
    {
      id: 'bastian', name: 'Bastián', aliases: ['abuelo'], role: 'El farero de Punta Sal', figure: 'masculine', age: 'elder', build: 'broad', skin: '#d9a883', eyes: '#33526b',
      hair: 'slick', hairColor: '#e6e2d8', beard: 'full', outfit: 'coat', colors: ['#28405f', '#8a6a43', '#d9cbb3'], headwear: 'cap', pitch: -0.5, pace: -0.5,
    },
    {
      id: 'zorro', name: 'El zorro', aliases: ['zorro azul'], role: 'Vive en la llama del farol', species: 'fox', figure: 'masculine', age: 'adult', height: 1.05,
      eyes: '#ffd46b', colors: ['#2f6fc4', '#eaf3ff', '#8fd0ff'], traits: ['glowing-eyes'], pitch: 0.1, pace: 0.5,
    },
    {
      id: 'borron', name: 'El Borrón', role: 'Se come los dibujos que nadie termina', species: 'shade', figure: 'neutral', age: 'adult', height: 1.25, eyes: '#f3f0e8',
      colors: ['#17151c', '#2c2836', '#5b5470'], traits: ['glowing-eyes'], pitch: -0.7, pace: -0.6,
    },
    {
      id: 'borroncito', name: 'Borrón', role: 'Un amigo, sesenta años después', species: 'slime', figure: 'neutral', age: 'child', height: 1.1, eyes: '#20202a',
      colors: ['#3b3850', '#6d6a92', '#f3f0e8'], pitch: 0.6, pace: -0.2,
    },
    {
      id: 'farera', name: 'La primera farolera', role: 'Encendió la primera lámpara', figure: 'feminine', age: 'adult', build: 'slim', hair: 'long', hairColor: '#17120f', skin: '#a86d47',
      outfit: 'desert', colors: ['#b5523a', '#e6dcc3', '#d8a63c'], headwear: 'none', accessories: ['cape'], held: 'torch',
    },
    {
      id: 'qing', name: 'Maestra Qing', aliases: ['Qing'], role: 'Guarda la montaña de tinta', figure: 'feminine', age: 'adult', build: 'athletic', height: 1.08, skin: '#f0cfae', eyes: '#1d1713',
      hair: 'bun', hairColor: '#17120f', outfit: 'battle-robe', colors: ['#f1ede2', '#20242c', '#b3322c'], headwear: 'hair-crown', accessories: ['sash'], held: 'jian', pitch: -0.3, pace: -0.3,
    },
    {
      id: 'tigre', name: 'El Tigre de Ceniza', aliases: ['tigre'], role: 'Tenía rayas; ahora tiene tachones', species: 'tiger', figure: 'masculine', age: 'adult', height: 1.35, eyes: '#ff9c3a',
      colors: ['#b9b2a6', '#1c1a1d', '#efe9dc'], traits: ['glowing-eyes'],
    },
    {
      id: 'iris-nina', name: 'Iris con cuatro años', figure: 'feminine', age: 'child', skin: '#e8bd9b', eyes: '#3f7a5a', hair: 'messy', hairColor: '#93401f', outfit: 'dress',
      colors: ['#e8b41f', '#f4e7c3', '#2f6b62'], traits: ['freckles'], pitch: 0.7, pace: 0.2,
    },
    {
      id: 'k7', name: 'Detective K-Siete', aliases: ['K-7', 'el robot'], role: 'Robot, detective y óxido', species: 'robot', figure: 'masculine', age: 'adult', build: 'broad', height: 1.1, eyes: '#ffb03a',
      outfit: 'coat', colors: ['#a58a5e', '#4a4f5c', '#ff5a3c'], headwear: 'fedora', pitch: -0.2, pace: -0.2,
    },
    {
      id: 'dama', name: 'La mujer del despacho', role: 'Dijo algo muy importante', figure: 'feminine', age: 'adult', build: 'slim', skin: '#f0cdb0', eyes: '#33526b', hair: 'wavy', hairColor: '#c79a56',
      outfit: 'dress', colors: ['#9b1c2e', '#1b1a1d', '#efe3c8'], headwear: 'beret', accessories: ['gloves', 'earrings'], pitch: -0.4, pace: -0.3,
    },
    {
      id: 'rey', name: 'El rey Pliegue', aliases: ['rey'], role: 'Mide lo que una silla y manda lo que una torre', figure: 'masculine', age: 'adult', build: 'stout', height: 0.66, skin: '#f0cdb0', eyes: '#4a3426',
      hair: 'curly', hairColor: '#c9622f', beard: 'mustache', outfit: 'noble', colors: ['#c0392f', '#f2d27a', '#3b66a6'], headwear: 'crown', accessories: ['cape'], held: 'staff', pitch: 0.8, pace: 0.6,
    },
    {
      id: 'dragon', name: 'El dragón', role: 'Es de papel. Y echa fuego', species: 'dragon', figure: 'masculine', age: 'teen', height: 1.15, eyes: '#ffe08a',
      colors: ['#3d9b7a', '#f3e2b0', '#e2703a'], pitch: 0.3, pace: -0.1,
    },
    {
      id: 'bastian-nino', name: 'Bastián, de niño', figure: 'masculine', age: 'child', skin: '#d9a883', eyes: '#33526b', hair: 'bob', hairColor: '#5b3a24', outfit: 'casual',
      colors: ['#4c7a9b', '#e6d3a8', '#8a5c36'],
    },
  ],
  places: [
    {
      id: 'punta-sal', name: 'Punta Sal', inside: false, land: 'cliff', ground: 'grass', water: 'sea', backdrop: 'ocean', flora: ['grass', 'bush'], culture: 'rustic', layout: 'lone', structures: ['lighthouse'],
      props: ['rowboat', 'fence', 'anchor'], colors: ['#e9e4d6', '#b8412f', '#5f8f8a'],
    },
    {
      id: 'cuarto-del-farero', name: 'El cuarto del farero', inside: true, room: 'living-room', ground: 'planks', culture: 'rustic', backdrop: 'ocean',
      props: ['lente-del-faro', 'fireplace', 'armchair', 'bookshelf', 'telescope', 'rug', 'oil-lamp'], colors: ['#8a5c36', '#d9b77a', '#2f5d62'],
    },
    {
      id: 'primera-noche', name: 'La primera noche', inside: false, land: 'dunes', ground: 'sand', backdrop: 'mountains', flora: ['dead-tree'], culture: 'primitive', layout: 'none', structures: [],
      props: ['campfire', 'boulder'], colors: ['#c98f4f', '#3a2a4a'],
    },
    {
      id: 'montana-de-tinta', name: 'La montaña de tinta', inside: false, land: 'peaks', ground: 'flagstone', water: 'waterfall', backdrop: 'karst', flora: ['pine', 'bamboo'], culture: 'chinese', layout: 'lone',
      structures: ['temple', 'gate'], props: ['stone-lantern', 'incense-burner'], colors: ['#20242c', '#f1ede2', '#b3322c'],
    },
    {
      id: 'patio-del-templo', name: 'El patio del templo', inside: false, land: 'terraces', ground: 'flagstone', backdrop: 'mountains', flora: ['maple', 'bamboo'], culture: 'chinese', layout: 'courtyard',
      structures: ['temple', 'pavilion'], props: ['gong', 'stone-lantern', 'weapon-rack'], colors: ['#2b2e36', '#f1ede2', '#b3322c'],
    },
    {
      id: 'cuarto-de-iris', name: 'El cuarto de Iris', inside: true, room: 'bedroom', ground: 'planks', culture: 'rustic', props: ['bed', 'stool', 'books', 'candle', 'round-rug'], colors: ['#e8d9b0', '#7a9b8c', '#8a5c36'],
    },
    {
      id: 'avenida-9', name: 'La avenida 9', inside: false, land: 'plain', ground: 'asphalt', water: 'puddles', backdrop: 'megacity', flora: [], culture: 'scifi', layout: 'street', structures: ['skyscraper', 'stall', 'house'],
      props: ['neon-sign', 'vending-machine', 'hover-car', 'street-lamp', 'hologram'], colors: ['#1a1f3a', '#ff3f8e', '#27c4c9', '#7a4dff'],
    },
    {
      id: 'despacho', name: 'El despacho de K-Siete', inside: true, room: 'office', ground: 'planks', culture: 'modern', props: ['desk', 'chair', 'typewriter', 'phonograph', 'locker', 'floor-lamp'], colors: ['#3a3a40', '#b8b2a4'],
    },
    {
      id: 'la-maquina', name: 'Dentro de la máquina', inside: false, land: 'floating', ground: 'checker', backdrop: 'skyline', flora: ['crystals'], culture: 'scifi', layout: 'ring', structures: ['monolith', 'portal'],
      props: ['server-rack', 'console', 'magic-crystal'], colors: ['#23305c', '#3fe0b0', '#ff5fa2'],
    },
    {
      id: 'reino-de-papel', name: 'El reino de papel', inside: false, land: 'hills', ground: 'meadow', water: 'river', backdrop: 'forest', flora: ['cherry', 'flowers', 'oak'], culture: 'fairytale', layout: 'lone',
      structures: ['castle', 'windmill'], props: ['signpost', 'flag', 'fountain'], colors: ['#e9d8a6', '#d9572f', '#5a9b8c', '#f2b5a0'],
    },
    {
      id: 'colina-del-dragon', name: 'La colina del dragón', inside: false, land: 'canyon', ground: 'redsand', backdrop: 'mesas', flora: ['twisted'], culture: 'fairytale', layout: 'none', structures: ['ruin'],
      props: ['treasure', 'boulder', 'dragon-egg'], colors: ['#c9622f', '#f2d27a', '#7a3b52'],
    },
    {
      id: 'capilla-de-los-finales', name: 'La capilla de los finales', inside: true, room: 'chapel', ground: 'marble', culture: 'gothic', props: ['altar', 'candelabra', 'pew', 'lectern'], colors: ['#2b3a7a', '#b3322c', '#d8a63c', '#2c8d63'],
    },
    {
      id: 'sin-dibujar', name: 'El sitio sin dibujar', inside: false, land: 'floating', ground: 'crystal', backdrop: 'planets', flora: ['coral'], culture: 'fairytale', layout: 'none', structures: ['stairway'],
      props: ['floating-crystal'], colors: ['#2a2350', '#8f7ad6', '#f2d27a'],
    },
    {
      id: 'cuarto-de-bastian', name: 'El cuarto de Bastián, hace sesenta años', inside: true, room: 'bedroom', ground: 'planks', culture: 'rustic', props: ['desk', 'chair', 'bed', 'globe', 'rug'], colors: ['#cbb68c', '#6f8a9a'],
    },
  ],
  builds: [
    {
      id: 'lente-del-faro', name: 'La lente del faro', kind: 'prop',
      parts: [
        'cyl .42 .5 .5 @0,0,0 stone bevel=.03',
        'cyl .16 .16 .35 @0,.5,0 bronze',
        'ring .5 .035 @0,.88,0 bronze',
        'lathe .46,.88 .56,1.2 .58,1.5 .56,1.8 .46,2.1 glass #cfeee4',
        'ring .585 .02 @0,1.2,0 bronze',
        'ring .6 .02 @0,1.5,0 bronze',
        'ring .585 .02 @0,1.8,0 bronze',
        'box .03 1.24 .03 @0,.88,.56 bronze ring=6,.56',
        'ball .14 @0,1.5,0 flame glow=1 light=#ffd27a,1.6',
        'lathe .5,2.1 .34,2.3 .08,2.42 bronze',
        'ball .07 @0,2.48,0 gold',
      ],
    },
  ],
};

export const CHAPTERS: { title: string; scenes: SceneScript[] }[] = [
  {
    title: 'El faro',
    scenes: [
      {
        title: 'Punta Sal', place: 'punta-sal', time: 'stormy', weather: ['storm'], mood: 'mysterious',
        lines: [
          'El faro de Punta Sal llevaba cien años encendido, y esa noche el viento quería saber por qué. // establishing crane-down',
          'Abajo, el mar golpeaba las rocas como quien llama a una puerta. Arriba, una sola ventana seguía despierta. // low-angle push-in; fx lightning',
        ],
      },
      {
        title: 'La página que falta', place: 'cuarto-del-farero', time: 'night', mood: 'serene', cast: ['bastian seat sit tired', 'iris left sit-floor happy book'],
        lines: [
          'Iris tenía trece años, un impermeable amarillo y la mala costumbre de leer los finales antes que los principios. // medium iris push-in; iris read happy',
          'iris: Abuelo, a este cuento le falta la última página. // close iris; iris read suspicious',
          'bastian: No le falta. Se la comieron. // medium bastian push-in; bastian calm',
          'Bastián lo dijo sin levantar la voz, como quien habla de ratones. // wide static',
          'iris: ¿Quién? // close iris static; iris kneel surprised',
          'bastian: Siéntate, que esto empieza hace mucho. // close bastian push-in; bastian point tender',
        ],
      },
      {
        title: 'La primera lámpara', place: 'primera-noche', time: 'night', mood: 'sacred', register: 'tale', cast: ['farera center stand calm torch', 'borron offstage raise furious'],
        lines: [
          'Antes de que hubiera faros, la noche era una sola, y los cuentos se perdían en ella en cuanto alguien dejaba de contarlos. // establishing pan-right',
          'Una mujer encendió una lámpara para terminar el suyo. Y vio que la luz no alumbraba el camino: alumbraba lo que faltaba por contar. // full farera orbit; farera raise determined; fx light-rays farera',
          'Desde entonces siempre hay alguien que la cuida. Y siempre hay algo que viene a apagarla. // wide pull-out; borron back raise furious; farera guard afraid',
          'Lo llaman el Borrón. Se come los dibujos que nadie termina. // low-angle borron push-in; borron raise furious; fx darkness borron',
        ],
      },
      {
        title: 'La luz pequeña', place: 'cuarto-del-farero', time: 'night', mood: 'horror', cast: ['bastian center stand surprised', 'iris left stand surprised', 'borron offstage raise furious', 'zorro offstage stand smug'],
        lines: [
          'En ese momento, el faro se apagó. // wide static; fx darkness',
          'No fue el viento. Algo había entrado por debajo de la puerta, negro y lento, y donde tocaba el suelo, el suelo dejaba de estar dibujado. // low-angle borron push-in; borron back raise furious; bastian guard determined',
          'iris: ¡Abuelo! // close iris handheld; iris recoil afraid',
          'bastian: Toma. Es pequeña, pero es la misma luz. // medium bastian static; bastian reach tender lantern',
          'Le puso en las manos un farol viejo, de latón. Estaba tibio, como si alguien acabara de soltarlo. // detail iris push-in; iris reach surprised lantern; bastian none',
          'bastian: Enciéndela donde haga falta. Y esta vez, Iris, no te saltes el final. // close bastian push-in; bastian hands-behind tender',
          'La mecha prendió sola. De la llama saltó un zorro azul, se sacudió las chispas y la miró con impaciencia. // full zorro push-in; zorro front-right stand smug; fx sparkle zorro',
          'zorro: ¿Vienes, o te lo lees? // close zorro static; zorro sit smug',
          'E Iris, que nunca había saltado dentro de nada, saltó. // wide push-in; iris run determined offstage; zorro offstage; fx portal center',
        ],
      },
    ],
  },
  {
    title: 'La montaña de tinta',
    scenes: [
      {
        title: 'Tres trazos', place: 'montana-de-tinta', time: 'dawn', weather: ['mist'], mood: 'mysterious', art: 'ink', cast: ['iris left stand surprised lantern', 'zorro front-left stand calm', 'qing offstage stand calm'],
        lines: [
          'Cayó sobre una montaña que alguien había pintado con tres trazos. // establishing crane-down',
          'No había más colores que el negro y el blanco, y entre los dos cabían mil grises. Hasta su impermeable parecía tinta aguada. // full iris orbit; iris relaxed surprised',
          'zorro: Límpiate los pies. Aquí todo mancha. // close zorro static; zorro suspicious',
          'Por la escalera bajaba una mujer de túnica blanca. No hacía ruido, y la espada que llevaba tampoco. // low-angle qing push-in; qing right hands-behind calm',
          'qing: Llegas tarde, farolera. El Tigre de Ceniza ya ha borrado el valle. // medium qing static; qing hands-behind determined',
          'iris: Yo no soy farolera. Yo solo… // close iris push-in; iris recoil afraid',
          'qing: Entonces sujeta la luz y no pestañees. // close qing static; qing guard determined',
        ],
      },
      {
        title: 'El Tigre de Ceniza', place: 'patio-del-templo', time: 'overcast', weather: ['ash'], mood: 'epic', art: 'ink', cast: ['qing left guard determined jian', 'tigre offstage stand furious', 'iris back-left stand afraid lantern', 'zorro front-left stand suspicious'],
        lines: [
          'El tigre salió de la niebla sin prisa. No tenía rayas: tenía tachones. // full tigre push-in; tigre right stand furious; fx smoke tigre',
          'Saltó. // low-angle tigre handheld; tigre attack; fx shockwave tigre',
          'Qing giró sobre un pie, y su espada dibujó en el aire un círculo tan perfecto que el tigre tuvo que rodearlo. // full qing orbit; qing attack determined; fx slash qing',
          'Una vez. Dos veces. A la tercera, la montaña entera contuvo la respiración. // high-angle tigre crane-up; qing cast furious; fx sword-rain tigre',
          'qing: ¡Ahora, niña! ¡La linterna! // close qing handheld; qing point furious',
          'Iris no sabía cómo se enciende una montaña. Así que levantó el farol y pensó en la primera vez que alguien le había leído en voz alta. // medium iris push-in; iris raise calm',
        ],
      },
      {
        title: 'Todas las voces', place: 'cuarto-de-iris', time: 'night', mood: 'romantic', register: 'memory', cast: ['bastian right sit happy book', 'iris-nina left sit-floor happy'],
        lines: [
          'Ella tenía cuatro años y fiebre. Él hacía todas las voces, y las hacía todas mal. // wide push-in; bastian read happy',
          'bastian: Y entonces el dragón dijo… ¿Qué crees tú que dijo? // close bastian static; bastian point laughing',
          'iris-nina: ¡Salud! // close iris-nina push-in; iris-nina cheer laughing',
        ],
      },
      {
        title: 'Un trazo', place: 'patio-del-templo', time: 'golden', weather: ['petals'], mood: 'triumphant', art: 'ink', cast: ['iris center raise happy lantern', 'qing right stand calm jian', 'tigre back-left sit calm', 'zorro front-left sit calm'],
        lines: [
          'La luz salió del farol como sale la risa: sin pedir permiso. // low-angle iris crane-up; iris raise laughing; fx light-rays iris',
          'Cuando volvió a abrir los ojos, el tigre era otra vez un tigre, y las rayas le quedaban muy bien. // full tigre orbit; tigre sit happy',
          'Qing envainó la espada e hizo una reverencia. En la palma de Iris dejó una gota de tinta que no se secaba. // wide static; qing bow calm none; iris bow happy; fx sparkle iris',
          'qing: Un trazo. Te harán falta más. // close qing push-in; qing hands-behind tender',
        ],
      },
    ],
  },
  {
    title: 'La ciudad sin noche',
    scenes: [
      {
        title: 'Avenida 9', place: 'avenida-9', time: 'night', weather: ['rain'], mood: 'mysterious', art: 'neon', cast: ['iris left stand surprised lantern', 'k7 offstage stand suspicious', 'zorro front-left stand tired'],
        lines: [
          'La página siguiente olía a lluvia y a cable quemado. // establishing crane-down',
          'Los edificios subían hasta donde alcanzaba el presupuesto, y cada uno gritaba su nombre en un color distinto. // low-angle pan-left',
          'k7: Identificación. // medium k7 push-in; k7 right point suspicious',
          'El robot llevaba gabardina y sombrero. Del sombrero goteaba agua; de la gabardina, óxido. // full k7 orbit; k7 proud neutral',
          'iris: Iris. Vengo de un faro. // close iris static; iris hands-behind afraid',
          'k7: Detective K-Siete. Vengo de una oferta. // close k7 static; k7 smug',
          'k7: Se nos están apagando los recuerdos, señorita Faro. Mire usted. // over-shoulder k7 push-in; k7 reach sad orb',
        ],
      },
      {
        title: 'Memoria en blanco y negro', place: 'despacho', time: 'night', mood: 'melancholic', register: 'memory', art: 'noir', cast: ['k7 seat sit neutral', 'dama center stand sad'],
        lines: [
          'Guardaba su memoria en blanco y negro. Ocupaba menos. // establishing pan-right',
          'En ella había un despacho, una persiana y una mujer que le contaba algo muy importante. // full dama push-in; dama relaxed sad',
          'dama: Lo único que tiene que recordar, detective, es… // close dama push-in; dama reach tender',
          'Y ahí, donde debía estar el resto de la frase, solo había una mancha. // extreme-close dama static; fx darkness dama',
        ],
      },
      {
        title: 'Dentro de la máquina', place: 'la-maquina', time: 'cosmos', weather: ['sparkles'], mood: 'tense', art: 'pixel', cast: ['iris left stand determined lantern', 'k7 right stand determined', 'zorro front-left stand suspicious', 'borron offstage raise furious'],
        lines: [
          'zorro: Está dentro. Siempre está dentro. Agárrense. // medium zorro static; zorro furious; fx portal zorro',
          'Entraron en la máquina, y el mundo se volvió cuadrado. // establishing crane-down',
          'El Borrón se arrastraba por los pasillos de la memoria, y a su paso los bloques se caían de la pared como dientes. // low-angle borron push-in; borron back raise furious; fx smoke borron',
          'iris: ¡Necesito más luz! // close iris handheld; iris raise afraid',
          'El detective se abrió el pecho. Dentro, muy pequeña, parpadeaba una batería. // medium k7 push-in; k7 reach calm orb',
          'k7: Un solo uso. Qué suerte: yo también tengo un solo caso. // close k7 static; k7 tender',
          'Fue un segundo. Por primera vez, fue de día en toda la ciudad. // wide pull-out; k7 raise happy; fx explosion k7',
        ],
      },
      {
        title: 'Alguien esperando', place: 'avenida-9', time: 'dawn', mood: 'joyful', art: 'neon', cast: ['k7 center kneel calm', 'iris left kneel tender lantern', 'zorro front-right sit calm'],
        lines: [
          'k7: Ya me acuerdo. Lo único que tenía que recordar era que alguien me estaba esperando. // close k7 push-in; k7 happy',
          'En la mano de Iris, junto a la gota de tinta, había ahora una chispa. // medium iris push-in; iris stand happy; fx sparkle iris',
        ],
      },
    ],
  },
  {
    title: 'El rey de papel',
    scenes: [
      {
        title: 'Una hoja bien doblada', place: 'reino-de-papel', time: 'morning', weather: ['petals'], mood: 'playful', art: 'papercut', cast: ['rey center proud smug staff', 'iris left stand happy lantern', 'zorro front-left stand suspicious'],
        lines: [
          'El reino entero cabía en una hoja, doblada con mucho cuidado. // establishing pan-right',
          'rey: ¡Alto! ¡Nadie pasa sin hacer una reverencia! O dos. Las reverencias son gratis. // low-angle rey static; rey point angry',
          'El rey Pliegue medía lo que una silla y mandaba como si midiera lo que una torre. // high-angle rey crane-up; rey hands-on-hips smug',
          'iris: Majestad, buscamos algo que brille. // medium iris static; iris bow calm',
          'rey: Eso lo tiene el dragón. Todo lo que brilla lo tiene el dragón. Es una costumbre. // close rey push-in; rey proud tired',
        ],
      },
      {
        title: 'Un problema de diseño', place: 'colina-del-dragon', time: 'golden', mood: 'playful', art: 'papercut', cast: ['dragon back lie sad', 'iris left stand calm lantern', 'zorro front-right stand afraid'],
        lines: [
          'El dragón vivía detrás de la colina, hecho un ovillo, con el hocico debajo del ala. // establishing push-in; dragon lie crying',
          'iris: ¿Por qué lloras? // close iris static; iris reach tender',
          'dragon: Porque soy de papel. Y echo fuego. // close dragon push-in; dragon sit crying',
          'Iris lo pensó un momento. Era, sin duda, un problema de diseño. // medium iris orbit; iris think calm',
          'iris: ¿Y si lo echas hacia arriba? // low-angle iris static; iris point happy',
          'El dragón tomó aire, miró al cielo y sopló. Las nubes se encendieron como faroles de feria. // wide crane-up; dragon raise determined; fx fire dragon',
          'dragon: ¡No me he quemado! ¡No me he quemado nada! // full dragon orbit; dragon cheer laughing; fx sparkle dragon',
        ],
      },
      {
        title: 'La ventana vacía', place: 'capilla-de-los-finales', time: 'golden', mood: 'sacred', art: 'stained', cast: ['iris center stand surprised lantern', 'rey right stand calm staff', 'zorro left sit sad'],
        lines: [
          'El rey, agradecido, les abrió la capilla donde guardaba los finales. // establishing crane-up; fx light-rays',
          'Cada vidriera contaba uno. Solo había una ventana vacía, y debajo, escrito en plomo, un nombre: Bastián. // behind iris push-in; iris stand surprised',
          'iris: Es mi abuelo. // close iris static; iris sad',
          'rey: Empezó un dibujo cuando era niño y lo dejó a medias. Nunca nos dijo de qué. // medium rey static; rey hands-behind sad',
          'El zorro bajó las orejas. Él sí lo sabía. // close zorro push-in; zorro lie sad',
        ],
      },
    ],
  },
  {
    title: 'Lo que faltaba por contar',
    scenes: [
      {
        title: 'El sitio sin dibujar', place: 'sin-dibujar', time: 'cosmos', weather: ['sparkles'], mood: 'dreamlike', register: 'dream', cast: ['iris left stand afraid lantern', 'borron right stand sad', 'zorro front-left stand determined'],
        lines: [
          'Al fondo de todos los cuentos hay un sitio sin dibujar. // establishing orbit',
          'Allí esperaba el Borrón, y de cerca no era tan grande. Era grande como es grande un miedo: según a qué hora lo mires. // low-angle borron pull-out; borron stand sad',
          'zorro: Lánzale la luz. Acaba con él. // close zorro static; zorro furious',
          'Iris levantó el farol. Y entonces vio, en mitad de todo aquel negro, una línea temblorosa de lápiz. Una línea que no sabía acabarse. // over-shoulder iris push-in; iris raise surprised',
          'iris: No es un monstruo. Es un dibujo que nadie terminó. // close iris push-in; iris relaxed tender',
        ],
      },
      {
        title: 'Llamaron a cenar', place: 'cuarto-de-bastian', time: 'sunset', mood: 'melancholic', register: 'memory', cast: ['bastian-nino center sit-floor happy'],
        lines: [
          'Hace sesenta años, un niño quiso dibujarse un amigo. // wide push-in; bastian-nino read happy',
          'Llamaron a cenar. Al día siguiente ya era otro niño, un poco más mayor, y se le olvidó. // full bastian-nino pull-out; bastian-nino stand calm',
        ],
      },
      {
        title: 'Dos ojos', place: 'sin-dibujar', time: 'aurora', weather: ['sparkles'], mood: 'joyful', register: 'dream', art: 'clay', cast: ['iris left kneel tender', 'borroncito right stand surprised', 'zorro front-left sit surprised'],
        lines: [
          'Iris se arrodilló. Mojó el dedo en la gota de tinta, la encendió con la chispa y dibujó dos ojos. // medium iris push-in; iris kneel tender; fx magic-circle borroncito',
          'Después, una boca. Y como no se le ocurría nada mejor, la dibujó contenta. // close borroncito push-in; borroncito happy; fx sparkle borroncito',
          'borroncito: ¿Y ahora qué soy? // close borroncito static; borroncito surprised',
          'iris: Lo que tú quieras. Pero primero, un amigo. // two-shot iris orbit; iris reach happy; borroncito happy',
        ],
      },
      {
        title: 'En orden', place: 'punta-sal', time: 'dawn', weather: ['clear'], mood: 'serene', cast: ['bastian right stand happy', 'iris left stand happy lantern', 'zorro front-left sit smug', 'borroncito offstage stand afraid'],
        lines: [
          'Amaneció sobre Punta Sal, y el faro estaba encendido. // establishing crane-up',
          'bastian: Te lo has leído entero. // medium bastian static; bastian hands-behind happy',
          'iris: Entero. Y en orden. // close iris static; iris proud laughing book',
          'Detrás de ella, algo redondo y oscuro intentaba esconderse tras un zorro mucho más pequeño que él. // full borroncito push-in; borroncito back-left stand afraid',
          'Bastián lo reconoció enseguida. Se quitó la gorra, como se hace con los viejos amigos. // close bastian push-in; bastian bow crying',
          'bastian: Perdona el retraso. // extreme-close bastian static; bastian tender',
          'Y en alguna parte, alguien abrió un libro por la primera página. // wide pull-out; borroncito happy; fx light-rays',
        ],
      },
    ],
  },
];

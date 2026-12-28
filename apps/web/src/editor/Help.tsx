/** How this works, for whoever arrives here for the first time or wants to go faster. */
import type { ReactNode } from 'react';
import { IconButton } from '../parts/controls.tsx';
import { Dialog } from '../parts/Dialog.tsx';

const STEPS: readonly [title: string, text: string][] = [
  ['Elige una línea', 'El guion de la izquierda es el texto del capítulo, línea por línea. La imagen del centro enseña cómo se ve la que tengas elegida.'],
  ['Di quién habla', 'Debajo de la imagen están el texto, si es narración, diálogo o pensamiento, y quién lo dice.'],
  ['Coloca a la gente', 'En «Línea» cambias dónde está cada uno, su postura, su emoción y lo que lleva. Así sigue en las líneas de después, hasta que lo cambies otra vez. También puedes pulsar a alguien en la imagen, o arrastrar su nombre a otro sitio.'],
  ['Deja la cámara sola, o elígela tú', 'Mientras esté en «Automática», la aplicación escoge un plano para cada línea y lo adapta a tus cambios. Las que elijas a mano no se tocan.'],
  ['Cambia de escena cuando cambie el lugar', 'Con «Empezar otra escena aquí» el capítulo se corta en esa línea. En «Escena» eliges el lugar, la hora, el tiempo, la atmósfera y los objetos.'],
];
const KEYS: readonly [keys: string, what: string][] = [
  ['↑ ↓ ← →', 'Línea anterior o siguiente'], ['Mayús + ↑ ↓', 'Elegir varias líneas'], ['Av Pág, Re Pág', 'Escena siguiente o anterior'], ['Espacio', 'Ver desde esta línea, o parar'], ['R', 'Ver solo esta línea'], ['E', 'Escribir en el texto'],
  ['1 a 8', 'Lo dice ese personaje de la escena'], ['0', 'No lo dice nadie de la escena'], ['A', 'Cámara automática, o fija'], ['O', 'Otra cámara'], ['N', 'Empezar otra escena aquí'], ['D', 'Dividir la línea en dos'], ['S', 'Añadir un momento sin palabras'],
  ['Supr', 'No mostrar la línea'], ['Ctrl + Z', 'Deshacer'], ['Ctrl + Y', 'Rehacer'], ['Esc', 'Volver'],
];

export function Help({ onClose }: { onClose: () => void }): ReactNode {
  return (
    <Dialog title="Cómo funciona el editor" className="dialog help" onClose={onClose}>
      <div className="dialog-side">
        <header><h2>Cómo funciona</h2><IconButton icon="close" label="Cerrar" onClick={onClose} /></header>
        <ol className="help-steps">{STEPS.map(([title, text]) => <li key={title}><b>{title}</b><p>{text}</p></li>)}</ol>
        <p>Todo se guarda solo, y se puede deshacer. El texto del libro no se pierde nunca: lo que dejes de mostrar se queda en el guion.</p>
        <p>Un capítulo puede tener varias versiones, tuyas o de una IA. Los cambios van a la que tengas abierta. Para probar otra cosa sin tocarla, pulsa «Empezar otra versión».</p>
        <h3>Teclas</h3>
        <dl className="help-keys">{KEYS.map(([keys, what]) => <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}</dl>
      </div>
    </Dialog>
  );
}

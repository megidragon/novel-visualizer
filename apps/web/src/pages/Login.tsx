/** The way in: a landscape painted a different way each time, and who is there. */
import { LocationDesign, type ArtId, type Bible, type MoodId, type Scene, type TimeId, type WeatherId } from '@nv/core';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { Panel } from '../look/Panel.tsx';
import { SKINS, skinVars, type Box } from '../look/skins.ts';
import { Button } from '../parts/controls.tsx';
import { come, isOut, useStore } from '../store.ts';
import { live, useStage } from '../theatre.ts';

interface View { art: ArtId; time: TimeId; mood: MoodId; weather: WeatherId[]; place: Record<string, unknown> }

const VIEWS: View[] = [
  { art: 'ink', time: 'dawn', mood: 'serene', weather: ['mist'], place: { culture: 'chinese', land: 'karst', ground: 'moss', water: 'river', backdrop: 'karst', flora: ['pine', 'bamboo'], layout: 'lone', structures: ['pavilion'], colors: ['#7d2f28', '#d9cfb8', '#3c4a45'] } },
  { art: 'ukiyoe', time: 'sunset', mood: 'serene', weather: ['petals'], place: { culture: 'japanese', land: 'shore', ground: 'sand', water: 'sea', backdrop: 'volcano', flora: ['cherry', 'pine'], layout: 'lone', structures: ['shrine'], colors: ['#b3402f', '#e8dcc0', '#2f4d6b'] } },
  { art: 'watercolor', time: 'golden', mood: 'joyful', weather: ['clear'], place: { culture: 'rustic', land: 'hills', ground: 'meadow', water: 'pond', backdrop: 'mountains', flora: ['oak', 'flowers', 'wheat'], layout: 'lone', structures: ['windmill'], colors: ['#c96f4a', '#efe3c8', '#6b8f9c'] } },
  { art: 'oil', time: 'afternoon', mood: 'epic', weather: ['clear'], place: { culture: 'medieval', land: 'hills', ground: 'autumn', water: 'lake', backdrop: 'snow-peaks', flora: ['maple', 'cypress'], layout: 'lone', structures: ['castle'], colors: ['#7a2f2b', '#c8b48a', '#35506b'] } },
  { art: 'papercut', time: 'moonlit', mood: 'mysterious', weather: ['fireflies'], place: { culture: 'fairytale', land: 'valley', ground: 'moss', water: 'none', backdrop: 'forest', flora: ['giant-mushroom', 'willow', 'fern'], layout: 'scattered', structures: ['house'], colors: ['#c4583f', '#f0dfb4', '#4b6d8c'] } },
  { art: 'engraving', time: 'night', mood: 'melancholic', weather: ['fog'], place: { culture: 'victorian', land: 'shore', ground: 'rock', water: 'sea', backdrop: 'ocean', flora: ['twisted', 'reeds'], layout: 'lone', structures: ['lighthouse'], colors: ['#5b3a34', '#cfc3a4', '#3a4756'] } },
];

/** Only to a page of this site. */
const back = (from: string | null): string => (from && /^\/(?![/\\])/.test(from) ? from : '/');

export function Login(): ReactNode {
  const [query] = useSearchParams(), { pathname } = useLocation(), out = isOut(useStore(s => s.session));
  if (!out) return pathname === '/entrar' ? <Navigate to={back(query.get('de'))} replace /> : null;
  return <Entrance />;
}

function Entrance(): ReactNode {
  const session = useStore(s => s.session), slot = useRef<HTMLDivElement>(null);
  const [view] = useState(() => VIEWS[Math.floor(Math.random() * VIEWS.length)]), skin = SKINS[view.art], { stage } = useStage(slot, [view.art]);
  const [name, setName] = useState(''), [password, setPassword] = useState(''), [again, setAgain] = useState(''), [trouble, setTrouble] = useState(''), [entering, setEntering] = useState(false), [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!stage) return;
    const place = LocationDesign.parse({ id: 'entrada', name: 'La entrada', ...view.place });
    const scene: Scene = { id: 'entrada', chapter: 0, index: 0, title: '', place: place.id, time: view.time, weather: view.weather, mood: view.mood, register: 'now', cast: [], props: [], beats: [{ line: 0, kind: 'n', text: '', shot: 'establishing', move: 'orbit', acts: [] }] };
    live.setBook({ logline: '', genre: '', era: '', arts: { now: view.art, memory: view.art, dream: view.art, tale: view.art, why: '' }, characters: [], places: [place], builds: [] } satisfies Bible);
    stage.setArt(view.art);
    stage.enter(scene, 0, true);
    stage.beat(0, 40);
  }, [stage, view]);

  const enter = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (joining && password !== again) return setTrouble('Las dos contraseñas no son iguales.');
    setEntering(true);
    setTrouble('');
    try {
      come(await (joining ? api.join(name, password) : api.enter(name, password)));
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : String(error));
      if (!joining) setPassword('');
      setEntering(false);
    }
  };
  const turn = (): void => {
    setJoining(!joining);
    setTrouble('');
    setAgain('');
  };
  const box: Box = skin.narration.shape === 'none' ? { shape: 'rect', fill: `${skin.paper}f2`, color: skin.ink } : { ...skin.narration, fill: skin.paper, color: skin.ink };
  return (
    <div className="home home-login" style={skinVars(skin)}>
      <div ref={slot} className={`home-stage ${stage ? 'on' : ''}`} />
      <main className="front">
        <Panel box={box} seed="entrada" className="front-panel" style={{ color: skin.ink }}>
          <h1>Novel Visualizer</h1>
          {session?.users ? (
            <form onSubmit={e => void enter(e)}>
              <label className="field"><span>Usuario</span><input name="username" value={name} required autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={e => setName(e.target.value)} /></label>
              <label className="field"><span>Contraseña{joining && ', de ocho caracteres o más'}</span><input key={String(joining)} name="password" type="password" value={password} required minLength={joining ? 8 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} onChange={e => setPassword(e.target.value)} /></label>
              {joining && <label className="field"><span>Repítela</span><input name="again" type="password" value={again} required autoComplete="new-password" onChange={e => setAgain(e.target.value)} /></label>}
              {trouble && <p className="login-trouble" role="alert">{trouble}</p>}
              <div className="row">
                <Button kind="main" type="submit" disabled={entering}>{joining ? (entering ? 'Creando…' : 'Crear la cuenta') : entering ? 'Entrando…' : 'Entrar'}</Button>
                {(session.signUp || joining) && <Button kind="quiet" onClick={turn}>{joining ? 'Ya tengo cuenta' : 'Crear una cuenta'}</Button>}
              </div>
              <p className="login-public">Para ver los libros publicados no hace falta entrar: <Link to="/publica">biblioteca pública</Link>.</p>
            </form>
          ) : <p className="front-logline">Todavía no hay ningún usuario. Para crear el primero, escribe <code>npm run user -- nombre</code> en la terminal del servidor y recarga esta página.</p>}
        </Panel>
      </main>
    </div>
  );
}

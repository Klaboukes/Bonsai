import { useEffect, useRef, useState } from 'preact/hooks';
import * as G from '../game.ts';
import { viewer } from '../game.ts';
import { sound } from '../audio/sound.ts';
import { FEEDBACK, ONLINE, url } from '../site.ts';
import { Icon } from './icons.tsx';
import { Button, Link, path } from './parts.tsx';
import { Account, SettingsPanel } from './account.tsx';
import { GardenPage, Landing, PlantPage } from './pages.tsx';
import { PostPage, ShowcasePage } from './showcase.tsx';
import { TreePage } from './tree.tsx';
import { Handbook } from './handbook.tsx';

export function App() {
  const c = useRef<HTMLCanvasElement>(null), [ready, setReady] = useState(false), [dlg, setDlg] = useState<'' | 'account' | 'settings'>('');
  useEffect(() => { G.mountViewer(c.current!); setReady(true); sound.set(G.settings.value.sound); void G.whoami(); }, []);
  const p = path.value, tree = p.match(/^\/tree\/([\w-]+)$/)?.[1], post = ONLINE && p.match(/^\/showcase\/([\w-]+)$/)?.[1], flat = p === '/garden' || (ONLINE && p === '/showcase') || p === '/handbook', known = tree || post || flat || p === '/' || p === '/plant';
  useEffect(() => { if (flat) viewer?.stop(); document.title = p === '/garden' ? 'Your garden | Bonsai' : ONLINE && p.startsWith('/showcase') ? 'Showcase | Bonsai' : p === '/plant' ? 'Plant a tree | Bonsai' : p === '/handbook' ? 'Handbook | Bonsai' : 'Bonsai'; }, [p]);
  return <div class={`app ${flat ? 'flat' : 'scene'}`}>
    <div class="stage"><canvas ref={c} aria-label="Three-dimensional view of the bonsai" /></div>
    {(flat || p === '/') && <header class="bar"><Link class="brand" to="/" aria-label="Bonsai"><img src={url('/logo.svg')} alt="" /><span>Bonsai</span></Link><nav><Link to="/garden" aria-current={p === '/garden' ? 'page' : undefined}>Garden</Link>{ONLINE && <Link to="/showcase" aria-current={p === '/showcase' ? 'page' : undefined}>Showcase</Link>}<Link to="/handbook" aria-current={p === '/handbook' ? 'page' : undefined}>Handbook</Link></nav><div class="tail"><button type="button" class="iconbtn" aria-label="Settings" onClick={() => setDlg('settings')}><Icon n="settings" /></button>{ONLINE ? <button type="button" class="acct" onClick={() => setDlg('account')}><Icon n="user" s={19} /><span>{G.user.value ?? 'Sign in'}</span></button> : <a class="acct" href={FEEDBACK} target="_blank" rel="noopener" aria-label="Give feedback"><Icon n="talk" s={19} /><span>Feedback</span></a>}</div></header>}
    {G.glFailed.value && !flat ? <div class="center-note"><h1>3D is switched off</h1><p>Bonsai needs WebGL. Turn on hardware acceleration in your browser settings, then reload.</p></div> : ready && (tree ? <TreePage key={tree} id={tree} /> : post ? <PostPage key={post} id={post} /> : p === '/garden' ? <GardenPage /> : ONLINE && p === '/showcase' ? <ShowcasePage /> : p === '/handbook' ? <Handbook /> : p === '/plant' ? <PlantPage /> : p === '/' ? <Landing /> : null)}
    {!known && <div class="center-note"><h1>Nothing grows here</h1><Link class="btn main" to="/"><span>Go to the start</span></Link></div>}
    {ONLINE && dlg === 'account' && <Account close={() => setDlg('')} />}{dlg === 'settings' && <SettingsPanel close={() => setDlg('')} />}
    <div class="toasts" role="status">{G.toasts.value.map((t) => <div key={t.id} class={t.warn ? 'warn' : ''}><p>{t.text}</p>{t.undo && G.vitals.value?.canUndo && <Button kind="quiet" icon="undo" onClick={() => void G.undo()}>Undo</Button>}</div>)}</div>
  </div>;
}

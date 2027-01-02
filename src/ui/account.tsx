import { useState } from 'preact/hooks';
import * as G from '../game.ts';
import { ApiError } from '../store/api.ts';
import { Button, Choice, Dialog, Toggle } from './parts.tsx';

export function Account({ close, why, done = close }: { close: () => void; why?: string; done?: () => void }) {
  const [kind, setKind] = useState<'login' | 'signup'>('login'), [name, setName] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  if (G.user.value) return <Dialog title={G.user.value} close={close}><p>Your garden is saved to this account and follows you to other devices.</p><div class="row"><Button onClick={() => { void G.leave(); close(); }}>Sign out</Button></div></Dialog>;
  const send = async (e: Event) => { e.preventDefault(); setBusy(true); setErr(''); try { await G.enter(kind, name, pw); done(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Something went wrong. Try again.'); setBusy(false); } };
  return <Dialog title={kind === 'login' ? 'Sign in' : 'Create an account'} close={close}><form class="stack" onSubmit={send}>
    <p>{why ?? 'An account keeps your garden safe across devices and lets you enter trees and vote in the showcase.'}</p>
    <label class="field">Name<input required minLength={3} maxLength={24} autocomplete="username" value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
    <label class="field">Password<input required type="password" minLength={8} autocomplete={kind === 'login' ? 'current-password' : 'new-password'} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></label>
    {kind === 'signup' && <p class="fine">At least 8 characters. There is no email address on file, so a lost password cannot be recovered.</p>}
    {err && <p class="error" role="alert">{err}</p>}
    <div class="row"><Button kind="main" type="submit" disabled={busy}>{kind === 'login' ? 'Sign in' : 'Create account'}</Button><Button kind="quiet" onClick={() => { setKind(kind === 'login' ? 'signup' : 'login'); setErr(''); }}>{kind === 'login' ? 'I am new here' : 'I have an account'}</Button></div></form></Dialog>;
}

export function SettingsPanel({ close }: { close: () => void }) {
  const s = G.settings.value;
  return <Dialog title="Settings" close={close}><div class="stack">
    <Choice label="Picture quality" options={[{ id: 'low', name: 'Light' }, { id: 'medium', name: 'Balanced' }, { id: 'high', name: 'Finest' }]} value={s.quality} set={(quality) => G.setSettings({ quality })} />
    <Choice label="Appearance" options={[{ id: 'auto', name: 'Like this device' }, { id: 'dark', name: 'Dark' }, { id: 'light', name: 'Light' }]} value={s.theme} set={(theme) => G.setSettings({ theme })} />
    <Toggle label="Sound" note="Garden air, birds and tools" value={s.sound} set={(sound) => G.setSettings({ sound })} />
    <Toggle label="Breeze" note="Leaves move in the garden" value={s.wind} set={(wind) => G.setSettings({ wind })} />
    <Toggle label="First steps" note="Short hints beside the tree" value={s.hints} set={(hints) => G.setSettings({ hints })} />
    {!matchMedia('(pointer: coarse)').matches && <p class="fine">Keys: 1 to 9 choose a tool, I look inside, T let time run or stop it, W water, E feed, U undo, F whole tree, Esc put the tool down.</p>}</div></Dialog>;
}

import { useEffect, useRef, useState } from 'preact/hooks';
import * as G from '../game.ts';
import { viewer } from '../game.ts';
import { Sim } from '../worker/client.ts';
import { unpack } from '../sim/codec.ts';
import { SPECIES, SPECIES_LIST, STYLES, type SpeciesId } from '../sim/species.ts';
import { CATEGORIES, type CategoryId, type Post } from '../shared.ts';
import { api, ApiError } from '../store/api.ts';
import { Icon } from './icons.tsx';
import { Account } from './account.tsx';
import { Button, Dialog, Link, go, useDismiss } from './parts.tsx';

const say = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
export function ShowcasePage() {
  const [cat, setCat] = useState<CategoryId | 'new'>('show'), [period, setPeriod] = useState('month'), [species, setSpecies] = useState(''), [posts, setPosts] = useState<Post[] | null>(null), [more, setMore] = useState(false), [page, setPage] = useState(0), [err, setErr] = useState('');
  const load = async (p: number) => { setErr(''); try { const r = await api.showcase({ sort: cat === 'new' ? 'new' : 'top', category: cat === 'new' ? undefined : cat, period: cat === 'new' ? undefined : period, species, page: p }); setPosts((old) => (p && old ? [...old, ...r.posts] : r.posts)); setMore(r.more); setPage(p); } catch (e) { setErr(say(e)); setPosts([]); } };
  useEffect(() => { setPosts(null); void load(0); }, [cat, period, species, G.user.value]);
  const c = CATEGORIES.find((k) => k.id === cat), real = posts?.filter((p) => !p.example) ?? [], ex = posts?.filter((p) => p.example) ?? [];
  return <main class="page"><div class="page-head"><h1>Showcase</h1><p>{c ? c.desc : 'The latest entries'}</p></div>
    <div class="filters"><div class="tabs" role="tablist">{CATEGORIES.map((k) => <button type="button" role="tab" aria-selected={cat === k.id} class={cat === k.id ? 'on' : ''} onClick={() => setCat(k.id)}>{k.short}</button>)}<button type="button" role="tab" aria-selected={cat === 'new'} class={cat === 'new' ? 'on' : ''} onClick={() => setCat('new')}>Newest</button></div>
      <div class="selects">{cat !== 'new' && <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.currentTarget.value)}><option value="week">Votes this week</option><option value="month">Votes this month</option><option value="all">Votes of all time</option></select>}<select aria-label="Species" value={species} onChange={(e) => setSpecies(e.currentTarget.value)}><option value="">All species</option>{SPECIES_LIST.map((s) => <option value={s.id}>{s.name}</option>)}</select></div></div>
    {err && <div class="empty"><h2>The showcase is closed for a moment</h2><p>{err}</p><Button onClick={() => void load(0)}>Try again</Button></div>}
    {!posts && <p class="wait">Opening the gallery</p>}
    {posts && !err && !real.length && <p class="none">No entries here yet. To be the first, open one of your trees, choose Photograph, and enter it.</p>}
    {real.length > 0 && <ul class="wall">{real.map((p, i) => <Tile p={p} cat={cat} rank={cat !== 'new' && !species && p.total ? i + 1 : 0} />)}</ul>}
    {ex.length > 0 && <><div class="sub"><h2>From the nursery</h2><p>Examples, not part of the voting</p></div><ul class="wall">{ex.map((p) => <Tile p={p} cat={cat} rank={0} />)}</ul></>}
    {more && <div class="row mid"><Button onClick={() => void load(page + 1)}>Show more</Button></div>}</main>;
}
function Tile({ p, cat, rank }: { p: Post; cat: CategoryId | 'new'; rank: number }) {
  const n = cat === 'new' ? p.total : p.votes[cat];
  return <li><Link to={'/showcase/' + p.id}><img src={`/api/showcase/${p.id}/image`} alt={`${p.name}, a ${SPECIES[p.species as SpeciesId].name}`} loading="lazy" />{rank > 0 && rank < 4 && n > 0 && <b class={`rank r${rank}`}>{rank}</b>}</Link><div><h3>{p.name}</h3><p>{SPECIES[p.species as SpeciesId].name}{p.example ? '' : `, by ${p.author}`}</p></div>{!p.example && <span class="votes"><Icon n="ribbon" s={17} />{n}</span>}</li>;
}

export function PostPage({ id }: { id: string }) {
  const [open, setOpen] = useState<null | 'about' | 'menu'>(null), [give, setGive] = useState(false), top = useRef<HTMLElement>(null), deck = useRef<HTMLElement>(null);
  const [p, setP] = useState<Post | null>(null), [err, setErr] = useState(''), [ask, setAsk] = useState(''), [sure, setSure] = useState<'' | 'remove' | 'report'>(''), [ready, setReady] = useState(false);
  useEffect(() => { void api.post(id).then(setP).catch((e) => setErr(say(e))); }, [id, G.user.value]);
  useEffect(() => { const s = new Sim(); let on = true; void (async () => { try { const saved = await unpack(await api.postTree(id)); await s.ask({ k: 'load', s: saved }); const q = await s.ask({ k: 'advance', t: 0, mesh: true }); if (!on || !viewer) return; viewer.scenery = 'garden'; viewer.light = 'morning'; G.show(q.snap!, 'jump'); viewer.start(); setReady(true); } catch (e) { if (on) setErr(say(e)); } finally { s.close(); } })(); return () => { on = false; s.close(); }; }, [id]);
  useDismiss(open !== null, top, () => setOpen(null)); useDismiss(give && !ask, deck, () => setGive(false));
  // The words below arrive on their own time. Keep the tree above them.
  useEffect(() => { if (!viewer) return; viewer.inset = { top: 60, bottom: deck.current ? deck.current.offsetHeight + 28 : 24 }; if (ready) viewer.frame(true, 1, true); }, [p?.id, ready]);
  useEffect(() => () => { if (viewer) viewer.inset = { top: 0, bottom: 0 }; }, []);
  if (err) return <div class="center-note"><h1>Not on show</h1><p>{err}</p><Link class="btn main" to="/showcase"><span>Back to the showcase</span></Link></div>;
  const vote = async (c: CategoryId, on: boolean) => { if (!G.user.value) { setAsk('Sign in to give ribbons.'); return; } try { setP(await api.vote(id, c, on)); } catch (e) { G.toast(say(e), { warn: true }); } };
  const years = p ? Math.floor(p.years) + 1 : 0;
  const flip = (k: 'about' | 'menu') => setOpen(open === k ? null : k), later = (f: () => void) => { setOpen(null); f(); };
  return <><header class="top" ref={top}><Link class="iconbtn" to="/showcase" aria-label="Back to the showcase"><Icon n="back" /></Link>
      {p && <><div class="about"><button type="button" aria-expanded={open === 'about'} onClick={() => flip('about')}><h1>{p.name}</h1><span>{p.example ? 'From the nursery' : `By ${p.author}`}</span></button>
        {open === 'about' && <section class="sheet"><p><b>{SPECIES[p.species as SpeciesId].name}</b><br />{[STYLES.find((s) => s.id === p.style)?.name, `year ${years}`].filter(Boolean).join(', ').replace(/^y/, 'Y')}. Grown at a pace of {G.span(p.grown)}.</p></section>}</div>
      {!p.example && <div class="menu"><button type="button" class="iconbtn" aria-label="Menu" title="Menu" aria-expanded={open === 'menu'} onClick={() => flip('menu')}><Icon n="more" /></button>
        {open === 'menu' && <div class="sheet">{p.mine ? <button type="button" onClick={() => later(() => setSure('remove'))}><Icon n="trash" s={20} />Take down</button> : <button type="button" onClick={() => later(() => (G.user.value ? setSure('report') : setAsk('Sign in to report an entry.')))}><Icon n="flag" s={20} />Report</button>}</div>}</div>}</>}</header>
    {!ready && <div class="center-note"><p class="wait">Bringing out the tree</p></div>}
    {p && (p.caption || !p.example) && <footer class="deck" ref={deck}><div class="dock entry">{p.caption && <blockquote>{p.caption}</blockquote>}
      {!p.example && <Button kind={p.mine ? 'plain' : 'main'} icon="ribbon" aria-expanded={give} onClick={() => setGive(!give)}>{p.mine ? `Ribbons (${p.total})` : 'Give a ribbon'}</Button>}
      {give && <div class="sheet ribbons">{CATEGORIES.map((c) => { const on = p.voted.includes(c.id); return <button type="button" disabled={p.mine} aria-pressed={on} class={on ? 'on' : ''} onClick={() => void vote(c.id, !on)}><Icon n="ribbon" s={19} /><span><b>{c.name}</b><small>{c.desc}</small></span><i>{p.votes[c.id]}</i></button>; })}</div>}</div></footer>}
    {ask && <Account why={G.user.value ? undefined : ask} close={() => setAsk('')} />}
    {sure === 'remove' && <Dialog title="Take this entry down?" close={() => setSure('')}><p>The entry and its ribbons are deleted. The tree in your garden is not touched.</p><div class="row"><Button kind="danger" onClick={() => void api.unpublish(id).then(() => go('/showcase')).catch((e) => G.toast(say(e), { warn: true }))}>Take it down</Button><Button kind="quiet" onClick={() => setSure('')}>Keep it</Button></div></Dialog>}
    {sure === 'report' && <Dialog title="Report this entry?" close={() => setSure('')}><p>Use this for offensive names or words. An entry reported by several people is hidden.</p><div class="row"><Button kind="danger" onClick={() => void api.report(id).then(() => { setSure(''); G.toast('Thank you. The entry has been reported.'); }).catch((e) => G.toast(say(e), { warn: true }))}>Report entry</Button><Button kind="quiet" onClick={() => setSure('')}>Cancel</Button></div></Dialog>}</>;
}

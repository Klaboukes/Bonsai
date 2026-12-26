import '@fontsource/shippori-mincho/latin-500.css';
import '@fontsource/shippori-mincho/latin-700.css';
import '@fontsource/shippori-mincho/latin-ext-500.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
import { render } from 'preact';
import { App } from './ui/app.tsx';
render(<App />, document.getElementById('app')!);

// Lets the browser checks in scripts/ reach the running game. Left out of production builds.
if (import.meta.env.DEV) void import('./game.ts').then((g) => { (window as unknown as { bonsai: unknown }).bonsai = g; });

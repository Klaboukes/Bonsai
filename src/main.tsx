import '@fontsource/shippori-mincho/latin-500.css';
import '@fontsource/shippori-mincho/latin-700.css';
import '@fontsource/shippori-mincho/latin-ext-500.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
import { effect } from '@preact/signals';
import { render } from 'preact';
import { day } from './game.ts';
import { App } from './ui/app.tsx';
effect(() => { document.documentElement.classList.toggle('day', day.value); document.querySelector('meta[name=theme-color]')?.setAttribute('content', day.value ? '#fbfbf8' : '#141614'); });
render(<App />, document.getElementById('app')!);

// Lets the browser checks in scripts/ reach the running game. Left out of production builds.
if (import.meta.env.DEV) void import('./game.ts').then((g) => { (window as unknown as { bonsai: unknown }).bonsai = g; });

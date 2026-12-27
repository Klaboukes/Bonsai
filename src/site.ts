/** What differs between one published copy of the game and another. Set in vite.config.ts. */

/** Off for a copy without the server in `server/`: no accounts, no showcase, trees stay in the browser. */
export const ONLINE = import.meta.env.VITE_ONLINE !== 'off';
export const FEEDBACK = 'https://github.com/Klaboukes/Bonsai/issues/new';

const BASE = import.meta.env.BASE_URL;
/** The address of a page or file of the game, which may not live at the top of its site. */
export const url = (p: string) => BASE + p.slice(1);
/** The page the browser is on, whatever folder the game is in. */
export const here = () => (location.pathname.startsWith(BASE) ? '/' + location.pathname.slice(BASE.length) : '/');

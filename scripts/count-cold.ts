// node scripts/count-cold.ts   The first forty seeds with a mild ninth winter, as count-rot.ts needs them.
import { weatherOf } from '../src/sim/weather.ts';
const ok: number[] = []; for (let s = 1; ok.length < 40; s++) if (weatherOf(s, 9).cold < 0.2) ok.push(s); console.log(ok.join());

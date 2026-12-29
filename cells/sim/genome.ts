/** What every cell of a tree carries. Lengths in millimetres, time in years. */
export interface Genome {
  name: string; latin: string;
  /** Leaves per node, and the turn from one node to the next. */
  whorl: number; turn: number;
  /** Nodes on the shortest shoot. */
  nodes: number;
  /** Length of a joint, on a strong and on a weak shoot; radius of a growing tip, weak and strong. */
  inter: [number, number]; /** A bud that would make a shorter shoot than this stays shut. */ least: number; dome: [number, number];
  /** Angle at which a side shoot leaves, the longest shoot of a year. */
  fork: number; reach: number;
  /** Millimetres of shoot for the sugar of one leaf; how side buds do against the end bud. */
  stretch: number; side: number;
  /** Wood laid per leaf in a year (square mm of cross-section). */
  girth: number;
  /** Sugar every living cell burns in a year, in leaves. */
  burn: number;
  /** The pot: how much shoot its roots can carry in a year, in leaves. More light than that makes wood, not length. */
  pot: number;
  /** Buds that old wood in the light can make in a year. */
  wake: number;
  /** Light below which a tip is let go. */
  shade: number;
  /** Pull up, and how flat side shoots lie. */
  lift: number; flat: number;
  leaf: { size: number; petiole: number; droop: number; kind: 'maple' | 'elm' | 'needle'; cells: number };
  evergreen: number;
  /** Bark: how thick it may get, how much of it a new cell gets that is born in a crack (1 is smooth bark), and its colours young, old and in the cracks. */
  bark: { max: number; heal: number; young: [number, number, number]; old: [number, number, number]; deep: [number, number, number]; flake: number; /** How silvery its dead wood gets. */ bleach: number;
    /** How it tears: the strain it bears, how much less where it is torn above or below, and beside; what it loses by drying; how much of it a crack leaves; the years until a crack is grown over; and how many scales in a year begin to fall. */
    at: number; run: number; tile: number; dry: number; floor: number; mend: number; shed: number };
  wood: { early: [number, number, number]; late: [number, number, number]; heart: [number, number, number] };
  green: [number, number, number][]; spring: [number, number, number]; autumn: [number, number, number][];
  /** The shape its keeper has in mind. */
  form: { height: number; branches: number; spread: number; pad: [number, number] };
}

export const GENOMES: Record<string, Genome> = {
  maple: {
    name: 'Japanese maple', latin: 'Acer palmatum', whorl: 2, turn: Math.PI / 2, nodes: 1, inter: [14, 6.5], least: 5, dome: [0.42, 1.0], fork: 0.8, reach: 95, stretch: 34, side: 0.62, girth: 0.085, burn: 0.0005, pot: 1400, wake: 60, shade: 0.16, lift: 0.35, flat: 0.55,
    leaf: { size: 25, petiole: 11, droop: 0.55, kind: 'maple', cells: 2600 }, evergreen: 0,
    bark: { max: 1.1, heal: 0.94, at: 0.3, run: 0.15, tile: 9, dry: 0.004, floor: 0.72, mend: 5, shed: 0, young: [0.24, 0.14, 0.095], old: [0.3, 0.27, 0.215], deep: [0.13, 0.105, 0.08], flake: 0.5, bleach: 0.15 },
    wood: { early: [0.78, 0.62, 0.43], late: [0.5, 0.32, 0.18], heart: [0.6, 0.4, 0.26] },
    green: [[0.09, 0.2, 0.022], [0.15, 0.27, 0.03], [0.065, 0.16, 0.022]], spring: [0.42, 0.3, 0.08], autumn: [[0.6, 0.045, 0.02], [0.74, 0.15, 0.015], [0.8, 0.33, 0.025], [0.46, 0.02, 0.025]],
    form: { height: 290, branches: 11, spread: 0.56, pad: [0.42, 0.2] },
  },
  elm: {
    name: 'Chinese elm', latin: 'Ulmus parvifolia', whorl: 1, turn: Math.PI, nodes: 3, inter: [7.5, 3.3], least: 4.5, dome: [0.38, 0.9], fork: 0.9, reach: 90, stretch: 46, side: 0.6, girth: 0.085, burn: 0.0008, pot: 420, wake: 140, shade: 0.15, lift: 0.25, flat: 0.6,
    leaf: { size: 20, petiole: 1.8, droop: 0.2, kind: 'elm', cells: 1500 }, evergreen: 0,
    bark: { max: 1.7, heal: 0.94, at: 0.45, run: 0.45, tile: 0.55, dry: 0.02, floor: 0.45, mend: 8, shed: 0.02, young: [0.3, 0.19, 0.12], old: [0.26, 0.232, 0.195], deep: [0.37, 0.195, 0.1], flake: 0.75, bleach: 0.15 },
    wood: { early: [0.74, 0.55, 0.36], late: [0.42, 0.26, 0.15], heart: [0.5, 0.3, 0.18] },
    green: [[0.13, 0.27, 0.05], [0.2, 0.35, 0.07], [0.1, 0.22, 0.045]], spring: [0.3, 0.42, 0.09], autumn: [[0.8, 0.55, 0.08], [0.72, 0.38, 0.06], [0.6, 0.5, 0.1]],
    form: { height: 275, branches: 10, spread: 0.6, pad: [0.4, 0.32] },
  },
  pine: {
    name: 'Black pine', latin: 'Pinus thunbergii', whorl: 1, turn: 2.39996, nodes: 6, inter: [1.25, 0.8], least: 3.6, dome: [0.9, 1.7], fork: 0.85, reach: 46, stretch: 26, side: 0.7, girth: 0.034, burn: 0.0005, pot: 480, wake: 40, shade: 0.2, lift: 0.5, flat: 0.45,
    leaf: { size: 26, petiole: 0.6, droop: 0.05, kind: 'needle', cells: 420 }, evergreen: 2.4,
    bark: { max: 3, heal: 0.95, at: 0.1, run: 0.35, tile: 0.8, dry: 0.03, floor: 0.32, mend: 1e9, shed: 0, young: [0.34, 0.22, 0.12], old: [0.29, 0.22, 0.175], deep: [0.1, 0.055, 0.035], flake: 1, bleach: 1 },
    wood: { early: [0.82, 0.62, 0.38], late: [0.55, 0.3, 0.12], heart: [0.6, 0.34, 0.18] },
    green: [[0.06, 0.15, 0.042], [0.105, 0.2, 0.05], [0.036, 0.1, 0.044]], spring: [0.2, 0.33, 0.09], autumn: [[0.45, 0.3, 0.1]],
    form: { height: 290, branches: 10, spread: 0.6, pad: [0.38, 0.17] },
  },
};

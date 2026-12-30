// Which keys and mouse buttons do what. Players can change them on the title screen.

export const ACTIONS = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', draw: 'Draw spell', hit: 'Slap', swing: 'Swing on tree', dash: 'Dash', make1: 'Hut: jetpack', make2: 'Hut: smoothie', make3: 'Hut: jelly', make4: 'Hut: burger', make5: 'Hut: pill', make6: 'Hut: dust' } as const;
export type Action = keyof typeof ACTIONS;
export const ACTION_LIST = Object.keys(ACTIONS) as Action[];
/** Two for every action. Keys go by their place on the keyboard; mouse buttons are "Mouse0" (left) and so on. */
export type Binds = Record<Action, [string, string]>;

export const DEFAULTS: Binds = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  draw: ['Mouse2', 'KeyQ'], hit: ['Mouse0', 'Space'], swing: ['KeyF', 'KeyE'], dash: ['ShiftLeft', 'ShiftRight'],
  make1: ['Digit1', 'Numpad1'], make2: ['Digit2', 'Numpad2'], make3: ['Digit3', 'Numpad3'], make4: ['Digit4', 'Numpad4'], make5: ['Digit5', 'Numpad5'], make6: ['Digit6', 'Numpad6'],
};
export const copyBinds = (b: Binds) => structuredClone(b);

/** Browsers keep these for themselves (Ctrl+W would close the game), so they cannot be used. */
export const allowed = (code: string) => !/^(Escape|Tab|Control|Meta|Alt|ContextMenu|F\d|$)/.test(code);

/** Puts a key in a slot. If something else used that key, the two trade places, so nothing is left without one. */
export function rebind(binds: Binds, action: Action, slot: number, code: string): Binds {
  const next = copyBinds(binds);
  const old = next[action][slot];
  for (const a of ACTION_LIST) next[a].forEach((c, i) => { if (c === code) next[a][i] = old; });
  next[action][slot] = code;
  return next;
}

/** Saved binds, if they make sense, otherwise the usual ones. Actions added since they were saved get their usual keys. */
export function readBinds(saved: unknown): Binds {
  const b = saved as Binds | undefined;
  const known = ACTION_LIST.filter((a) => b?.[a] !== undefined);
  const codes = known.flatMap((a) => (Array.isArray(b![a]) && b![a].length === 2 ? b![a] : [null]));
  const fine = codes.every((c) => typeof c === 'string' && allowed(c)) && new Set(codes).size === codes.length;
  let next = copyBinds(DEFAULTS);
  if (fine) for (const a of known) b![a].forEach((code, slot) => { next = rebind(next, a, slot, code); });
  return next;
}

/** The same name for the middle of a sentence: "right click", but still "F". */
export const spoken = (code: string) => (code.startsWith('Mouse') ? label(code).toLowerCase() : label(code));

const MOUSE = ['Left click', 'Middle click', 'Right click', 'Mouse 4', 'Mouse 5'];
export function label(code: string): string {
  if (code.startsWith('Mouse')) return MOUSE[Number(code.slice(5))] ?? code;
  const side = code.match(/^(Shift)(Left|Right)$/);
  if (side) return `${side[2]} ${side[1]}`;
  return code.replace(/^Key|^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace(/^Numpad/, 'Num ');
}

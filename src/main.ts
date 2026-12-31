import '@fontsource/vt323/latin-400.css';
import '@fontsource/press-start-2p/latin-400.css';
import './style.css';
import { BURGER, DASH, DUST, FIRE, JELLY, MANA, MOG, POUND, TICKS, WALL, atShop, locked, manaFor, reachOf, roundPoints, startBrawl, type BrawlEvent, type BrawlState, type Cause, type Fighter, type Stats, nextTree, treeInReach } from './engine/brawl.ts';
import { BUILDS, SPECIES_LIST, type Species } from './engine/builds.ts';
import { makeRandom } from './engine/rng.ts';
import { ITEMS, ITEM_LIST, POWERS, POWER_LIST, canMake, priceOf, type PowerName } from './engine/shop.ts';
import { SPECIALS, SPELLS, SPELL_LIST, outline, type SpellName } from './engine/spells.ts';
import { Link, makeRoom } from './net/link.ts';
import { BOT_NAMES, CODE_LENGTH, ROUNDS, cleanCard, cleanCode, cleanName, isCode, type FromRoom, type MatchEnd, type Refusal, type RoomInfo, type RoundEnd, type RoundStart } from './net/protocol.ts';
import { Arena, TILT } from './ui/arena.ts';
import { ACTIONS, ACTION_LIST, DEFAULTS, allowed, copyBinds, label, readBinds, rebind, spoken, type Action } from './ui/binds.ts';
import { carve } from './ui/carving.ts';
import { Controls } from './ui/controls.ts';
import { itemIcon, powerIcon } from './ui/icons.ts';
import { HATS, TEAM, type Hat, type Look } from './ui/monkey.ts';
import { OnlinePlay, localPlay, type Play } from './ui/plays.ts';
import { music } from './ui/music.ts';
import { cry, hello, setEffects, sfx, signature } from './ui/sound.ts';
import { loadRecordings } from './ui/recordings.ts';
import { icon } from './ui/textures.ts';
import * as THREE from 'three';

let you = 0;               // which monkey is yours in this match
let names: string[] = []; // and what everyone is called
const HAT_NAMES: Record<Hat, string> = { pointy: 'Pointy', crooked: 'Crooked', wide: 'Wide', hood: 'Hood', helmet: 'Fishbowl' };
/** The color of a damage number tells you what did it. */
const HURT: Record<Cause | 'backstab', string> = {
  slap: '#ffffff', backstab: '#c77dff', kick: '#8fe3ff', comet: '#ff9a2e', zap: '#ffef3a', meteor: '#ff3b2f', yank: '#6fcf3a',
  coconut: '#ffe0ad', crash: '#c9b8a4', slam: '#b5793f', fire: '#e0561c', block: '#5fd4ff',
};
const STATS = ['Health', 'Reach', 'Speed', 'Magic'] as const;

// ---- Saved preferences -------------------------------------------------------
const USUAL = 0.7; // how loud the music and the sound effects start out, from 0 to 1
const prefs = { name: '', species: 'chimp' as Species, hat: 'pointy' as Hat, sound: USUAL, music: USUAL, binds: copyBinds(DEFAULTS) };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem('monkey-mayhem-5') ?? '{}'));
} catch { /* storage is blocked or corrupt: use the defaults */ }
prefs.binds = readBinds(prefs.binds);
const rename = (name: unknown) => { prefs.name = cleanName(name); };
const myName = () => prefs.name.trim() || 'You';
rename(prefs.name);
if (!SPECIES_LIST.includes(prefs.species)) prefs.species = 'chimp';
if (!HATS.includes(prefs.hat)) prefs.hat = 'pointy';
if (typeof prefs.sound === 'boolean') prefs.sound = prefs.sound ? USUAL : 0; // it used to be only on or off
for (const v of ['sound', 'music'] as const) prefs[v] = Number.isFinite(prefs[v]) ? Math.min(1, Math.max(0, prefs[v])) : USUAL;
setEffects(prefs.sound / USUAL);
music.setVolume(prefs.music);
function savePrefs() {
  setEffects(prefs.sound / USUAL);
  music.setVolume(prefs.music);
  try { localStorage.setItem('monkey-mayhem-5', JSON.stringify(prefs)); } catch { /* not saved */ }
}

const app = document.querySelector<HTMLElement>('#app')!;
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const arena = new Arena(canvas, document.querySelector<HTMLElement>('#pops')!);
if (import.meta.env.DEV) Object.assign(window, { arena }); // for poking around in the console
const $ = <T extends HTMLElement>(selector: string) => app.querySelector<T>(selector)!;
/** The shape to draw for a spell. The dot is where the line starts. */
const glyph = (spell: SpellName) => {
  const p = outline(spell).map(({ x, y }) => [Math.round(x * 32 + 4), Math.round(y * 32 + 4)]);
  return `<svg viewBox="0 0 40 40" aria-hidden="true" style="--c:${SPELLS[spell].color}"><polyline points="${p.join(' ')}"/><circle cx="${p[0][0]}" cy="${p[0][1]}" r="3.4"/></svg>`;
};
/** A spell's name. The star is called something else for every monkey. */
const nameOf = (spell: SpellName, species: Species) => (spell === 'special' ? SPECIALS[species] : SPELLS[spell]).name;
let stopMatch = () => {};
let measure = () => {}; // re-fits the camera around the menus
addEventListener('resize', () => measure());

// ---- Title screen ------------------------------------------------------------
function choices<T>(name: string, label: string, options: [T, string][], current: T): string {
  return `<fieldset><legend>${label}</legend><div class="row">${options.map(([value, text], i) =>
    `<button type="button" data-set="${name}" data-index="${i}" aria-pressed="${value === current}">${text}</button>`).join('')}</div></fieldset>`;
}

/** Names a key in a sentence. It is kept up to date when the key is changed. */
const key = (action: Action, slot = 0) => `<kbd data-key="${action}" data-slot="${slot}">${spoken(prefs.binds[action][slot])}</kbd>`;

/** The table of keys: click a box, then press whatever should go in it. */
function setUpBinds() {
  let stop = () => {}; // stops listening for a key
  const show = () => app.querySelectorAll<HTMLElement>('[data-bind], [data-key]').forEach((el) => {
    const code = prefs.binds[(el.dataset.bind ?? el.dataset.key) as Action][Number(el.dataset.slot)];
    el.textContent = el.dataset.bind ? label(code) : spoken(code);
    el.classList.remove('waiting');
  });
  show();
  app.querySelectorAll<HTMLElement>('[data-bind]').forEach((b) => b.addEventListener('click', () => {
    stop();
    show();
    b.textContent = 'Press...';
    b.classList.add('waiting');
    const listen = new AbortController();
    stop = () => listen.abort();
    stopMatch = stop; // leaving the title screen stops it too
    const options = { capture: true, signal: listen.signal };
    let done = false;
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      // Letting go can cause a click or a menu a moment later, which must not press anything either.
      if (done && (e.type === 'mouseup' || e.type === 'keyup')) setTimeout(() => listen.abort(), 50);
    };
    const take = (e: Event, code: string) => {
      swallow(e);
      if (code !== 'Escape' && !allowed(code)) { b.textContent = 'Not that one'; return; }
      if (code !== 'Escape') { prefs.binds = rebind(prefs.binds, b.dataset.bind as Action, Number(b.dataset.slot), code); savePrefs(); sfx.good(); }
      show();
      done = true;
      removeEventListener('keydown', onKey, true);
      removeEventListener('mousedown', onMouse, true);
    };
    const onKey = (e: KeyboardEvent) => take(e, e.code);
    const onMouse = (e: MouseEvent) => take(e, `Mouse${e.button}`);
    addEventListener('keydown', onKey, options);
    addEventListener('mousedown', onMouse, options);
    for (const type of ['click', 'auxclick', 'contextmenu', 'mouseup', 'keyup']) addEventListener(type, swallow, options);
  }));
  $('#usual').addEventListener('click', () => { prefs.binds = copyBinds(DEFAULTS); savePrefs(); sfx.tap(); show(); });
}

const TABS = [['monkey', 'Monkey'], ['hat', 'Hat'], ['friends', 'Friends'], ['guide', 'Guide'], ['options', 'Options']] as const;

const slider = (name: 'music' | 'sound', label: string) => `<label class="slider"><span>${label}</span><output></output><input type="range" min="0" max="100" step="5" value="${Math.round(prefs[name] * 100)}" data-volume="${name}"></label>`;

function showTitle(tab = 'monkey') {
  stopMatch();
  music.play('title');
  const SETS = {
    species: SPECIES_LIST.map((s) => [s, BUILDS[s].name] as [Species, string]),
    hat: HATS.map((h) => [h, HAT_NAMES[h]] as [Hat, string]),
  };
  app.className = 'title';
  app.innerHTML = `
    <h1>Enchimpment</h1>
    <section class="window scroll">
      <div class="tabs" role="tablist">${TABS.map(([id, text]) => `<button type="button" role="tab" id="tab-${id}" data-tab="${id}" aria-controls="page-${id}">${text}</button>`).join('')}</div>
      <div class="page picks" role="tabpanel" id="page-monkey" aria-labelledby="tab-monkey">
      <label class="name">Name<input id="name" maxlength="12" placeholder="You" autocomplete="off" spellcheck="false"></label>
      ${choices('species', 'Pick a monkey', SETS.species, prefs.species)}
      <p class="blurb"></p>
      <p class="blurb star"></p>
      <dl class="stats">${STATS.map((s) => `<dt>${s}</dt><dd><i></i></dd>`).join('')}</dl>
      </div>
      <div class="page picks" role="tabpanel" id="page-hat" aria-labelledby="tab-hat">
      ${choices('hat', 'Pick a hat', SETS.hat, prefs.hat)}
      </div>
      <div class="page" role="tabpanel" id="page-friends" aria-labelledby="tab-friends"></div>
      <div class="page" role="tabpanel" id="page-guide" aria-labelledby="tab-guide">
      <details name="guide"><summary>How to play</summary>
        <ol>
          <li>Cast spells by holding ${key('draw')} and drawing a shape anywhere on the screen. Each one costs mana and needs a rest before you can cast it again.</li>
          <li>Run the others out of health. Last monkey standing wins the round.</li>
          <li>Move with ${key('up')}, ${key('left')}, ${key('down')} and ${key('right')}, or ${key('up', 1)} and friends.</li>
          <li>Next to a tree, hold ${key('swing')} to swing around it. Slaps and meteors miss you up there. Let go to fly off feet first, the way you are pushing.</li>
          <li>While flying, press ${key('dash')} to shoot to the next tree, then hold ${key('swing')} again. The second tree makes you faster and your kick harder, but then you have to land.</li>
          <li>Get hit while you hang on a tree and you fall off stunned.</li>
          <li>Now and then a coconut falls out of a tree. They like to land on monkeys, so get out of the ring.</li>
          <li>Pick up twigs, rocks, mushrooms, coconuts and bananas by walking over them. Take them to a gnome hut at the edge of the forest and trade them for a powerup.</li>
          <li>Coconuts that miss can be picked up. Bananas come from ghosts.</li>
          <li>Trees stop fireballs and lightning, so hide behind them.</li>
          <li>Up close, slap with ${key('hit')} or ${key('hit', 1)}. Knocking someone into a tree hurts them more.</li>
          <li>Getting beaten up? Press ${key('dash')} right as a hit lands to dash out of it, or finish drawing any spell to break free.</li>
          <li>Every monkey has its own special spell. Draw a star to cast it.</li>
          <li>Dash with ${key('dash')}. Nothing can hit you while you flash white at the end of it.</li>
          <li>The forest catches fire after ${FIRE.from} seconds. Get to the middle.</li>
          <li>On a phone, move with your left thumb and draw with your right.</li>
          <li>Out? You're a ghost. Drop banana peels on the survivors.</li>
        </ol>
      </details>
      <details name="guide"><summary>Spells</summary>
        <ul class="spells">${SPELL_LIST.filter((s) => s !== 'special').map((s) => `<li>${glyph(s)}<span><b>${SPELLS[s].name}</b><small>${SPELLS[s].does}</small></span></li>`).join('')}${SPECIES_LIST.map((s) => `<li>${glyph('special')}<span><b>${SPECIALS[s].name}</b><small>${BUILDS[s].name}: ${SPECIALS[s].does}</small></span></li>`).join('')}</ul>
      </details>
      <details name="guide"><summary>Gnome huts</summary>
        <ul class="spells">${POWER_LIST.map((p) => `<li>${powerIcon(p, 'large')}<span><b>${POWERS[p].name}</b><small>${POWERS[p].does}</small><small class="price">${priceOf(p).map(([item, n]) => `${n} ${itemIcon(item)}`).join(' ')}</small></span></li>`).join('')}</ul>
      </details>
      </div>
      <div class="page" role="tabpanel" id="page-options" aria-labelledby="tab-options">
        ${slider('music', 'Music')}
        ${slider('sound', 'Sound effects')}
      <details class="binds"><summary>Controls</summary>
        <p>Pick a box, then press a key or mouse button. Esc cancels.</p>
        <div class="keys">${ACTION_LIST.map((a) => `<span>${ACTIONS[a]}</span>${[0, 1].map((i) => `<button type="button" data-bind="${a}" data-slot="${i}" aria-label="${ACTIONS[a]}, ${i ? 'second' : 'first'} key"></button>`).join('')}`).join('')}</div>
        <button type="button" id="usual">Back to the usual keys</button>
      </details>
      </div>
      <div class="row start"></div>
    </section>`;
  const present = () => {
    arena.setMonkeys([{ species: prefs.species, hat: prefs.hat }]);
    const b = BUILDS[prefs.species];
    $('.blurb').textContent = b.blurb;
    $('.star').innerHTML = `${glyph('special')}<span><b>${SPECIALS[prefs.species].name}</b> ${SPECIALS[prefs.species].does}</span>`;
    const bars = [(b.health - 50) / 100, (b.reach - 0.6) / 1.05, (b.speed - 1.9) / 1.9, (b.magic - 0.5) / 1];
    app.querySelectorAll<HTMLElement>('.stats i').forEach((bar, i) => { bar.style.width = `${Math.max(1, Math.round(bars[i] * 10)) * 10}%`; });
    arena.present(0);
  };
  present();
  app.querySelectorAll<HTMLElement>('[data-set]').forEach((b) => b.addEventListener('click', () => {
    const name = b.dataset.set as keyof typeof SETS;
    Object.assign(prefs, { [name]: SETS[name][Number(b.dataset.index)][0] });
    app.querySelectorAll(`[data-set="${name}"]`).forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    savePrefs();
    sfx.tap();
    shareCard();
    if (name === 'species' || name === 'hat') { present(); arena.monkey(0).start('hop', 400); }
  }));
  app.querySelectorAll<HTMLInputElement>('[data-volume]').forEach((s) => {
    const name = s.dataset.volume as 'music' | 'sound';
    const show = () => { s.style.setProperty('--at', `${s.value}%`); s.previousElementSibling!.textContent = Number(s.value) ? `${s.value}%` : 'Off'; };
    show();
    s.addEventListener('input', () => { prefs[name] = Number(s.value) / 100; show(); savePrefs(); });
    if (name === 'sound') s.addEventListener('change', () => sfx.bonk(1)); // a slap, to hear how loud it is now
  });
  // Up and down move the banana within a list.
  app.querySelectorAll<HTMLElement>('.picks fieldset').forEach((list) => list.addEventListener('keydown', (e) => {
    const way = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!way) return;
    e.preventDefault();
    const all = [...list.querySelectorAll('button')];
    const next = all[(all.indexOf(document.activeElement as HTMLButtonElement) + way + all.length) % all.length];
    next.focus();
    next.click();
  }));
  const open = (id: string) => TABS.forEach(([tab]) => {
    $(`#page-${tab}`).hidden = tab !== id;
    $(`#tab-${tab}`).setAttribute('aria-selected', String(tab === id));
  });
  app.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { open(b.dataset.tab!); sfx.tap(); }));
  open(tab);
  const name = $<HTMLInputElement>('#name');
  name.value = prefs.name;
  name.addEventListener('input', () => { rename(name.value); if (name.value !== prefs.name) name.value = prefs.name; savePrefs(); shareCard(); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
  setUpBinds();
  showFriends();
  measure = () => {
    const box = $('.window').getBoundingClientRect();
    const title = $('h1').getBoundingClientRect();
    arena.setInsets(innerWidth >= 800
      ? { top: title.bottom * 0.6, bottom: 40, left: 20, right: innerWidth - box.left }
      : { top: title.bottom, bottom: Math.max(0, innerHeight - box.top), left: 0, right: 0 });
  };
  measure();
}

// ---- Playing with friends ------------------------------------------------------
let link: Link | null = null;      // the line to a room
let room: RoomInfo | null = null;  // who is in it
let online: OnlinePlay | null = null;
let notice = '';                   // what went wrong last time
const WHY: Record<Refusal | 'offline', string> = {
  missing: 'There is no room with that code. Ask for a new one.', full: 'That room is full.', idle: 'The room fell asleep because nobody did anything.',
  replaced: 'You joined from another tab.', offline: 'The connection was lost.',
};
const invite = (code: string) => `${location.origin}/?room=${code}`;
const myCard = () => cleanCard({ name: myName() === 'You' ? 'Monkey' : myName(), species: prefs.species, hat: prefs.hat });
let sharing: ReturnType<typeof setTimeout> | undefined;
/** Tells the room about a new name, monkey or hat, but not at every letter. */
function shareCard() { clearTimeout(sharing); sharing = setTimeout(() => link?.send({ t: 'card', card: myCard() }), 250); }

function enterRoom(code: string) {
  leaveRoom();
  notice = '';
  history.replaceState(null, '', `?room=${code}`);
  link = new Link(code, myCard, hearRoom, (why) => {
    if (why === 'wobble') {
      if (app.className === 'match') banner('Reconnecting...');
      else if (!room) { notice = 'Looking for the room...'; showFriends(); }
      return;
    }
    leaveRoom();
    notice = WHY[why];
    showTitle('friends');
  });
  showFriends();
}
function leaveRoom() {
  link?.close();
  link = room = online = null;
  you = 0;
  if (location.search) history.replaceState(null, '', location.pathname);
}
async function openRoom() {
  notice = 'Making a room...';
  showFriends();
  try { enterRoom(await makeRoom()); } catch { notice = 'The rooms cannot be reached right now. Try again in a moment.'; showFriends(); }
}

function hearRoom(m: FromRoom) {
  switch (m.t) {
    case 'room': {
      const came = room && m.members.length > room.members.length;
      room = m;
      notice = '';
      if (came && app.className === 'title') sfx.good();
      showFriends();
      return;
    }
    case 'round': startMatch((signal) => runOnlineRound(m, signal)); return;
    case 'snap': online?.receive(m); return;
    case 'end': startMatch((signal) => showOnlineScores(m, signal)); return;
    case 'final': finishOnline(m); return;
  }
}

/** Fills in the Friends page and the buttons under it: a way into a room, or the room you are in. */
function showFriends() {
  if (app.className !== 'title') return;
  const page = $('#page-friends');
  const typed = page.querySelector('input')?.value ?? '';
  const start = $('.start');
  if (!link) {
    page.innerHTML = `
      <p>Make a room, then send your friends the link or the code. Up to four monkeys fit.</p>
      <button type="button" id="make">Make a room</button>
      <form class="join"><label for="code">Got a code?</label><input id="code" maxlength="${CODE_LENGTH + 2}" placeholder="${'?'.repeat(CODE_LENGTH)}" autocomplete="off" autocapitalize="characters" spellcheck="false"><button>Join</button></form>
      <p class="notice" role="status">${notice}</p>`;
    const code = $<HTMLInputElement>('#code');
    code.value = typed;
    code.addEventListener('input', () => { const clean = cleanCode(code.value); if (clean !== code.value) code.value = clean; });
    $('.join').addEventListener('submit', (e) => {
      e.preventDefault();
      sfx.tap();
      if (isCode(code.value)) enterRoom(code.value);
      else { notice = `A code has ${CODE_LENGTH} letters.`; showFriends(); $('#code').focus(); }
    });
    $('#make').addEventListener('click', () => { sfx.tap(); void openRoom(); });
    start.innerHTML = '<button type="button" class="primary" id="play">Play</button><button type="button" id="practice">Practice</button>';
    $('#play').addEventListener('click', () => startMatch(runMatch));
    $('#practice').addEventListener('click', () => startMatch(runPractice));
    return;
  }
  const me = room?.members.find((m) => m.id === room!.you);
  const free = 4 - (room?.members.length ?? 4);
  page.innerHTML = !room ? `<p class="notice" role="status">${notice || 'Knocking on the door...'}</p>` : `
    <div class="code"><span>Room code</span><b>${room.code}</b><button type="button" id="copy">Copy link</button></div>
    <ul class="members">${room.members.map((m, i) => `<li style="--team:${TEAM[i]}"${m.here ? '' : ' class="away"'}><b>${cleanName(m.name)}</b><small>${m.id === room!.you ? 'You, ' : ''}${BUILDS[m.species].name}${m.host ? ', host' : ''}${m.here ? '' : ', away'}</small></li>`).join('')}${'<li class="free"><b>Empty</b></li>'.repeat(free)}</ul>
    ${me?.host ? `<button type="button" id="bots" aria-pressed="${room.bots}">Bots in empty places: ${room.bots ? 'on' : 'off'}</button>` : ''}
    <p class="notice" role="status">${notice || (room.busy ? 'They are in the middle of a match. You are in the next one.' : me?.host ? room.members.length < 2 && !room.bots ? 'You need one more monkey.' : 'Start when everyone is here.' : 'The host starts the match.')}</p>`;
  if (room) {
    const { code, bots } = room;
    $('#copy').addEventListener('click', async () => {
      sfx.tap();
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Enchimpment', text: `Come fight me as a monkey. Room ${code}`, url: invite(code) });
        else { await navigator.clipboard.writeText(invite(code)); $('#copy').textContent = 'Copied!'; }
      } catch (error) { if ((error as Error).name !== 'AbortError') { notice = `Send them this: ${invite(code)}`; showFriends(); notice = ''; } }
    });
    page.querySelector('#bots')?.addEventListener('click', () => { sfx.tap(); link?.send({ t: 'bots', on: !bots }); });
  }
  const ready = !!room && !room.busy && (room.bots || room.members.length > 1);
  start.innerHTML = `<button type="button" class="primary" id="play"${me?.host && ready ? '' : ' disabled'}>${me && !me.host ? 'Wait' : 'Start'}</button><button type="button" id="leave">Leave</button>`;
  $('#play').addEventListener('click', () => { sfx.tap(); link?.send({ t: 'start' }); });
  $('#leave').addEventListener('click', () => { sfx.tap(); leaveRoom(); showFriends(); });
}

let lineup: Look[] = []; // who fights in the online match
async function runOnlineRound(m: RoundStart, signal: AbortSignal) {
  you = m.seat;
  names = m.cards.map((c) => cleanName(c.name));
  lineup = m.cards;
  const play = new OnlinePlay(lineup.map((l) => l.species), you, (list) => link?.send({ t: 'in', list }));
  online = play;
  openStage(`Round ${m.round} of ${ROUNDS}`);
  showScore(m.score);
  lineUp(lineup);
  await brawl(play, false, m.running ? 'none' : 'count', signal);
}
async function showOnlineScores(m: RoundEnd, signal: AbortSignal) {
  online = null;
  showScore(m.score);
  lineUp(lineup);
  const box = showRound(m.winner, m.gained, lineup, m.round);
  const next = box.querySelector('button')!;
  const host = room?.members.find((o) => o.host)?.id === room?.you;
  next.disabled = !host;
  next.addEventListener('click', () => link?.send({ t: 'next' }));
  signal.addEventListener('abort', () => box.remove(), { once: true });
  const text = next.textContent!;
  for (let left = Math.round(m.next / 1000); left > 0; left--) {
    next.textContent = `${text} (${left})`;
    await wait(1000, signal);
  }
}
function finishOnline(m: MatchEnd) {
  stopMatch();
  online = null;
  showResults(m.score, m.totals, lineup);
}

// ---- A match -----------------------------------------------------------------
function startMatch(run: (signal: AbortSignal) => Promise<void>) {
  stopMatch();
  const abort = new AbortController();
  stopMatch = () => abort.abort();
  run(abort.signal).catch((error) => {
    if (!abort.signal.aborted) throw error; // leaving mid-match is fine, real bugs are not
  });
}

/** Like Thread.sleep, but it does not block the page and stops if you leave the match. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener('abort', cancel, { once: true });
  });
}
/** Keeps the winner in view beside a results box, or above it on phones. */
function makeRoomFor(box: HTMLElement) {
  measure = () => {
    const r = box.getBoundingClientRect();
    const top = $('.players').getBoundingClientRect().bottom + 4;
    arena.setInsets(innerWidth >= 800 ? { top: top + 125, bottom: 10, left: 8, right: innerWidth - r.left } : { top: top + 60, bottom: innerHeight - r.top, left: 8, right: 8 });
  };
  measure();
}

/** Builds the screen for a fight: your health and mana, the scores, the spellbook, a crystal ball, and buttons for thumbs. */
function openStage(title: string) {
  app.className = 'match';
  app.innerHTML = `
    <div id="touch" aria-hidden="true"></div>
    <svg id="ink" aria-hidden="true"><polyline/></svg>
    <header class="window"><button type="button" id="quit">Leave</button><h2>${title}</h2><button type="button" id="mute"></button></header>
    <section class="vitals" aria-label="Your health and mana"><div class="bar health"><i></i><span></span></div><div class="bar mana"><i></i><span></span></div>
      <div class="bag">${ITEM_LIST.map((item) => `<b data-item="${item}" title="${ITEMS[item]}">${itemIcon(item)}<span>0</span></b>`).join('')}</div>
      ${(['dust', 'jelly', 'burger', 'pill'] as const).map((p) => `<div class="buff" data-buff="${p}" hidden>${powerIcon(p)}<i></i></div>`).join('')}</section>
    <section class="players">${names.map((name, id) => `
      <div class="player window" data-id="${id}" style="--team:${TEAM[id]}"><b>${name}</b><span class="points"></span><i class="life"></i></div>`).join('')}
    </section>
    <aside class="book window"><p>Draw to cast<small>Hold ${spoken(prefs.binds.draw[0])}</small></p>${SPELL_LIST.map((s) => `<div data-spell="${s}">${glyph(s)}<span>${SPELLS[s].name}</span><small>${SPELLS[s].mana}</small></div>`).join('')}</aside>
    <div class="ball" aria-hidden="true"><div></div><b></b></div>
    <section class="shop window" aria-label="Gnome hut" hidden><h2>Gnome hut</h2>${POWER_LIST.map((p, i) => `
      <button type="button" data-power="${p}">${powerIcon(p, 'large')}<span><b>${POWERS[p].name}</b><em>${priceOf(p).map(([item, n]) => `<i data-need="${item}">${n}${itemIcon(item)}</i>`).join('')}</em></span><kbd>Press ${spoken(prefs.binds[`make${i + 1}` as Action][0])}</kbd></button>`).join('')}</section>
    <p class="hint" hidden></p>
    <p class="banner" aria-live="polite"></p>
    <div id="knob" hidden><i></i></div>
    <div class="thumbs" hidden><button type="button" id="dash">DASH</button><button type="button" id="swing">SWING</button><button type="button" id="slap" class="primary">SLAP</button></div>`;
  $('#quit').addEventListener('click', () => { leaveRoom(); showTitle(); });
  const showMute = () => {
    $('#mute').innerHTML = icon(prefs.music > 0 ? '🎵' : '🔇');
    $('#mute').setAttribute('aria-label', prefs.music > 0 ? 'Turn music off' : 'Turn music on');
  };
  showMute();
  let before = prefs.music || USUAL;
  $('#mute').addEventListener('click', () => { if (prefs.music > 0) { before = prefs.music; prefs.music = 0; } else prefs.music = before; savePrefs(); showMute(); });
}
const card = (id: number) => $(`.player[data-id="${id}"]`);
const banner = (text: string) => { $('.banner').textContent = text; };
/** Fits the arena between the menus. */
function wholeArena() {
  const top = $('.players').getBoundingClientRect().bottom + 4;
  const book = $('.book').getBoundingClientRect();
  arena.setInsets(innerWidth >= 800 ? { top: 30, bottom: 14, left: book.right, right: 14 } : { top, bottom: innerHeight - book.top, left: 6, right: 6 });
}
const showScore = (score: number[]) => score.forEach((s, id) => { card(id).querySelector('.points')!.textContent = String(s); });
function lineUp(looks: Look[], practice = false) {
  for (const p of app.querySelectorAll('.player')) p.classList.remove('ghost');
  arena.setMonkeys(looks, names, you);
  const start = startBrawl(looks.map((l) => l.species), practice);
  arena.show(start, start, 0);
  measure = wholeArena;
  measure();
}

async function runMatch(signal: AbortSignal) {
  const random = makeRandom(Math.floor(Math.random() * 2 ** 31));
  const others = SPECIES_LIST.filter((s) => s !== prefs.species).map((s) => ({ s, k: random() })).sort((a, b) => a.k - b.k).slice(0, 3);
  const looks: Look[] = [{ species: prefs.species, hat: prefs.hat },
    ...others.map(({ s }, i) => ({ species: s, hat: HATS[(HATS.indexOf(prefs.hat) + i + 1) % HATS.length] }))];
  names = [myName(), ...BOT_NAMES.slice(0, 3)];
  const score = names.map(() => 0);
  const totals: Stats[] = names.map(() => ({ knockouts: 0, damage: 0, magic: 0, swings: 0, haunts: 0, burnt: 0, crafts: 0 }));
  openStage('');
  showScore(score);

  for (let round = 1; round <= ROUNDS; round++) {
    $('h2').textContent = `Round ${round} of ${ROUNDS}`;
    for (const part of ['.book', '.vitals', '.ball']) $(part).hidden = false;
    lineUp(looks);
    const end = await brawl(localPlay(looks.map((l) => l.species), false, random), false, 'count', signal);
    end.fighters.forEach((f) => { for (const key of Object.keys(totals[f.id]) as (keyof Stats)[]) totals[f.id][key] += f.stats[key]; });
    const gained = roundPoints(end);
    gained.forEach((p, id) => { score[id] += p; });
    showScore(score);
    if (end.fighters[end.winner].out) lineUp(looks); // both went at once, and nobody should cheer as a ghost
    const box = showRound(end.winner, gained, looks, round);
    const next = box.querySelector('button')!;
    next.focus();
    await new Promise<void>((resolve, reject) => {
      next.addEventListener('click', () => resolve(), { once: true });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    box.remove();
  }
  showResults(score, totals, looks);
}

/** The winner dances beside the points of this round. */
function showRound(winner: number, gained: number[], looks: Look[], round: number): HTMLElement {
  sfx.win();
  banner(`${winner === you ? 'You win' : `${names[winner]} wins`} the round!`);
  celebrate(winner);
  const box = document.createElement('section');
  box.className = 'result window';
  box.innerHTML = `
    <ul>${gained.map((p, id) => ({ p, id })).sort((a, b) => b.p - a.p).map(({ p, id }) => `
      <li style="--team:${TEAM[id]}"><span><b>${names[id]}</b><small>${BUILDS[looks[id].species].name}</small></span><em>+${p}</em></li>`).join('')}</ul>
    <button type="button" class="primary">${round < ROUNDS ? 'Next round' : 'See who won'}</button>`;
  app.append(box);
  makeRoomFor(box);
  return box;
}

/** An endless duel with two monkeys who just stand there. */
async function runPractice(signal: AbortSignal) {
  const looks: Look[] = [{ species: prefs.species, hat: prefs.hat }, { species: 'chimp', hat: 'crooked' }, { species: 'gorilla', hat: 'wide' }];
  names = [myName(), 'Dummy', 'Big Dummy'];
  openStage('Practice');
  lineUp(looks, true);
  await brawl(localPlay(looks.map((l) => l.species), true, Math.random), true, 'none', signal);
}

function celebrate(winner: number) {
  for (const part of ['.book', '.vitals', '.ball', '.hint', '.shop']) $(part).hidden = true;
  arena.present(winner, true);
  arena.monkey(winner).mood('happy');
  arena.monkey(winner).start('griddy');
  arena.fx.confetti(arena.stage.setY(1));
}

function fill(bar: string, value: number, most: number) {
  const el = $(bar);
  el.style.setProperty('--full', String(value / most));
  el.querySelector('span')!.textContent = String(Math.ceil(value));
}

/** Dims what you cannot cast. A spell that is resting shows the seconds left, over a bar that fills up. */
function showBook(me: Fighter, practice: boolean) {
  app.querySelectorAll<HTMLElement>('.book [data-spell]').forEach((el) => {
    const spell = el.dataset.spell as SpellName;
    const left = me.cool[spell];
    el.classList.toggle('resting', left > 0);
    el.classList.toggle('poor', me.out || me.burger > 0 || locked(me, spell) || left > 0 || me.mana < manaFor(me, spell));
    el.style.setProperty('--rested', String(1 - left / (SPELLS[spell].rest * TICKS * (practice ? 0.5 : 1))));
    el.querySelector('small')!.textContent = left > 0 ? `${Math.ceil(left / TICKS)}s` : String(manaFor(me, spell));
    const name = nameOf(spell, me.species);
    if (el.querySelector('span')!.textContent !== name) el.querySelector('span')!.textContent = name;
  });
}
/** What you are carrying, which powerups are running, and what you can afford. */
function showBag(me: Fighter) {
  for (const item of ITEM_LIST) {
    const slot = $(`[data-item="${item}"]`);
    slot.querySelector('span')!.textContent = String(me.bag[item]);
    slot.classList.toggle('none', me.bag[item] === 0);
  }
  for (const [name, left] of [['dust', me.fast / DUST.ticks], ['jelly', me.jelly / JELLY.ticks], ['burger', me.burger / BURGER.ticks], ['pill', me.mog / MOG.ticks]] as const) {
    const buff = $(`[data-buff="${name}"]`);
    buff.hidden = left <= 0;
    buff.style.setProperty('--full', String(left));
  }
  for (const p of POWER_LIST) {
    const button = $(`[data-power="${p}"]`);
    button.classList.toggle('poor', !canMake(me.bag, p));
    for (const [item, n] of priceOf(p)) button.querySelector(`[data-need="${item}"]`)!.classList.toggle('short', me.bag[item] < n);
  }
}

/** Shows one brawl in real time and returns how it ended. */
async function brawl(play: Play, practice: boolean, opening: 'count' | 'none', signal: AbortSignal): Promise<BrawlState> {
  if (import.meta.env.DEV) Object.assign(window, { peek: () => play.state }); // the same, for the duel
  const fight = new AbortController(); // stops the controls when the brawl ends
  const live = AbortSignal.any([signal, fight.signal]);
  const book = $('.book');
  const ball = $('.ball');
  const watch = (spell: SpellName | null, done: boolean) => {
    book.querySelectorAll<HTMLElement>('[data-spell]').forEach((el) => el.classList.toggle('lit', el.dataset.spell === spell));
    ball.classList.toggle('lit', !!spell);
    if (spell) { ball.querySelector('div')!.innerHTML = glyph(spell); ball.querySelector('b')!.textContent = nameOf(spell, play.state.fighters[you].species); }
    $('#ink').style.setProperty('--c', spell ? SPELLS[spell].color : '#ffffff');
    arena.placing = spell === 'wall' && !done;
    if (!done) return;
    setTimeout(() => { book.querySelector('.lit')?.classList.remove('lit'); ball.classList.remove('lit'); }, 700);
    if (!spell && !play.state.fighters[you].out) {
      const me = play.state.fighters[you];
      sfx.fizzle();
      arena.pop(me.x, 1.7, me.z, '???');
    }
  };
  // Where a wall was drawn. Fingers draw on the right half of the screen, so far from the monkey it just means "in front of me".
  const place = (at: { x: number; y: number }, finger: boolean) => {
    const me = play.state.fighters[you];
    const spot = arena.ground(at.x, at.y);
    const [dx, dz] = [spot.x - me.x, spot.z - me.z];
    const far = Math.hypot(dx, dz);
    return finger && far > WALL.range * 1.4 ? { aim: me.facing, far: 0 } : { aim: Math.atan2(dx, dz), far: Math.max(0.01, far) };
  };
  const controls = new Controls({
    area: $('#touch'), buttons: { hit: $('#slap'), swing: $('#swing'), dash: $('#dash') }, knob: $('#knob'), ink: app.querySelector<SVGPolylineElement>('#ink polyline')!,
  }, prefs.binds, TILT, watch, place, live);
  app.querySelectorAll<HTMLElement>('[data-power]').forEach((b) => b.addEventListener('click', () => { controls.buy(b.dataset.power as PowerName); b.blur(); }, { signal: live }));
  (document.activeElement as HTMLElement | null)?.blur();
  $('.thumbs').hidden = false;
  $('.thumbs').classList.remove('ghost');
  let swings = 0; // the hint about trees goes away once you have done it a few times
  let leaps = 0;
  music.play(practice ? 'draw' : 'match');
  arena.show(play.state, play.state, 0);
  measure();
  if (opening === 'count') for (const n of ['3', '2', '1']) {
    banner(n);
    sfx.count(false);
    await wait(700, signal);
  }
  banner(practice ? matchMedia('(pointer: fine)').matches ? `Hold ${spoken(prefs.binds.draw[0])} and draw` : 'Draw a shape to cast it' : 'FIGHT!');
  sfx.count(true);
  const hide = setTimeout(() => banner(''), practice ? 5000 : 700);

  await new Promise<void>((resolve, reject) => {
    let last = performance.now();
    const jets = play.state.fighters.map((f) => f.jet);
    let shopping = atShop(play.state.fighters[you]); // rounds start beside a hut, which is no reason for a chat
    let greeted = -9999;
    let after = 0;  // time since the brawl ended
    const frame = (now: number) => {
      if (signal.aborted) return reject(signal.reason);
      const dt = Math.min(100, now - last);
      last = now;
      const events = play.advance(dt, () => controls.read());
      const { state } = play;
      for (const f of state.fighters) {
        if (f.jet === 'drop' && jets[f.id] !== 'drop') { // somebody just started diving; far-off ones are quiet
          const at = state.fighters[you];
          sfx.dive(f.id === you ? 1 : Math.max(0.12, 1 - Math.hypot(f.x - at.x, f.z - at.z) / 10));
        }
        jets[f.id] = f.jet;
      }
      for (const event of events) {
        play.freeze(react(event, state, signal));
        if (event.type === 'swing' && event.id === you) swings++;
        if (event.type === 'leap' && event.id === you) leaps++;
      }
      arena.show(...play.view());
      state.fighters.forEach((f) => card(f.id).style.setProperty('--full', String(f.health / BUILDS[f.species].health)));
      const me = state.fighters[you];
      $('#dash').style.setProperty('--charge', String(1 - me.rest / DASH.rest));
      fill('.health', me.health, BUILDS[me.species].health);
      fill('.mana', me.mana, MANA);
      showBook(me, practice);
      showBag(me);
      const open = !state.over && atShop(me);
      if (open && !shopping && now - greeted > 5000) { // it does not repeat itself while you hang around
        greeted = now;
        hello();
        arena.greet("hey, what's up dude");
      }
      shopping = open;
      $('.shop').hidden = !open;
      $('#slap').textContent = me.out ? 'PEEL' : me.jet ? 'DROP' : 'SLAP';
      const tree = !me.out && !state.over && me.swing < 0 && me.stun === 0 && me.swingRest === 0 && treeInReach(me) >= 0;
      $('#swing').classList.toggle('ready', tree || me.swing >= 0);
      const hint = $('.hint');
      const phone = !matchMedia('(pointer: fine)').matches;
      const rich = me.stats.crafts === 0 && !me.out && !state.over && POWER_LIST.some((p) => canMake(me.bag, p));
      const tip = me.jet === 'aim' ? phone ? 'Steer with your left thumb, then DROP' : `Steer to where you want to land. ${spoken(prefs.binds.hit[0]).replace(/^./, (c) => c.toUpperCase())} to drop!`
        : me.jet || open ? ''
        : me.swing >= 0 && !me.out && me.grip > 0 && leaps < 4 ? (phone ? 'Hold SWING' : `Hold ${spoken(prefs.binds.swing[0])} to hang on`)
        : me.swing >= 0 && !me.out && swings < 3 ? 'Let go to fly the way you push'
        : leaps < 4 && nextTree(play.state, me, me.facing) ? (phone ? 'DASH to the next tree!' : `${spoken(prefs.binds.dash[0]).replace(/^./, (c) => c.toUpperCase())} to the next tree!`)
        : tree && swings < 3 ? (phone ? 'Hold SWING' : `Hold ${spoken(prefs.binds.swing[0])} to swing`)
        : rich ? 'Take your loot to a gnome hut' : '';
      hint.hidden = !tip;
      hint.textContent = tip;
      if (state.over) after += dt;
      if (after > 1500) resolve(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }).finally(() => {
    clearTimeout(hide);
    fight.abort();
    $('.hint')?.setAttribute('hidden', '');
    $('.shop')?.setAttribute('hidden', '');
    $('.thumbs')?.setAttribute('hidden', '');
    $('#knob')?.setAttribute('hidden', '');
  });
  return play.state;
}

/** Shows and sounds out one event. Returns how long to freeze, in milliseconds. */
function react(event: BrawlEvent, state: BrawlState, signal: AbortSignal): number {
  const f = 'id' in event ? state.fighters[event.id] : null;
  const at = f ? new THREE.Vector3(f.x, f.y, f.z) : new THREE.Vector3();
  const say = (text: string, kind = '') => arena.pop(at.x, at.y + 1.5, at.z, text, kind);
  const mine = f?.id === you || ('by' in event && event.by === you);
  if (f && ['dash', 'swing', 'fling', 'leap', 'free', 'perfect'].includes(event.type) && arena.unseen(state, f.id)) return 0; // not a sound
  switch (event.type) {
    case 'slap': {
      const build = BUILDS[f!.species];
      sfx.swing((build.weight - 0.8) * 1.6);
      arena.fx.swoosh(at, f!.facing, reachOf(f!), TEAM[f!.id], (build.swing / 60) * 1000);
      return 0;
    }
    case 'swing': sfx.vine(); if (mine) say(f!.chain > 0 ? `WHEE X${f!.chain + 1}` : 'WHEE'); return 0;
    case 'leap': case 'fling': sfx.dash(); arena.fx.dash(at, f!.facing, TEAM[event.id]); return 0;
    case 'healed': return 0;
    case 'fizzle': if (event.id === you) { sfx.fizzle(); say(event.why === 'mana' ? 'NO MANA' : event.why === 'rest' ? 'NOT YET' : event.why === 'full' ? 'TOO FULL' : event.why === 'healthy' ? 'ALREADY HEALTHY' : event.why === 'nobody' ? 'NO TARGET' : event.why === 'stomped' ? 'STUNNED' : event.why === 'frenzy' ? 'ONLY FIREBALLS' : 'NEED MORE STUFF', event.why === 'items' ? 'small' : ''); } return 0;
    case 'pickup':
      if (event.id !== you) return 0;
      sfx.pickup(f!.bag[event.kind]);
      say(`+1 ${event.kind.toUpperCase()}`, 'small');
      $(`[data-item="${event.kind}"]`).animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], 250);
      return 0;
    case 'craft':
      if (mine) sfx.craft();
      if (event.power === 'jetpack') { if (mine) sfx.jetpack(); }
      else sfx[event.power](mine ? 1 : Math.max(0.1, 0.7 - Math.hypot(at.x - state.fighters[you].x, at.z - state.fighters[you].z) / 14));
      arena.fx.cast(at, event.power === 'smoothie' ? '#7dff8a' : event.power === 'dust' ? '#f0d684' : '#ffcf33');
      if (event.power === 'dust') arena.fx.powder(at.clone().setY(0.3), 90, 0.75);
      if (event.power === 'smoothie') arena.fx.shockwave(at.clone(), '#7dff8a');
      if (event.power === 'jetpack') { at.y = 0; arena.fx.impact(at); if (mine) arena.shakeBy(0.12); }
      say(POWERS[event.power].name.toUpperCase(), mine ? 'big' : 'small');
      return mine ? 60 : 0;
    case 'mogged':
      say('MOGGED', event.id === you ? 'big' : '');
      if (event.id === you) sfx.mogged();
      return 0;
    case 'stomp':
      sfx.stomp();
      arena.fx.stomp(new THREE.Vector3(event.x, 0, event.z), POUND.radius);
      arena.shakeBy(0.15);
      return 30;
    case 'crash':
      sfx.crash();
      arena.fx.crash(new THREE.Vector3(event.x, 0, event.z));
      arena.shakeBy(0.3);
      arena.pop(event.x, 1.8, event.z, 'KABOOM', 'big');
      return 60;
    case 'feast':
      arena.fx.chunks(at.clone().setY(at.y + 0.6), '#7dff8a', 5, 0.6);
      arena.pop(at.x, at.y + 1.2, at.z, `+${event.health}`, 'heal');
      return 0;
    case 'free':
      sfx.dodge();
      arena.fx.shockwave(at.clone(), '#ffffff', 2.2);
      if (mine) arena.pop(at.x, at.y + 2.3, at.z, 'BROKE FREE', 'big');
      return mine ? 40 : 0;
    case 'perfect':
      sfx.dodge();
      arena.fx.shockwave(at.clone(), '#ffffff', 1.6);
      if (mine) arena.pop(at.x, at.y + 2.3, at.z, 'PERFECT DASH', 'big');
      return mine ? 40 : 0;
    case 'return': arena.fx.cast(at, TEAM[f!.id]); return 0;
    case 'dash':
      sfx.dash();
      arena.fx.dash(at, event.angle, TEAM[event.id]);
      return 0;
    case 'dodge':
      if (!mine) return 0;
      sfx.dodge();
      say('DODGE');
      return event.id === you ? 50 : 0;
    case 'block':
      sfx.block();
      arena.fx.cast(at, SPELLS.shield.color);
      say('BLOCKED');
      return mine ? 50 : 0;
    case 'cast': {
      const { color } = SPELLS[event.spell];
      const name = nameOf(event.spell, f!.species);
      const me = state.fighters[you];
      const near = mine ? 1 : Math.max(0.1, 0.65 - Math.hypot(at.x - me.x, at.z - me.z) / 16); // your own magic is the loudest
      if (event.spell === 'special') signature[f!.species](near);
      else cry[event.spell](near, 1 + (BUILDS[f!.species].weight - 1) * 0.8);
      if (event.spell === 'wall') { // dust along the crack in the ground
        for (const w of state.walls) if (w.left > WALL.ticks - 30) arena.fx.smoke(new THREE.Vector3(w.x, 0, w.z), '#a8937c', 3, 0, 0.6);
        if (mine) arena.shakeBy(0.12);
      }
      if (event.spell === 'special' && f!.species === 'chimp') arena.fx.smoke(at.setY(at.y + 0.4), '#c9f7cf', 12, 0, 0.9); // where they were, but not where they go
      else arena.fx.cast(at, color);
      if (mine) say(name.toUpperCase(), 'small');
      return 0;
    }
    case 'coconut': case 'crack': case 'land': {
      const me = state.fighters[you];
      const near = Math.max(0.12, 1 - Math.hypot(event.x - me.x, event.z - me.z) / 10); // far-off ones are quiet
      if (event.type === 'coconut') { sfx.falling(near); return 0; }
      if (event.type === 'land') { sfx.knock(near); return 0; }
      sfx.crack(near);
      arena.fx.chunks(new THREE.Vector3(event.x, 0.2, event.z), '#8a5a34', 6, 0.8);
      arena.fx.chunks(new THREE.Vector3(event.x, 0.2, event.z), '#fff6e6', 5, 0.7);
      return 0;
    }
    case 'burst':
      sfx.burst();
      arena.fx.chunks(new THREE.Vector3(event.x, 0.6, event.z), '#ff8a2a', 7, 0.7);
      return 0;
    case 'impact':
      sfx.impact();
      arena.fx.impact(new THREE.Vector3(event.x, 0, event.z));
      arena.boulder(event.x, event.z);
      arena.shakeBy(0.24);
      return 45;
    case 'hit': {
      const power = Math.min(2.2, event.force / 4.5);
      sfx.bonk(power);
      arena.fx.bonk(at, power);
      if (event.jelly) { // it stretches away from whoever did it
        const by = state.fighters[event.by];
        const gap = Math.hypot(at.x - by.x, at.z - by.z) || 1;
        arena.monkey(event.id).wobble((at.x - by.x) / gap, (at.z - by.z) / gap, 14 + power * 6);
        sfx.boing();
        if (event.cause !== 'crash') say('BOING');
      }
      if (event.cause === 'zap') {
        const by = state.fighters[event.by];
        arena.fx.bolt(new THREE.Vector3(by.x, 0.9, by.z), new THREE.Vector3(event.x, 0.5, event.z));
      } else if (event.cause === 'yank') {
        const by = state.fighters[event.by];
        arena.fx.vine(new THREE.Vector3(by.x, 0, by.z), new THREE.Vector3(event.x, 0, event.z));
        if (mine) say(event.id === you ? 'TANGLED' : 'GOTCHA');
      }
      const why = event.cause === 'slap' && state.fighters[event.by].ambush ? 'backstab' : event.cause;
      if (why === 'kick') say('FLYING KICK', mine ? 'big' : '');
      else if (why === 'backstab') say('BACKSTAB', 'big');
      else if (why === 'meteor' && f!.stun > 60 && mine) say('SQUASHED', 'big');
      else if (why === 'coconut' && mine) say('COCONUT');
      if (event.damage) arena.pop(at.x, at.y + 0.95, at.z, String(event.damage), `damage ${event.id === you ? 'ow' : ''}`, HURT[why]);
      if (event.id === you) arena.flash('#ff3a5a', 0.28);
      if (mine || power > 1.1) arena.shakeBy(0.03 + power * 0.05);
      return mine ? 45 + power * 35 : 0;
    }
    case 'hurt':
      if (event.cause === 'slam') { sfx.bonk(1.6); arena.fx.bonk(at, 1.4); if (mine) arena.shakeBy(0.12); say('CRUNCH', 'big'); }
      arena.pop(at.x, at.y + 0.95, at.z, String(event.damage), `damage ${event.id === you ? 'ow' : ''}`, HURT[event.cause]);
      return event.cause === 'slam' && mine ? 60 : 0;
    case 'reveal': arena.fx.smoke(at.setY(at.y + 0.4), '#c9f7cf', 7, 0, 0.7); return 0;
    case 'knocked': if (mine) say('KNOCKED OFF', 'big'); return 0;
    case 'peel': sfx.peel(); return 0;
    case 'slip': sfx.slip(); say('WHOOPS'); return 0;
    case 'beaten': {
      sfx.lost();
      arena.fx.lost(new THREE.Vector3(event.x, 0.2, event.z), TEAM[event.id]);
      arena.pop(event.x, 1.6, event.z, event.by === null ? 'TOASTY' : 'POOF', 'big');
      arena.shakeBy(0.16);
      if (state.practice) return 0;
      arena.monkey(event.id).haunt();
      card(event.id).classList.add('ghost');
      if (event.id === you && !state.over) {
        banner('Ghost time! Drop peels');
        $('.thumbs').classList.add('ghost');
        setTimeout(() => { if (!signal.aborted && $('.banner').textContent!.startsWith('Ghost time')) banner(''); }, 2600);
      }
      return 0;
    }
    case 'fire':
      arena.burn();
      sfx.rumble();
      music.play('danger');
      banner('The forest is on fire!');
      setTimeout(() => { if (!signal.aborted && $('.banner').textContent!.startsWith('The forest')) banner(''); }, 2400);
      return 0;
    case 'over': arena.flash('#ffffff', 0.5); return 160;
  }
}

// ---- The end -----------------------------------------------------------------
function showResults(score: number[], totals: Stats[], looks: Look[]) {
  music.play('title');
  // Ties go to whoever knocked out more monkeys.
  const order = score.map((_, id) => id).sort((a, b) => score[b] - score[a] || totals[b].knockouts - totals[a].knockouts);
  const winner = order[0];
  lineUp(looks); // everyone is solid again, even those who ended as ghosts
  celebrate(winner);
  $('h2').textContent = 'Final scores';
  $('.banner').textContent = '';
  const award = (title: string, emoji: string, key: keyof (typeof totals)[number], why: (n: number) => string) => {
    const best = Math.max(...totals.map((t) => t[key]));
    if (best === 0) return '';
    const who = names.filter((_, id) => totals[id][key] === best).join(' + ');
    return `<li>${icon(emoji)}<span><b>${title}: ${who}</b><small>${why(best)}</small></span></li>`;
  };
  const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const box = document.createElement('section');
  box.className = 'result window final';
  box.innerHTML = `
    <h2>${winner === you ? 'You win!' : `${names[winner]} wins!`}</h2>
    <ul class="awards">
      ${award('Spookiest Monkey', '👻', 'haunts', (n) => `${s(n, 'monkey', 'monkeys')} slipped on their peels`)}
      ${award('Best Bouncer', '🚀', 'knockouts', (n) => `${s(n, 'monkey', 'monkeys')} turned into ghosts`)}
      ${award('Archmage', '🔮', 'magic', (n) => `${s(n, 'hit')} with spells`)}
      ${award('Heavy Hitter', '💥', 'damage', (n) => `dealt ${Math.round(n)} damage`)}
      ${award('Branch Manager', '🌲', 'swings', (n) => `swung around ${s(n, 'tree')}`)}
      ${award("Gnome's Best Friend", '🍄', 'crafts', (n) => `made ${s(n, 'powerup')}`)}
      ${award('Extra Crispy', '🔥', 'burnt', (n) => `burnt up ${s(n, 'time')}`)}
    </ul>
    <button type="button" class="primary" id="rematch">${link ? 'Back to the room' : 'Rematch'}</button>
    ${link ? '' : '<button type="button" id="menu">Change monkey</button>'}`;
  app.append(box);
  makeRoomFor(box);
  $('#rematch').addEventListener('click', () => (link ? showTitle('friends') : startMatch(runMatch)));
  box.querySelector('#menu')?.addEventListener('click', () => showTitle());
  $('#rematch').focus();
}

carve();
void loadRecordings();
const invited = cleanCode(new URLSearchParams(location.search).get('room'));
showTitle(isCode(invited) ? 'friends' : 'monkey');
if (isCode(invited)) enterRoom(invited);

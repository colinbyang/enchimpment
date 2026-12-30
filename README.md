# Enchimpment

A browser party game with a PlayStation 1 look. **Wizard monkeys. Very long arms. One dark forest.**
Draw shapes to cast spells, swing around trees to dodge, and be the last monkey with health left. Five rounds of about a minute, against bots or online with up to three friends.

**Play it: https://enchimpment.colinyang405.workers.dev**

```
npm install
npm run dev       # play it, online rooms included
npm test          # check the rules, the spell shapes and the songs
npm run balance   # 800 bot duels: length, damage, which monkeys win
npm run build     # make the website and the room server in dist/
```

## Controls

| | Computer | Phone |
|---|---|---|
| Move | WASD or arrows | Left thumb |
| Slap | Left click or Space | SLAP, or tap the right side |
| Swing around a tree | Hold F or E next to one | Hold SWING |
| Dash (safe at the end of it) | Shift | DASH |
| Cast a spell | Hold right click (or Q) and draw a shape | Draw a shape on the right side |
| Order at a gnome hut | 1 to 6, or click | Tap |

Letting go of a tree drops a coconut somewhere near it. A small ring marks the spot, and it hurts whoever is there. If it misses, you can pick it up.

Every key and mouse button can be changed under Options on the start screen.

## Monkeys

Gorilla: slow with short arms, but one slap leaves you reeling, so do not let him get close. Orangutan: a trapper who outlasts you. His vine tangles your feet, and he gets health back for hurting you while you are stuck. Chimp: all-round. Gibbon: longest arms, slaps that send you flying, light. Capuchin: quick, and mana comes back fastest.
All of their numbers are in `src/engine/builds.ts`.

Drawing a star casts a monkey's own special:

| Monkey | Special | What it does |
|---|---|---|
| Gorilla | Ground Pound | Hops and stomps the ground, stunning everyone close by for 2 seconds, or until they are hit |
| Orangutan | Vine Yank | Pulls in the nearest foe and tangles their feet, so they walk at half speed |
| Chimp | Switcheroo | Swaps places with the nearest foe and stuns them |
| Gibbon | Zoomies | Runs much faster for 5 seconds |
| Capuchin | Fire Frenzy | For 6 seconds fireballs need no rest and cost half |

Slaps in a row stun less and push further each time, so no combo lasts forever. Being beaten up? Press dash right as a hit lands and you dash out of it, though the hit still hurts. Any spell you finish drawing also breaks you free, and nothing can hit you for a moment after. Only a ground pound holds you until it wears off or somebody hits you.

## Items and gnome huts

Walk over things to pick them up (five of each at most), then take them to one of the four huts at the edge. Powerups start the moment they are made.

| Powerup | Costs | What it does |
|---|---|---|
| Coconut Jetpack | 1 coconut, 1 twig, 1 rock | Launches you out of reach. Steer the target, drop, and hurt everyone near it. You land dizzy for a second. |
| Banana Smoothie | 3 bananas | Heals 60 health at once |
| Coconut Jelly | 2 coconuts | For 8 seconds hits do about half the damage, and cannot stun you or knock you back |
| Mushroom Burger | 2 rocks, 1 twig, 1 mushroom | For 8 seconds you are huge: slaps reach further and hit much harder, and hits hurt you less. No spells. |
| Black Pill | 4 mushrooms | For 8 seconds you mog: everyone near you shrinks, hides its face, moves at half speed and does half the damage |
| Mushroom Dust | 2 mushrooms, 1 rock | Ridiculous speed for 7 seconds |

Twigs, rocks and mushrooms lie around, coconuts only fall when someone swings (and tend to fall on people), and ghosts drop a banana with every peel.
Prices are in `src/engine/shop.ts`. How long and how strong they are is at the top of `src/engine/brawl.ts`.

## Playing with friends

Open **Friends**, make a room, and send the link or the four-letter code. The first monkey in the room starts the match, and bots can fill empty places.
If someone's connection drops, a bot plays for them until they are back.

How it works: every room is a Cloudflare Durable Object, a tiny server that exists only while people are in it. **The room is the referee.**
Browsers only send which buttons are pressed. The room runs the same `step()` as the offline game and sends back how things really are, 20 times a second.

Waiting for that answer would make the game feel slow, so each browser guesses ahead: it runs the rules itself for your own monkey, and when the
room's answer arrives it starts over from there and replays the buttons the room had not seen yet. Small differences are smoothed out instead of jumping.
`tests/online.test.ts` plays matches over a pretend connection with a delay of about 170 ms to check all of this.

## How drawing a spell works

`recognize()` in `src/engine/spells.ts` never compares pictures. It measures how the line behaves, so size, speed,
direction and a little tilt do not matter. Each spell costs mana, which comes back over time,
and then needs its own rest before you can cast it again (`rest` in `SPELLS`, in seconds).

| Shape | Spell | How it is told apart |
|---|---|---|
| Line | Fireball | The ends are almost as far apart as the line is long |
| Zigzag | Lightning | It bends one way, then the other |
| Triangle | Meteor | It closes, and fills about half of its tightest box |
| Circle | Shield | It closes, and fills more of the box than a triangle |
| Star | Your monkey's special | It has at least four sharp points that turn the same way |
| V | Stone Wall | One bend, pointing down |
| Arrow up | Heal | One bend, pointing up |

`tests/spells.test.ts` draws 400 shaky versions of each and checks that nearly all are read correctly.

## Where things are

| File | Job |
|---|---|
| `src/engine/brawl.ts` | The duel, and where the trees stand: `step(state, inputs)` moves everything by 1/60 second |
| `src/engine/builds.ts`, `spells.ts` | The monkeys' strengths, and the spells. **Tweak balance here.** |
| `src/engine/shop.ts` | Items, powerup prices and where the huts stand |
| `src/engine/bot.ts` | How bots fight, gather and shop |
| `src/net/room.ts` | An online room: who is in it, the rounds and the score. It knows nothing about the internet, so tests can run it. |
| `src/net/predictor.ts` | Guesses ahead and corrects itself, which hides the delay |
| `src/net/protocol.ts`, `link.ts` | What browsers and rooms say to each other, and the connection |
| `src/server/worker.ts`, `wrangler.jsonc` | The part that runs on Cloudflare |
| `src/ui/plays.ts` | Offline and online brawls, behind one interface |
| `src/ui/controls.ts`, `binds.ts` | Keyboard, mouse, touch and drawing, and which key does what |
| `src/ui/monkey.ts` | How the monkeys move. Hands get a target, and the arms bend to reach it. |
| `src/ui/sculpt.ts` | Digital clay: melts simple shapes together and wraps one smooth skin around them |
| `src/ui/bodies.ts` | Each monkey's build and fur colors, and the sculpting of bodies, heads and hands |
| `src/ui/faces.ts` | The faces, painted with brush strokes: calm, blinking, hurt, happy and mogging |
| `src/ui/arena.ts`, `scenery.ts`, `effects.ts` | The camera, the forest and spell effects |
| `src/ui/props.ts`, `icons.ts` | Models of the items and the jetpack, and their little pictures |
| `src/ui/carving.ts` | The start screen: the title, the scroll and the banana cursor, all painted in code |
| `src/ui/gnomes.ts` | The gnomes, sculpted and painted the same way as the monkeys |
| `src/fonts/enchimp.otf` | The chunky capitals, redrawn from Cinzel by `scripts/pixel-font.mjs` |
| `src/ui/retro.ts`, `textures.ts` | The PS1 look, painted in code with no art files |
| `src/ui/music.ts`, `sound.ts` | Songs written as text, and sound effects |
| `src/voices/` | The recorded sounds, one .wav file each |
| `src/ui/recordings.ts` | Loads them, and sets the pitch and length of the zap and the gnome |
| `src/ui/angels.ts` | The heal: the recorded voice with reverb and a choir behind it |
| `src/main.ts` | Screens and the round loop |

The engine never touches the screen. `step` is a pure function: the same start and the same inputs always
give the same duel (there is a test for it), which is what online play is built on.

## Changing a recorded sound

Replace its file in `src/voices` with another .wav file of the same name. Trim the silence off both ends first.

## Rights

Copyright © 2026 colinbyang. All rights reserved. The code is public so that you can read it, but it is not open source:
please ask before you copy, change or reuse any of it, including the art and the recordings.

The one exception is the lettering in `src/fonts/enchimp.otf`. It is based on Cinzel and stays under the SIL Open Font License, in `src/fonts/OFL.txt`.

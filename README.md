# Enchimpment

**A multiplayer browser game where wizard monkeys fight by drawing spells.** Nothing to install, no account: open the link, or send a friend a four-letter room code.

### [▶ Play it now](https://enchimpment.colinyang405.workers.dev)

![Drawing a star makes the gorilla stomp, drawing a triangle drops a meteor, and a gibbon swings around a tree](docs/play.gif)

| | |
|---|---|
| **What it is** | A 3D party game for 1 to 4 players: five rounds of about a minute, online or against bots, on a computer or a phone |
| **Built with** | TypeScript, Three.js (3D graphics), Cloudflare Workers and Durable Objects (online rooms), Vite, Node's test runner |
| **Hard parts** | Hiding internet delay, reading hand-drawn shapes, keeping five different characters fair |
| **Checked by** | 68 automated tests, and a simulator that plays 800 bot matches in about 10 seconds |
| **My role** | Game design, art direction, playtesting, voice recordings and every product decision. The code was written by an AI assistant working to my direction ([how that worked](#how-i-worked)) |

**Contents:** [How I worked](#how-i-worked) · [Problems worth reading about](#problems-worth-reading-about) · [How it works, in plain words](#how-it-works-in-plain-words) · [Testing](#testing) · [Limits and next steps](#limits-and-next-steps) · [Run it yourself](#run-it-yourself) · [Game guide](#game-guide)

## How I worked

I am a computer science student who knows Python, Java and C and was new to TypeScript, 3D graphics and online games. I built this by directing an AI coding assistant, Claude Code, the way a product owner works with an engineer. It wrote the code; I decided what to build, played the results, and sent back what was not good enough. The commits credit it as co-author, because I would rather say so plainly than have you wonder.

```mermaid
flowchart LR
  A[Describe one change] --> B[Working version]
  B --> C[I play it]
  C -->|feels wrong| A
  C -->|feels right| D[Tests and bot matches]
  D -->|numbers look broken| A
  D -->|all pass| E[I approve the release]
  E --> F[Live a minute or two later]
```

What that looked like in practice:

- **I threw away versions that were not fun.** It began as a turn-based board game, became a brawl where you draw your own weapon, then a knockout game in space, and only then this forest duel. Drawing was the best idea in the second version, so it stayed.
- **Playing it came before the numbers.** Bots play thousands of matches but do not get frustrated. When the simulator called something fair and it felt bad to play, I went with how it felt, and used bots only to catch something clearly broken.
- **Small steps, each one playable.** Every change could be tried the same day, so a bad idea was cheap to drop. The gorilla's ground pound went through four versions.
- **Nothing went live by itself.** Each release waited for the tests and for my go-ahead.

## Problems worth reading about

**The endless combo.** Making the gorilla's slap stun a little longer seemed harmless. A simulated chase showed it could land more than 20 slaps in a row on someone running away, and that the smallest monkey could already do it. The fix applies to everyone: each slap in a row stuns 15% less and pushes 12% further. Players also got two ways out: finish drawing a spell, or press dash within a 0.3 second window around the hit.

**The character that won by hiding.** The orangutan had no identity, so I wanted him to be the one who outlasts you. The first try healed him whenever he was left alone. He won 67% of bot matches (25% would be even), and the best way to play him was to run away. Now he only heals by hitting someone he has trapped, which rewards the fun part. He is back to about 30%.

**One volume slider that could not work.** Sound effects were either too loud or too quiet. Measuring all of them showed why: a recorded fireball was 24 decibels louder than a slap made in code. Evening them out halved that gap, and only then was a slider useful.

**The bug that tests caught.** The perfectly timed dash used the same placeholder number for "never hit" and "never pressed dash", so the two seemed to match and monkeys escaped stuns for free. Two older tests about other features failed at once, before anyone played it.

## How it works, in plain words

Each part says what the problem was, how it is solved, and where to look. No game experience needed.

```mermaid
flowchart TB
  subgraph Browser["Each player's browser"]
    C[Controls and drawing] --> P[Predictor: guesses ahead]
    P --> S[3D graphics and sound]
    R1[Game rules] --- P
  end
  subgraph Cloud["Cloudflare: one small server per room"]
    M[Room: the referee] --- R2[The same game rules]
  end
  P -- which buttons are pressed --> M
  M -- what really happened, 20 times a second --> P
```

### 1. The rules are one function

**Problem:** the same game has to run in a browser, on a server, against bots and inside tests, and always give the same result.

**Solution:** all rules live in one function, `step(state, inputs)`. It takes the situation now and the buttons being pressed, and answers the situation 1/60 of a second later. It never touches the screen, the internet or the clock. Programmers call this a *pure function*: the same input always gives the same output, like a formula in a spreadsheet.

**Why it pays off:** everything else on this page is built on it. A test records whole matches, replays them from the button presses alone, and gets exactly the same ending.

**Where:** [`src/engine/brawl.ts`](src/engine/brawl.ts)

### 2. The server is the referee

**Problem:** if each browser decided what happened, two players would disagree, and cheating would be easy.

**Solution:** browsers never say "I hit you". They only say "I am pressing slap". The server runs the rules and tells everyone the result. Each room is a *Durable Object*, a tiny server on Cloudflare that exists only while people are in it, so there is no big machine running all day.

**What can go wrong:** if someone's connection drops, a bot plays for them until they return to the same monkey. Messages that are too long, too frequent or nonsense are ignored.

**Where:** [`src/net/room.ts`](src/net/room.ts), [`src/server/worker.ts`](src/server/worker.ts)

### 3. Hiding the delay

**Problem:** an answer from a server takes time, often a tenth of a second or more. If your monkey waited for it, the game would feel like mud.

**Solution:** *client-side prediction*. Your browser has the same rules, so it moves your monkey at once and guesses what the server will say. When the real answer arrives, it goes back to that moment, replays the buttons you have pressed since, and smooths out any small difference. It is like a GPS that keeps moving your dot through a tunnel and corrects it on the other side.

**How well it works:** in a test with about 170 ms of delay and constant changes of direction, nine out of ten corrections are smaller than a fifth of a monkey's width.

**Where:** [`src/net/predictor.ts`](src/net/predictor.ts), [`tests/online.test.ts`](tests/online.test.ts)

### 4. Reading a drawing

**Problem:** nobody draws a neat triangle in the middle of a fight, and people draw big, small, tilted and backwards.

**Solution:** no machine learning, only geometry. The line is reduced to 48 evenly spaced points, and then the game asks simple questions about it. Do the ends meet? How often does it turn, and which way? How much of its box does it fill?

| Shape | Spell | How it is told apart |
|---|---|---|
| Line | Fireball | The ends are almost as far apart as the line is long |
| Zigzag | Lightning | It bends one way, then the other |
| Triangle | Meteor | It closes, and fills about half of its tightest box |
| Circle | Shield | It closes, and fills more of the box than a triangle |
| Star | Your monkey's special | It has at least four sharp points that turn the same way |
| V | Heal | One bend, pointing down |
| Arrow up | Stone Wall | One bend, pointing up |

**Why not machine learning?** With seven shapes this needs no training data, runs instantly in the browser, and when it gets one wrong you can see exactly why.

**How well it works:** out of 400 wobbly, tilted computer-made versions of each shape, six shapes were read correctly every time and the star 391 times.

**Where:** [`src/engine/spells.ts`](src/engine/spells.ts)

### 5. Bots that double as a testing tool

**Problem:** five monkeys, seven spells and six powerups interact in too many ways to check by hand.

**Solution:** bots make the same moves as people and follow the same rules, except that they pick a spell instead of drawing it. Because the rules do not need a screen, a match that takes over a minute to watch runs in about a tenth of a second. `npm run balance` plays 800 of them on several processor cores and reports who wins and what does the damage.

**Where:** [`src/engine/bot.ts`](src/engine/bot.ts), [`scripts/balance.ts`](scripts/balance.ts)

### 6. Looking like a 1990s console on purpose

**Problem:** modern 3D graphics are smooth, and the original PlayStation was not.

**Solution:** small programs that run on the graphics card, called *shaders*, bring its flaws back. Corners snap to a coarse grid so things wobble, textures bend slightly, colors are limited, and the picture is drawn small and enlarged with hard pixels.

**Where:** [`src/ui/retro.ts`](src/ui/retro.ts)

### 7. Monkeys made of digital clay

**Problem:** the monkeys looked like stacked blocks, and I wanted them to look hand-made. The project has no 3D model files to edit.

**Solution:** each body is described as simple shapes, such as eggs and limbs, that melt together where they touch. The game then wraps one smooth skin around the result (*signed distance functions* and *surface nets*, if you want to look them up). Faces and fur are painted by code. Animations say where a hand should go, and the arm bends to reach it.

**Where:** [`src/ui/sculpt.ts`](src/ui/sculpt.ts), [`src/ui/monkey.ts`](src/ui/monkey.ts)

### 8. Music written as text

The four songs are lists of notes such as `A3 E4 A4 C5`, played by instruments built in code. Most sound effects are made in code too, mixed with 13 short recordings. The whole program is about 200 KB to download, plus fonts and recordings.

**Where:** [`src/ui/music.ts`](src/ui/music.ts), [`src/ui/sound.ts`](src/ui/sound.ts)

## Testing

`npm test` runs 68 tests. They read like the rules of the game, for example *"a dash right as a hit lands gets you out of it, but hammering the button does not"*. They cover:

- **The rules:** every spell, special, powerup and way to escape.
- **Whole matches:** bots play to the end, nobody ends up inside a tree, and a replay gives the same result.
- **Online play:** delay, dropped connections, people coming back, full rooms and nonsense messages, all with a pretend network.
- **Drawing:** 2,800 shaky shapes.

TypeScript also checks the whole project for mistakes such as misspelled names or missing values before each build. A push to `main` puts the game live.

## Limits and next steps

- **Lag still matters for exact timing.** The perfect dash has a 0.3 second window, and a slow connection uses up part of it.
- **Rooms send more than they need to.** Every update holds the full state, about 5,000 characters 20 times a second. Sending only what changed is the first thing I would fix before adding more players.
- **Balance needs more people.** Bots show what is broken, not what is fun, so the next round of tuning should come from more real matches.
- **Next idea:** one endless arena with about 20 players and a leaderboard.

## Run it yourself

You need [Node.js](https://nodejs.org) 24.

```
npm install
npm run dev       # play it on your computer, online rooms included
npm test          # run the tests
npm run balance   # 800 bot matches: length, damage and who wins
npm run build     # make the website and the room server in dist/
```

## Game guide

![The start screen, a scroll where you pick your monkey](docs/title.jpg)
![A perfectly timed dash out of a slap](docs/perfect-dash.jpg)

<details><summary><b>Controls</b></summary>

| | Computer | Phone |
|---|---|---|
| Move | WASD or arrows | Left thumb |
| Slap | Left click or Space | SLAP, or tap the right side |
| Swing around a tree | Hold F or E next to one | Hold SWING |
| Chain to the next tree | Let go, dash in the air, hold F or E again | Let go of SWING, DASH, hold SWING again |
| Dash (safe at the end of it) | Shift | DASH |
| Cast a spell | Hold right click (or Q) and draw a shape | Draw a shape on the right side |
| Order at a gnome hut | 1 to 6, or click | Tap |

You let go of a tree in the direction you are pushing. A ring marks the tree a dash would take you to. The second tree makes you faster and your flying kick harder, and then you have to land. Get hit while you hang there and you fall off stunned.

A stone wall rises where you draw it, up to about two monkeys away. A meteor drops a giant boulder on the nearest foe, and stuns them if its middle lands on them.

Now and then a coconut falls out of a tree. A ring marks the spot, and it hurts whoever is there. If one misses, you can pick it up.

Every key and mouse button can be changed under Options on the start screen.

</details>
<details><summary><b>The five monkeys and their specials</b></summary>

Gorilla: slow with short arms, but one slap leaves you reeling, so do not let him get close. Orangutan: a trapper who outlasts you. His vine tangles your feet, and he gets health back for hurting you while you are stuck. Chimp: all-round. Gibbon: longest arms, slaps that send you flying, light. Capuchin: quick, and mana comes back fastest.
All of their numbers are in `src/engine/builds.ts`.

Drawing a star casts a monkey's own special:

| Monkey | Special | What it does |
|---|---|---|
| Gorilla | Ground Pound | Hops and stomps the ground, stunning everyone close by for 2 seconds, or until they are hit |
| Orangutan | Vine Yank | Pulls in the nearest foe and tangles their feet, so they walk at half speed |
| Chimp | Vanish | Turns invisible for 4.5 seconds. Attacking gives him away, and that first slap hurts twice as much |
| Gibbon | Long Arms | Reaches 1.4 times as far for 7 seconds |
| Capuchin | Fire Frenzy | For 6 seconds fireballs need no rest and cost half, but he can cast nothing else |

Slaps in a row stun less and push further each time, so no combo lasts forever. Being beaten up? Press dash right as a hit lands and you dash out of it, though the hit still hurts. Any spell you finish drawing also breaks you free, and nothing can hit you for a moment after. Only a ground pound holds you until it wears off or somebody hits you.

</details>
<details><summary><b>Items and gnome huts</b></summary>

Walk over things to pick them up (five of each at most), then take them to one of the four huts at the edge. Powerups start the moment they are made.

| Powerup | Costs | What it does |
|---|---|---|
| Coconut Jetpack | 1 coconut, 1 twig, 1 rock | Launches you out of reach. Steer the target, drop, and hurt everyone near it. You land dizzy for a second. |
| Banana Smoothie | 3 bananas | Heals 60 health at once |
| Coconut Jelly | 2 coconuts | For 8 seconds hits do about half the damage, and cannot stun you or knock you back |
| Mushroom Burger | 2 rocks, 1 twig, 1 mushroom | For 8 seconds you are huge: slaps reach further and hit much harder, and hits hurt you less. No spells. |
| Black Pill | 4 mushrooms | For 8 seconds you mog: everyone near you shrinks, hides its face, moves at half speed and does half the damage |
| Mushroom Dust | 2 mushrooms, 1 rock | Ridiculous speed for 7 seconds |

Twigs, rocks and mushrooms lie around, coconuts fall out of the trees (and tend to fall on people), and ghosts drop a banana with every peel.
Prices are in `src/engine/shop.ts`. How long and how strong they are is at the top of `src/engine/brawl.ts`.

</details>
<details><summary><b>Playing with friends</b></summary>

Open **Friends**, make a room, and send the link or the four-letter code. The first monkey in the room starts the match, and bots can fill empty places.

</details>

## For developers

<details><summary><b>What every file does</b></summary>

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

</details>
<details><summary><b>Words used here</b></summary>

| Word | Meaning |
|---|---|
| TypeScript | JavaScript, the language of web pages, plus checks that catch many mistakes before the program runs |
| Three.js | A library that draws 3D graphics in a browser |
| Tick | One step of the game, 1/60 of a second |
| State | Everything that is true right now: positions, health, spells in the air |
| WebSocket | A connection that stays open, so both sides can talk at any moment |
| Durable Object | A tiny Cloudflare server with its own memory. Everyone with the same room code reaches the same one. |
| Client-side prediction | Showing what will probably happen before the server confirms it |
| Shader | A small program on the graphics card that decides where corners go and what color each pixel gets |
| Seeded random | Random numbers that come out the same every time for the same starting number, so a test can be repeated |

</details>
<details><summary><b>Changing a recorded sound</b></summary>

Replace its file in `src/voices` with another .wav file of the same name. Trim the silence off both ends first.

</details>

## Rights

Copyright © 2026 colinbyang. All rights reserved. The code is public so that you can read it, but it is not open source:
please ask before you copy, change or reuse any of it, including the art and the recordings.

The one exception is the lettering in `src/fonts/enchimp.otf`. It is based on Cinzel and stays under the SIL Open Font License, in `src/fonts/OFL.txt`.

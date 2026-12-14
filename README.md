# Dawn of Time

A turn-based strategy game of the Bronze Age (3000 – 1177 BCE) that runs in the browser.
No build step, no dependencies and no image or audio files: open `index.html`, or serve the
folder (`python3 -m http.server`) and visit it.

Lead one of seven early civilizations on a historical map of the Near East and eastern
Mediterranean. The map starts hidden; six more peoples rise in their historical centuries;
from 1250 BCE the Sea Peoples arrive, and in 1177 BCE the age ends. Every kingdom is going
to fall. Your score is your Legacy: what you built, and what is still standing.

Press `?` in game for the controls.

## Contents

- [Playing](#playing)
- [Peoples](#peoples)
- [The map](#the-map)
- [Combat](#combat)
- [Trade and metals](#trade-and-metals)
- [Diplomacy](#diplomacy)
- [The story](#the-story)
- [The ending, and after](#the-ending-and-after)
- [Help for the ruler](#help-for-the-ruler)
- [Graphics](#graphics)
- [Sound](#sound)
- [Code layout](#code-layout)

## Playing

- A full game is 125 turns. Turns are 25 years long at first and shorten to 3 years in the
  final century.
- Found cities, choose what they build and what your sages study, explore, and keep your
  cities alive. Legacy counts culture, technologies, wonders, population and cities.
- Three difficulties: **Scribe** (gentle), **Governor** (history as it was) and
  **Great King** (the gods are not on your side).
- Each new turn lists what your cities completed; click a line to jump to that city.
- The game saves to the browser's local storage at the end of every turn and when the page
  closes. Saves, preferences and the Hall of Kings stay in that browser only.

## Peoples

| Playable from 3000 BCE | Rise during the game |
| --- | --- |
| Sumer, Egypt, Elam, Minoan Crete, Troy, Canaan, Kerma | Akkad (2334), Assyria (2025), Babylon (1894), the Hittites (1650), Mycenae (1600), Mitanni (1550) |

Each people has a trait, a starting technology and a unit of its own. Raiders, and later the
Sea Peoples, belong to no kingdom and cannot be bargained with.

## The map

The world is 125 × 81 tiles covering 16–56°E and 18–44°N (0.32° per tile), from the Adriatic
to the Iranian plateau and from the Black Sea to Nubia. Coasts, rivers, mountain ranges and
resource sites are placed from real longitude/latitude data, so the Nile, Tigris and Euphrates
run where they should.

## Combat

- Units have 3 health, plus 1 for veterans and plus 1 for the Sea Peoples. A battle is fought in rounds; each round
  the attacker wins with probability *attack ÷ (attack + defence)*, and the loser of the
  round drops one health.
- Terrain, fortifying, city walls and veteran status raise defence. Attacking a target
  inside your own borders gives your unit a bonus on Scribe (×1.5) and Governor (×1.25).
- An attacker that loses is beaten back with 1 health instead of being destroyed, unless it
  was already at 1 health. Raiders never retreat.
- Pointing at an enemy beside your selected unit shows the odds. Below 40% the game asks
  you to give the order a second time.
- Each fight is replayed blow by blow on the map.

## Trade and metals

- **Caravan routes.** Once Trade is learned, each city sends one caravan (one more with a
  Marketplace, one more with a Harbor) to a foreign city at peace within 15 tiles by land,
  or 30 by sea between coastal cities with Sailing. The sender earns the route's full
  value in trade and the host half. Routes are drawn on the map; war cuts them, and
  raiders standing on the road plunder them.
- **Metals.** Bronze needs both copper and tin. Most peoples start with one ore beside
  their first city (Elam has both); Sumer, Akkad and Babylon have none. Copper, tin and
  horses pass along the whole web of kingdoms connected by caravans, so almost everyone
  depends on trade for bronze.

## Diplomacy

From the **Kings** screen you can make peace or war, send gifts, exchange knowledge, and:

- **Demand tribute.** A much weaker king pays; others are insulted and may attack.
- **Arrange a royal marriage** (80 gold): goodwill and 20 turns of sworn peace.
- **Ask a king to join a war** you are fighting. Friendly kings march for nothing, others
  for 60 gold, and some refuse.

Stronger kings may demand gold from you; paying buys 10 turns of sworn peace. Breaking a
sworn peace costs you standing with every court.

## The story

- **The timeline.** Historical events arrive in their centuries: the Great Drought, the
  Gutians, Thera, the Amarna letters, Kadesh, the earthquake storm, the Sea Peoples. Each
  has a painted scene and is kept in the Chronicle.
- **Dilemmas.** Twelve times in a full game the story stops and asks for a decision: a
  flood, a wandering scholar, the royal granaries in the drought, a law code, an eclipse, a
  Great King's letter, a plague, the approach of the Sea Peoples and others. Each choice
  shows its cost and effect before you pick, and some are gambles. The outcome goes into
  the Chronicle and the ending. They are defined in the `DILEMMAS` table in `js/events.js`.

## The ending, and after

The game ends in 1177 BCE, or earlier if your last city falls. The ending has four pages:
your fate, the saga of your reign, a graph of every kingdom's rise and fall, and the final
standings.

If any of your cities still stand, the last page offers **Rule on into the Iron Age**. The
reckoning of your legacy stays as recorded. After it the Sea Peoples stop coming, the trade
roads reopen about eight turns later, the years go on in steps of five, and nothing further
is scripted. The game then ends only if your last city falls. The Menu lets you read the
1177 reckoning again.

## Help for the ruler

- **Advisor tips.** Short hints appear one at a time as situations first come up (an idle
  city, Settlers, first contact, discontent, war). Turn them off on the title screen or in
  the Menu.
- **Let others decide** (Menu; all off by default).
  - Sages choose what to study.
  - Governors choose what cities build: one defender, then growth and prosperity, with
    walls and soldiers only in wartime or when the Sea Peoples are near. A single city can
    be handed to its governor from its own screen.
  - Workers and Scouts act on their own.
- **Hall of Kings.** Every finished game is recorded: people, fate, rank, difficulty and
  Legacy. The twelve best are listed from the title screen and from the ending.

## Graphics

Everything is drawn in code; there are no image files.

- **Ground.** The whole map is painted once to an offscreen canvas, blending neighbouring
  terrain colours along irregular boundaries, with beaches, shallows and hill-shaded relief.
  The main map, the minimap and the city screen all draw from this one painting.
- **Hills, mountains, forests.** Generated sprites in several variants, drawn over the
  ground with jitter and overlap so ranges read as ranges, not as rows of tiles.
- **Rivers.** Vector paths that meander and widen from source to mouth, shared by the main
  map and the city screen.
- **Fog and borders.** Smooth masks, one pixel per tile, scaled up; no hard tile edges.
- **Units and cities.** Drawn figures dressed by people (kilts, helmets, shields, beards),
  mud-brick cities and medallion resource icons.
- **The living map.** Light plays on open water, river glints run downstream, cloud shadows
  drift across the land, cities send up hearth smoke and flocks of birds cross now and
  then. Decoration only. Turn it off under Menu → "Still map"; it starts off when the
  system asks for reduced motion.
- **Story scenes and the title screen.** A painted scene for each kind of event, and a
  layered sunrise skyline on the title screen.
- **Interface.** A Bronze Age skin in `css/style.css` (hammered bronze, papyrus and clay
  textures, inlaid frames) built from inline SVG, plus two SVG filters in `index.html`.

## Sound

Music and sound effects are synthesised with Web Audio; there are no audio files. The score
is generated as it plays and changes mood with the age: dawn, bronze, empire, doom, and an
elegy at the end. Effects mark selection, battle, building, discoveries, wonders and
warnings. Sound starts on the first click or key press. Volume sliders and mute are in the
Menu, and the `♪` button in the top bar mutes.

## Code layout

Plain JavaScript loaded with `<script>` tags; everything hangs off one global, `window.DOT`.

| File | Purpose |
| --- | --- |
| `js/data.js` | Terrain, resources, technologies, units, buildings, wonders, civilizations, difficulty |
| `js/map.js` | The world map, rasterised from longitude/latitude outlines; resource placement |
| `js/game.js` | Rules: cities, units, movement, combat, trade routes, diplomacy, turns, save/load |
| `js/events.js` | The historical timeline, dilemmas, raiders, the Sea Peoples, the ending |
| `js/ai.js` | Rival civilizations, raiders, and the player's city governor |
| `js/render.js` | Canvas renderer: base map, sprites, rivers, routes, units, battles, living map, story scenes, title skyline |
| `js/ui.js` | Title screen, HUD, input, dialogs, city screen, advisor, Hall of Kings, the ending |
| `js/audio.js` | Generated music and sound effects |
| `css/style.css` | Layout and the Bronze Age interface skin |

`data.js`, `map.js`, `game.js`, `events.js` and `ai.js` touch no DOM, so a whole game can be
simulated in Node for balance testing:

```js
['data', 'map', 'game', 'events', 'ai'].forEach(f => require('./js/' + f + '.js'));
const D = globalThis.DOT;
D.rand = D.makeRng(42);
const G = D.newGame({ seed: 42, civKey: null });   // null: every kingdom is computer-run
while (!G.over) D.endTurn();
console.log(D.standings());
```

# Banner & Creed

A spectator medieval simulation in the browser, in the spirit of WorldBox. A random 256x256 map holds nations that
grow, trade, fight, split and merge on their own. You only watch: zoom, drag, and click a nation or a city.

Plain HTML + JavaScript + Canvas. **No build step, no npm, no libraries.**

## Run it
- Open `index.html` in a browser (double click works), or serve the folder with any static server.
- Deploy target is GitHub Pages through GitHub Actions (`.github/workflows/pages.yml`, no build step, files are only copied): a push to
  `main` or `dev` publishes both, `main` at `https://4330cfheliochrome.github.io/banner-n-creed/` and `dev` (preview) at `.../banner-n-creed/preview/`.

## Controls
| control | what it does |
|---|---|
| Seed box + **Generate** | build the world for that seed (a number, or any text). The same seed gives the same map |
| **Random** | build a world with a random seed |
| Drag / one finger | pan the map |
| Mouse wheel / two-finger pinch | zoom (up to 320 pixels per tile) |
| Hover over a ship or an army | a tooltip: ship type (trade ship, warship, settler ship, invasion ship ...), soldiers, where it comes from, where it goes, the year it was built; for armies the soldiers, home city and goal |
| Click or tap | select a nation (and the city under the cursor); details show in the side panel |
| **Pause** / **Resume** | stop or continue time |
| **Speed** | 0.25x to 8x. One tick is one month; at 1x five months pass in a second |
| **Save** / **Load** | download the world as a file, or open a saved one |
| Gear button (top right of the map) | settings: language (English, 한국어, Español, 日本語, Français, Deutsch, Português, 中文), wheel zoom step, zoom where single trees appear, nation colour strength, speed of a new world, event log length, and on/off for city names, nation labels, army numbers, effects and tooltips. Saved in the browser (localStorage); they never change what happens in the world |

The side panel shows the selected nation (territory, people, army, treasury, main industry, resources, cities, ships,
allies, wars, trade partners, colony ties), the list of nations with their flags, and the event log.

## What happens in the world
- **Map:** seeded noise makes seas, lakes, beaches, plains, forests, deserts, mountains, rivers and resources.
- **Nations and cities:** nations expand over free land. Cities grow along a road tree, build harbors, absorb land and
  merge. All people, armies and income are sums over the cities.
- **Economy:** cities produce and price goods, trade by caravan, river barge and merchant ship, and pay taxes.
  Prices follow a world price level.
- **Diplomacy:** wars, peace, alliances, trade deals, land deals, colonies (vassals that pay tribute), revolts and mergers.
  Nations can die and new ones appear (at most 24 live at once).
- **War:** when two nations fight, nearby cities send real armies (corps) to the border. A nation at war on several fronts
  shares its soldiers between them by need. Corps march 1 tile a month; when enemy corps meet they fight a battle, the
  winner presses on and takes border land, the loser loses land. Mountains, snow, desert and thick forest slow the march and
  kill soldiers, and an army far from its own land starves. After the war the soldiers walk home over friendly land and
  rejoin their city; an army cut off from home starves or surrenders. Frontier towns get
  damaged, forests burn and slowly grow back.
- **Castles:** big, rich inland cities build walls with towers and gates (never cities on a coast or with a harbor). Walls have
  hit points. Roads and trade caravans pass through the gates. Archers on towers and battlements defend, garrisons sally out,
  and attackers bring siege engines (rams, catapults, ballistae) to breach the walls and storm the city. Walls are repaired in
  peace and rebuilt when destroyed. The wall ring follows the terrain and the shape of the city (a closed loop, no mountains
  inside); north-south stretches use a side-view wall model and east-west stretches a front-view model. Siege engines are
  expensive, so a corps brings at most three. A castle city never grows outside its walls; when it is full the walls are rebuilt bigger.
  Crowded fleets at sea move like a fluid instead of bouncing off each other.
- Trade over land across a border only runs between nations with a trade deal; when war breaks out the caravans turn round and walk back to the nearest city.
- Cities have a street plan (grid blocks, ring roads, winding lanes and branching streets can exist side by side) and many kinds of buildings: town houses, taverns, bakeries, stables, granaries, barns, orchards, guildhalls, wells and chapels besides the older ones.
- No trees grow on roads, where houses stand or inside and on castle walls.
- At the front, armies build camps (tents, barracks, campfires) and barricades along the border.
- Wall corners have their own buttress model.
- In peacetime nations also move soldiers between their own cities: surplus cities reinforce cities that are short, and border cities get more. Armies that come home join the garrison of the city they reach. Fishing boats sail far out from their harbors.
- Castle towers and gates fly the nation's own flag, and archers are always on watch on the towers and battlements.
- **Lakes:** a lake of at least 30 tiles can host a fishing harbor: its town sends out fishing boats (no warships or traders). Smaller ponds stay empty.
- **Capitals:** every nation has exactly one capital. When an enemy army stands before it, it lies in ruins, or another city has far outgrown it, the capital moves.
- Soldiers who fall in battle collapse and lie on the ground; troops who return home walk to the city gate behind their banner.
- **Ships:** war ships, merchants and river barges. War ships carry soldiers from their home city, fight timed naval
  battles, and can land armies or carry settlers to found colonies. The number of war ships a nation keeps depends on its
  ports, land and people (about 30-40 for a 10000-tile nation, growing, more in war); the whole world holds at most 320 ships.

## Sound
Every sound is made live in the browser (Web Audio, no sound files). Land battles mix swords, shields, spears, arrows, war cries, drums, horns and hooves; sieges add rams, catapults, ballistae, falling masonry and alarm bells; fire crackles; ships fire cannon and sink. Towns have bells, smiths, taverns, mills and animals, harbours have gulls and ship bells, caravans creak, roads ring with picks and axes, and forests and fields have their own small sounds. Sound follows the camera (quiet when zoomed out, left and right by screen position) and starts after the first click or key press. The gear button has switches and volumes for all of it.

## Five levels of detail
| LOD | zoom (pixels per tile) | what you see |
|---|---|---|
| 1 far | under 1.6 | terrain, borders, city markers, flags |
| 2 mid | 1.6 to 6 | single tiles, rivers, city footprints, army dots |
| 3 near | 6 to 16 | houses, roads, trees, harbors, ship fleets, soldiers |
| 4 close-up | 16 to 56 | each tile split into 4x4 voxels, detailed buildings, people, pixel trees, naval battles |
| 5 | 56 and more | whole towns with streets, squares, churches, town halls, courts, markets and some 40 kinds of public buildings, farmland, forests with animals, harbours full of ships, castles with moats, and armies of hundreds of soldiers |

The extra detail is decoration drawn from simulation results. It never changes the outcome of the simulation.
LOD 1 and 2 use one cached picture of the whole map that is rebuilt once per simulated month, which keeps them fast.

## Project layout
```
banner-n-creed/
├── index.html          page structure and script tags
├── css/
│   └── style.css       all styles
├── js/                 game code (load order: see index.html)
│   ├── world/          the land: map, drawn maps, woods
│   │       map.js, sketch.js, forest.js
│   ├── nation/         nations, towns, trade, ships and villages
│   │       nations.js, events.js, cities.js, economy.js, ships.js,
│   │       rural.js, realm.js
│   ├── war/            armies, battles, ruses, castles
│   │       war.js, corps.js, wiles.js, castle.js, tactics.js
│   ├── app/            the page: input, settings, saves, windows
│   │       save.js, settings.js, boxselect.js, main.js, mapdraw.js
│   ├── lang/           interface and event log in 8 languages
│   │       i18n.js, i18n-log.js
│   ├── sound/          how sounds are made and played
│   │       soundlab.js, audio.js
│   ├── draw/           drawing tools and the map at every zoom
│   │       heal.js, sprites.js, render.js, pix3d.js, batch.js,
│   │       morph.js, flora.js, wagons.js, woodview.js, flow.js
│   ├── town/           how towns, houses and fields look close up
│   │       relics.js, homes.js, models.js, workplaces.js, townplan.js,
│   │       townworks.js, farm.js, townground.js, townmini.js, townview.js
│   └── life/           what moves: people, carts, armies, fires, bridges
│           traffic.js, townfolk.js, settlers.js, housefire.js, bridges.js,
│           townlife.js
├── images/             favicon.svg, favicon-32.png, apple-touch-icon.png, logo-512.png
├── CLAUDE.md
├── README.md
└── LICENSE
```

### Page and styles
| file | what it holds |
|---|---|
| `index.html` | page structure, controls, map canvas, hover tooltip, footer, script tags (their order matters) |
| `css/style.css` | all styles, including the phone layout |

### Simulation (`js/world/`, `js/nation/`, `js/war/`, no drawing, runs in Node too)
| file | what it holds |
|---|---|
| `js/world/map.js` | seeded noise, map generation, rivers, lakes, resources, helpers |
| `js/nation/nations.js` | nation creation, colours, flags, stats, land expansion |
| `js/nation/events.js` | diplomacy and war year, revolts, mergers, capitals, price level |
| `js/nation/cities.js` | city creation, growth, street plans, buildings, harbors, lake docks, merging |
| `js/nation/economy.js` | goods, prices, roads, caravans, river trade, trade cut off by war |
| `js/nation/ships.js` | ships, naval battles, colonies, invasions, sea transfers, the yearly city and ship step |
| `js/war/war.js` | war visuals, frontier damage, forest fires and regrowth |
| `js/war/corps.js` | field armies: fronts, battle lines, battles, border changes, beachheads, front camps, troop transfers |
| `js/war/castle.js` | castles: walls, towers, gates, wall damage and repair, wall growth, sieges |
| `js/app/save.js` | save and load the world as a gzip file |

### Drawing and page logic
| file | what it holds |
|---|---|
| `js/app/settings.js` | player settings (language, zoom step, tree zoom, nation colour, labels, effects, tooltips, ...) kept in localStorage |
| `js/lang/i18n.js` | interface texts in 8 languages (buttons, panels, tooltips, settings) |
| `js/lang/i18n-log.js` | the event log in the same languages: each English log line is matched by a pattern and shown in the chosen language |
| `js/draw/sprites.js` | hand-made pixel-art sprites (ships, every kind of building, soldiers, townsfolk, trees), written as rows of letters |
| `js/draw/render.js` | all drawing (levels of detail 1-4), terrain cache, the pixel-art layer (outlined pixel look), ship flow, labels |
| `js/draw/pix3d.js`, `js/draw/flora.js`, `js/town/townplan.js`, `js/town/townworks.js`, `js/town/townground.js`, `js/life/townlife.js`, `js/town/townview.js` | the town view (level 5): 3D-to-pixel painter, plants, town plans, harbours and castles, ground chunks, moving things, layers |
| `js/app/main.js` | setup, input (mouse and touch), tooltips, settings panel, event loop, side panels |

### Other
| file | what it holds |
|---|---|
| `images/` | favicon, Apple touch icon and logo |
| `CLAUDE.md` | notes for working on the code: data model, rules, tuning knobs, how to test |
| `LICENSE` | MIT license |

All scripts are classic `<script>` tags and everything is global, so two files must never declare the same top-level
name. See `CLAUDE.md` for the details.

## Test without a browser
The simulation files never touch the page, so they run in Node:
```js
const fs = require('fs');
const src = ['world/map.js','nation/nations.js','nation/events.js','nation/cities.js','nation/economy.js','nation/ships.js','war/war.js','war/corps.js','war/wiles.js','war/castle.js','war/tactics.js','nation/rural.js','nation/realm.js','world/forest.js']
  .map(f => fs.readFileSync('js/' + f, 'utf8')).join('\n');
eval(src + `
  const w = generateMap(256, 12345), s = createNations(w); updateFlagSpots(s);
  for (let i = 0; i < 1500; i++) { stepNations(w, s); stepEvents(w, s); stepCities(w, s); }
  console.log(s.nations.filter(n => n.tiles > 0).length, 'nations alive');
`);
```
Good checks: no two ships on one tile, no ship moves more than one tile per tick, alive nations at most 24,
about 10 ms per tick or less.

## Credits
Made by 4330cfHelioChrome. Source: https://github.com/4330cfHelioChrome/banner-n-creed

Licensed under the terms in `LICENSE`.

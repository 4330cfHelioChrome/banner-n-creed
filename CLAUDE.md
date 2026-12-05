# Banner & Creed

A spectator medieval simulation in the browser, in the spirit of WorldBox. A random 256x256 map holds nations that
grow, trade, fight, split and merge on their own. The player watches (zoom, drag, click a nation or city); there is
no direct control. Plain HTML + JavaScript + Canvas. **No build step, no npm, no libraries.**

## Run it
- Open `index.html` in a browser (double click works), or serve the folder with any static server.
- Deploy target is Vercel (static). `index.html` loads Vercel Analytics and Speed Insights from `/_vercel/...`;
  those files only exist once deployed, so locally they 404 harmlessly.
- The footer says "Made by 4330chHelioChrome" and links to `https://github.com/4330cfHelioChrome/banner-n-creed`.
  The name has `ch`, the URL has `cf`. This is exactly what the owner wrote; ask before "fixing" either one.

## Files and load order (styles live in `css/style.css`; all scripts live in `js/`; order matters: classic `<script>` tags, everything is global)
| file | what it holds |
|---|---|
| `js/map.js` | seeded noise, `generateMap` (terrain, height, forest density, rivers, resources, water/river components), `MinHeap`, `hash`, `clamp`-style helpers |
| `js/nations.js` | nation creation, flags, `createNations`, `updateStats` (sums over cities), `stepNations` (land expansion) |
| `js/events.js` | the diplomacy/war year: wars, alliances, trade deals, land deals, colonies (vassals), revolts, mergers, `freeNation`, `newNation`, `updateFlagSpots`, price level |
| `js/cities.js` | city creation (`addCity`), footprint shape, building kinds, capitals, `updateCities` (growth, harbor, merging, land absorption), `growCities` |
| `js/economy.js` | city goods/prices/income, `exchangeGoods`, roads (`landPath`, `buildRoutes`), caravans, river paths and river trade |
| `js/ships.js` | ships (war, merchant, river barge), movement rules, naval battles, colonies/invasions, `relocateShips`, `stepCities` (the yearly city+ship step) |
| `js/war.js` | war visuals and frontier damage: effects, forest scorch/fires/regrowth |
| `js/corps.js` | field armies (corps): cities send troops to the front, they march, fight battles, win or lose border land, and walk home |
| `js/castle.js` | castles: wall rings with towers and gates, wall hit points, repair, sieges (engines, archers, sorties, storming) |
| `js/save.js` | save and load: object-graph encoder (`encodeGraph`/`decodeGraph`), `serializeGame`, `deserializeGame`, `finishLoadedState` |
| `js/settings.js` | player settings: `SETTING_DEFS`, `SETTINGS` (loaded from localStorage key `banner-and-creed-settings`), `loadSettings`/`saveSettings`/`resetSettings`, `settingValue` (clamps stored values) |
| `js/i18n.js` | interface languages: `I18N` (en, ko, es, ja, fr, de, pt, zh; one object of texts each), `t(key, params)` (`{name}` placeholders, falls back to English), `term(word)` (resource/industry names), `applyStaticText()` (fills elements marked `data-i18n`, `data-i18n-title`, `data-i18n-ph`) |
| `js/i18n-log.js` | event log translation: `LOG_PATTERNS`, `LOG_WHY`, `LOG_TEXT`, `translateLog(text)` |
| `js/sprites.js` | hand-made pixel sprites (ships, every building kind `b_<kind>`, soldiers, townsfolk, trees): `SPRITES` (rows of letters, colours in `SPR_PAL`; `T`/`t` team colour, `W`/`w` wall, `R`/`r` roof filled per call), `spriteCanvas(name, col, wall, roof)` (cached tiny canvas), `drawSprite` (snaps to the art pixel grid inside the pixel-art layer), `flagPixels` |
| `js/render.js` | everything that draws (4 levels of detail), the pixel-art layer, ship/army/effect drawing, labels |
| `js/main.js` | state setup, UI, input (mouse + touch), event loop, info panels |
| `index.html` | page structure, controls, footer, script tags (no styles) |
| `css/style.css` | all styles, including the phone layout (`max-width: 800px`) |
| `images/` (`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `logo-512.png`) | logo: a 16x16 pixel-art banner. All of them (and the header logo SVG in `index.html`) are made from one pixel grid by a small Node script (run once; plain rects with `shape-rendering="crispEdges"`, PNGs at whole-number scales: 2x, 11x on a full square for iOS, 32x); keep any new image pixel art at whole-number scales |

Because everything is global, **a duplicate top-level `const`/`function` name in two files breaks the whole game**
with an error in the console (this already happened once with `clamp`). Grep before adding a name.

## One tick = one year
`main.js` `tick()` runs, in order: `stepNations` (expansion) → `stepEvents` (diplomacy, war, revolts, stats) →
`stepCities` (cities, economy, roads, ships) → `draw()`. Speed 0.25x–8x changes ticks per 100 ms (`restartTimer`).
`animLoop` redraws between ticks for effects and the close-up levels. `state.year` is incremented in `stepNations`.

## Data model (the parts you need most)
- `world` (static after generation): `size`, `seed`, `tiles[y][x]` (terrain ids `T.*`), `height`, `dens` (forest density),
  `river`/`riverList`/`riverComp`, `res` (resource per tile, `R.*`), `waterComp`/`waterSize` (seas vs lakes; `MIN_SEA` = 250).
- `state` (created in `createNations`): `owner` (Int8Array, nation id per tile, -1 = free), `nations[]`, `cities[]`,
  `ships[]`, `routes[]`, `caravans[]`, `wars`/`trades` (Set of `"a-b"` keys, a<b, use `pairKey`/`pairIds`),
  `alliances` (Map key → start year), `vassals` (Map colony id → `{lord, since, rate}`), `seaWars`, `warStart`,
  `landings`, `battles`, `wrecks`, `effects`, `armies`, `loss` (forest damage), `fires`, `holdUntil`, `byNation`
  (cities by nation, rebuilt every tick), `freeIds`, `usedNames`, `log` (capped at 300 lines).
- Nation: `id, name, color, flag, gold` (treasury), `capital {x,y}`, `capitalCity`. Derived each `updateStats`:
  `tiles, pop, army, income, cities, wealth` (**all people/army/income are sums over cities**; no city = no people).
- City: `x,y,name,footprint[]` (tiles in growth order), `parents[]` (the way each tile grew; tile numbers), `plan`, `styles[]` (district per footprint tile: G grid, O organic, R radial/ring, B branch), `streets[]` (flat `[a, b, kind, ...]` pieces between footprint indices, from `buildStreets`; always connected; kind 1 = paved), `size` (tiles built so far), `kinds[]`
  (building per tile), `pop, army, gold, stock[8], prod[8], income, industry, dock, rdock, berths, capital, ruins, damage`.
- Ship: `kind` (`war`/`trade`), `type`, `nation`, `x,y`, `home` (dock), `city`, `path/i` (route), `acc` (speed
  accumulator), `troops`, `mission` (settlers), `invasion`, `battle`, `river`. Render-only fields: `vx, vy, mates`.
- **Nation colours:** `NATION_COLORS` has 32 well separated colours; `pickNationColor` gives a colour no living nation has (used by `createNations` and `newNation`, also for revolts), so no two living nations look alike. Names come from `SYL_A` x `SYL_B` (48 x 30), city names from `CITY_A` x `CITY_B` (68 x 30); `uniqueName` / `cityName` avoid repeats.
- **Flags:** `makeFlag(rng, color)` builds `{c1, c2, c3, p}` (main colour = the nation's colour, stripe colours from `FLAG_ALT` that contrast with it, one of `FLAG_PATTERNS` (15) designs); `drawFlag` draws it (60x40 canvas, also used for banners on castles).
- **Nation ids are slots that get reused.** Dead nations free their id and name (`freeNation`), so any number of nations
  can come and go while at most `MAX_NATIONS` (24) live at once. Never keep a nation id across ticks without checking
  that the slot is still the same nation. `owner` is an Int8Array, so ids must stay below 128.

## Rules that are easy to break
- **Decoration must never change outcomes.** Fleets of escorts, soldiers, explosions, people, fishing boats, trees, wrecks
  and so on are drawn from simulation results only. The only gameplay effects in `war.js` are frontier town damage.
  Render code may keep its own state (`sh.vx`, `sh.mates`), but must not feed it back into the simulation.
- Ships are drawn at `SHIP_SCALE` (0.85) of their tile-based size (`shipSprite`). An invasion ship whose war ends on the way drops its `invasion` and sails home with its soldiers (`stepShips`).
- **Ships that lose their harbor** (`relocateShips`): a ship whose home port falls sails to another own port on the same sea. With none left, a war ship goes over to the nation that now holds the port (`captureShip`: soldiers taken prisoner, missions dropped, log "X loses N war ships to Y with their harbor"); if nobody holds it the ship is `adrift` and is scuttled one at a time (`SCUTTLE_RATE` 0.2 a year, drawn as a wreck); a merchant is `orphan`ed, finishes its trip and is laid up on arrival. Ships of a nation that dies also go over to whoever holds their port (`freeNation`, start of `stepShips`). Never delete a whole fleet at once: it looks like ships vanish.
- Ships: never faster than one tile per year (speeds 0.8 war / 0.6 merchant / 0.5 river, via `acc`), never on a tile
  another ship holds (`occ` map in `stepShips`), never teleport; home-port changes follow a real `seaPath`.
  A war ship loads soldiers from its home city (`TROOPS`), they drown if it sinks. Naval battles are timed
  engagements (24–40 years, 8–13 vs merchants): the result is fixed when they meet, the loser sinks at the end. Ships fight only when the straight line between them is all water (`waterBetween`), never across a thin strip of land.
- Land wars are fought by **corps** (`corps.js`, `state.corps`, `state.fights`). `stepCorps` (called from `stepEvents`) shares a
  nation's troops between all its fronts: front sectors (14x14 cells of border) get a want = 60% of its soldiers weighted by
  sqrt(border length) x threat (enemy vs own troops nearby); cities send corps to the biggest deficit (at most 5-12 corps per
  nation, each at least 5% of its soldiers), idle corps move from over-full to under-full sectors, friendly corps merge.
  Corps march 1.6 tiles/year over land. Enemy corps within 2.2 tiles fight a timed battle (3-6 years); the winner is fixed
  when they meet (strength^1.5, +15% on own land), the loser dies, the winner keeps the rest. Border tiles flip only in
  `fightFront`: where a corps stands (7 tiles), no battle runs within 9 tiles, weighed against garrisons (city armies).
  A corps' soldiers are taken from its home city and count for recruitment (`away` in `updateCities`), so the army is not
  created twice. National strength (`support`) counts soldiers in the field and is only used for the surrender check.
- **Battle lines** (`formLine`, `pressLine` in `corps.js`): the corps sent to one front sector spread out in a row along the border (`LINE_GAP` 3-7 tiles apart; each corps gets a frontage `c.front` and its soldiers are drawn stretched along the border over it,
  sorted along the border so they never cross), facing the enemy, instead of crowding on one point. `frontSectors` gives each sector a border direction (`nx, ny`) and a
  length (`span`); `s.lg` = log2 of own/enemy strength near the sector (-1..1) sets how far behind the border the row stands (stronger side forward, even over the border;
  weaker side back). Every sector gets a row (a winding border falls back to the first edge's direction). Any two free enemy corps within `CORPS_MEET` (7 tiles) fight a timed battle, nearest pairs first; they close up to `FIGHT_GAP` (2.6) and their soldiers wear down steadily over the 4-8 years of the battle, and when a battle ends the winner takes 2-10 border tiles within 6 tiles of it
  (`pressLine`), so the front is pushed back and forth. The row only stretches (and draws long close rows of soldiers) while enemy corps are within 18 tiles of the sector (`facing`); otherwise the corps bunch up at the post and merge. Peacetime transfer corps (`mode: 'transfer'`) never form a line.
  Corps only take sectors they can reach over friendly land (`reachable`: homeField distance >= 0, at most 3 foreign steps), so they never march through a third country and starve; after a war a corps picks the nearest reachable sector of another war or walks home, and a corps that cannot get closer for 3 years (`c.stuck`) goes home.
- **Rivers and corps:** a corps crosses a river only on a bridge (`state.bridgeTiles`: river tiles of cities and under roads, rebuilt in `stepCorps`). `headingTo` walks straight when `lineClear`, else along an A* route (`corpsRoute`) round the river; `walkHome` does the same for the way home with its own route `c.hroute` (it wades, `c.ford`, only if no route exists); a route that leads nowhere is dropped. `marchCorps` never steps into a bridgeless river tile.
- **Drawn direction:** `drawArmies` eases a render-only facing `vfx, vfy` toward the corps' facing `fx, fy`; the far bar (LOD 2) and the rows of soldiers (LOD 3+) both use it, so a turning corps turns on the zoomed-out map too.
- **Drawn lines shrink live:** `drawArmies` eases a render-only `vtr` toward `troops`; a battle line gets shorter (and its count smaller) as the share of `peak` falls.
- **City middle:** `addCity` never puts the middle on a river tile (`dryCentre`). `recenterCities` (every 6th year, cities older than 30 years or 30 years since the last move, not castle cities) moves `c.x, c.y` to the built tile nearest the centre of the houses when the middle is on a river, or when a coastal port's middle is more than 1.2 tiles off that centre (never onto a river/water/foreign tile, never within 8 tiles of another city; the nation's `capital` position follows).
- **Invasions and sea supply** (`stepShips`): in a war, idle war ships carrying >= 60 soldiers sail to the enemy coast and land them. Sea wars (no land border) launch at 0.7 a year per direction, a nation with a beachhead (`state.landings`, landed army) near enemy land 0.45 (those ships land near it: `findLandingSite(..., near)`, and `landArmy` adds the troops to the existing landing and refreshes it), other land wars 0.03. Up to 3 launches a year and 8 trips at once, never more than 60% of the nation's war ships (the rest stay a fleet); ships docked in a war reload every year. A landed army does not become corps at once: `landArmy` builds a **beachhead camp** (`makeBarracks` in `corps.js`, kept in `state.landings`, fields `nation, ref, enemy, x, y, troops`; `army` is an alias of `troops`). While its war lasts, `stepBarracks` (start of `stepCorps`) lets the camp act as a temporary city: it is put into `state.byNation` for the duration of `stepCorps` (and removed again at its end), so it sends corps to the sectors and corps walk home to it (`homeField` has a `noBarracks` flag for the real-city field). It is excluded from peacetime transfers. A camp has `supply` (`SUPPLY_MAX` 2.5 = full, drops `SUPPLY_DECAY` 0.012 a year, so about 200 years); every landing ship refills (to full) all own camps within `SUPPLY_RANGE` (14) tiles of where it lands, and a ship landing within that range joins the existing camp instead of making a new one (reinforcement ships already aim near a camp). At supply 0 the camp's soldiers starve (4% a year) and it sends no corps. It closes when the war with `enemy` is over, when it has no own land left (overrun), or when its land joins the nation's real territory (`barracksConnected`, checked every 3rd year): the soldiers then walk to the nearest real city as a `home` corps, or disband if there is no way. `mergeNations` remaps `L.nation`, `L.enemy`, `L.ref`.
- **Invasion strategies** (launch loop in `stepShips`): after a transport is launched, 30% a wave (up to 5 idle ships of the same port leave at once for the same landing water tile, so they arrive together; at most `min(cap, 10)` on trips), 25% an escorted landing (up to 3 idle war ships that are not themselves transport candidates (fewer than 60 soldiers) get `s.escortOf = transport`; they follow it at war-ship speed, hunt enemy ships only within 16 tiles of it and drop the escort when its `invasion` ends), else a lone transport.
- **Landing sites** (`findLandingSite`): a new landing (no beachhead to reinforce) first looks for a shore tile within 4 tiles of an enemy city (not the capital, not within 8 tiles of it), trying the 6 nearest cities (randomised), so an invasion aims to take a city as its base; only if no such shore is reachable it lands on a random enemy coast.
- **Colony sites** (`findColonySite`): up to 8 candidate free coast spots are collected; each is weighted by the free land around it (21x21 box) divided by (sea route length + 20), the nearest port sends the fleet, and one spot is drawn by weight, so near and big lands are chosen more often.
- **Sea transfers** (`stepSeaTransfers` in `ships.js`, every `TRANSFER_EVERY` year with offset 8, nations not at war): when a port with spare soldiers has no way over land (`homeField`) to a port that is short, an idle war ship in the source port sails with its soldiers (`s.transfer = {city}`, treated like `mission`/`invasion` in all idle/relocate/retire checks) and `arriveTransfer` adds them to the destination's `army`, then the ship goes home. At most 3 at a time per nation.
- **War length:** a war cannot end by chance (peace roll 0.8% a year, +2% when broke) before `WAR_MIN_YEARS` (75) years, nor while an invasion ship of either side is under way (`stepEvents`). A land war that loses its border early goes on as a sea war instead of ending. Wars still end by mergers, colony surrender or when a nation dies.
- **Ship hunters:** in `stepShips` a war ship keeps a target (`s.hunt`) only while fewer than 3 war ships (2 for a merchant) chase it, so a fleet spreads over the enemy ships instead of all going for one.
- **Mergers:** `mergeNations` hands the corps (and landings, siege attackers) of the fallen nation to the winner (`c.nation`, `c.ref`), and remaps other corps' `enemy`, since the slot of the fallen nation is reused. Corps are only removed with a nation that has no land at all.
- Corps and the land: `groundAt` gives march speed and yearly death rate by terrain (plain 1.0/0%, forest 0.7/0.4-1.6%, desert
  0.65/3%, mountain 0.4/2.5%, snow 0.3/6%, rivers x0.8). Supply/stranded hunger losses count only `PLAIN_HUNGER` (20%) on plains and beaches, so armies crossing open flat land hardly die. `homeField` (a BFS from a nation's cities over its own, free, allied
  and colony land, plus at most 8 steps of foreign land) gives the way home: corps deep in foreign land (> 3 steps) lose 4% a
  year to hunger, corps with no way home are `stranded` (12% a year, then they starve or surrender to the nation whose land
  they stand on after 4-6 years). When a war is over a corps walks home along that field (never across third countries)
  and rejoins the nearest city. `state.fades` is render-only: it lets troops walk into the city gate and fade instead of popping.
- **Castles** (`castle.js`, `city.castle`): a big (pop >= 70000, size >= 24), rich (city gold >= 2x cost, nation gold >= cost) inland city
  builds a closed wall loop that follows the city's shape and the terrain (`castleShape`: city footprint dilated and closed, every house re-added after the opening step so none is left outside, holes filled; walls may stand on mountains; `planCastle` gives each piece an orientation `h`/`v`/`c` and `arms`; `drawWallPiece` draws h = front model, v = side model
  `drawWallV`, c = both). Fails (30-year cooldown `noCastle`) if the shape is too small/large or near water. **Never near water**: no water within R+2 tiles, no
  `dock`/`rdock`, and a castle city never builds a harbor (`updateCities`). Pieces are `wall` (100 hp), `tower` (180, corners and
  every 6th), `gate` (70, where roads already cross, else 2-4 on opposite sides); they rise 4 per year. Hit points are damaged by
  siege engines, repaired 1.5% of max hp a year in peace, paid per hit point (`REPAIR_COST`), destroyed pieces (hp 0, rubble, a breach) wait 15 years (`REBUILD_WAIT`), come back at 10% hp (`REBUILD_COST` per hp) and then mend like the rest: a razed wall takes about 75 years, a cracked one about 15.
  `state.wallBlock` (intact non-gate pieces) is an obstacle for `landPath`, so roads and caravans go through gates; routes that
  would cross a wall are deleted when the castle is planned. Besieged cities shut their gates: their caravans stop.
  `state.castleZone` (ground inside the walls) is not touched by border fighting (`castleShields`) and cannot be entered by
  enemy corps (`corpsBlocked`) while walls are above 25%. The garrison counts `cityDefense` = 1 + 2.2 x wall health.
  The assault starts at a breach, after 10 years, or when the walls are below 60%; the chance to take the city each year is 0.6 x (broken share of the walls)^1.2 x attacker/garrison strength (0.25-2) + 0.1 at a breach, so the more the walls fall, the likelier the city falls.
  Sieges: a nation only targets an enemy castle (a siege sector in `frontSectors`) when 60% of its soldiers reach 70% of the
  garrison's strength and it can pay for engines; corps sent there get engines (`giveEngines`: ram, catapult, ballista; costs `ENGINE_COST`, at most 3 per corps, at most 2 of each kind drawn).
  `stepSiege`: rams hit walls and gates, catapults walls and towers, ballistae kill defenders; defenders' archers kill attackers
  (more with towers alive), may destroy engines, sally out (`sortieFrom`, a corps with `sortie: true`, not counted in front
  allocation); after a breach (or 10 years of siege) the assault is fought round by round and the city can be stormed:
  the ground inside the walls changes owner, the garrison is replaced, the city loses people and gold.
  A castle city never builds outside its walls: `castleHolds(c, k)` stops growth at the walls (`cs.full`; the wall ring tiles themselves are not building land, so no house stands on a wall), and in peace the walls are
  replanned bigger (`planCastle(..., extra)`, `planSize`, 15+ years apart, half price, `noGrow` cooldown if there is no room). Castle cities do not merge.
- Mines: `pickKind` only places a `mine` building within 3 tiles of a mountain/snow tile (`nearMountain`); desert gold ore in `makeResources` likewise.
- Inland trade: a road between two nations is only active while they have a trade deal and no war (`stepCaravans`), and not while its path crosses land of a nation at
  war with either end or while a castle at an end is besieged. When a road goes inactive its caravan turns round (`car.returning`) and walks to the nearest end city
  without trading.
- Front camps (`stepCamps`, `state.camps`, decoration only): a corps that has reached its sector in a war gets a camp (tents, barracks hut if >= 300 men, fire, flag) and
  one barricade a year on border tiles near it (max 90 barricades, 160 entries); they go 5 years after the corps leaves or the war ends. Drawn by `drawCamps` (LOD 3+).
- Wall corners and junctions (`orient: 'c'`) have their own model `drawWallCorner` (post + only the arms that exist).
- Troop transfers (`stepTransfers`, every 24th year (`TRANSFER_EVERY`), nations not at war): cities with spare soldiers send a corps with `mode: 'transfer'` (`dest`, `tfld`, a
  `homeField` that leads only to the destination) to cities that are short, border cities (foreign soil within 9 tiles) wanting more. It walks over its own land
  only and its soldiers join the destination's `army`. Transfer corps are not front troops, do not fight and are not merged. Troops that walk home or arrive
  join the army of the city they reach; extra soldiers above a city's recruitment goal fade only slowly (factor 0.07 instead of 0.3 in `updateCities`).
- Old rule kept: far-from-city fronts are weak and slow because corps march 1.6 tiles/year,
  so far-from-city fronts are weak and slow. National strength (`support`) is only used for the surrender check.
- A city's owner takes the land around the city (`updateCities`) **except during a war**.
- **Lakes:** water bodies under `MIN_SEA` (250) have no ships, but a lake of at least `MIN_LAKE` (30) tiles lets a city next to it have a fishing
  harbor (`city.lakeDock`, `lakeBerths`; found by `findLakeDock`, never together with a sea `dock`, not for castle cities). It only draws fishing boats
  (`drawLakePort`), no ship is simulated; a lake town without a stronger trade gets the Fish industry (`industryOf(count, port, lake)`).
- **Capitals:** exactly one per nation. `assignCapitals` (called in `stepEvents` and at the end of `stepCities`) clears the `capital` flag of cities that
  another nation owns now (annexed or conquered), and may move a capital (`capitalMove`: enemy army near or besieged, ruined, or smaller than 45% of the
  biggest city; at least 30 years apart, 12 when threatened; `n.capMoved`).
- Fades (`state.fades`): `addFade(state, c, tx, ty, dur, fell)`; `fell = true` (battle loser, wiped out on the march with < 8 soldiers, stranded army, nation gone) always plays the dying animation where the troops are drawn, even if they were marching; a non-moving fade is soldiers who fell (collapse, blood, lie, fade); a moving fade is troops going home or merging (the leader
  carries a banner, they walk to the gate and fade).
- A city has at most two bridges (also after merging). A city can start inland and build a harbor when it grows to the coast.
- Land handed over (colony surrender, land deals, landings) is one compact chunk from one border tile, never scattered.
- Costs scale with the price level (`priceLevel`, `spend`): both the world's average treasury and the nations involved
  matter. Earnings (trade, plunder) are deliberately **not** scaled, otherwise prices run away. Big treasuries lose 0.4%/year
  (`updateStats`) so prices settle around 2–4.
- Religion was removed on purpose. Betting was removed on purpose. Do not bring them back unasked.

## Save and load (save.js, main.js)
Save downloads `banner-and-creed-year-N.json.gz` (gzip via `CompressionStream`, plain `.json` where it is missing); Load reads either. Only the seed text and `state` are stored: `world` is generated again from the seed. `state` is written by a graph encoder that keeps shared references and cycles and handles Map, Set and typed arrays; canvases and functions are dropped. Render-only lists (`effects`, `wrecks`, `fades`) are emptied, the flag canvases are redrawn (`finishLoadedState`), the beachhead camps get their `army` alias again, and `corpsId` is raised above every loaded corps id. **When you add state, keep it plain data** (no closures, no DOM objects); anything that cannot be stored must be rebuilt in `finishLoadedState`. Test: `serializeGame` then `deserializeGame` in Node and run more years (see the test pattern above, add `save.js` to the file list).

## UI (main.js, css/style.css)
The gear button at the top right of the map (`#settingsBtn`, inside `#stage`) opens `#settings` (built by `buildSettingsForm` from `SETTING_DEFS`; every change is saved at once and applied by `applySettings`; Esc or a click outside closes it, keyboard shortcuts are off while it is open). Settings are render/UI only and must never change the simulation: wheel zoom step, `treeZoom` (replaces the fixed `TREE_ZOOM`, which is only the default), nation tint strength (`tint`, also part of the terrain cache key `tc.tintSet`), speed of a new world, event log lines, and switches for city names, nation labels, army numbers, effects and tooltips. To add one: a line in `SETTING_DEFS`, a label `s_<key>` in every language of `I18N`, then read `SETTINGS.key` where it applies.
**Languages:** the first setting is `lang` (default `en`). Every text the player sees in the page goes through `t()` (or a `data-i18n` attribute in `index.html`): when you add UI text, add the key to **all** languages in `i18n.js` (a missing key shows English). The event log is stored in English (`state.log`, saves) and translated only when shown: `logHtml` calls `translateLog` (`js/i18n-log.js`), which matches the line against `LOG_PATTERNS` (named groups) and fills `LOG_TEXT[lang][id]`; bracketed reasons come from `LOG_WHY`, resource names from `term()`. **When you add or change a `logEvent` text, add or change its pattern and its template in every language**, or the line shows in English. Not translated: nation/city names and texts drawn on the canvas.
Clicking a nation in the list selects it and centres the camera on its capital. Keys: Space pause, + / - speed, N new random world, Esc clear selection (ignored while typing in the seed box). The address bar holds `#seed=...` (set in `newWorld`, read at start) so a world can be shared. The event log is built by `logHtml` (dimmed year, red for war-like lines, green for treaties/growth).

## Rendering (render.js)
Four levels of detail by zoom (`lodOf(s)`, s = pixels per tile): 1 far (<1.6, 4x4 blocks), 2 mid (<6), 3 near (<16: houses,
trees, roads, ship fleets, soldiers), 4 close-up (≥16: detailed buildings, people, pixel trees). Max zoom 200. Draw order in `draw()`: terrain → rivers → roads → fires → cities → caravans → ships → wrecks →
armies → landings → effects → city names → nation flags. Time-based animation uses `performance.now()`.
LOD 1-2 do not draw tiles: `drawTerrainCache` paints terrain, tint and borders of the whole map into an offscreen picture
(2x2 px per tile) once per `state.year` and scales it. `draw()` is cheap there, but the cache must be rebuilt when the owner map changes.
Hovering a ship or an army shows a tooltip (`#tip`, `hoverAt` / `shipTip` / `corpsTip` in `main.js`): ship type (trade ship, river barge, warship, settler ship, invasion ship, troop transport), nation, soldiers, from, to and the year it was built (`sh.born`); armies show soldiers, home city and goal. Every drawn frame (`requestDraw` and `animLoop`) `refreshTip` checks the last mouse position again, so the tooltip follows changing numbers and closes when its ship sinks or retires or its army is gone. The army count in the tooltip is `vtr`, the same eased number as the label on the map.
In `main.js` use `requestDraw()` (one draw per screen frame) for pan/zoom/tick; the side panels refresh about 3 times a second.
Trees and grass are drawn before the nation tint layer (`tintLayer()`), so they take the see-through nation colour like the ground. Trees are drawn only from `TREE_ZOOM` (10 px per tile, inside LOD 3); below that a forest is just its ground colour. Trees are not placed tile by tile: `drawForest` scatters them over a jittered grid in world space (every 5 art pixels in the close-up, 7 at LOD 3), and the chance of a tree at a spot is the bilinear blend of `treeCover` (tree cover of a tile: density, minus burnt share) of the four nearest tile centres, so woods thin out softly at their edges and spill a few trees onto neighbouring grass; a tree only stands on unbuilt forest or grass, and rows are drawn top to bottom. `drawDetail` only draws charred stumps and grass. Close-up trees are 8x9 sprites from `sprites.js` (`tree`, `pine`, `treeD`, `pineD`, outline baked in), stamped with one `drawImage`: do not go back to one `fillRect` per pixel, it made forests lag. LOD 3 trees are squares with a dark outline.
**Pixel-art layer** (`beginArt`/`endArt`, LOD 3-4): every object (fires, city buildings, people, ports, castles, camps, caravans, ships, wrecks, armies, fades, landings, effects) is drawn into an offscreen canvas at `ART` (16) art pixels per tile (one per screen pixel below 16 px per tile). `endArt` cuts soft edges of solid shapes at half alpha, turns see-through things (smoke, fading soldiers, sinking ships) into an ordered (Bayer) dither, adds a dark outline (a darker shade of the neighbour pixel) round every solid shape, and scales the picture up without smoothing; art pixels are tied to world positions. Ground, rivers, roads, bridges and the city ground pass (`drawCities(..., 'ground')`: built-up ground and streets) stay on the main canvas, the rest of the city is `drawCities(..., 'objects')`. While the layer is drawn `ctx` (a `let` in `main.js`) points at it, `artOn` is true and `PX` = one art pixel in screen pixels (1 elsewhere): use `Math.max(PX, ...)` for thin parts, not `Math.max(1, ...)`, or they break up. Text never goes into the layer: object code pushes it to `textJobs` and `flushText` writes it afterwards (army counts). The layer's context is patched by `pixelizeContext`: `fillRect` snaps to whole art pixels, and `fill`/`stroke`/`strokeRect` of paths (triangles, discs, arcs, lines) are rasterized pixel by pixel in JS (scanline fill, square-brush Bresenham lines), so shapes come out as crisp pixel art; it tracks the transform itself (save/restore/translate/rotate/scale/setTransform) and still passes path calls on, so `clip()` works. Rotated `fillRect`s (sinking ships, fallen soldiers) are drawn as they are.
**Never let a draw error leave `ctx` on the layer:** every object pass in `draw()` is wrapped in `safeDraw` (catches, `ctx.unwind()` restores the layer's open save() states, reports each error once) and the whole block in `try/finally` that always calls `endArt()`. Before this guard one thrown error left `ctx` pointing at the offscreen layer for good, so the map froze (even after Generate) until the page was reloaded. `draw()` also starts by resetting the main canvas transform and alpha. Keep new object passes inside `safeDraw`.
**Canvases drawn into the layer must be CPU canvases** (`getContext('2d', { willReadFrequently: true })`, like `spriteCanvas` and `flagPixels`): the layer itself is read back every frame, and drawing a normal (GPU) canvas into it forces a GPU read-back per `drawImage`, which made the close-up 3-5x slower.
Explosions (`drawBoom(x, y, t, r0, s, seed)`): white flash, a lumpy fireball of blobs that cools from white to dark red, a shock ring, debris thrown on arcs that fall back, and smoke puffs (body + lighter top) that rise, drift, grow and thin out; `seed` varies the shape (effects pass `e.seed`). `EFFECT_LIFE.boom` is 1600 ms.
Ships do not pop in or out (`trackShips`, render-only, kept in a `WeakMap` and the module list `shipGhosts`, never in `state`): a new ship fades in at its dock in `SHIP_FADE` (1.5 s) and a ship that leaves the list without a wreck (retired, laid up, decommissioned, gone with its nation) fades out where it was (`globalAlpha`, a dither in the pixel-art layer). Sunk and scuttled ships stay with `drawWrecks`.
**Ships have 8 directions:** every ship type has a side view (faces west), `_f` (bow toward the viewer, south), `_b` (stern, north), `_df` (south-west) and `_db` (north-west) in `SPRITES`; `shipView(type, dir)` picks the sprite and mirrors it for east, south-east and north-east (`SHIP_VIEWS`). `dir` uses `dir8(dx, dy)` (0 = east, clockwise). `updateShipVisual` keeps a render-only smoothed heading (`sh.hx, sh.hy`) and a facing `sh.vdir` with a little hysteresis; in a naval battle a ship turns its broadside to the enemy; escorts use the leader's `vdir`. Settlers and soldiers on deck (`drawShipBody`, `crew`) follow the view: a row along the deck from the side, a shorter row on a diagonal, two abreast when seen from the bow or stern. Fishing boats face along their route, moored ships east or west. LOD 3 uses the same sprites, shrunk by picking pixels (`spriteScaled(sp, f)` in sprites.js, cached per size, f = scale / 16), so both zoom levels show the same ships; `shipShape` (mirrored and narrowed by direction) is only a fallback outside the pixel-art layer.
Pixels drawn with alpha `SOFT` (0.86) stay solid but get no dark outline (water foam): `pixWake` draws the wake of moving ships with it (short foam/ripple strokes from bow and stern). Destroyed houses (`drawRuin`) are the sprites `b_ruin0`/`b_ruin1` (broken walls in the house's wall colour, charred beams, rubble on burnt brown ground: clearly visible, but not a black patch; LOD 3 draws the same parts with shapes); the windmill is a stone base with a timber cap and weathered tan sails, not white.
In the close-up (`fine && artOn`) every building kind has a hand-made 16x16 sprite `b_<kind>` (houses `b_house0-3`, the city middle `b_keep` / `b_hall`; taller ones reach into the tile above), drawn by `drawBuilding`, with moving parts in `buildingLife` (windmill sails, chimney smoke, forge fire). Ships (`shipSprite`, deck row on the hull top; fishing boats use `boat`), soldiers (5x8) and townsfolk are sprites too. Pixel soldiers stand `pixGap(dx, dy)` tiles apart along each direction so the figures never overlap (fewer soldiers are drawn to keep a line inside its frontage). City streets are drawn on the ground as pixel lines (`pixSeg`, square brush on the art grid, darker kerb first). Roads between cities follow a soft curve (`routeCurve(r)`: tile centres averaged with their neighbours 3 times plus a small wobble, ends and tiles at/next to bridges pinned; render-only, cached in a WeakMap; `routePoint(pts, u)` is a Catmull-Rom point at path position u): LOD 2-3 stroke it, the close-up draws a worn dirt track of pixels (faint verge, edge, road, lighter middle). Caravans walk the same curve. Castle pieces are sprites too (`w_h` front wall, `w_v` side wall, `w_post` corner post, `w_tower`, `w_gate`/`w_gate_shut`, `w_rubble`, `w_scaffold`; merlons `w_merlon`/`w_mv`/`w_pm`/`w_tm` are separate so they can be shot away; `pixWallH`/`pixWallV` draw a slice of a wall with `drawSpritePart`, `wallHurt` adds cracks and holes), and so are camp tents (`tent`, team colour), the barracks `hut` and beachhead tents. Caravans, siege engines, archers and effects are drawn with shapes and become pixel art through the rasterizer.
**Flags are pixel art:** `makeFlagCanvas` (nations.js) draws the flag at 60x40 and samples it to 15x10, so `n.canvas` / `n.url` are 15x10 everywhere (side panel `img.flag` uses `image-rendering: pixelated`; map labels draw it at 2-3x with a dark frame). Flags inside the layer (castle banners, camps) use `flagPixels(cv, w, h)` so one flag pixel is one art pixel.
LOD 3-4 take the ground from `fineGround` (`FINE_K` = 8 px per tile, `ensureFineGround`, drawn by `drawGroundCache`, only the part on screen) and nation tint and borders from the yearly cache (`ensureTerrainCache`, `drawBorderPieces`); the tile loop only draws details. **Fine ground** (`buildFineStatic`, once per map, ~0.3 s, started in the background by `draw()` while still at LOD 1-2): each pixel picks its tile through a smooth noise warp (borders between kinds of ground fray and wander; the warp is clamped so the tile is always this one or a neighbour: `code` = offset 0..8), tiles of the same kind (deep/shallow sea count as one) share pixels by a Bayer dither (forest density, mountain height blend), `shade` adds light from the north-west by height (hills and ridges) plus faint mottling and pebbles in 4% steps, and `flag` marks river bank/edge/water/deep middle and a pale shore line on water next to land. The smooth fields are sampled every 2 px (`noiseGrid`/`gridNoise` lattice tables) and blended. The yearly colours come from `terrainCache.cols` (plain ground colour per tile); `ensureFineGround` repaints only the 3x3 tiles around tiles whose colour changed (burnt woods) and uploads that rectangle. There are no voxels, block texture or cliff stripes any more.
**Rivers** follow `riverCourses()` (render-only, cached per world): chains of river tiles from each source along `world.riverDown` to the sea, a lake or the river they join, smoothed (2 passes of 1-2-1, ends kept) with a small meander, width from `world.riverFlow` (0.3 tiles at the source up to 0.78). `map.js` `makeRivers` returns `{ river, down, acc }` for this (it uses no extra random numbers, so maps stay the same). LOD 1 draws a pixel per river tile, LOD 2 strokes the courses, LOD 3-4 have them baked into the fine ground (muddy bank, light edge, water, darker middle on big rivers; not over sea or lake pixels) and the close-up adds glints drifting downstream. Trees and grass tufts stay off river pixels (`onRiver(x, y)`). River boats and bridges still use river tiles.
Streets are drawn from `city.streets` (grid, ring and winding streets, not the growth tree); people walk along them. `pickKind` chooses buildings from the district style and the distance to the middle (townhouse, tavern, bakery, stable, granary, barn, orchard, guildhall, well, chapel, ...); `buildStreets` must run before `pickKind` (done in `addCity` and `mergeCityPair`).
No trees (or grass) are drawn on tiles under houses, on roads or inside castle walls: `builtTiles()` (a set rebuilt once per year) is checked before `drawDetail`.
Do not use `>>` on `hash()` results for modulo or divisors (negative values): use `>>>`. A negative `lag` once made the escort
sprites NaN, and a NaN `ctx.translate` is silently ignored, so sinking ships were drawn in the top-left corner.
Fishing boats (`drawFishingBoats`, `fishRoutes`) sail along a breadth-first water route up to 9 tiles (lakes 8) from their dock and back; render-only.
`fluidShips` (render-only, LOD 3+) replaces pairwise bouncing: every ship/escort sprite is an SPH particle (Navier-Stokes: pressure gradient from
density + viscosity, `FLUID` constants), so crowded fleets flow round each other. `keepFleetsOnWater` (render-only, LOD 3+) pulls ships back toward the leader / their tile until `hullOnWater` is true (middle and both ends of the hull on water), so sprites never overlap the shore.
**North-south walls are seen from above** (as a wall running away from the viewer looks in 3D): `w_v` / `drawWallV` is the lit wall walk between two parapets, with merlons (`w_mv`) on both parapets like ladder rungs. **Gates in north-south walls are not drawn** (`drawGateV` draws a plain stretch of wall: the opening faces east or west and cannot be seen), but they still work as gates for roads, caravans and sieges. Castle towers and east-west gates fly the owner's real flag (`drawBanner` with `nation.canvas`, on a flagpole, not waving); archers always stand on towers and every third wall piece (pacing in peace, shooting when besieged; LOD 3+).
There are no zoom buttons or LOD indicator: zoom is wheel/pinch only.
One flag per separate piece of a nation's land (`updateFlagSpots`), however small.

## Tuning knobs (search for these)
- `events.js`: `MAX_NATIONS`, `BASE_GOLD`, revolt formula (`sizeF`, `0.0003`), war cost (`warCost`), land-deal chance `0.0012`.
- `economy.js`: `TAX` (0.35), demand/price formulas, caravan speed.
- `ships.js`: `BUILD_COST`, `MAX_SHIPS` (320, whole world), `warShipLimit` (war ships per nation: 1 + ports/2 + tiles/350 + people/1.5M, at most 60, so a 10000-tile nation keeps about 30-40; +50% in war; builds faster the further under its limit; a fleet far over its limit is decommissioned), `TROOPS`, speeds, battle length, `portCap` (war ships a harbor holds: 2 + size/5, at most dock + berths; relocation and building respect it), upkeep retirement (a fleet more than 25% over `warShipLimit` retires its oldest idle ships, 25% of the excess a year), idle war ships in port reload soldiers every 2 years, `SHIP_LIFE` (70 years; every naval battle a war ship survived takes `BATTLE_AGING` 15 years off, at least `SHIP_LIFE_MIN` 20): an old war ship sails home (`retiring`) and is retired in port (`retireShip`, its soldiers return to the city).
- `cities.js`: city spacing (12/20 tiles), growth `K = room * 2500`, `room = 4 + suit * 0.8`.
- `castle.js`: `CASTLE_COST`, `CASTLE_MIN_POP`, `CASTLE_MIN_SIZE`, `SEG_HP`, `CASTLE_BUILD_STEP`, siege damage in `stepSiege`.
- `corps.js`: `MARCH_SPEED`, `GROUND_DEATH`, `FOREIGN_STEPS`, `CORPS_MIN`, `SECTOR`, `CORPS_REACH`, commit share `0.6`, flip chance `0.1`, battle length and `^1.5` strength.
- `war.js`: woods only burn near a running battle (`nearBattle`, `BURN_NEAR` 8 tiles): front trampling in `stepWarEffects` and `warFlash` (tiles won in a battle pass `battle = true`; quiet border shifts from `fightFront` scorch nothing); fire spread `0.06`, regrowth `REGROW` = 1.1 per year (about 230 years for a fully burnt forest); `burntShare` (render) drives both the scorched ground colour and the number of trees, so they recover together.

## Speed notes
- `homeField` is the hottest loop of a year (a BFS per nation at war, several times a year): it uses typed arrays, a `friend` flag array, the unrolled `DX8`/`DY8` offsets (same order as `DIRS8`) and `landMask(world)` (land tiles, made once per world). `stepNations` uses `world.growP` (claim chance per tile, made once per world). Both give exactly the same results as the plain versions (checked with a seeded `Math.random`); keep it that way when you change them.
- `logEvent` does not write to the browser console (the log is only shown in the event log box); only real errors (`tick error`, `draw error`) go to the console.

## How to test without a browser
Simulation files do not touch the DOM (`makeCanvas` returns null without `document`), so they run in Node:
```js
const fs = require('fs');
const src = ['map.js','nations.js','events.js','cities.js','economy.js','ships.js','war.js','corps.js','castle.js']
  .map(f => fs.readFileSync('js/' + f, 'utf8')).join('\n');
eval(src + `
  const w = generateMap(256, 12345), s = createNations(w); updateFlagSpots(s);
  for (let i = 0; i < 1500; i++) { stepNations(w, s); stepEvents(w, s); stepCities(w, s); }
  console.log(s.nations.filter(n => n.tiles > 0).length, 'nations alive');
`);
```
Useful sanity checks: no two ships on one tile, no ship moves more than one tile per tick, every nation with cities has a
capital it owns, no city has more than two bridges, alive nations ≤ 24, `ms/tick` stays around 10 on a laptop.
`state.log` keeps only the last 300 lines, so to count events wrap `logEvent` instead of counting log lines.

For visuals, drive the page with Playwright (Chromium) and call the globals from `page.evaluate`
(`world`, `state`, `cam`, `draw()`, `stepShips(world, state)` ...). Pause with the Pause button, run ticks by hand, set
`cam.x/y/scale`, then screenshot. Check the console for `pageerror`.

## Working with the owner
- Chat in Korean, short and plain (no honorifics, no flowery language). Code, identifiers, comments and the event log in English; the interface texts are translated in `js/i18n.js` (English is the default and the source).
- The owner is still learning web development: when you set something up or ask a choice, explain what each library,
  file or step is for, and ask about each step instead of assuming.
- The owner copies files to GitHub by hand today and is moving to Claude Code. Prefer small, reviewable changes and
  keep the "no build step" property.
- Verify changes by running the simulation or the page, not just by reading the code.
- Git: when the owner says "commit and push" (or similar), commit and push directly to `main`, not to a new branch and
  not through a pull request. Never force-push unless the owner says so explicitly.
- Commits: the owner is the author (`4330cfHelioChrome <kimsean517@gmail.com>`, same as the owner's own commits) and Claude is
  added with a `Co-Authored-By` trailer, so both names show on GitHub. Set it with `git config user.name/user.email` in the
  repo if a new environment starts with a different identity.

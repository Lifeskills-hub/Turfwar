# TURF WARS – Phase 1 Starter (GPS territory game)

## Files
| File | Purpose |
|---|---|
| index.html | Screens: start, top bar, map, zone sheet, troops, team, battle, end |
| style.css  | Dark clean UI, team colours, battle animations |
| config.js  | **Edit this** – match length, ranges, energy, your campus zones |
| app.js     | Game logic: GPS, zones, resources, training, combat, red AI, XP, save |

## Run / test
1. Upload all 4 files to a GitHub repo -> Settings -> Pages -> deploy from `main`.
2. Open the https:// link on your phone (GPS needs HTTPS) and allow location.
3. Indoors? Tap **Demo mode** and tap the map to "walk".

## Set your real campus zones
In `config.js`, fill `zones` (get lat/lng by right-clicking a spot in Google Maps):
```js
zones: [
  { name: "Canteen", type: "farm", lat: 1.3796, lng: 103.6957, owner: "neutral" },
  { name: "Library", type: "fort", lat: 1.3801, lng: 103.6962, owner: "red" },
  { name: "Blue Base", type: "hq", lat: 1.3790, lng: 103.6950, owner: "blue" }
]
```
Keep zones at least 60 m apart and away from roads/carparks.

## What Phase 1 includes
- Real GPS + accuracy check + speed anti-cheat, demo mode
- Zones: Farm / Mine / Fort / Flag HQ, capture radius 30 m (archers 50 m)
- Food, Gold, Energy (regen), walking gives Food + XP
- 4 troops with counters, training queue, ★2–★4 upgrades
- Auto-battle with 4-second animation + Skip
- Zone upgrades Lv1–4 (Stronghold auto-spawns Guardians), shields after capture
- Red-team AI that reinforces and attacks your zones
- Score, timer, end screen, persistent XP/levels, auto-save/resume

## Production roadmap
| Phase | Goal | Key work |
|---|---|---|
| 1 ✅ | Playable solo prototype | This build – playtest on campus, tune config.js |
| 2 | Multiplayer | Google Apps Script + Sheets: room code, teams, shared zones (poll 3–5 s), server-side battle check |
| 3 | Art & feel | Replace emojis with 3D chibi PNG sprites (assets/), sounds (Kenney.nl), confetti |
| 4 | Full features | Capture the Flag carry + ambush, team tech tree, perks, badges, daily challenges |
| 5 | Event-ready | Host/admin screen, load test with 30–50 phones, safety briefing, printed zone map |

## Playtest checklist
- [ ] GPS accuracy at each zone under 35 m?
- [ ] Can a player reach 2–3 zones in the first 5 minutes?
- [ ] Is red AI too strong/weak? (tune `aiEverySec`, garrisons in app.js `makeZone`)
- [ ] Battery use over 30 min OK?

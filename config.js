// ===== TURF WARS – GAME CONFIG (edit this file to tune the game) =====
window.CFG = {
  matchMinutes: 30,
  mapStyle: 'Night',      // OneMap styles: Night | Default | Grey | Original
  zoneRadius: 30,         // metres – must be inside to attack/upgrade
  archerRange: 50,        // archers-only attacks can start from this far
  maxAccuracy: 35,        // GPS accuracy (m) needed to act (ignored in demo)
  maxSpeed: 10,           // m/s – faster jumps are ignored (anti-cheat)
  actionCooldownSec: 10,  // short wait between attacks (0 = none). No energy needed.
  shieldSec: 180,         // protection after a capture
  aiEverySec: 60,         // red team acts this often
  start: { food: 120, gold: 40, troops: { sword: 6, archer: 4, cav: 0, guard: 0 } },
  defaultPoint: { lat: 1.3796, lng: 103.6957 }, // used if you are outside Singapore

  // ---- BATTLE CASUALTIES ----
  minLossWin: 0.10,       // even an easy win loses at least 10% of the attackers
  maxLossWin: 0.80,       // a very close win loses up to 80%
  garrisonShare: 0.30,    // after a win, this share of survivors stays to guard the zone (min 1)
  retreatShare: 0.25,     // after a loss, this share of attackers escapes back to your army

  // ---- EXPLORATION ----
  dynamicZones: true, cellSize: 120, zoneChance: 0.55, spawnRadius: 350,

  // ---- RESOURCE PICKUPS ----
  pickupRadius: 25, pickupsNearby: 6, pickupLifeSec: 300, pickupSpread: 200,

  // Optional FIXED campus zones. type: farm | mine | fort | hq   owner: blue | red | neutral
  zones: [
    // { name: "Canteen", type: "farm", lat: 1.3800, lng: 103.6960, owner: "neutral" },
  ]
};

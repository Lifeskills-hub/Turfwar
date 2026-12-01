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

  // ---- EXPLORATION: new turf appears as you move ----
  dynamicZones: true,     // true = new zones spawn as you explore
  cellSize: 120,          // metres – map is split into cells; some cells get a zone
  zoneChance: 0.55,       // chance a cell has a zone
  spawnRadius: 350,       // metres around you that get filled with zones

  // ---- RESOURCE PICKUPS ----
  pickupRadius: 25,       // metres – walk this close to collect
  pickupsNearby: 6,       // keep about this many pickups around you
  pickupLifeSec: 300,     // pickups disappear after this
  pickupSpread: 200,      // metres – how far from you pickups spawn

  // Optional FIXED campus zones (always present). Leave [] for auto only.
  // type: farm | mine | fort | hq     owner: blue | red | neutral
  zones: [
    // { name: "Canteen", type: "farm", lat: 1.3800, lng: 103.6960, owner: "neutral" },
  ]
};

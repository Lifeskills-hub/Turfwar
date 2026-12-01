// ===== TURF WARS – GAME CONFIG (edit this file to tune the game) =====
window.CFG = {
  matchMinutes: 30,
  mapStyle: 'Night',     // OneMap styles: Night | Default | Grey | Original
  zoneRadius: 30,        // metres – must be inside to attack/upgrade
  archerRange: 50,       // archers-only attacks can start from this far
  maxAccuracy: 35,       // GPS accuracy (m) needed to act (ignored in demo)
  maxSpeed: 10,          // m/s – faster jumps are ignored (anti-cheat)
  energyMax: 10, energyRegenSec: 60, attackCost: 2,
  shieldSec: 180,        // protection after a capture
  aiEverySec: 60,        // red team acts this often
  start: { food: 120, gold: 40, troops: { sword: 6, archer: 4, cav: 0, guard: 0 } },

  // Put your REAL campus zones here. Leave empty [] to auto-generate around the player.
  // type: farm | mine | fort | hq     owner: blue | red | neutral
  zones: [
    // { name: "Canteen", type: "farm", lat: 1.3500, lng: 103.7000, owner: "neutral" },
  ],
  autoZoneCount: 10,
  autoZoneSpread: 220    // metres from start point
};

// Derby Under Lights — tuning numbers, colours and dimensions in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, centred, with room around it for the stands and crowd. */
export const PITCH = { x: 90, y: 96, width: 1100, height: 528 };

/** The goal mouth: height in px, centred on the pitch's middle line. */
export const GOAL = { mouth: 150, depth: 34 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play. */
export const MATCH_SECONDS = 180;

/** How long a goal celebration lasts before the conceding team kicks off again. */
export const GOAL_PAUSE = 2.5;

/** How long the goalkeeper holds the ball before distributing it upfield. */
export const GK_HOLD = 1.2;

export const PLAYER = {
  radius: 13,
  /** Outfield base speed, px/s. */
  speed: 205,
  /** Sprint multiplier on top of base speed. */
  sprintMult: 1.45,
  /** Stamina: 100 drains in this many seconds of sprinting, refills in this many idle. */
  staminaDrain: 4,
  staminaRegen: 6,
  /** Goalkeeper top speed, px/s: capped so a shot from range can beat him. */
  gkSpeed: 180,
  /** How close an opponent must be to the carrier to win the ball. */
  tackleRadius: 14,
  /** Seconds before the same player may tackle again. */
  tackleCooldown: 2,
  /** Seconds after losing the ball a player cannot trap it again. */
  noTrap: 0.5,
};

export const BALL = {
  radius: 7,
  /** Friction: velocity falls by this fraction every second. */
  friction: 0.9,
  /** A pass travels at this speed, px/s. */
  passSpeed: 540,
  /** A shot travels at this speed, px/s. */
  shotSpeed: 820,
  /** A goalkeeper's distribution kick, px/s. */
  gkKickSpeed: 640,
  /** Trap radius against a slow ball, and against a fast one (over fastSpeed). */
  trapSlow: 22,
  trapFast: 12,
  fastSpeed: 320,
  /** A goalkeeper catches a ball under this speed within his catch radius. */
  gkCatchSpeed: 560,
  gkCatchRadius: 26,
  /** Shots spread this far, px either side of the aim point on the goal line. */
  shotSpread: 40,
};

export const TEAM = {
  home: { name: 'Ember Rovers', short: 'EMBER', colour: '#ff6b35', dark: '#c24a1d', kit: '#ffd166' },
  away: { name: 'Tide United', short: 'TIDE', colour: '#2e86ff', dark: '#1d5cb8', kit: '#a8d8ff' },
};

/** Roles, in kickoff order: goalkeeper, defender, two midfielders, forward. */
export const ROLES = ['GK', 'DF', 'MF', 'MF', 'FW'];

export const PALETTE = {
  backdrop: '#0a0e1a',
  stands: '#12172a',
  crowdA: '#e8b64c',
  crowdB: '#7fb3ff',
  crowdC: '#ff8a7a',
  crowdD: '#9be08a',
  pitchA: '#2e7d32',
  pitchB: '#2a7330',
  line: '#e8f5e9',
  ball: '#ffffff',
  panel: '#101527',
  text: '#eef1f5',
  muted: '#9aa3b8',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'derby-under-lights.best';

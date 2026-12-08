// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and full time. ?autoplay=1 hands the controlled player to the AI as well, for
// a hands-off demo. ?seed=N fixes the match. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, TEAM } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER, EVENT_SAVE } from './world.js';
import { ACTION_PASS, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const autoplay = params.get('autoplay') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const board = {
  score: document.getElementById('score'),
  clock: document.getElementById('clock'),
  stamina: document.getElementById('stamina-fill'),
};
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, board);

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toField(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Kick off. ${TEAM.home.name} against ${TEAM.away.name}.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = `${TEAM.home.name} ${world.state.score[0]} - ${world.state.score[1]} ${TEAM.away.name}`;
    if (best === '' || best !== result) {
      best = result;
      saveBest(best);
    }
    announce(`Full time. ${result}.`);
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, null, { auto: true, attract: true });
      return;
    }
    const click = input.takeClick();
    const events = world.step(STEP, {
      move: input.move(),
      sprint: input.sprinting(),
      pass: Boolean(actions & ACTION_PASS),
      shoot: Boolean(actions & ACTION_SHOOT),
      click,
    }, { auto: autoplay });
    if (events & EVENT_GOAL) {
      const scorer = world.state.goalTeam === 0 ? TEAM.home.name : TEAM.away.name;
      announce(`Goal for ${scorer}. ${TEAM.home.name} ${world.state.score[0]}, ${TEAM.away.name} ${world.state.score[1]}.`);
    } else if (events & EVENT_SAVE) {
      announce('Saved by the goalkeeper.');
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    let actions = input.takeActions();
    if (actions & ACTION_PASS && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_SHOOT && screen === SCREEN_TITLE) startGame();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
        actions = 0;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('keydown', (event) => {
    if ((event.code === 'KeyP' || event.code === 'Escape') && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if ((event.code === 'KeyP' || event.code === 'Escape') && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  });

  // A click on the title or full-time screen kicks off; during play it is a pass, handled by the loop.
  canvas.addEventListener('pointerdown', () => {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
  });

  announce('Derby Under Lights. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

// A handle for automated playtests: step the real simulation and read the score.
window.__game = { world, state: world.state };

if (shot) runShot(shot);
else runGame();

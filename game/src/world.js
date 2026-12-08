// Derby Under Lights — the match rules and state, with no drawing and no browser
// in it: five-a-side teams, dribbling, passing, shooting, tackling, goalkeeper
// distribution, goals and the three-minute clock. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound. Nothing here allocates after createWorld
// returns, and every random choice comes from the seeded generator.
import { BALL, GOAL, GOAL_PAUSE, GK_HOLD, MATCH_SECONDS, PITCH, PLAYER, ROLES, STEP } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_SAVE = 4;

const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;
const LEFT_LINE = PITCH.x;
const RIGHT_LINE = PITCH.x + PITCH.width;

/** Base kickoff spot for a player, before the ball shifts the shape. */
function baseSpot(player) {
  const fx = [0.04, 0.28, 0.5, 0.5, 0.68][player.index];
  const fy = [0, 0, -130, 130, 0][player.index];
  const x = PITCH.x + (player.team === 0 ? fx : 1 - fx) * PITCH.width;
  return { x, y: CY + fy };
}

function goalX(team) {
  return team === 0 ? RIGHT_LINE : LEFT_LINE;
}

function ownGoalX(team) {
  return team === 0 ? LEFT_LINE : RIGHT_LINE;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < 5; index += 1) {
      players.push({
        team, role: ROLES[index], index,
        x: 0, y: 0, vx: 0, vy: 0,
        faceX: team === 0 ? 1 : -1, faceY: 0,
        stamina: 100, tackleCd: 0, noTrap: 0, holdTime: 0, carryTime: 0,
      });
    }
  }
  const ball = { x: CX, y: CY, vx: 0, vy: 0, owner: null, shotBy: -1 };
  const state = {
    players, ball,
    score: [0, 0], clock: 0, time: 0,
    phase: 'play', goalTimer: 0, goalTeam: -1, crowd: 0,
    kickoffTeam: 0, controlled: players[4],
  };

  function kickoff(team) {
    for (const player of players) {
      const spot = baseSpot(player);
      player.x = spot.x + (random() - 0.5) * 16;
      player.y = spot.y + (random() - 0.5) * 16;
      player.vx = 0;
      player.vy = 0;
      player.faceX = player.team === 0 ? 1 : -1;
      player.faceY = 0;
      player.tackleCd = 0;
      player.noTrap = 0;
      player.holdTime = 0;
      player.carryTime = 0;
      player.stamina = 100;
    }
    ball.x = CX;
    ball.y = CY;
    ball.vx = 0;
    ball.vy = 0;
    ball.shotBy = -1;
    ball.owner = players[team * 5 + 4];
    state.phase = 'play';
    state.kickoffTeam = team;
    state.controlled = players[4];
  }

  function reset() {
    state.score = [0, 0];
    state.clock = 0;
    state.time = 0;
    state.goalTimer = 0;
    state.goalTeam = -1;
    state.crowd = 0;
    kickoff(0);
  }

  /** The home outfielder the human steers: the ball carrier, or the nearest to the ball. */
  function pickControlled() {
    if (ball.owner !== null && ball.owner.team === 0 && ball.owner.role !== 'GK') {
      state.controlled = ball.owner;
      return;
    }
    const current = state.controlled;
    const currentDist = dist(current.x, current.y, ball.x, ball.y);
    let best = current;
    let bestDist = currentDist;
    for (let index = 0; index < 5; index += 1) {
      const player = players[index];
      if (player.role === 'GK') continue;
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestDist - 40) {
        best = player;
        bestDist = d;
      }
    }
    state.controlled = best;
  }

  /** The most open teammate to pass to: forward first, then space around him. */
  function bestMate(carrier) {
    const dir = carrier.team === 0 ? 1 : -1;
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== carrier.team || mate === carrier) continue;
      const forward = (mate.x - carrier.x) * dir;
      let nearestFoe = Infinity;
      for (const foe of players) {
        if (foe.team === carrier.team) continue;
        nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
      }
      const score = forward * 0.9 + Math.min(nearestFoe, 220) * 1.4;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function passTo(carrier, target) {
    if (target === null) return;
    const px = target.x + target.vx * 0.25;
    const py = target.y + target.vy * 0.25;
    const dx = px - ball.x;
    const dy = py - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const spread = (random() - 0.5) * 24;
    ball.vx = (dx / len) * BALL.passSpeed + (-dy / len) * spread;
    ball.vy = (dy / len) * BALL.passSpeed + (dx / len) * spread;
    ball.owner = null;
    ball.shotBy = -1;
    carrier.carryTime = 0;
  }

  function shoot(carrier) {
    const gx = goalX(carrier.team);
    const ty = CY + (random() * 2 - 1) * BALL.shotSpread;
    const dx = gx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / len) * BALL.shotSpeed;
    ball.vy = (dy / len) * BALL.shotSpeed;
    ball.owner = null;
    ball.shotBy = carrier.team;
    carrier.carryTime = 0;
  }

  /** Where an AI player wants to run, and whether he sprints, this step. */
  function aiMove(player) {
    const carrier = ball.owner;
    const gx = goalX(player.team);
    const ogx = ownGoalX(player.team);
    const dir = player.team === 0 ? 1 : -1;

    // The goalkeeper: hold the line, come out for a slow loose ball, distribute when he has it.
    if (player.role === 'GK') {
      if (carrier === player) return { x: 0, y: 0, sprint: false };
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      const goalDist = dist(ball.x, ball.y, ogx, CY);
      if (ball.owner === null && goalDist < 175 && ballSpeed < 320) {
        return moveToward(player, ball.x, ball.y, false);
      }
      const anchorX = ogx + (player.team === 0 ? 42 : -42);
      const anchorY = CY + (ball.y - CY) * 0.35;
      return moveToward(player, anchorX, anchorY, false);
    }

    // I have the ball: dribble at goal, shoot in range, pass when pressed.
    if (carrier === player) {
      const dGoal = dist(ball.x, ball.y, gx, CY);
      let nearestFoe = Infinity;
      let foeX = 0;
      let foeY = 0;
      for (const foe of players) {
        if (foe.team === player.team) continue;
        const d = dist(player.x, player.y, foe.x, foe.y);
        if (d < nearestFoe) {
          nearestFoe = d;
          foeX = foe.x;
          foeY = foe.y;
        }
      }
      if (dGoal < 330 && random() < STEP * (dGoal < 220 ? 2.4 : 1.1)) return { x: 0, y: 0, sprint: false, shoot: true };
      if ((nearestFoe < 55 && random() < STEP * 2.5) || player.carryTime > 3) {
        return { x: 0, y: 0, sprint: false, pass: bestMate(player) };
      }
      let tx = gx;
      let ty = CY;
      if (nearestFoe < 95) {
        // Veer away from the nearest opponent instead of running straight into him.
        const awayX = player.x - foeX;
        const awayY = player.y - foeY;
        const al = Math.hypot(awayX, awayY) || 1;
        tx = player.x + (gx - player.x) * 0.6 + (awayX / al) * 90;
        ty = player.y + (CY - player.y) * 0.6 + (awayY / al) * 90;
      }
      return moveToward(player, tx, ty, dGoal > 420);
    }

    // My team has the ball: take up a shifted formation spot, offering a pass.
    if (carrier !== null && carrier.team === player.team) {
      const spot = baseSpot(player);
      const shift = Math.max(-130, Math.min(130, (ball.x - spot.x) * 0.3));
      return moveToward(player, spot.x + shift, spot.y + (ball.y - CY) * 0.15, false);
    }

    // The other team has the ball: the two nearest of MY OWN team press the carrier.
    if (carrier !== null) {
      const mates = players.filter((p) => p.team === player.team && p.role !== 'GK');
      mates.sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
      const chasers = mates.slice(0, 2);
      if (chasers.includes(player)) {
        return moveToward(player, carrier.x + carrier.vx * 0.15, carrier.y + carrier.vy * 0.15, true);
      }
      const spot = baseSpot(player);
      return moveToward(player, spot.x + (ogx - spot.x) * 0.22, spot.y + (ball.y - CY) * 0.12, false);
    }

    // Loose ball: my team's nearest outfielder chases it, the rest hold shape.
    const mates = players.filter((p) => p.team === player.team && p.role !== 'GK');
    mates.sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    if (mates[0] === player) return moveToward(player, ball.x, ball.y, true);
    const spot = baseSpot(player);
    return moveToward(player, spot.x, spot.y, false);
  }

  function moveToward(player, tx, ty, sprint) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) return { x: 0, y: 0, sprint: false };
    return { x: dx / len, y: dy / len, sprint };
  }

  function applyMove(player, move, dt) {
    const speed = player.role === 'GK'
      ? PLAYER.gkSpeed
      : PLAYER.speed * (move.sprint && player.stamina > 10 ? PLAYER.sprintMult : 1);
    if (move.sprint && player.stamina > 10) player.stamina = Math.max(0, player.stamina - (100 / PLAYER.staminaDrain) * dt);
    else player.stamina = Math.min(100, player.stamina + (100 / PLAYER.staminaRegen) * dt);
    player.vx = move.x * speed;
    player.vy = move.y * speed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    if (move.x !== 0 || move.y !== 0) {
      player.faceX = move.x;
      player.faceY = move.y;
    }
    const r = PLAYER.radius;
    if (player.role === 'GK') {
      // The keeper patrols his own goalmouth: a little behind the line, 150 px inside it.
      if (player.team === 0) player.x = Math.min(Math.max(player.x, LEFT_LINE - GOAL.depth), LEFT_LINE + 150);
      else player.x = Math.min(Math.max(player.x, RIGHT_LINE - 150), RIGHT_LINE + GOAL.depth);
    } else {
      player.x = Math.min(Math.max(player.x, PITCH.x + r), PITCH.x + PITCH.width - r);
    }
    player.y = Math.min(Math.max(player.y, PITCH.y + r), PITCH.y + PITCH.height - r);
  }

  function separate() {
    for (let a = 0; a < players.length; a += 1) {
      for (let b = a + 1; b < players.length; b += 1) {
        const pa = players[a];
        const pb = players[b];
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          pa.x -= nx * push;
          pa.y -= ny * push;
          pb.x += nx * push;
          pb.y += ny * push;
        }
      }
    }
  }

  function scoreGoal(team, attract) {
    if (attract) {
      ball.x = CX;
      ball.y = CY;
      ball.vx = 0;
      ball.vy = 0;
      ball.owner = null;
      ball.shotBy = -1;
      return 0;
    }
    state.score[team] += 1;
    state.phase = 'goal';
    state.goalTimer = GOAL_PAUSE;
    state.goalTeam = team;
    state.crowd = GOAL_PAUSE + 1.5;
    return EVENT_GOAL;
  }

  /**
   * One fixed step. `input` is the human's move/sprint/pass/shoot/click, or null
   * for a fully AI-driven step. With `auto` the controlled player is AI-driven
   * too; with `attract` goals do not count and the clock does not run.
   */
  function step(dt, input, opts) {
    const auto = opts !== undefined && opts.auto === true;
    const attract = opts !== undefined && opts.attract === true;
    let events = 0;
    state.time += dt;
    if (state.crowd > 0) state.crowd = Math.max(0, state.crowd - dt);

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) kickoff(1 - state.goalTeam);
      return events;
    }
    if (state.phase === 'over') return events;

    if (!attract) {
      state.clock += dt;
      if (state.clock >= MATCH_SECONDS) {
        state.clock = MATCH_SECONDS;
        state.phase = 'over';
        return EVENT_OVER;
      }
    }

    for (const player of players) {
      if (player.tackleCd > 0) player.tackleCd = Math.max(0, player.tackleCd - dt);
      if (player.noTrap > 0) player.noTrap = Math.max(0, player.noTrap - dt);
      if (player === ball.owner) player.carryTime += dt;
    }

    pickControlled();
    const controlled = state.controlled;

    for (const player of players) {
      let move;
      let action = null;
      if (player === controlled && !auto) {
        const mv = input !== null && input.move !== undefined ? input.move : { x: 0, y: 0 };
        move = { x: mv.x, y: mv.y, sprint: input !== null && input.sprint === true };
        if (input !== null && ball.owner === player) {
          if (input.shoot === true) action = 'shoot';
          else if (input.pass === true) action = 'pass';
          else if (input.click !== null && input.click !== undefined) {
            let target = null;
            let targetDist = 70;
            for (const mate of players) {
              if (mate.team !== 0 || mate === player) continue;
              const d = dist(mate.x, mate.y, input.click.x, input.click.y);
              if (d < targetDist) {
                targetDist = d;
                target = mate;
              }
            }
            if (target !== null) action = { passTo: target };
          }
        }
      } else {
        const decided = aiMove(player);
        move = { x: decided.x, y: decided.y, sprint: decided.sprint };
        if (decided.shoot === true) action = 'shoot';
        else if (decided.pass !== undefined && decided.pass !== null) action = { passTo: decided.pass };
      }
      applyMove(player, move, dt);
      if (action === 'shoot' && ball.owner === player) shoot(player);
      else if (action === 'pass' && ball.owner === player) passTo(player, bestMate(player));
      else if (action !== null && typeof action === 'object' && ball.owner === player) passTo(player, action.passTo);
    }
    separate();

    // The goalkeeper distributes after a short hold.
    for (const player of players) {
      if (player.role === 'GK' && ball.owner === player) {
        player.holdTime += dt;
        if (player.holdTime >= GK_HOLD) {
          const mate = bestMate(player);
          if (mate !== null) passTo(player, mate);
          else {
            const dir = player.team === 0 ? 1 : -1;
            const tx = CX + dir * 160;
            const ty = CY + (random() - 0.5) * 220;
            const dx = tx - ball.x;
            const dy = ty - ball.y;
            const len = Math.hypot(dx, dy) || 1;
            ball.vx = (dx / len) * BALL.gkKickSpeed;
            ball.vy = (dy / len) * BALL.gkKickSpeed;
            ball.owner = null;
            ball.shotBy = -1;
          }
          player.holdTime = 0;
        }
      }
    }

    // Tackles: an opponent close to the carrier, off cooldown, knocks the ball loose.
    if (ball.owner !== null && ball.owner.role !== 'GK') {
      const carrier = ball.owner;
      for (const foe of players) {
        if (foe.team === carrier.team || foe.role === 'GK' || foe.tackleCd > 0) continue;
        if (dist(foe.x, foe.y, carrier.x, carrier.y) < PLAYER.tackleRadius) {
          const dx = ball.x - foe.x;
          const dy = ball.y - foe.y;
          const len = Math.hypot(dx, dy) || 1;
          ball.owner = null;
          ball.vx = (dx / len) * 150 + (random() - 0.5) * 90;
          ball.vy = (dy / len) * 150 + (random() - 0.5) * 90;
          ball.shotBy = -1;
          carrier.noTrap = PLAYER.noTrap;
          carrier.carryTime = 0;
          foe.tackleCd = PLAYER.tackleCooldown;
          break;
        }
      }
    }

    // The ball: carried it rides ahead of its owner; loose it rolls, bounces and can be trapped.
    if (ball.owner !== null) {
      const owner = ball.owner;
      ball.x = owner.x + owner.faceX * 18;
      ball.y = owner.y + owner.faceY * 18;
      ball.vx = 0;
      ball.vy = 0;
    } else {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const decay = Math.max(0, 1 - BALL.friction * dt);
      ball.vx *= decay;
      ball.vy *= decay;
      if (Math.hypot(ball.vx, ball.vy) < 4) {
        ball.vx = 0;
        ball.vy = 0;
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      if (ball.y < PITCH.y + BALL.radius) {
        ball.y = PITCH.y + BALL.radius;
        ball.vy = Math.abs(ball.vy) * 0.55;
      } else if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
        ball.y = PITCH.y + PITCH.height - BALL.radius;
        ball.vy = -Math.abs(ball.vy) * 0.55;
      }
      const inMouth = Math.abs(ball.y - CY) < GOAL.mouth / 2;
      if (ball.x < LEFT_LINE - 2 && inMouth) {
        events |= scoreGoal(1, attract);
      } else if (ball.x > RIGHT_LINE + 2 && inMouth) {
        events |= scoreGoal(0, attract);
      } else {
        if (ball.x < LEFT_LINE - GOAL.depth) {
          ball.x = LEFT_LINE - GOAL.depth;
          ball.vx = 0;
        } else if (ball.x < LEFT_LINE && !inMouth) {
          ball.x = LEFT_LINE;
          ball.vx = Math.abs(ball.vx) * 0.55;
        }
        if (ball.x > RIGHT_LINE + GOAL.depth) {
          ball.x = RIGHT_LINE + GOAL.depth;
          ball.vx = 0;
        } else if (ball.x > RIGHT_LINE && !inMouth) {
          ball.x = RIGHT_LINE;
          ball.vx = -Math.abs(ball.vx) * 0.55;
        }
      }
      // Traps and the goalkeeper's catch.
      if (ball.owner === null && state.phase === 'play') {
        const trapRadius = speed > BALL.fastSpeed ? BALL.trapFast : BALL.trapSlow;
        let best = null;
        let bestDist = Infinity;
        for (const player of players) {
          if (player.noTrap > 0) continue;
          const radius = player.role === 'GK' && speed < BALL.gkCatchSpeed
            ? Math.max(trapRadius, BALL.gkCatchRadius)
            : trapRadius;
          const d = dist(player.x, player.y, ball.x, ball.y);
          if (d < radius && d < bestDist) {
            best = player;
            bestDist = d;
          }
        }
        if (best !== null) {
          if (best.role === 'GK' && ball.shotBy !== -1 && ball.shotBy !== best.team) events |= EVENT_SAVE;
          ball.owner = best;
          ball.vx = 0;
          ball.vy = 0;
          ball.shotBy = -1;
          best.carryTime = 0;
          if (best.role === 'GK') best.holdTime = 0;
        }
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, kickoff };
}

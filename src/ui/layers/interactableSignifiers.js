import { drawRoundedRectPath } from './primitives.js';

export const SIGNIFIER_KINDS = Object.freeze({
  EXIT: 'exit',
  MACHINERY_CORE: 'machinery-core'
});

export const SIGNIFIER_VISUAL_STATES = Object.freeze({
  INACTIVE: 'inactive',
  AVAILABLE: 'available',
  ACTIVE_TARGET: 'active-target',
  COMPLETED: 'completed'
});

/**
 * Classifies whether a registered interactable warrants an exit or core machinery
 * world-space visual signifier, excluding gates, inspection coils/panels, and invalid geometry.
 */
export function classifyInteractableSignifier(item) {
  if (
    !item ||
    typeof item.x !== 'number' ||
    !Number.isFinite(item.x) ||
    typeof item.y !== 'number' ||
    !Number.isFinite(item.y)
  ) {
    return null;
  }

  const id = typeof item.id === 'string' ? item.id : '';
  const type = typeof item.type === 'string' ? item.type : '';
  if (type === 'gate' || id.startsWith('gate:')) {
    return null;
  }
  if (type === 'exit') {
    return SIGNIFIER_KINDS.EXIT;
  }
  if (type === 'machinery') {
    return SIGNIFIER_KINDS.MACHINERY_CORE;
  }
  return null;
}

/**
 * Resolves the signifier's visual state strictly from authoritative interaction and puzzle snapshots.
 */
export function resolveSignifierVisualState(item, interactionState, puzzleState) {
  if (!item?.enabled || !item?.available) {
    return SIGNIFIER_VISUAL_STATES.INACTIVE;
  }
  if (puzzleState?.hasPuzzle && puzzleState?.completed) {
    return SIGNIFIER_VISUAL_STATES.COMPLETED;
  }
  if (interactionState?.activeTarget?.id === item.id) {
    return SIGNIFIER_VISUAL_STATES.ACTIVE_TARGET;
  }
  return SIGNIFIER_VISUAL_STATES.AVAILABLE;
}

function computeProximityFactor(item, playerState, isActiveTarget) {
  if (isActiveTarget) {
    return 1;
  }
  if (
    !playerState ||
    typeof playerState.x !== 'number' ||
    typeof playerState.y !== 'number' ||
    typeof item.range !== 'number' ||
    item.range <= 0
  ) {
    return 0;
  }
  const dist = Math.hypot(playerState.x - item.x, playerState.y - item.y);
  const outer = item.range * 1.45;
  if (dist >= outer) {
    return 0;
  }
  return Math.max(0, Math.min(1, 1 - (dist - item.range * 0.6) / Math.max(1, outer - item.range * 0.6)));
}

function drawExitPedestal(ctx, item, visualState, proximity, t, palette) {
  const { x, y } = item;
  const isInactive = visualState === SIGNIFIER_VISUAL_STATES.INACTIVE;
  const isCompleted = visualState === SIGNIFIER_VISUAL_STATES.COMPLETED;
  const isActiveTarget = visualState === SIGNIFIER_VISUAL_STATES.ACTIVE_TARGET;
  const pulse = 0.5 + 0.5 * Math.sin(t * (isActiveTarget ? 4.4 : 2.5));
  const boost = isActiveTarget ? 1 : proximity * 0.65;

  // 1. Soft floor cast shadow
  ctx.fillStyle = 'rgba(3, 5, 9, 0.56)';
  drawRoundedRectPath(ctx, x - 16, y - 14, 36, 36, 7);
  ctx.fill();

  // 2. Subtle ground aura before entering range, amplified softly on proximity
  if (!isInactive) {
    const auraR = 23 + boost * 5 + pulse * 2;
    ctx.fillStyle = isCompleted
      ? 'rgba(44, 230, 255, 0.16)'
      : `rgba(44, 230, 255, ${(0.08 + boost * 0.11 + pulse * 0.04).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Dark aged-brass pedestal base
  drawRoundedRectPath(ctx, x - 17, y - 17, 34, 34, 6);
  ctx.fillStyle = isInactive ? '#12161d' : '#171f2b';
  ctx.fill();
  ctx.strokeStyle = isInactive
    ? palette.ui.lockedStroke
    : isCompleted || isActiveTarget
      ? palette.water.cyanGlow
      : palette.metal.brass;
  ctx.lineWidth = isActiveTarget || isCompleted ? 2 : 1.5;
  ctx.stroke();

  // Recessed copper inner plate & rivets
  drawRoundedRectPath(ctx, x - 13, y - 13, 26, 26, 4);
  ctx.strokeStyle = isInactive ? 'rgba(71, 83, 100, 0.35)' : palette.metal.copper;
  ctx.lineWidth = 1;
  ctx.stroke();

  const rivetDist = 11.5;
  ctx.fillStyle = isInactive ? palette.ui.lockedStroke : palette.metal.brassBright;
  for (const [rx, ry] of [
    [x - rivetDist, y - rivetDist],
    [x + rivetDist, y - rivetDist],
    [x - rivetDist, y + rivetDist],
    [x + rivetDist, y + rivetDist]
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Vertical cyan beacon spire (restrained glow upward from pedestal lock)
  if (!isInactive) {
    const beaconH = isCompleted ? 24 : 18 + boost * 7 + pulse * 2.5;
    const beamGrad = ctx.createLinearGradient(x, y, x, y - beaconH);
    beamGrad.addColorStop(0, isCompleted ? 'rgba(44, 230, 255, 0.48)' : `rgba(44, 230, 255, ${(0.28 + boost * 0.2).toFixed(3)})`);
    beamGrad.addColorStop(0.6, 'rgba(109, 92, 255, 0.16)');
    beamGrad.addColorStop(1, 'rgba(44, 230, 255, 0)');
    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = 4.5 + boost * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y - beaconH);
    ctx.stroke();
  }

  // 5. Illuminated central valve/lock jewel
  ctx.fillStyle = isInactive
    ? '#2b3441'
    : isCompleted
      ? palette.water.foam
      : palette.water.cyanGlow;
  ctx.globalAlpha = isInactive ? 0.65 : isCompleted ? 0.95 : 0.65 + pulse * 0.3 + boost * 0.15;
  ctx.beginPath();
  ctx.arc(x, y, isActiveTarget ? 5.6 : 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isInactive ? palette.ui.lockedStroke : palette.energy.arcBright;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, 7.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawMachineryCoreCollar(ctx, item, visualState, proximity, t, palette) {
  const { x, y } = item;
  const isInactive = visualState === SIGNIFIER_VISUAL_STATES.INACTIVE;
  const isCompleted = visualState === SIGNIFIER_VISUAL_STATES.COMPLETED;
  const isActiveTarget = visualState === SIGNIFIER_VISUAL_STATES.ACTIVE_TARGET;
  const pulse = 0.5 + 0.5 * Math.sin(t * (isActiveTarget ? 4.2 : 2.4));
  const boost = isActiveTarget ? 1 : proximity * 0.65;

  // Open brass bracket collar around the central turbine stator so rotor stays visible
  const collarRadius = 46;
  ctx.strokeStyle = isInactive
    ? palette.ui.lockedStroke
    : isCompleted || isActiveTarget
      ? palette.water.cyanGlow
      : palette.metal.brassBright;
  ctx.globalAlpha = isInactive ? 0.38 : 0.45 + boost * 0.3 + pulse * 0.15;
  ctx.lineWidth = isActiveTarget ? 2.2 : 1.6;

  for (let q = 0; q < 4; q += 1) {
    const startA = q * (Math.PI * 0.5) + 0.24;
    const endA = (q + 1) * (Math.PI * 0.5) - 0.24;
    ctx.beginPath();
    ctx.arc(x, y, collarRadius, startA, endA);
    ctx.stroke();
  }

  // Four cardinal brass pedestals with subtle cyan/violet beacon pins
  for (let q = 0; q < 4; q += 1) {
    const angle = q * (Math.PI * 0.5) + Math.PI * 0.25;
    const bx = x + Math.cos(angle) * (collarRadius + 2);
    const by = y + Math.sin(angle) * (collarRadius + 2);

    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.metal.ironDark;
    ctx.strokeStyle = isInactive ? palette.ui.lockedStroke : palette.metal.brass;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isInactive
      ? '#394352'
      : isCompleted
        ? palette.water.foam
        : q % 2 === 0
          ? palette.water.cyanGlow
          : palette.energy.arcBright;
    ctx.globalAlpha = isInactive ? 0.5 : 0.6 + pulse * 0.35;
    ctx.beginPath();
    ctx.arc(bx, by, 2.0 + boost * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle upward central core beacon filament
  if (!isInactive) {
    const beamH = isCompleted ? 28 : 20 + boost * 7 + pulse * 2.5;
    const grad = ctx.createLinearGradient(x, y, x, y - beamH);
    grad.addColorStop(0, 'rgba(44, 230, 255, 0.36)');
    grad.addColorStop(0.55, 'rgba(181, 168, 255, 0.18)');
    grad.addColorStop(1, 'rgba(44, 230, 255, 0)');
    ctx.strokeStyle = grad;
    ctx.globalAlpha = 0.65 + boost * 0.3;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y - beamH);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * World-space signifier layer rendered on the `machinery` pass (`order: 5`)
 * highlighting chamber exits and core machinery interactables before entering interaction range.
 */
export function createInteractableSignifierLayer() {
  return function drawInteractableSignifiers({ ctx, state, palette, elapsedSeconds }) {
    const interactionState = state?.systems?.interaction;
    const items = interactionState?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return;
    }

    const puzzleState = state?.systems?.puzzle;
    const playerState = state?.systems?.player;
    const t = elapsedSeconds ?? 0;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const kind = classifyInteractableSignifier(item);
      if (!kind) {
        continue;
      }

      const visualState = resolveSignifierVisualState(item, interactionState, puzzleState);
      const proximity = computeProximityFactor(
        item,
        playerState,
        visualState === SIGNIFIER_VISUAL_STATES.ACTIVE_TARGET
      );

      if (kind === SIGNIFIER_KINDS.EXIT) {
        drawExitPedestal(ctx, item, visualState, proximity, t, palette);
      } else {
        drawMachineryCoreCollar(ctx, item, visualState, proximity, t, palette);
      }
    }
  };
}

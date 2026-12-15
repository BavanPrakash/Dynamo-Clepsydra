import { GAME_CONFIG } from '../core/config.js';

const PALETTE = Object.freeze({
  abyss: '#0a0d10',
  chamber: '#12181f',
  brassBorder: 'rgba(180, 134, 71, 0.32)',
  ironLine: 'rgba(43, 52, 61, 0.55)'
});

/**
 * Browser Canvas 2D renderer shell.
 * Reads state snapshots without mutating core game state.
 */
export function createCanvasRenderer(canvas, config = GAME_CONFIG, renderLayers = []) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('createCanvasRenderer requires a valid HTMLCanvasElement.');
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D rendering context from canvas.');
  }

  const width = config.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const height = config.canvasHeight ?? GAME_CONFIG.canvasHeight;
  canvas.width = width;
  canvas.height = height;

  const layers = [...renderLayers];

  function clear() {
    ctx.clearRect(0, 0, width, height);
  }

  function drawChamberBackdrop() {
    const gradient = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.08,
      width * 0.5,
      height * 0.5,
      width * 0.72
    );
    gradient.addColorStop(0, PALETTE.chamber);
    gradient.addColorStop(1, PALETTE.abyss);

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = PALETTE.ironLine;
    ctx.lineWidth = 1;
    ctx.strokeRect(10.5, 10.5, width - 21, height - 21);

    ctx.strokeStyle = PALETTE.brassBorder;
    ctx.strokeRect(16.5, 16.5, width - 33, height - 33);
  }

  function render(stateSnapshot, alpha = 0) {
    clear();
    drawChamberBackdrop();

    for (const layer of layers) {
      layer(ctx, stateSnapshot, alpha, config);
    }
  }

  return Object.freeze({
    clear,
    render,
    getContext: () => ctx
  });
}

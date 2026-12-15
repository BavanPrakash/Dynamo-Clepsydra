import { PALETTE } from '../palette.js';

/**
 * Traces a clamped rounded-rectangle path on a Canvas 2D context.
 */
export function drawRoundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a Dark Industrial Fantasy HUD plate with charcoal fill, outer frame,
 * and recessed inner hairline trim.
 */
export function drawIndustrialPanel(
  ctx,
  {
    x,
    y,
    width,
    height,
    radius = 6,
    fillColor = PALETTE.ui.panelBg,
    borderColor = PALETTE.metal.brass,
    borderWidth = 1.4,
    innerColor = PALETTE.ui.panelInnerBrass,
    innerInset = 2.5
  }
) {
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fillColor;
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = borderWidth;
  ctx.stroke();

  if (innerColor && innerInset > 0) {
    drawRoundedRectPath(
      ctx,
      x + innerInset,
      y + innerInset,
      Math.max(0, width - innerInset * 2),
      Math.max(0, height - innerInset * 2),
      Math.max(1, radius - innerInset * 0.65)
    );
    ctx.strokeStyle = innerColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/**
 * Measures rendered text width when Canvas measureText is available, falling back
 * deterministically in headless Node test mocks.
 */
export function measureTextWidth(ctx, text, approxCharWidth = 6.2) {
  if (!text) {
    return 0;
  }
  if (typeof ctx?.measureText === 'function') {
    return ctx.measureText(text).width;
  }
  return text.length * approxCharWidth;
}

/**
 * Truncates text to fit within maxWidth, appending an ellipsis if shortened and
 * optionally keeping a trailing suffix intact (e.g. " (Opt)").
 */
export function truncateTextToWidth(
  ctx,
  text,
  maxWidth,
  { ellipsis = '...', suffix = '', approxCharWidth = 6.2 } = {}
) {
  const baseText = typeof text === 'string' ? text : '';
  const safeMax = Math.max(0, maxWidth);
  const full = `${baseText}${suffix}`;

  if (measureTextWidth(ctx, full, approxCharWidth) <= safeMax) {
    return full;
  }

  const suffixWidth = measureTextWidth(ctx, suffix, approxCharWidth);
  const availableForTitle = safeMax - suffixWidth;

  if (availableForTitle <= 0) {
    if (measureTextWidth(ctx, suffix, approxCharWidth) <= safeMax) {
      return suffix.trimStart();
    }
    return '';
  }

  if (measureTextWidth(ctx, ellipsis, approxCharWidth) > availableForTitle) {
    return suffix;
  }

  let low = 0;
  let high = baseText.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${baseText.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measureTextWidth(ctx, candidate, approxCharWidth) <= availableForTitle) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const clipped = low > 0 ? `${baseText.slice(0, low).trimEnd()}${ellipsis}` : ellipsis;
  return `${clipped}${suffix}`;
}

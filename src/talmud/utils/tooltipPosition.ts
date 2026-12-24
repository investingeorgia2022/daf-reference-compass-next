export interface TooltipRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TooltipPositionParams {
  anchorRect: TooltipRect;
  tipSize: { width: number; height: number };
  viewport: { width: number; height: number };
  gap?: number;
  edgePad?: number;
  topObstruction?: number;
  bottomObstruction?: number;
}

export interface TooltipPositionResult {
  left: number;
  top: number;
  placement: 'above' | 'below';
  arrowLeft: number;
}

const clamp = (value: number, min: number, max: number) =>
  max < min ? min : Math.max(min, Math.min(max, value));

/**
 * Anchors a tooltip flush to its live target rect using the tooltip's actual
 * rendered width/height (never a hardcoded estimate) and keeps it inside the
 * unobstructed viewport while pointing its caret at the target's center.
 */
export function computeHoverTooltipPosition({
  anchorRect,
  tipSize,
  viewport,
  gap = 8,
  edgePad = 12,
  topObstruction = 0,
  bottomObstruction = 0,
}: TooltipPositionParams): TooltipPositionResult {
  const vw = Math.max(240, viewport.width || 1024);
  const vh = Math.max(240, viewport.height || 768);
  const tipW = Math.max(120, Math.min(tipSize.width || 320, vw - edgePad * 2));
  const tipH = Math.max(40, Math.min(tipSize.height || 140, vh - topObstruction - bottomObstruction - edgePad * 2));

  const minTop = Math.max(edgePad, topObstruction + edgePad);
  const maxTop = Math.max(minTop, vh - bottomObstruction - edgePad - tipH);

  const spaceBelow = vh - bottomObstruction - edgePad - (anchorRect.bottom + gap);
  const spaceAbove = anchorRect.top - gap - minTop;

  let placement: 'above' | 'below';
  if (spaceBelow >= tipH) {
    placement = 'below';
  } else if (spaceAbove >= tipH) {
    placement = 'above';
  } else {
    placement = spaceAbove > spaceBelow ? 'above' : 'below';
  }

  const rawTop =
    placement === 'above'
      ? anchorRect.top - gap - tipH
      : anchorRect.bottom + gap;
  const top = clamp(Math.round(rawTop), Math.round(minTop), Math.round(maxTop));

  const anchorCenterX = anchorRect.left + anchorRect.width * 0.5;
  const left = clamp(
    Math.round(anchorCenterX - tipW * 0.5),
    edgePad,
    Math.round(vw - tipW - edgePad)
  );
  const arrowPad = 18;
  const arrowLeft = clamp(Math.round(anchorCenterX - left), arrowPad, Math.max(arrowPad, Math.round(tipW - arrowPad)));

  return { left, top, placement, arrowLeft };
}

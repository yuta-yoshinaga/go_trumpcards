import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { TutorialStep } from '../../types/tutorial';
import { TutorialTooltip } from './TutorialTooltip';

/** Rect representing position and size of an element. */
export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Dimensions used to place the tooltip. */
export interface TooltipSize {
  width: number;
  height: number;
}

/** Viewport dimensions used to keep the tooltip on screen. */
export interface TooltipViewport {
  width: number;
  height: number;
}

/** Tooltip coordinates relative to the fixed overlay. */
export interface TooltipPosition {
  left: number;
  top: number;
}

/** Padding around the spotlight cutout. */
const SPOTLIGHT_PADDING = 8;

/** Border radius for the spotlight cutout. */
const SPOTLIGHT_RADIUS = 8;

/** Minimum distance between tooltip and viewport edge in pixels. */
const TOOLTIP_VIEWPORT_MARGIN = 8;

/** Props for the TutorialOverlay component. */
export interface TutorialOverlayProps {
  /** The current tutorial step definition. */
  step: TutorialStep;
  /** Zero-based index of the current step. */
  stepIndex: number;
  /** Total number of steps. */
  totalSteps: number;
  /** Called to advance to the next step. */
  onNext: () => void;
  /** Called to skip/dismiss the tutorial. */
  onSkip: () => void;
  /** Whether reduced motion is preferred. */
  reducedMotion: boolean;
}

/** Computes spotlight rect from a target element. */
function getSpotlightRect(el: Element | null): SpotlightRect | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return {
    top: rect.top - SPOTLIGHT_PADDING,
    left: rect.left - SPOTLIGHT_PADDING,
    width: rect.width + SPOTLIGHT_PADDING * 2,
    height: rect.height + SPOTLIGHT_PADDING * 2,
  };
}

/** Computes tooltip position based on spotlight rect and placement. */
export function placeTooltip(
  rect: SpotlightRect | null,
  placement: TutorialStep['placement'],
  size: TooltipSize,
  viewport: TooltipViewport,
): TooltipPosition {
  if (!rect) {
    return {
      left: Math.max(TOOLTIP_VIEWPORT_MARGIN, (viewport.width - size.width) / 2),
      top: Math.max(TOOLTIP_VIEWPORT_MARGIN, (viewport.height - size.height) / 2),
    };
  }
  const gap = 12;
  let left: number;
  let top: number;
  switch (placement) {
    case 'top':
      top = rect.top - gap - size.height;
      left = rect.left + rect.width / 2 - size.width / 2;
      break;
    case 'bottom':
      top = rect.top + rect.height + gap;
      left = rect.left + rect.width / 2 - size.width / 2;
      break;
    case 'left':
      top = rect.top + rect.height / 2 - size.height / 2;
      left = rect.left - gap - size.width;
      break;
    case 'right':
      top = rect.top + rect.height / 2 - size.height / 2;
      left = rect.left + rect.width + gap;
      break;
  }
  return {
    left: clamp(left, TOOLTIP_VIEWPORT_MARGIN, viewport.width - TOOLTIP_VIEWPORT_MARGIN - size.width),
    top: clamp(top, TOOLTIP_VIEWPORT_MARGIN, viewport.height - TOOLTIP_VIEWPORT_MARGIN - size.height),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** Renders a full-screen overlay with a spotlight cutout and tooltip for the tutorial. */
export function TutorialOverlay({ step, stepIndex, totalSteps, onNext, onSkip, reducedMotion }: TutorialOverlayProps) {
  const { t } = useTranslation('common');
  const maskId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<TooltipPosition>({
    left: TOOLTIP_VIEWPORT_MARGIN,
    top: TOOLTIP_VIEWPORT_MARGIN,
  });

  useBodyScrollLock(true);

  // Track the spotlight target. This re-runs on every step, so it must not
  // touch focus: restoring focus here fired on each step change and threw it
  // out of the overlay for the rest of the tutorial (issue #5184). Focus is
  // owned by useFocusTrap below, whose deps are stable so it neither re-steals
  // focus per step nor hands it back before the tutorial ends.
  useEffect(() => {
    const targetEl = document.querySelector(step.target);
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
    setSpotlightRect(getSpotlightRect(targetEl));

    if (!targetEl) return;

    const follow = () => setSpotlightRect(getSpotlightRect(targetEl));
    const ro = new ResizeObserver(follow);
    ro.observe(targetEl);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [step.target]);

  // Focus trap, Escape, and focus restore, from the shared hook: it listens on
  // `document` (so it keeps working if focus ever does leave) and re-queries
  // focusable children on each Tab, unlike the copy this replaces.
  useFocusTrap(dialogRef, true, onSkip);

  // Escape is handled by useFocusTrap. Handling it here as well would call
  // onSkip twice for a single keypress, since this synthetic handler and the
  // hook's document listener both see the same event.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') onNext();
    },
    [onNext],
  );

  const transitionStyle = reducedMotion ? {} : { transition: 'opacity 0.2s ease-in-out' };

  // Measured before paint, and again whenever the text changes the tooltip's
  // size. `w-max` below keeps that size independent of where the tooltip is;
  // otherwise one near the right edge would be measured already squeezed.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!tooltip) return;
    const measure = () => {
      const next = placeTooltip(
        spotlightRect,
        step.placement,
        { width: tooltip.offsetWidth, height: tooltip.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      setTooltipPosition((current) => (current.left === next.left && current.top === next.top ? current : next));
    };
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(tooltip);
    return () => resizeObserver.disconnect();
  }, [spotlightRect, step.placement]);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('label.tutorial')}
      className="fixed inset-0 z-50"
      onKeyDown={handleKeyDown}
      style={transitionStyle}
    >
      {/* SVG overlay with spotlight cutout */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
        <defs>
          <mask id={`tutorial-mask-${maskId}`}>
            <rect width="100%" height="100%" fill="white" />
            {spotlightRect && (
              <rect
                x={spotlightRect.left}
                y={spotlightRect.top}
                width={spotlightRect.width}
                height={spotlightRect.height}
                rx={SPOTLIGHT_RADIUS}
                ry={SPOTLIGHT_RADIUS}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,0.75)" mask={`url(#tutorial-mask-${maskId})`} />
      </svg>

      {/* Tooltip positioned relative to spotlight */}
      <div ref={tooltipRef} className="absolute z-10 w-max" style={tooltipPosition}>
        <TutorialTooltip
          message={step.messageKey}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          onNext={onNext}
          onSkip={onSkip}
        />
      </div>
    </div>
  );
}

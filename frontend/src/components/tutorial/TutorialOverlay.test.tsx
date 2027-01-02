import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TutorialStep } from '../../types/tutorial';
import { placeTooltip, TutorialOverlay } from './TutorialOverlay';

// Mock ResizeObserver
const observeMock = vi.fn();
const disconnectMock = vi.fn();
class MockResizeObserver {
  observe = observeMock;
  unobserve = vi.fn();
  disconnect = disconnectMock;
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
}
vi.stubGlobal('ResizeObserver', MockResizeObserver);

const step: TutorialStep = {
  target: '[data-tutorial="test-target"]',
  messageKey: 'テスト説明',
  placement: 'bottom',
  advanceOn: 'next',
};

const defaultProps = {
  step,
  stepIndex: 0,
  totalSteps: 3,
  onNext: vi.fn(),
  onSkip: vi.fn(),
  reducedMotion: false,
};

describe('TutorialOverlay', () => {
  let targetEl: HTMLDivElement;
  const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    targetEl = document.createElement('div');
    targetEl.setAttribute('data-tutorial', 'test-target');
    targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
      top: 100,
      left: 50,
      width: 200,
      height: 40,
      right: 250,
      bottom: 140,
    });
    document.body.appendChild(targetEl);
  });

  it('uses the localized accessible name for the tutorial dialog', () => {
    render(<TutorialOverlay {...defaultProps} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('チュートリアル');
  });

  afterEach(() => {
    document.body.removeChild(targetEl);
    if (originalScrollIntoView) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScrollIntoView);
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('scrolls the step target into view', () => {
    render(<TutorialOverlay {...defaultProps} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
  });

  it('renders an overlay with dialog role', () => {
    render(<TutorialOverlay {...defaultProps} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders aria-modal attribute', () => {
    render(<TutorialOverlay {...defaultProps} />);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
  });

  it('renders the SVG mask for spotlight', () => {
    const { container } = render(<TutorialOverlay {...defaultProps} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('mask')).toBeInTheDocument();
  });

  it('renders the tooltip with step message', () => {
    render(<TutorialOverlay {...defaultProps} />);
    expect(screen.getByText('テスト説明')).toBeInTheDocument();
  });

  it('calls onNext on Enter key', () => {
    const onNext = vi.fn();
    render(<TutorialOverlay {...defaultProps} onNext={onNext} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('calls onSkip on Escape key', () => {
    const onSkip = vi.fn();
    render(<TutorialOverlay {...defaultProps} onSkip={onSkip} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('observes target element with ResizeObserver', async () => {
    render(<TutorialOverlay {...defaultProps} />);
    await waitFor(() => {
      expect(observeMock).toHaveBeenCalled();
    });
  });

  it('disconnects ResizeObserver on unmount', () => {
    const { unmount } = render(<TutorialOverlay {...defaultProps} />);
    unmount();
    expect(disconnectMock).toHaveBeenCalled();
  });

  it('renders without animation when reducedMotion is true', () => {
    const { container } = render(<TutorialOverlay {...defaultProps} reducedMotion={true} />);
    // Should still render the overlay, but without framer-motion transitions
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('handles missing target element gracefully', () => {
    document.body.removeChild(targetEl);
    const { container } = render(<TutorialOverlay {...defaultProps} />);
    // Should still render overlay without crashing
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();
    // Re-add to avoid afterEach error
    document.body.appendChild(targetEl);
  });

  it('traps focus forward: Tab on last button wraps to first', () => {
    render(<TutorialOverlay {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    const buttons = Array.from(dialog.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(1);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('traps focus backward: Shift+Tab on first button wraps to last', () => {
    render(<TutorialOverlay {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    const buttons = Array.from(dialog.querySelectorAll('button'));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    first.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('positions tooltip on top placement', () => {
    const topStep: TutorialStep = { ...step, placement: 'top' };
    render(<TutorialOverlay {...defaultProps} step={topStep} />);
    expect(screen.getByText('テスト説明')).toBeInTheDocument();
  });

  it('positions tooltip on left placement', () => {
    const leftStep: TutorialStep = { ...step, placement: 'left' };
    render(<TutorialOverlay {...defaultProps} step={leftStep} />);
    expect(screen.getByText('テスト説明')).toBeInTheDocument();
  });

  it('positions tooltip on right placement', () => {
    const rightStep: TutorialStep = { ...step, placement: 'right' };
    render(<TutorialOverlay {...defaultProps} step={rightStep} />);
    expect(screen.getByText('テスト説明')).toBeInTheDocument();
  });

  it('ignores non-Tab key in focus trap handler', () => {
    render(<TutorialOverlay {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    const buttons = Array.from(dialog.querySelectorAll('button'));
    buttons[0].focus();
    fireEvent.keyDown(dialog, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('locks body scroll on mount and restores on unmount', () => {
    document.body.style.overflow = 'auto';
    const { unmount } = render(<TutorialOverlay {...defaultProps} />);
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('uses darker overlay opacity (0.75)', () => {
    const { container } = render(<TutorialOverlay {...defaultProps} />);
    const overlayRect = container.querySelector('svg > rect[mask]');
    expect(overlayRect).toHaveAttribute('fill', 'rgba(0,0,0,0.75)');
  });

  // Advancing a step used to throw focus out of the overlay: the effect that
  // tracks `step.target` restored focus to the trigger in its cleanup, so it
  // fired on every step change, while the focus-trap effect had `[]` deps and
  // never put focus back. From step 2 on, focus sat outside an `aria-modal`
  // dialog and the element-level Tab/Escape handlers stopped firing entirely.
  // The two steps must use different targets, or the effect does not re-run
  // and the bug is not reached. See issue #5184.
  describe('advancing a step', () => {
    let secondTarget: HTMLDivElement;
    const stepTwo: TutorialStep = { ...step, target: '[data-tutorial="second-target"]' };

    beforeEach(() => {
      secondTarget = document.createElement('div');
      secondTarget.setAttribute('data-tutorial', 'second-target');
      secondTarget.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 200,
        left: 60,
        width: 120,
        height: 30,
        right: 180,
        bottom: 230,
      });
      document.body.appendChild(secondTarget);
    });

    afterEach(() => {
      secondTarget.remove();
    });

    it('keeps focus inside the overlay', () => {
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      outside.focus();

      const { rerender } = render(<TutorialOverlay {...defaultProps} />);
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);

      rerender(<TutorialOverlay {...defaultProps} step={stepTwo} stepIndex={1} />);
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(outside);

      outside.remove();
    });

    it('still skips on Escape', () => {
      const onSkip = vi.fn();
      const { rerender } = render(<TutorialOverlay {...defaultProps} onSkip={onSkip} />);
      rerender(<TutorialOverlay {...defaultProps} onSkip={onSkip} step={stepTwo} stepIndex={1} />);

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onSkip).toHaveBeenCalledTimes(1);
    });

    it('does not restore focus to the trigger mid-tutorial', () => {
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      outside.focus();

      const { rerender, unmount } = render(<TutorialOverlay {...defaultProps} />);
      rerender(<TutorialOverlay {...defaultProps} step={stepTwo} stepIndex={1} />);
      expect(document.activeElement).not.toBe(outside);

      // Only finishing the tutorial hands focus back.
      unmount();
      expect(document.activeElement).toBe(outside);

      outside.remove();
    });
  });

  it('restores focus on unmount', () => {
    const triggerButton = document.createElement('button');
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    const { unmount } = render(<TutorialOverlay {...defaultProps} />);
    unmount();
    expect(document.activeElement).toBe(triggerButton);
    document.body.removeChild(triggerButton);
  });

  describe('viewport clamping', () => {
    const getTooltipContainer = (container: HTMLElement) =>
      container.querySelector<HTMLDivElement>('[role="dialog"] > div.absolute.z-10');

    it('positions the tooltip using measured dimensions without applying a transform', () => {
      targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 100,
        left: 5,
        width: 200,
        height: 40,
        right: 205,
        bottom: 140,
      });
      const leftStep: TutorialStep = { ...step, placement: 'top' };
      const { container } = render(<TutorialOverlay {...defaultProps} step={leftStep} />);
      const tooltip = getTooltipContainer(container);
      expect(tooltip).not.toBeNull();
      expect(tooltip?.style.left).toBe('105px');
      expect(tooltip?.style.transform).toBe('');
    });

    it('clamps tooltip when overflowing bottom edge', () => {
      // Simulate viewport height
      Object.defineProperty(window, 'innerHeight', { value: 600, writable: true });
      targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 550,
        left: 100,
        width: 200,
        height: 40,
        right: 300,
        bottom: 590,
      });
      const bottomStep: TutorialStep = { ...step, placement: 'bottom' };
      const { container } = render(<TutorialOverlay {...defaultProps} step={bottomStep} />);
      const tooltip = getTooltipContainer(container);
      expect(tooltip).not.toBeNull();
      expect(tooltip?.style.top).toBe(`${window.innerHeight - 8}px`);
    });

    it('clamps tooltip when overflowing right edge', () => {
      Object.defineProperty(window, 'innerWidth', { value: 800, writable: true });
      targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 100,
        left: 700,
        width: 200,
        height: 40,
        right: 900,
        bottom: 140,
      });
      const { container } = render(<TutorialOverlay {...defaultProps} />);
      const tooltip = getTooltipContainer(container);
      expect(tooltip).not.toBeNull();
      expect(tooltip?.style.left).toBe(`${window.innerWidth - 8}px`);
    });

    it('clamps tooltip when overflowing top edge', () => {
      targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 5,
        left: 100,
        width: 200,
        height: 40,
        right: 300,
        bottom: 45,
      });
      const topStep: TutorialStep = { ...step, placement: 'top' };
      const { container } = render(<TutorialOverlay {...defaultProps} step={topStep} />);
      const tooltip = getTooltipContainer(container);
      expect(tooltip).not.toBeNull();
      expect(tooltip?.style.top).toBe('8px');
    });

    it('keeps tooltip at its calculated position within viewport bounds', () => {
      Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true });
      Object.defineProperty(window, 'innerHeight', { value: 768, writable: true });
      targetEl.getBoundingClientRect = vi.fn().mockReturnValue({
        top: 200,
        left: 200,
        width: 200,
        height: 40,
        right: 400,
        bottom: 240,
      });
      const { container } = render(<TutorialOverlay {...defaultProps} />);
      const tooltip = getTooltipContainer(container);
      expect(tooltip).not.toBeNull();
      expect(tooltip?.style.left).toBe('300px');
      expect(tooltip?.style.top).toBe('260px');
    });
  });

  it('recalculates tooltip position when advancing to a step with another target', async () => {
    const secondTarget = document.createElement('div');
    secondTarget.setAttribute('data-tutorial', 'second-position-target');
    secondTarget.getBoundingClientRect = vi.fn().mockReturnValue({ top: 200, left: 250, width: 80, height: 40 });
    document.body.appendChild(secondTarget);
    const offsetWidthSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    const offsetHeightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
    try {
      const { container, rerender } = render(<TutorialOverlay {...defaultProps} />);
      const tooltip = container.querySelector<HTMLDivElement>('[role="dialog"] > div.absolute.z-10');
      await waitFor(() => expect(tooltip?.style.left).toBe('100px'));
      rerender(
        <TutorialOverlay
          {...defaultProps}
          step={{ ...step, target: '[data-tutorial="second-position-target"]', messageKey: '次の説明' }}
          stepIndex={1}
        />,
      );
      await waitFor(() => expect(tooltip?.style.left).toBe('240px'));
    } finally {
      document.body.removeChild(secondTarget);
      offsetWidthSpy.mockRestore();
      offsetHeightSpy.mockRestore();
    }
  });

  it.each(['resize', 'scroll'])('follows the target when a window %s moves it', async (type) => {
    const { container } = render(<TutorialOverlay {...defaultProps} />);
    const tooltip = container.querySelector<HTMLDivElement>('[role="dialog"] > div.absolute.z-10');
    targetEl.getBoundingClientRect = vi.fn().mockReturnValue({ top: 300, left: 400, width: 20, height: 20 });
    fireEvent(window, new Event(type));
    await waitFor(() => expect(tooltip?.style.left).toBe('410px'));
  });
});

describe('placeTooltip', () => {
  const size = { width: 100, height: 50 };
  const viewport = { width: 400, height: 300 };
  const rect = { top: 100, left: 120, width: 80, height: 40 };

  it.each([
    ['top', { left: 110, top: 38 }],
    ['bottom', { left: 110, top: 152 }],
    ['left', { left: 8, top: 95 }],
    ['right', { left: 212, top: 95 }],
  ] as const)('places tooltip for %s', (placement, expected) => {
    expect(placeTooltip(rect, placement, size, viewport)).toEqual(expected);
  });

  it.each([
    ['top', { top: 0, left: 0, width: 20, height: 20 }, { left: 8, top: 8 }],
    ['bottom', { top: 280, left: 390, width: 20, height: 20 }, { left: 292, top: 242 }],
    ['left', { top: 0, left: 0, width: 20, height: 20 }, { left: 8, top: 8 }],
    ['right', { top: 280, left: 390, width: 20, height: 20 }, { left: 292, top: 242 }],
  ] as const)('clamps %s placement at viewport edges', (placement, edgeRect, expected) => {
    expect(placeTooltip(edgeRect, placement, size, viewport)).toEqual(expected);
  });

  it('anchors oversized tooltip at the viewport top and left margins', () => {
    expect(placeTooltip(rect, 'bottom', { width: 500, height: 400 }, viewport)).toEqual({ left: 8, top: 8 });
  });

  it('centers tooltip when there is no target rect', () => {
    expect(placeTooltip(null, 'bottom', size, viewport)).toEqual({ left: 150, top: 125 });
  });
});

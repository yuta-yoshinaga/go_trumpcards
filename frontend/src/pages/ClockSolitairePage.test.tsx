import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, clocksolitaireApi } from '../api/gameApi';
import { useCliMode } from '../hooks/useCliMode';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, ClockSolitaireCard, ClockSolitaireResponse } from '../types/card';
import { ClockSolitairePage } from './ClockSolitairePage';

vi.mock('../hooks/useCliMode', () => ({
  useCliMode: vi.fn(() => ({
    cliEnabled: false,
    toggleCli: vi.fn(),
    logEntries: [],
    addInput: vi.fn(),
    addOutput: vi.fn(),
    addError: vi.fn(),
    clearLog: vi.fn(),
  })),
}));

const mockUseCliMode = vi.mocked(useCliMode);

vi.mock('../api/gameApi', () => ({
  clocksolitaireApi: { exec: vi.fn() },
  actionLogApi: { clocksolitaire: vi.fn() },
}));

const mockExec = vi.mocked(clocksolitaireApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function makeTestPiles(): ClockSolitaireCard[][] {
  const piles: ClockSolitaireCard[][] = [];
  for (let i = 0; i < 13; i++) {
    const pile: ClockSolitaireCard[] = [];
    for (let j = 0; j < 4; j++) {
      pile.push({ card: card('SPADE', (i % 13) + 1), faceUp: false });
    }
    piles.push(pile);
  }
  piles[12][3].faceUp = true;
  return piles;
}

function makeFaceUpCount(): number[] {
  const fuc = Array(13).fill(0);
  fuc[12] = 1;
  return fuc;
}

const playingState: ClockSolitaireResponse = {
  piles: makeTestPiles(),
  faceUpCount: makeFaceUpCount(),
  phase: 0,
  stepCount: 0,
  currentCard: card('SPADE', 5),
  message: '',
  messageCode: 'clocksolitaire.playing',
};

const gameClearState: ClockSolitaireResponse = {
  ...playingState,
  phase: 1,
  stepCount: 48,
  currentCard: undefined,
  messageCode: 'clocksolitaire.gameClear',
  messageParams: { stepCount: '48' },
};

const gameOverState: ClockSolitaireResponse = {
  ...playingState,
  phase: 2,
  stepCount: 30,
  currentCard: undefined,
  messageCode: 'clocksolitaire.gameOver',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue(playingState);
});

afterEach(() => {
  localStorage.removeItem('clocksolitaire:autoPlaySpeed');
});

describe('ClockSolitairePage', () => {
  it('renders all pile labels and progress badges above the clock cards', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    for (let i = 0; i < 13; i++) {
      expect(screen.getByTestId(`clock-pile-label-${i.toString()}`)).toBeVisible();
      expect(screen.getByTestId(`clock-pile-progress-${i.toString()}`)).toBeVisible();
    }
    expect(screen.getByTestId('clock-pile-label-0')).toHaveClass('z-20');
    expect(screen.getByTestId('clock-pile-progress-0')).toHaveClass('z-20');
    expect(screen.getByTestId('clock-pile-progress-11')).toHaveStyle({ top: '8px' });
  });

  it('tightens the clock radius on large desktop and keeps the develop radius at 800px', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    const large = renderWithProviders(<ClockSolitairePage />);
    const largeFace = await screen.findByTestId('clock-face');
    expect(largeFace).toHaveStyle({ width: '430px', height: '480px' });
    large.unmount();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    const desktop = renderWithProviders(<ClockSolitairePage />);
    const desktopFace = await screen.findByTestId('clock-face');
    expect(desktopFace).toHaveStyle({ width: '436px', height: '460px' });
    desktop.unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it('scales pile labels and progress positions with compact and full-size cards', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    const compact = renderWithProviders(<ClockSolitairePage />);
    const compactFace = await screen.findByTestId('clock-face');
    expect(compactFace).toHaveStyle({ width: '410px', height: '450px' });
    expect(screen.getByTestId('clock-pile-label-0')).toHaveStyle({ left: '72.8px' });
    expect(screen.getByTestId('clock-pile-progress-0')).toHaveStyle({ left: '82px' });
    compact.unmount();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    const fullSize = renderWithProviders(<ClockSolitairePage />);
    const fullSizeFace = await screen.findByTestId('clock-face');
    expect(fullSizeFace).toHaveStyle({ width: '430px', height: '480px' });
    expect(screen.getByTestId('clock-pile-label-0')).toHaveStyle({ left: '91px' });
    expect(screen.getByTestId('clock-pile-progress-0')).toHaveStyle({ left: '102.5px' });
    fullSize.unmount();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it.each([
    [640, 60],
    [375, 40],
  ])('keeps pile badge offsets at their original pixel positions at %i px', async (width, cardWidth) => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    const { unmount } = renderWithProviders(<ClockSolitairePage />);
    await screen.findByTestId('clock-face');

    const posX = Math.cos(-Math.PI / 3);
    expect(screen.getByTestId('clock-pile-label-0')).toHaveStyle({ left: `${cardWidth / 2 + posX * 82}px` });
    expect(screen.getByTestId('clock-pile-progress-0')).toHaveStyle({ left: `${cardWidth / 2 + posX * 105}px` });

    unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it('fits the clock face to narrow viewports and updates after resizing', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
    const { unmount } = renderWithProviders(<ClockSolitairePage />);
    const face = await screen.findByTestId('clock-face');
    await waitFor(() => expect(face).toHaveStyle({ width: '288px' }));

    act(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
      window.dispatchEvent(new Event('resize'));
    });
    await waitFor(() => expect(face).toHaveStyle({ width: '368px' }));
    unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('renders heading', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  it('renders step count', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText(/ステップ数/)).toBeInTheDocument());
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<ClockSolitairePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('renders the hint toggle inside the settings panel', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText('設定')).toBeInTheDocument());
    expect(screen.getByLabelText('ヒント表示')).toBeInTheDocument();
  });

  it('shows game clear phase name', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('ゲームクリア'));
  });

  it('mirrors the resolved message in a polite live region', async () => {
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('role', 'status');
    await waitFor(() => expect(live).toHaveTextContent('プレイ中'));
  });

  it('announces the game-clear result (with step count) in the live region', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    await waitFor(() => expect(live).toHaveTextContent('ゲームクリア'));
    expect(live.textContent).toMatch(/48/);
  });

  it('falls back to the raw message when there is no messageCode', async () => {
    mockExec.mockResolvedValue({ ...playingState, messageCode: undefined, message: 'カスタムメッセージ' });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    await waitFor(() => expect(live).toHaveTextContent('カスタムメッセージ'));
  });

  it('falls back to the raw message when the messageCode has no translation', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      messageCode: 'clocksolitaire.unknownCode',
      message: '生メッセージ',
    });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    await waitFor(() => expect(live).toHaveTextContent('生メッセージ'));
  });

  it('shows game over phase name', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('ゲームオーバー'));
  });

  it('renders clock position labels', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.getByText('6')).toBeInTheDocument();
  });

  it('renders center K label', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText('K')).toBeInTheDocument());
  });

  it('renders current card section when playing', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText('手持ちカード')).toBeInTheDocument());
  });

  it('does not render current card section when game over', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('ゲームオーバー'));
    expect(screen.queryByText('手持ちカード')).not.toBeInTheDocument();
  });

  it('renders face-up count for piles', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getAllByText('0/4').length).toBeGreaterThan(0));
  });

  it('renders playing phase indicator', async () => {
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('プレイ中'));
  });

  it('renders CLI terminal when CLI mode is enabled', async () => {
    mockUseCliMode.mockReturnValue({
      cliEnabled: true,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput: vi.fn(),
      addError: vi.fn(),
      clearLog: vi.fn(),
    });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
    expect(screen.queryByText('手持ちカード')).not.toBeInTheDocument();
  });

  // Helper: the CLI-mode test above leaves `mockUseCliMode` returning `cliEnabled: true`
  // because vi.clearAllMocks() only clears call history, not the implementation. Restore
  // the default cliEnabled: false at the top of each remaining test so the clock face renders.
  const restoreCliModeDefault = (): void => {
    mockUseCliMode.mockReturnValue({
      cliEnabled: false,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput: vi.fn(),
      addError: vi.fn(),
      clearLog: vi.fn(),
    });
  };

  it('marks the matching hour pile as the flight target while a 1-12 card is waiting', async () => {
    restoreCliModeDefault();
    // playingState already has currentCard = ♠5, so the 5 o'clock pile (index 4) should be the
    // single flight target. Other piles must not carry the data attribute.
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText(/ステップ数/)).toBeInTheDocument());
    const targets = document.querySelectorAll('[data-flight-target="true"]');
    expect(targets).toHaveLength(1);
    const target = targets[0] as HTMLElement;
    expect(target.className).toContain('ring-ds-warning');
    expect(target.className).toContain('animate-pulse');
  });

  it('marks the center K pile as the flight target when a King is waiting', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue({ ...playingState, currentCard: card('SPADE', 13) });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText(/ステップ数/)).toBeInTheDocument());
    const targets = document.querySelectorAll('[data-flight-target="true"]');
    // Only the center K pile should match for value=13.
    expect(targets).toHaveLength(1);
    expect((targets[0] as HTMLElement).className).toContain('ring-ds-warning');
  });

  it('marks the center pile as the flight target before the first card is drawn', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue({ ...playingState, currentCard: undefined });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByText(/ステップ数/)).toBeInTheDocument());
    const targets = document.querySelectorAll('[data-flight-target="true"]');
    expect(targets).toHaveLength(1);
    expect((targets[0] as HTMLElement).className).toContain('ring-ds-warning');
    expect(targets[0].parentElement).toHaveAttribute('data-tutorial', 'clock-center');
  });

  it('renders no flight target after the game ends without a current card', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('ゲームオーバー'));
    expect(document.querySelectorAll('[data-flight-target="true"]')).toHaveLength(0);
  });

  it('autoplay auto-advances via repeated step calls and stops at game clear', async () => {
    restoreCliModeDefault();
    vi.useFakeTimers();
    try {
      // reset (mount) → playing, then two client-driven steps; the second clears the game.
      mockExec
        .mockReset()
        .mockResolvedValueOnce(playingState) // reset on mount
        .mockResolvedValueOnce(playingState) // step 1
        .mockResolvedValueOnce(gameClearState) // step 2 → game clear
        .mockResolvedValue(gameClearState);
      renderWithProviders(<ClockSolitairePage />);
      // Flush the mount reset.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByTestId('cs-autoplay-button'));
      // Two normal-speed ticks (450ms each) place two cards, then the game clears.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(450);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(450);
      });
      // Any further ticks must not fire more steps once the game has ended.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      const stepCalls = mockExec.mock.calls.filter(([cmd]) => cmd === 'step');
      expect(stepCalls).toHaveLength(2);
      // Client-driven autoplay never hits the single-shot server command.
      expect(mockExec).not.toHaveBeenCalledWith('autoplay');
    } finally {
      vi.useRealTimers();
    }
  });

  it('faster speed shortens the auto-advance interval', async () => {
    restoreCliModeDefault();
    vi.useFakeTimers();
    try {
      mockExec.mockReset().mockResolvedValue(playingState);
      renderWithProviders(<ClockSolitairePage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      // Switch to fast (150ms delay) before starting autoplay.
      fireEvent.change(screen.getByTestId('autoplay-speed-select'), { target: { value: 'fast' } });
      fireEvent.click(screen.getByTestId('cs-autoplay-button'));
      // 150ms is enough at fast speed but would be too short at the 450ms normal delay.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
      expect(mockExec).toHaveBeenCalledWith('step');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the animation speed selector persisted to localStorage', async () => {
    restoreCliModeDefault();
    renderWithProviders(<ClockSolitairePage />);
    const select = (await screen.findByTestId('autoplay-speed-select')) as HTMLSelectElement;
    expect(select.value).toBe('normal');
    fireEvent.change(select, { target: { value: 'slow' } });
    expect(select.value).toBe('slow');
    expect(localStorage.getItem('clocksolitaire:autoPlaySpeed')).toBe('slow');
  });

  it('toggles the autoplay button label and disables step while autoplaying', async () => {
    restoreCliModeDefault();
    vi.useFakeTimers();
    try {
      mockExec.mockReset().mockResolvedValue(playingState);
      renderWithProviders(<ClockSolitairePage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      const autoBtn = screen.getByTestId('cs-autoplay-button');
      expect(autoBtn).toHaveTextContent('オートプレイ');
      expect(screen.getByTestId('cs-step-button')).not.toBeDisabled();
      fireEvent.click(autoBtn);
      expect(autoBtn).toHaveTextContent('停止');
      expect(autoBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('cs-step-button')).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('disables the undo button when canUndo is false', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue({ ...playingState, canUndo: false });
    renderWithProviders(<ClockSolitairePage />);
    const undoBtn = await screen.findByTestId('cs-undo-button');
    expect(undoBtn).toBeDisabled();
  });

  it('enables the undo button and dispatches undo on click', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue({ ...playingState, canUndo: true });
    renderWithProviders(<ClockSolitairePage />);
    const undoBtn = await screen.findByTestId('cs-undo-button');
    await waitFor(() => expect(undoBtn).not.toBeDisabled());
    fireEvent.click(undoBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('undo'));
  });

  it('shows an enabled undo button after game over so the last move can be reverted', async () => {
    restoreCliModeDefault();
    mockExec.mockResolvedValue({ ...gameOverState, canUndo: true });
    renderWithProviders(<ClockSolitairePage />);
    const undoBtn = await screen.findByTestId('cs-undo-button');
    await waitFor(() => expect(undoBtn).not.toBeDisabled());
    // The step/autoplay controls are hidden once the game has ended.
    expect(screen.queryByTestId('cs-step-button')).not.toBeInTheDocument();
  });

  it('announces where the drawn card is heading', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue({ ...playingState, currentCard: { design: 'SPADE', value: 3 } });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('cs-live-region')).toHaveTextContent(/3時/));
  });

  it('announces the moved card and returned current card after undo', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, currentCard: card('SPADE', 5) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, canUndo: false, currentCard: card('SPADE', 5) });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5'));
    expect(live).toHaveTextContent('5時');
    expect(live).not.toHaveTextContent('♥ 3');
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(live).toHaveTextContent('移動を取り消しました'));
    expect(live).toHaveTextContent('手持ちカードは♠ 5です');
  });

  it('announces CLI undo commands', async () => {
    mockUseCliMode.mockReturnValue({
      cliEnabled: true,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput: vi.fn(),
      addError: vi.fn(),
      clearLog: vi.fn(),
    });
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 2, canUndo: true, currentCard: card('DIAMOND', 7) })
      .mockResolvedValueOnce({ ...playingState, canUndo: false, currentCard: card('SPADE', 5) });
    renderWithProviders(<ClockSolitairePage />);
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'step' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.change(input, { target: { value: 'undo' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('undo'));
  });

  it('handles a CLI log command without treating it as undo', async () => {
    const addOutput = vi.fn();
    mockUseCliMode.mockReturnValue({
      cliEnabled: true,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput,
      addError: vi.fn(),
      clearLog: vi.fn(),
    });
    mockExec.mockReset().mockResolvedValueOnce(playingState);
    vi.mocked(actionLogApi.clocksolitaire).mockResolvedValueOnce({ entries: [] });
    renderWithProviders(<ClockSolitairePage />);
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'log' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(addOutput).toHaveBeenCalledWith('棋譜はありません。'));
    expect(mockExec).not.toHaveBeenCalledWith('log');
    expect(screen.queryByText('移動を取り消しました')).not.toBeInTheDocument();
  });

  it('announces both consecutive undos without throwing', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, currentCard: card('SPADE', 5) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 2, canUndo: true, currentCard: card('DIAMOND', 7) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, canUndo: false, currentCard: card('SPADE', 5) });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');

    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♥ 3を3時の山に配置しました'));
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(live).toHaveTextContent('手持ちカードは♥ 3です'));
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(live).toHaveTextContent('移動を取り消しました。手持ちカードは♠ 5です。'));
  });

  it('announces an undo without a current card when none is returned', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, currentCard: card('SPADE', 5) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, canUndo: false, currentCard: undefined });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');

    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(live).toHaveTextContent('移動を取り消しました。'));
    expect(live).not.toHaveTextContent('手持ちカードは');
  });

  it('does not announce success when undo leaves the step count unchanged', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, currentCard: card('SPADE', 5) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('undo'));
    expect(live).not.toHaveTextContent('移動を取り消しました');
  });

  it('does not announce an undo after resetting when an undo leaves the step count unchanged', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce(playingState)
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce(playingState);
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');

    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(await screen.findByTestId('cs-undo-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('undo'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: '確認' }));

    await waitFor(() => expect(live).not.toHaveTextContent('移動を取り消しました'));
  });

  it('announces the center pile when the moved card is a king', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce({ ...playingState, currentCard: card('SPADE', 13) })
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, currentCard: card('HEART', 3) });
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ Kを中央（K）の山に配置しました'));
  });

  it('clears the step announcement after reset', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce(playingState)
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce(playingState);
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: '確認' }));
    await waitFor(() => expect(live).not.toHaveTextContent('♠ 5を5時の山に配置しました'));
  });

  it('does not announce an undo when resetting after one move', async () => {
    restoreCliModeDefault();
    mockExec
      .mockReset()
      .mockResolvedValueOnce(playingState)
      .mockResolvedValueOnce({ ...playingState, stepCount: 1, canUndo: true, currentCard: card('HEART', 3) })
      .mockResolvedValueOnce(playingState);
    renderWithProviders(<ClockSolitairePage />);
    const live = await screen.findByTestId('cs-live-region');
    fireEvent.click(await screen.findByTestId('cs-step-button'));
    await waitFor(() => expect(live).toHaveTextContent('♠ 5を5時の山に配置しました'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: '確認' }));
    await waitFor(() => expect(live).not.toHaveTextContent('移動を取り消しました'));
  });

  it('announces the centre pile for a king', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue({ ...playingState, currentCard: { design: 'SPADE', value: 13 } });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('cs-live-region')).toHaveTextContent(/中央/));
  });
});

// #5523: 「あと何山で揃うか」は CLI ターミナルを開いたときだけ見える計算だった。
describe('ClockSolitairePage progress', () => {
  it('names each clock pile and the centre pile with position and progress', async () => {
    const fuc = Array(13).fill(0);
    fuc[0] = 4;
    fuc[11] = 2;
    fuc[12] = 3;
    mockExec.mockResolvedValue({ ...playingState, faceUpCount: fuc });
    renderWithProviders(<ClockSolitairePage />);

    const completedPile = await screen.findByText('1時の山、表向き4枚、完成');
    const incompletePile = screen.getByText('12時の山、表向き2枚、未完成');
    const centerPile = screen.getByText('中央のKの山、表向き3枚、未完成');
    expect(completedPile.closest('fieldset')).toBeInTheDocument();
    expect(incompletePile.closest('fieldset')).toBeInTheDocument();
    expect(centerPile.closest('fieldset')).toBeInTheDocument();
  });

  it('shows how many piles are finished in the header', async () => {
    mockExec.mockResolvedValue(playingState); // 1枚だけ表なので完成 0
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('clock-completed')).toHaveTextContent('完成: 0/13'));
  });

  it('counts a pile only once all four cards are up', async () => {
    const fuc = Array(13).fill(0);
    fuc[0] = 4;
    fuc[1] = 4;
    fuc[2] = 3; // あと1枚 -- 数に入れない
    mockExec.mockResolvedValue({ ...playingState, faceUpCount: fuc });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('clock-completed')).toHaveTextContent('完成: 2/13'));
  });

  it('reads 13/13 on a clear', async () => {
    mockExec.mockResolvedValue({ ...gameClearState, faceUpCount: Array(13).fill(4) });
    renderWithProviders(<ClockSolitairePage />);
    await waitFor(() => expect(screen.getByTestId('clock-completed')).toHaveTextContent('完成: 13/13'));
  });
});

// 山の札はすべて同じ数字（山のラベル）なので、1枚ずつ見分ける手がかりはスート
// だけ。CUI は4枚を1枚ずつ出しているのに、Web は完成するまで裏面1枚しか出して
// いなかった (#6317)。
describe('ClockSolitairePage face-up cards inside a pile', () => {
  /** Pile 0 with `n` of its four cards turned up, each a different suit. */
  const pileWithFaceUp = (n: number): ClockSolitaireResponse => {
    const piles = makeTestPiles();
    const suits: CardDesign[] = ['SPADE', 'HEART', 'DIAMOND', 'CLOVER'];
    piles[0] = suits.map((design, j) => ({ card: card(design, 1), faceUp: j < n }));
    const fuc = makeFaceUpCount();
    fuc[0] = n;
    return { ...playingState, piles, faceUpCount: fuc };
  };

  it('names every suit already turned up, not just the count', async () => {
    mockExec.mockResolvedValue(pileWithFaceUp(2));
    renderWithProviders(<ClockSolitairePage />);
    const suits = await screen.findByTestId('clock-pile-suits-0');
    expect(suits).toHaveTextContent('♠');
    expect(suits).toHaveTextContent('♥');
    // Still face down, so they must not be announced as turned up.
    expect(suits).not.toHaveTextContent('♦');
    expect(suits).not.toHaveTextContent('♣');
  });

  // 否定コントロール: 1枚も表になっていない山は何も主張してはいけない。
  it('says nothing about a pile with no face-up card', async () => {
    mockExec.mockResolvedValue(pileWithFaceUp(0));
    renderWithProviders(<ClockSolitairePage />);
    await screen.findByTestId('clock-completed');
    expect(screen.queryByTestId('clock-pile-suits-0')).not.toBeInTheDocument();
  });

  it('keeps the n/4 badge next to the suits', async () => {
    mockExec.mockResolvedValue(pileWithFaceUp(3));
    renderWithProviders(<ClockSolitairePage />);
    const suits = await screen.findByTestId('clock-pile-suits-0');
    expect(suits.parentElement).toHaveTextContent('3/4');
  });

  it('covers the centre pile too', async () => {
    mockExec.mockResolvedValue(playingState); // fixture turns up one centre card
    renderWithProviders(<ClockSolitairePage />);
    expect(await screen.findByTestId('clock-pile-suits-12')).toHaveTextContent('♠');
  });

  // 中央の山も、1枚も表になっていなければ黙っていなければならない。
  it('says nothing about an untouched centre pile', async () => {
    const piles = makeTestPiles();
    piles[12][3].faceUp = false;
    const fuc = Array(13).fill(0);
    mockExec.mockResolvedValue({ ...playingState, piles, faceUpCount: fuc });
    renderWithProviders(<ClockSolitairePage />);
    await screen.findByTestId('clock-completed');
    expect(screen.queryByTestId('clock-pile-suits-12')).not.toBeInTheDocument();
  });
});

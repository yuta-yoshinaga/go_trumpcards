import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { montecarloApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, MonteCarloBoardCell, MonteCarloResponse } from '../types/card';
import { MonteCarloPage } from './MonteCarloPage';

vi.mock('../api/gameApi', () => ({
  montecarloApi: { exec: vi.fn() },
  actionLogApi: { montecarlo: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

const mockExec = vi.mocked(montecarloApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });
const empty: MonteCarloBoardCell = { card: null };

function emptyBoard(): MonteCarloBoardCell[][] {
  return Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ({ ...empty })));
}

function boardWithPair(): MonteCarloBoardCell[][] {
  const b = emptyBoard();
  b[0][0] = { card: card('SPADE', 7) };
  b[0][1] = { card: card('HEART', 7) };
  b[2][2] = { card: card('CLOVER', 5) };
  return b;
}

const playingState: MonteCarloResponse = {
  board: boardWithPair(),
  phase: 0,
  stockCount: 27,
  removedCount: 0,
  dealCount: 0,
  removablePairs: 1,
  canUndo: false,
  isStalemate: false,
  message: '',
  messageCode: 'montecarlo.playing',
};

const gameClearState: MonteCarloResponse = {
  ...playingState,
  phase: 1,
  stockCount: 0,
  removedCount: 52,
  dealCount: 5,
  messageCode: 'montecarlo.gameClear',
  messageParams: { dealCount: '5', removedCount: '52' },
};

const gameOverState: MonteCarloResponse = {
  ...playingState,
  phase: 2,
  messageCode: 'montecarlo.gameOver',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() });
  localStorage.clear();
  mockExec.mockResolvedValue(playingState);
});

afterEach(() => {
  localStorage.removeItem('cli-mode-montecarlo');
});

describe('MonteCarloPage', () => {
  it('shows editable settings while the CLI terminal is active', async () => {
    const setHintEnabled = vi.fn();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled });
    renderWithProviders(<MonteCarloPage />);
    await screen.findByTestId('mc-cell-0-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setHintEnabled).toHaveBeenCalledWith(true);
    localStorage.removeItem('cli-mode-montecarlo');
  });

  it('shows the terminal when CLI mode is enabled', async () => {
    renderWithProviders(<MonteCarloPage />);
    await screen.findByTestId('mc-cell-0-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    expect(screen.queryByTestId('mc-board')).not.toBeInTheDocument();
  });

  it('dispatches p coordinates through the same remove arguments as the board buttons', async () => {
    renderWithProviders(<MonteCarloPage />);
    await screen.findByTestId('mc-cell-0-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(input, { target: { value: 'p 0 1' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('remove', 0, 0, 0, 1));
  });

  it('matches the large desktop placeholder height to the rendered cards', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    mockExec.mockResolvedValue({ ...playingState, board: emptyBoard() });
    try {
      renderWithProviders(<MonteCarloPage />);
      const placeholder = await screen.findByTestId('mc-cell-0-0');
      expect(placeholder.firstElementChild).toHaveStyle({ width: '80px', height: '120px' });
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('uses 80px cards on large desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    try {
      renderWithProviders(<MonteCarloPage />);
      const cell = await screen.findByTestId('mc-cell-0-0');
      expect(cell.querySelector('img')).toHaveStyle({ width: '80px' });
      expect(screen.getByTestId('mc-board')).toHaveStyle({ gridTemplateColumns: 'repeat(5, 80px)' });
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('keeps develop card sizing at 800px', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 800 });
    try {
      renderWithProviders(<MonteCarloPage />);
      const cell = await screen.findByTestId('mc-cell-0-0');
      expect(cell.querySelector('img')).toHaveStyle({ width: '60px' });
      expect(screen.getByTestId('mc-board')).toHaveStyle({ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' });
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('renders heading', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the pair selection instructions while spotlighting the board', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(/5×5のグリッド/));
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(
        '1枚目をクリック → 隣接する同ランクの2枚目をクリックすると、両方が消えます。',
      ),
    );
    expect(document.querySelector('[data-tutorial="mc-board"]')).toBeInTheDocument();
  });

  it('shows stock and removed counts in the header', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getAllByText(/27/).length).toBeGreaterThan(0));
    expect(screen.getByText(/0\/52/)).toBeInTheDocument();
  });

  it('renders 5x5 grid with filled cells as buttons', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getByTestId('mc-cell-0-0')).toBeInTheDocument());
    expect(screen.getByTestId('mc-cell-4-4')).toBeInTheDocument();
  });

  it('clicking a filled cell selects it; clicking again deselects', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    const cell00 = screen.getByTestId('mc-cell-0-0');
    expect(cell00).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cell00);
    expect(cell00.className).toContain('ring-ds-accent');
    // Selection state is exposed via aria-pressed, and the prompt announces the card.
    expect(cell00).toHaveAttribute('aria-pressed', 'true');
    const prompt = screen.getByTestId('mc-prompt');
    expect(prompt).toHaveAttribute('aria-live', 'polite');
    // Selecting the first card switches the (aria-live) prompt to the second-pick guidance.
    expect(prompt.textContent).toMatch(/隣接/);
    fireEvent.click(cell00);
    expect(cell00).toHaveAttribute('aria-pressed', 'false');
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('clicking two adjacent filled cells fires remove command', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 0, 0, 1));
  });

  it('shows the removal toast only after a successful server response', async () => {
    let resolveRemove!: (response: MonteCarloResponse) => void;
    mockExec.mockImplementation((...args) => {
      if (args[0] === 'remove')
        return new Promise((resolve) => {
          resolveRemove = resolve;
        });
      return Promise.resolve(playingState);
    });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const announcement = screen.getByTestId('mc-pair-announcement');
    expect(announcement).toHaveAttribute('role', 'status');
    expect(announcement).toHaveAttribute('aria-live', 'polite');
    expect(announcement).toBeEmptyDOMElement();
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 0, 0, 1));
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
    await act(async () => resolveRemove(playingState));
    expect(screen.getByTestId('mc-pair-toast')).toHaveAttribute('aria-hidden', 'true');
    expect(announcement).toHaveTextContent('ペアを除去しました！');
  });

  it('does not show the removal toast when the server rejects the pair', async () => {
    mockExec.mockResolvedValue({ ...playingState, message: 'rejected', messageCode: '' });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 0, 0, 1));
    await flushPendingDispatch();
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
    expect(screen.getByTestId('mc-pair-announcement')).toBeEmptyDOMElement();
  });

  it('moves focus to a remaining card after a pair is removed', async () => {
    const afterRemoval = emptyBoard();
    afterRemoval[1][1] = { card: card('SPADE', 3) };
    mockExec.mockImplementation((...args) =>
      Promise.resolve(args[0] === 'remove' ? { ...playingState, board: afterRemoval, removedCount: 2 } : playingState),
    );
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(screen.getByTestId('mc-cell-1-1')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('mc-cell-1-1')).toHaveFocus());
  });

  it('returns focus to the first card when pair removal is rejected', async () => {
    mockExec.mockResolvedValue({ ...playingState, message: 'rejected', messageCode: '' });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(screen.getByTestId('mc-cell-0-0')).toHaveFocus());
  });

  it('moves focus to Deal when no cards remain after removal', async () => {
    mockExec.mockImplementation((...args) =>
      Promise.resolve(
        args[0] === 'remove' ? { ...playingState, board: emptyBoard(), stockCount: 4, removedCount: 4 } : playingState,
      ),
    );
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(screen.getByTestId('mc-deal-button')).toHaveFocus());
  });

  it('does not show the removal toast when the selected pair is locally invalid', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const first = screen.getByTestId('mc-cell-0-0');
    const nonAdjacent = screen.getByTestId('mc-cell-2-2');
    await waitFor(() => expect(first).toBeEnabled());
    fireEvent.click(first);
    // Invoke the cell handler directly to exercise its local-invalid-pair path
    // even though the UI disables non-matching targets after selection.
    const propsKey = Object.keys(nonAdjacent).find((key) => key.startsWith('__reactProps$'));
    expect(propsKey).toBeDefined();
    if (!propsKey) throw new Error('React cell props not found');
    const props = (nonAdjacent as unknown as Record<string, { onClick: () => void }>)[propsKey];
    act(() => props.onClick());
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 0, 2, 2));
    await flushPendingDispatch();
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
  });

  it('does not show the removal toast when the remove request fails', async () => {
    mockExec.mockImplementation((...args) =>
      args[0] === 'remove' ? Promise.reject(new Error('network error')) : Promise.resolve(playingState),
    );
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    fireEvent.click(screen.getByTestId('mc-cell-0-0'));
    fireEvent.click(screen.getByTestId('mc-cell-0-1'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
    expect(screen.getByTestId('mc-cell-0-0')).toHaveAttribute('aria-pressed', 'false');
  });

  it('deal button fires deal command', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('mc-deal-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('deal'));
  });

  it('giveup button opens a confirm dialog and only dispatches giveup after confirm', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ギブアップ' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('giveup');
    expect(screen.getByText('投了確認')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('giveup'));
  });

  it('undo button is disabled when canUndo is false', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
  });

  it('undo button fires undo when canUndo is true', async () => {
    mockExec.mockResolvedValue({ ...playingState, canUndo: true });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    screen.getByRole('button', { name: '元に戻す' }).click();
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('undo'));
  });

  it('shows game clear celebration', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getAllByText(/ゲームクリア/).length).toBeGreaterThan(0));
  });

  it('shows game over phase', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getAllByText(/ゲームオーバー/).length).toBeGreaterThan(0));
  });

  it('shows error alert when API fails on mount', async () => {
    mockExec.mockRejectedValue(new Error('network error'));
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('flags adjacent same-rank cell with pulsing success ring after selecting', async () => {
    // boardWithPair: [0][0] = ♠7, [0][1] = ♥7 — clicking [0][0] should mark [0][1] as a pair match.
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.click(screen.getByTestId('mc-cell-0-0'));

    const partner = screen.getByTestId('mc-cell-0-1');
    expect(partner).toHaveAttribute('data-pair-match', 'true');
    expect(partner.className).toContain('ring-ds-success');
    expect(partner.className).toContain('animate-pulse');
  });

  it('dims adjacent cells with a different rank instead of ringing them', async () => {
    // Build a board where two adjacent cells (0,0) and (1,0) hold different ranks.
    const board = emptyBoard();
    board[0][0] = { card: card('SPADE', 7) };
    board[1][0] = { card: card('HEART', 9) };
    mockExec.mockResolvedValue({ ...playingState, board });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.click(screen.getByTestId('mc-cell-0-0'));

    const neighbor = screen.getByTestId('mc-cell-1-0');
    expect(neighbor).not.toHaveAttribute('data-pair-match');
    expect(neighbor).toHaveAttribute('data-dimmed', 'true');
    expect(neighbor.className).toContain('opacity-40');
    expect(neighbor.className).not.toContain('animate-pulse');
  });

  it('follows the server removable-pair count when it disagrees with the board', async () => {
    mockExec.mockResolvedValue({ ...playingState, removablePairs: 0 });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const counter = screen.getByTestId('mc-removable-count');
    expect(counter.textContent).toContain('0');
    expect(counter).toHaveAttribute('data-removable-zero', 'true');
    expect(counter.className).toContain('text-ds-warning');
    expect(screen.getByTestId('mc-deal-button').className).toContain('ring-ds-warning');
  });

  it('dims non-adjacent filled cells once a first card is selected, leaving the selection lit', async () => {
    // boardWithPair has ♠7 at (0,0), ♥7 at (0,1) (a match) and ♣5 at (2,2) (far away).
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    // Nothing dimmed before a selection.
    expect(screen.getByTestId('mc-cell-2-2')).not.toHaveAttribute('data-dimmed');

    fireEvent.click(screen.getByTestId('mc-cell-0-0'));

    const far = screen.getByTestId('mc-cell-2-2');
    expect(far).toHaveAttribute('data-dimmed', 'true');
    expect(far.className).toContain('opacity-40');
    // The selected card and the matching pair are not dimmed.
    expect(screen.getByTestId('mc-cell-0-0')).not.toHaveAttribute('data-dimmed');
    expect(screen.getByTestId('mc-cell-0-1')).not.toHaveAttribute('data-dimmed');
    // Empty cells are never dimmed (the `filled` guard short-circuits).
    expect(screen.getByTestId('mc-cell-4-4')).not.toHaveAttribute('data-dimmed');
  });

  it('announces matching candidates and invalid targets in cell labels only after selection', async () => {
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    expect(screen.getByTestId('mc-cell-0-1')).toHaveAttribute('aria-label', '♥ 7 (行0、列1)');
    expect(screen.getByTestId('mc-cell-2-2')).toHaveAttribute('aria-label', '♣ 5 (行2、列2)');
    expect(screen.getByTestId('mc-cell-4-4')).toHaveAttribute('aria-label', '空 (行4、列4)');

    fireEvent.click(screen.getByTestId('mc-cell-0-0'));

    expect(screen.getByTestId('mc-cell-0-1')).toHaveAttribute('aria-label', '♥ 7 (一致候補) (行0、列1)');
    expect(screen.getByTestId('mc-cell-2-2')).toHaveAttribute('aria-label', '♣ 5 (対象外) (行2、列2)');
    expect(screen.getByTestId('mc-cell-2-2')).toBeDisabled();
  });

  it('rings the hint-suggested cells with the warning color when a hint is active', async () => {
    // boardWithPair: ♠7 at (0,0), ♥7 at (0,1) — the removable pair the hint points at.
    vi.mocked(useGameHint).mockReturnValue({
      hint: { targetAction: 'remove-0-0-0-1' },
      hintEnabled: true,
      setHintEnabled: vi.fn(),
    } as unknown as ReturnType<typeof useGameHint>);
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    expect(screen.getByTestId('mc-cell-0-0').className).toContain('ring-ds-warning');
    expect(screen.getByTestId('mc-cell-0-1').className).toContain('ring-ds-warning');
  });

  it('shows the removable-pair counter with the current board pair count', async () => {
    // boardWithPair has exactly one removable pair (♠7 at (0,0), ♥7 at (0,1)).
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const counter = screen.getByTestId('mc-removable-count');
    expect(counter.textContent).toContain('1');
    // With a removable pair available the counter is not in the warning state.
    expect(counter).not.toHaveAttribute('data-removable-zero');
    expect(counter.className).toContain('text-ds-text-muted');
    // Deal button is not urged when a pair is still removable.
    expect(screen.getByTestId('mc-deal-button').className).not.toContain('ring-ds-warning');
  });

  it('warns and urges Deal when no removable pairs remain', async () => {
    // Two adjacent cards of different ranks — no removable pair on the board.
    const board = emptyBoard();
    board[0][0] = { card: card('SPADE', 7) };
    board[0][1] = { card: card('HEART', 9) };
    mockExec.mockResolvedValue({ ...playingState, board, removablePairs: 0 });
    renderWithProviders(<MonteCarloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const counter = screen.getByTestId('mc-removable-count');
    expect(counter.textContent).toContain('0');
    expect(counter).toHaveAttribute('data-removable-zero', 'true');
    expect(counter.className).toContain('text-ds-warning');
    // The Deal button gets the warning ring to prompt the player.
    expect(screen.getByTestId('mc-deal-button').className).toContain('ring-ds-warning');
  });

  it('lifts a matching adjacent pair candidate and shows a transient success toast on removal', async () => {
    vi.useFakeTimers();
    try {
      const board = emptyBoard();
      board[0][0] = { card: card('SPADE', 7) };
      board[1][0] = { card: card('HEART', 7) }; // adjacent, same rank
      mockExec.mockResolvedValue({ ...playingState, board });
      renderWithProviders(<MonteCarloPage />);
      // Use vi.waitFor (not RTL waitFor) here: RTL's waitFor relies on real timers
      // and would hang under vi.useFakeTimers().
      await vi.waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

      fireEvent.click(screen.getByTestId('mc-cell-0-0'));
      const match = screen.getByTestId('mc-cell-1-0');
      expect(match).toHaveAttribute('data-pair-match', 'true');
      expect(match.className).toContain('-translate-y-1');

      // Removing the valid pair flashes the toast, which auto-dismisses after 1s.
      fireEvent.click(match);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByTestId('mc-pair-toast')).toBeInTheDocument();
      expect(screen.getByTestId('mc-pair-announcement')).toHaveTextContent('ペアを除去しました！');
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
      // The live region empties with the toast so the next removal is announced again.
      expect(screen.getByTestId('mc-pair-announcement')).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });
});

// **山札が尽きたら「配る」は押せない (#4796)。**姉妹の Wasp / Spiderette は
// stockCount === 0 を明示的にガードしている。ドメインも「隣接ペアなし かつ
// 山札0 かつ 圧縮の余地なし」で手詰まりと判定するので、この状態は実際に起きる。
describe('MonteCarloPage deal guard', () => {
  it('disables the deal button once the stock is empty', async () => {
    mockExec.mockResolvedValue({ ...playingState, stockCount: 0 });
    renderWithProviders(<MonteCarloPage />);
    expect(await screen.findByTestId('mc-deal-button')).toBeDisabled();
  });

  it('keeps the deal button live while cards remain', async () => {
    mockExec.mockResolvedValue({ ...playingState, stockCount: 5 });
    renderWithProviders(<MonteCarloPage />);
    expect(await screen.findByTestId('mc-deal-button')).toBeEnabled();
  });

  // **無効な操作を「押せ」と誘導しない。**ペアが無くて山札も無いのは手詰まり
  // であって、配れという合図ではない。
  it('does not ring the deal button when there is nothing left to deal', async () => {
    mockExec.mockResolvedValue({ ...playingState, stockCount: 0, board: [] });
    renderWithProviders(<MonteCarloPage />);
    const button = await screen.findByTestId('mc-deal-button');
    expect(button.className).not.toContain('ring-ds-warning');
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nertzApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { NertzResponse } from '../types/card';
import { NertzPhase } from '../types/phases';
import { NERTZ_COLLISION_FEEDBACK_MS, NertzPage } from './NertzPage';

vi.mock('../api/gameApi', () => ({
  nertzApi: { exec: vi.fn() },
  actionLogApi: { nertz: vi.fn() },
}));

const mockExec = vi.mocked(nertzApi.exec);

const baseConfig = {
  playerCount: 4,
  drawCount: 3,
  targetScore: 100,
  cpuDifficulty: 1,
  cpuTickMoves: 3,
};

const playingState: NertzResponse = {
  foundationMax: 13,
  phase: NertzPhase.PLAYING,
  roundNumber: 1,
  winnerIdx: -1,
  matchWinner: -1,
  moveCount: 0,
  canUndo: false,
  ...baseConfig,
  players: [
    {
      name: 'You',
      isHuman: true,
      deckIdx: 0,
      score: 0,
      nertzSize: 13,
      nertzTop: { design: 'HEART', value: 7 },
      tableau: [
        [{ card: { design: 'SPADE', value: 5 }, faceUp: true }],
        [{ card: { design: 'CLOVER', value: 6 }, faceUp: true }],
        [{ card: { design: 'DIAMOND', value: 9 }, faceUp: true }],
        [{ card: { design: 'HEART', value: 11 }, faceUp: true }],
      ],
      wasteSize: 0,
      stockSize: 35,
    },
    {
      name: 'CPU1',
      isHuman: false,
      deckIdx: 1,
      score: 0,
      nertzSize: 13,
      tableau: [[], [], [], []],
      wasteSize: 0,
      stockSize: 35,
    },
  ],
  foundations: Array.from({ length: 8 }, () => ({ suit: -1, size: 0 })),
  legalTargets: {},
  message: '',
};

const roundEndState: NertzResponse = {
  ...playingState,
  phase: NertzPhase.ROUND_END,
  winnerIdx: 0,
  moveCount: 17,
  canUndo: false,
};

const gameEndState: NertzResponse = {
  ...playingState,
  phase: NertzPhase.GAME_END,
  winnerIdx: 0,
  matchWinner: 0,
  canUndo: false,
};

beforeEach(() => {
  localStorage.clear();
  mockExec.mockResolvedValue(playingState);
});

afterEach(() => {
  mockExec.mockReset();
});

describe('NertzPage', () => {
  it('shows editable settings in CLI mode', async () => {
    renderWithProviders(<NertzPage />);
    await screen.findByRole('button', { name: /CLI/i });
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    const speed = screen.getByTestId('nertz-cpu-speed-select');
    fireEvent.change(speed, { target: { value: 'fast' } });
    expect(speed).toHaveValue('fast');
    localStorage.removeItem('cli-mode-nertz');
  });

  it('hides the playing phase message by code and keeps distinct guidance', async () => {
    mockExec.mockResolvedValue({ ...playingState, messageCode: 'nertz.playing', message: '任意のバックエンド文言' });
    const { unmount } = renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('nertz-message')).not.toBeInTheDocument();

    unmount();
    mockExec.mockResolvedValue({
      ...playingState,
      messageCode: 'nertz.hintAvailable',
      message: 'プレイ中',
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('nertz-message')).toBeInTheDocument());
  });

  it('uses compact foundation slots on mobile and keeps opponent boards in a desktop grid', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const foundation = await screen.findByTestId('nertz-foundation-0');
    expect(foundation.querySelector('span.border-dashed')).toHaveStyle({ width: '24px', height: '34px' });
    expect(foundation).toHaveClass('min-h-11', 'min-w-11');
    expect(screen.getAllByTestId(/^nertz-foundation-/)).toHaveLength(8);
    expect(foundation.closest('[data-tutorial="nertz-foundations"]')?.querySelector('.grid')).toHaveClass(
      'grid-cols-7',
      'sm:flex',
      'sm:flex-wrap',
    );
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
    await waitFor(() =>
      expect(screen.getByTestId('cpu-accordion').querySelector('.grid')).toHaveClass('lg:grid-cols-3'),
    );
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('collapses CPU details on mobile while keeping them in the DOM', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    expect(accordion).toHaveTextContent('CPU1');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps numeric scores visible and collapses score bars on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    const { unmount } = renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const details = await screen.findByTestId('nertz-score-details');
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText('あなた: 0 (13)')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: /あなた/ })).not.toBeVisible();

    unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const desktopDetails = await screen.findByTestId('nertz-score-details');
    await waitFor(() => expect(desktopDetails).toHaveAttribute('open'));
    expect(screen.getByRole('progressbar', { name: /あなた/ })).toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it('renders nertz-kbd-shortcuts when state is loaded', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('nertz-kbd-shortcuts')).toBeInTheDocument());
  });

  it('shows loading message before state arrives', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Loading|読み込み/i)).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('renders the human player with score, tableau, and stock counter', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'ストックを引く、残り35枚' })).toBeInTheDocument();
  });

  it('labels human tableau card buttons with their card, zero-based column, and one-based position in both languages', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('button', { name: 'タブローのカード♠ 5、列0・位置1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'タブローのカード♣ 6、列1・位置1' })).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('en');
    });
    expect(await screen.findByRole('button', { name: 'Tableau card ♠ 5, column 0, position 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tableau card ♣ 6, column 1, position 1' })).toBeInTheDocument();
    await act(async () => {
      await i18n.changeLanguage('ja');
    });
  });

  it('renders each CPU tableau and visible waste card', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      players: [
        playingState.players[0],
        {
          ...playingState.players[1],
          tableau: [
            [{ card: { design: 'SPADE', value: 8 }, faceUp: true }],
            [{ card: { design: 'HEART', value: 9 }, faceUp: true }],
            [],
            [],
          ],
          wasteTop: { design: 'CLOVER', value: 4 },
          wasteSize: 2,
        },
      ],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♠ 8')).toBeInTheDocument());
    expect(screen.getByAltText('♠ 8')).toHaveStyle({ width: '36px' });
    expect(screen.getByTestId('cpu-accordion').querySelector('.lg\\:flex-row')).toBeInTheDocument();
    expect(screen.getByAltText('♥ 9')).toBeInTheDocument();
    expect(screen.getByAltText('♣ 4')).toBeInTheDocument();
    expect(screen.getByText('ウェイスト: 2')).toBeInTheDocument();
    expect(screen.getByText('ストック: 35')).toBeInTheDocument();
  });

  it('selects a tableau card on click and renders empty columns as placeholders', async () => {
    const foundations: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
    // One foundation carries a top card (covers the foundation card-image branch).
    foundations[0] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
    const withEmptyCol = {
      ...playingState,
      foundations,
      players: [
        {
          ...playingState.players[0],
          // A selectable card, an empty column, and a face-down (null) cell.
          tableau: [
            [{ card: { design: 'SPADE' as const, value: 5 }, faceUp: true }],
            [],
            [{ card: null, faceUp: false }],
            [],
          ],
        },
        playingState.players[1],
      ],
    };
    mockExec.mockResolvedValue(withEmptyCol);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const card = await screen.findByAltText('♠ 5');
    // Clicking selects the card (re-renders the AnimatedCard with isSelected=true).
    fireEvent.click(card);
    expect(screen.getByAltText('♠ 5')).toBeInTheDocument();
    // The foundation with a top card shows its image (♥ A).
    expect(screen.getByAltText('♥ A')).toBeInTheDocument();
  });

  it('uses the tableau source key supplied by the server', async () => {
    const state: NertzResponse = {
      ...playingState,
      legalTargets: { 'tableau-0-0': { tableau: [2], foundation: [] } },
      players: [
        {
          ...playingState.players[0],
          tableau: [[{ card: { design: 'SPADE', value: 5 }, faceUp: true }], [], [], []],
        },
        playingState.players[1],
      ],
    };
    mockExec.mockResolvedValue(state);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByAltText('♠ 5'));
    expect(screen.getByTestId('nertz-tableau-col-2')).toHaveAttribute('data-valid-target', 'true');
    expect(screen.getByTestId('nertz-tableau-col-1')).not.toHaveAttribute('data-valid-target');
  });

  it('renders per-player score progress bars scaled to the target score', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      players: [
        { ...playingState.players[0], score: 50 }, // 50 / 100 = 50%
        { ...playingState.players[1], score: 25 }, // 25 / 100 = 25%
      ],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const humanBar = await screen.findByTestId('nertz-scorebar-0');
    const cpuBar = screen.getByTestId('nertz-scorebar-1');
    expect(humanBar).toHaveStyle({ width: '50%' });
    expect(cpuBar).toHaveStyle({ width: '25%' });
    // Human bar is green, CPU bar is the warning accent; both animate only when motion is allowed.
    expect(humanBar.className).toContain('bg-ds-success');
    expect(cpuBar.className).toContain('bg-ds-warning');
    expect(humanBar.className).toContain('motion-safe:transition-[width]');
  });

  it('clamps the score bar to 0% for negative scores', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      players: [{ ...playingState.players[0], score: -20 }, playingState.players[1]],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('nertz-scorebar-0')).toHaveStyle({ width: '0%' });
  });

  it('renders a 0% bar when targetScore is not positive', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      targetScore: 0, // guard against divide-by-zero → 0% width
      players: [{ ...playingState.players[0], score: 10 }, playingState.players[1]],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('nertz-scorebar-0')).toHaveStyle({ width: '0%' });
  });

  it('caps the score bar at 100% when the score exceeds the target', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      players: [{ ...playingState.players[0], score: 150 }, playingState.players[1]], // > targetScore 100
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('nertz-scorebar-0')).toHaveStyle({ width: '100%' });
  });

  it('clicking the stock dispatches a draw command', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'ストックを引く、残り35枚' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.click(screen.getByRole('button', { name: 'ストックを引く、残り35枚' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('d', { playerIdx: 0 }));
  });

  it('selecting nertz then a foundation dispatches a move', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    // Select nertz pile
    const nertzBtn = screen.getByAltText('♥ 7').closest('button');
    expect(nertzBtn).not.toBeNull();
    fireEvent.click(nertzBtn as HTMLElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    // Click foundation 0 — aria-label uses the localized template (ja default in tests).
    fireEvent.click(screen.getByLabelText(/組札0|Foundation 0/));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('m', {
        playerIdx: 0,
        from: { zone: 'nertz' },
        to: { zone: 'foundation', idx: 0 },
      }),
    );
  });

  it('follows server legal targets when they disagree with the client move rules', async () => {
    const foundations: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
    // Foundation 0 holds ♥5 → only ♥6 completes it; empty foundations need an Ace.
    foundations[0] = { suit: 2, size: 5, top: { design: 'HEART', value: 5 } };
    const state: NertzResponse = {
      ...playingState,
      foundations,
      // Deliberately disagree with the locally inferable rules: the server is authoritative.
      legalTargets: { nertz: { tableau: [1], foundation: [1] } },
      players: [
        {
          ...playingState.players[0],
          nertzTop: { design: 'HEART', value: 6 },
          tableau: [
            [{ card: { design: 'SPADE', value: 7 }, faceUp: true }], // valid: black 7 below red 6
            [{ card: { design: 'HEART', value: 8 }, faceUp: true }], // invalid: same colour
            [], // valid: empty column accepts anything
            [{ card: { design: 'SPADE', value: 9 }, faceUp: true }], // invalid: rank gap
          ],
        },
        playingState.players[1],
      ],
    };
    mockExec.mockResolvedValue(state);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );

    // No selection → no target rings anywhere.
    await waitFor(() => expect(screen.getByAltText('♥ 6')).toBeInTheDocument());
    expect(screen.getByTestId('nertz-foundation-0')).not.toHaveAttribute('data-valid-target');
    expect(screen.getByTestId('nertz-tableau-col-0')).not.toHaveAttribute('data-valid-target');

    // Select the nertz pile (♥6).
    fireEvent.click(screen.getByAltText('♥ 6').closest('button') as HTMLElement);

    // The server says foundation 1 is legal, even though its local state is empty.
    const f0 = screen.getByTestId('nertz-foundation-0');
    expect(f0).not.toHaveAttribute('data-valid-target');
    const f1 = screen.getByTestId('nertz-foundation-1');
    expect(f1).toHaveAttribute('data-valid-target', 'true');
    expect(f1.className).toContain('ring-ds-success');

    // The server allows column 1 and excludes locally plausible columns 0 and 2.
    expect(screen.getByTestId('nertz-tableau-col-0')).not.toHaveAttribute('data-valid-target');
    expect(screen.getByTestId('nertz-tableau-col-2')).not.toHaveAttribute('data-valid-target');
    expect(screen.getByTestId('nertz-tableau-col-1')).toHaveAttribute('data-valid-target', 'true');
    expect(screen.getByTestId('nertz-tableau-col-3')).not.toHaveAttribute('data-valid-target');
    expect(screen.getByTestId('nertz-tableau-col-0').className).toContain('opacity-60');

    // Deselecting (click the source again) clears every ring.
    fireEvent.click(screen.getByAltText('♥ 6').closest('button') as HTMLElement);
    expect(screen.getByTestId('nertz-foundation-0')).not.toHaveAttribute('data-valid-target');
    expect(screen.getByTestId('nertz-tableau-col-0')).not.toHaveAttribute('data-valid-target');
  });

  it('announces a foundation placement to screen readers', async () => {
    const foundations: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
    foundations[2] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
    mockExec.mockResolvedValue({ ...playingState, foundations });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      const announce = screen.getByTestId('nertz-announce');
      expect(announce).toHaveAttribute('aria-live', 'polite');
      expect(announce.textContent).toMatch(/組札2/);
    });
  });

  it('announces CPU score increases and decreases with signed deltas, but not initial scores', async () => {
    const initial = {
      ...playingState,
      players: playingState.players.map((p, i) => ({ ...p, score: i === 0 ? 0 : 8 })),
    };
    const increased = {
      ...initial,
      players: initial.players.map((p, i) => ({ ...p, score: i === 0 ? 0 : 12 })),
      foundations: initial.foundations.map((f, i) => (i === 2 ? { ...f, suit: 3, size: 1 } : f)),
    };
    const decreased = {
      ...increased,
      players: increased.players.map((p, i) => ({ ...p, score: i === 0 ? 0 : 10 })),
    };
    vi.useFakeTimers();
    try {
      mockExec.mockResolvedValueOnce(initial).mockResolvedValueOnce(increased).mockResolvedValueOnce(decreased);
      renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByTestId('nertz-announce')).toBeEmptyDOMElement();
      await act(async () => vi.advanceTimersByTimeAsync(700));
      expect(screen.getByTestId('nertz-announce').textContent).toMatch(/CPU1.*\+4.*12.*組札2/);
      await act(async () => vi.advanceTimersByTimeAsync(700));
      expect(screen.getByTestId('nertz-announce').textContent).toMatch(/CPU1.*-2.*10/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("announces the human's own foundation placement", async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);
    // The move to foundation 0 succeeds and grows it, so pendingFoundationRef → 0
    // makes the growth attribute to the human.
    const grown: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
    grown[0] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
    mockExec.mockClear();
    mockExec.mockResolvedValue({ ...playingState, foundations: grown });
    fireEvent.click(screen.getByLabelText(/組札0|Foundation 0/));
    await waitFor(() => expect(screen.getByTestId('nertz-announce').textContent).toMatch(/あなたが配置/));
  });

  it('clears placement-flash timers when unmounted', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout');
    try {
      const grown: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
      grown[0] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
      mockExec.mockResolvedValue({ ...playingState, foundations: grown });
      const { unmount } = renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByTestId('nertz-foundation-flash-0')).toBeInTheDocument();
      const placementTimer = setTimeoutSpy.mock.results.find(
        (_result, index) => setTimeoutSpy.mock.calls[index][1] === NERTZ_COLLISION_FEEDBACK_MS,
      )?.value;
      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), NERTZ_COLLISION_FEEDBACK_MS);
      expect(placementTimer).toBeDefined();

      unmount();
      expect(clearTimeoutSpy.mock.calls.some(([timerId]) => timerId === placementTimer)).toBe(true);
      await act(async () => vi.advanceTimersByTimeAsync(NERTZ_COLLISION_FEEDBACK_MS + 100));
    } finally {
      clearTimeoutSpy.mockRestore();
      setTimeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('removes a placement flash after its feedback duration', async () => {
    vi.useFakeTimers();
    try {
      const grown: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
      grown[0] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
      mockExec.mockResolvedValue({ ...playingState, foundations: grown });
      renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByTestId('nertz-foundation-flash-0')).toBeInTheDocument();
      await act(async () => vi.advanceTimersByTimeAsync(NERTZ_COLLISION_FEEDBACK_MS));
      expect(screen.queryByTestId('nertz-foundation-flash-0')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('announces a collision when a foundation move is rejected', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);
    mockExec.mockClear();
    mockExec.mockRejectedValue(new Error('invalid move'));
    fireEvent.click(screen.getByLabelText(/組札0|Foundation 0/));
    await waitFor(() => expect(screen.getByTestId('nertz-announce').textContent).toMatch(/組札0への移動が失敗/));
  });

  it('uses zero-based foundation numbers in English placement and collision announcements', async () => {
    await i18n.changeLanguage('en');
    try {
      const grown: NertzResponse['foundations'] = Array.from({ length: 8 }, () => ({ suit: -1, size: 0 }));
      grown[2] = { suit: 3, size: 1, top: { design: 'HEART', value: 1 } };
      mockExec.mockResolvedValue({ ...playingState, foundations: grown });
      renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      await waitFor(() => expect(screen.getByTestId('nertz-announce').textContent).toMatch(/foundation 2/));

      await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
      fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);
      mockExec.mockClear();
      mockExec.mockRejectedValue(new Error('invalid move'));
      fireEvent.click(screen.getByLabelText(/Foundation 0/));
      await waitFor(() => expect(screen.getByTestId('nertz-announce').textContent).toMatch(/foundation 0 rejected/));
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('shows the next-round button at round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /次ラウンド|Next round/ })).toBeInTheDocument());
  });

  it('renders game-end phase label when match is decided', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByText(/ゲーム終了|Game over/).length).toBeGreaterThan(0));
  });

  it('starts CPU tick polling while round is active', async () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      mockExec.mockClear();
      await act(async () => vi.advanceTimersByTimeAsync(700));
      expect(mockExec).toHaveBeenCalledWith('tick');
    } finally {
      vi.useRealTimers();
    }
  });

  it('pressing "d" draws stock for the human', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.keyDown(document, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('d', { playerIdx: 0 }));
  });

  it('pressing "1" while a card is selected dispatches a move to foundation 0', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());

    // Pick the Nertz pile via 'n' first, then ask for foundation 0.
    fireEvent.keyDown(document, { key: 'n' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('m', {
        playerIdx: 0,
        from: { zone: 'nertz' },
        to: { zone: 'foundation', idx: 0 },
      }),
    );
  });

  it('flashes the target foundation when a move to it is rejected (collision)', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);

    // Reject the next move (simulates CPU getting there first).
    mockExec.mockRejectedValueOnce(new Error('collision'));
    fireEvent.click(screen.getByTestId('nertz-foundation-0'));
    await waitFor(() => expect(screen.getByTestId('nertz-foundation-0')).toHaveAttribute('data-collided', 'true'));
    expect(screen.getByTestId('nertz-foundation-0').className).toMatch(/animate-shake/);
  });

  it('does not blow up the page when a foundation move is rejected (game continues)', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);

    mockExec.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByTestId('nertz-foundation-1'));
    await waitFor(() => expect(screen.getByTestId('nertz-foundation-1')).toHaveAttribute('data-collided', 'true'));
    // Foundation grid is still rendered; the page didn't unmount into ErrorAlert.
    expect(screen.getAllByTestId(/nertz-foundation-/)).toHaveLength(8);
  });

  it('defaults the CPU speed select to normal when unset', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const select = (await screen.findByTestId('nertz-cpu-speed-select')) as HTMLSelectElement;
    expect(select.value).toBe('normal');
  });

  it('loads the persisted CPU speed from localStorage on mount', async () => {
    localStorage.setItem('nertz:cpuSpeed', 'fast');
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const select = (await screen.findByTestId('nertz-cpu-speed-select')) as HTMLSelectElement;
    expect(select.value).toBe('fast');
  });

  it('persists the chosen CPU speed to localStorage', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const select = (await screen.findByTestId('nertz-cpu-speed-select')) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'slow' } });
    expect(select.value).toBe('slow');
    expect(localStorage.getItem('nertz:cpuSpeed')).toBe('slow');
  });

  it('uses the selected speed as the CPU tick interval', async () => {
    vi.useFakeTimers();
    try {
      // 'fast' → 400ms interval; 'slow' → 1200ms. Verify the boundary at 400ms.
      localStorage.setItem('nertz:cpuSpeed', 'fast');
      mockExec.mockResolvedValue(playingState);
      renderWithProviders(
        <MemoryRouter initialEntries={['/nertz']}>
          <NertzPage />
        </MemoryRouter>,
      );
      // Flush the mount reset + initial render so the interval effect subscribes.
      await vi.advanceTimersByTimeAsync(0);
      mockExec.mockClear();
      // Just before the 400ms fast interval no tick has fired yet.
      await vi.advanceTimersByTimeAsync(399);
      expect(mockExec).not.toHaveBeenCalledWith('tick');
      // Crossing 400ms fires the fast tick.
      await vi.advanceTimersByTimeAsync(1);
      expect(mockExec).toHaveBeenCalledWith('tick');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not attribute a later unrelated error to a previously-resolved foundation move', async () => {
    // Bug 1 from the gemini/Claude review: after a foundation move succeeds, the
    // pending-foundation ref must be cleared so a later unrelated error (e.g. a
    // failing tick) does not flash that foundation.
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByAltText('♥ 7')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement);

    // Successful foundation move → state updates → pending ref must be cleared.
    fireEvent.click(screen.getByTestId('nertz-foundation-2'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('m', expect.objectContaining({})));

    // Now a different action fails — must NOT light up foundation 2.
    mockExec.mockRejectedValueOnce(new Error('tick boom'));
    fireEvent.click(screen.getByAltText('♥ 7').closest('button') as HTMLElement); // re-select
    fireEvent.click(screen.getByTestId('nertz-foundation-3')); // dispatch to a different cell
    // Only foundation 3 (the new target) should be marked, not foundation 2.
    await waitFor(() => expect(screen.getByTestId('nertz-foundation-3')).toHaveAttribute('data-collided', 'true'));
    expect(screen.getByTestId('nertz-foundation-2')).not.toHaveAttribute('data-collided');
  });

  // **CUI の方が具体的だった。**同じ from/to を持ちながら、Web のツールチップは
  // 「移動先を選んでください」の固定文だった (#4885)。
  it('names the recommended move in the hint tooltip', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      hint: { fromZone: 'nertz', fromCol: -1, cardIndex: -1, toZone: 'foundation', toCol: 2 },
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/nertz']}>
        <NertzPage />
      </MemoryRouter>,
    );
    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    fireEvent.click(toggle);

    await waitFor(() => expect(screen.getByText(/ナッツ から 組札2 へ移動/)).toBeInTheDocument());
    expect(screen.queryByText('移動先の組札かタブローを選んでください')).not.toBeInTheDocument();
  });

  // #5578: あと何枚で完成するかは組札の読みどころなのに、現在枚数しか出ておらず
  // 暗算させていた。CUI は前から "n/13" で出している。
  describe('foundation capacity', () => {
    it('shows the size against the maximum', async () => {
      mockExec.mockResolvedValue({
        ...playingState,
        foundations: [{ top: { design: 'SPADE', value: 5 }, suit: 1, size: 5 }],
      });
      renderWithProviders(<NertzPage />);
      const cell = await screen.findByTestId('nertz-foundation-0');
      expect(cell).toHaveTextContent('(5/13)');
    });

    // **上限はサーバから。**画面に 13 を焼き込むと、定数を変えたとき嘘になる。
    it('renders whatever maximum the server sends', async () => {
      mockExec.mockResolvedValue({
        ...playingState,
        foundationMax: 10,
        foundations: [{ top: { design: 'SPADE', value: 5 }, suit: 1, size: 5 }],
      });
      renderWithProviders(<NertzPage />);
      const cell = await screen.findByTestId('nertz-foundation-0');
      expect(cell).toHaveTextContent('(5/10)');
      expect(cell).not.toHaveTextContent('/13');
    });

    // 読み上げにも枚数が乗ること。見えている数字だけでは支援技術に届かない。
    it('carries the count in the accessible name', async () => {
      mockExec.mockResolvedValue({
        ...playingState,
        foundations: [{ top: { design: 'SPADE', value: 5 }, suit: 1, size: 5 }],
      });
      renderWithProviders(<NertzPage />);
      const cell = await screen.findByTestId('nertz-foundation-0');
      expect(cell.getAttribute('aria-label')).toContain('5/13');
    });
  });
});

describe('Nertz win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, matchWinner: 0 });
    renderWithProviders(<NertzPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, matchWinner: 1, winnerIdx: 0 });
    renderWithProviders(<NertzPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

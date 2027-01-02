import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, spadesApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeSpadesState } from '../test/stateFactories';
import type { SpadesResponse } from '../types/card';
import { SP_TUTORIAL_STEPS, SpadesPage } from './SpadesPage';

vi.mock('../api/gameApi', () => ({
  spadesApi: { exec: vi.fn() },
  actionLogApi: { spades: vi.fn() },
}));

const mobileState = vi.hoisted(() => ({ isMobile: undefined as boolean | undefined }));
vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => {
      const d = actual.useCardDimensions();
      return mobileState.isMobile === undefined ? d : { ...d, isMobile: mobileState.isMobile };
    },
  };
});

const mockExec = vi.mocked(spadesApi.exec);

const playPhaseState = makeSpadesState();

const bidPhaseState = makeSpadesState({
  phase: 0,
  bidPlayerIdx: 0,
  players: makeSpadesState().players.map((p) => ({ ...p, bid: -1 })),
});

const bidPhaseCpuTurnState = makeSpadesState({
  ...bidPhaseState,
  bidPlayerIdx: 1,
});

const trickEndState = makeSpadesState({
  phase: 2,
  currentTrick: [
    { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
  ],
});

const roundEndState = makeSpadesState({ phase: 3 });

const gameEndState = makeSpadesState({
  phase: 4,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const gameEndByFlagState = makeSpadesState({
  phase: 1,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const spadesBrokenState = makeSpadesState({ spadesBroken: true });

const cpuTurnState = makeSpadesState({ currentPlayerIdx: 1 });

beforeEach(() => {
  mobileState.isMobile = undefined;
  mockExec.mockResolvedValue(playPhaseState);
});

describe('SpadesPage', () => {
  it('keeps score table column headings on one line', async () => {
    mockExec.mockResolvedValue(roundEndState);
    const { container } = renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(container.querySelectorAll('th[scope="col"]').length).toBeGreaterThan(0));
    const headings = container.querySelectorAll('th[scope="col"]');
    for (const heading of headings) {
      expect(heading.classList.contains('whitespace-nowrap')).toBe(true);
      expect(heading.classList.contains('text-[10px]')).toBe(true);
    }
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeSpadesState({ message: 'Mobile message' }));
    mobileState.isMobile = true;
    renderWithProviders(<SpadesPage />);

    const messageText = await screen.findByText('Mobile message');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Mobile message');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('keeps only the human hand in the footer content', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);

    const footerContent = await screen.findByTestId('game-footer-content');
    const playArea = footerContent.closest('footer')?.previousElementSibling;
    expect(playArea).not.toBeNull();
    expect(within(footerContent).getByAltText('\u2660 A')).toBeInTheDocument();
    expect(within(footerContent).queryByRole('button', { name: '\u30cb\u30eb' })).not.toBeInTheDocument();
    expect(within(footerContent).queryByTestId('spades-hint-live')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByRole('button', { name: '\u30cb\u30eb' })).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('spades-hint-live')).toBeInTheDocument();
  });

  it('marks the resolved trick winner when the winner is not the previous leader', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        phase: 2,
        leadPlayerIdx: 2,
        currentTrick: [
          { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
          { playerIdx: 1, card: { design: 'HEART', value: 5 } },
          { playerIdx: 2, card: { design: 'SPADE', value: 2 } },
          { playerIdx: 3, card: { design: 'CLOVER', value: 9 } },
        ],
      }),
    );
    renderWithProviders(<SpadesPage />);

    const cards = await screen.findByTestId('trick-display-cards');
    const winner = cards.querySelector('[data-trick-winner="true"]');
    expect(winner).toBeInTheDocument();
    expect(winner).toHaveTextContent('CPU 2');
    expect(winner).toHaveTextContent('勝ち');
    expect(cards.querySelectorAll('[data-trick-winner="true"]')).toHaveLength(1);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<SpadesPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('shows server supplied score breakdowns in the round result table', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        phase: 3,
        players: makeSpadesState().players.map((p, i) =>
          i === 0
            ? { ...p, roundScore: 32, scoreBreakdown: { bidScore: 30, overtrickScore: 2, nilScore: 0, bagPenalty: 0 } }
            : p,
        ),
      }),
    );
    renderWithProviders(<SpadesPage />);

    expect(await screen.findByTestId('sp-score-breakdown-0')).toHaveTextContent(
      'ビッド 30 + オーバートリック 2 + ニル 0 − バッグペナルティ 0',
    );
    expect(screen.getByTestId('sp-score-breakdown-0').parentElement).toHaveTextContent('32');
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 500,
        nilBonus: 100,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByAltText('\u2660 A')).toBeInTheDocument();
      expect(screen.getByAltText('\u2665 J')).toBeInTheDocument();
    });
  });

  it('shows the bid-progress badge with tricks remaining during play', async () => {
    // Default human player: bid 3, 0 tricks \u2192 3 remaining.
    renderWithProviders(<SpadesPage />);
    const badge = await screen.findByTestId('sp-bid-progress');
    expect(badge).toHaveTextContent('\u9054\u6210\u307e\u3067\u6b8b\u308a 3 \u30c8\u30ea\u30c3\u30af');
  });

  it('shows a bag-penalty warning badge when human bags are within two of the threshold', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [{ ...playPhaseState.players[0], bags: 8 }, ...playPhaseState.players.slice(1)],
      }),
    );
    renderWithProviders(<SpadesPage />);
    const badge = await screen.findByTestId('sp-bag-warning');
    // ja: "バッグ 8/10 注意"
    expect(badge).toHaveTextContent('バッグ 8/10 注意');
    expect(badge).toHaveClass('text-ds-warning');
    expect(badge).not.toHaveClass('motion-safe:animate-pulse');
  });

  it('escalates the bag warning to danger (pulse) within one bag of the threshold', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [{ ...playPhaseState.players[0], bags: 9 }, ...playPhaseState.players.slice(1)],
      }),
    );
    renderWithProviders(<SpadesPage />);
    const badge = await screen.findByTestId('sp-bag-warning');
    expect(badge).toHaveTextContent('バッグ 9/10 注意');
    expect(badge).toHaveClass('motion-safe:animate-pulse');
    expect(badge).toHaveClass('border-ds-error');
  });

  it('hides the bag warning when human bags are far from the threshold', async () => {
    // Default human player has 0 bags (threshold 10) → no warning.
    renderWithProviders(<SpadesPage />);
    await screen.findByTestId('sp-bid-progress');
    expect(screen.queryByTestId('sp-bag-warning')).not.toBeInTheDocument();
  });

  it('colors the human score-table bags cell when near the threshold', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [{ ...playPhaseState.players[0], bags: 8 }, ...playPhaseState.players.slice(1)],
      }),
    );
    renderWithProviders(<SpadesPage />);
    const cell = await screen.findByTestId('sp-bags-cell-0');
    expect(cell).toHaveClass('text-ds-warning');
  });

  it('warns when a Nil bid has been broken', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [
          { ...playPhaseState.players[0], bid: 0, trickCount: 1 },
          playPhaseState.players[1],
          playPhaseState.players[2],
          playPhaseState.players[3],
        ],
      }),
    );
    renderWithProviders(<SpadesPage />);
    const badge = await screen.findByTestId('sp-bid-progress');
    expect(badge).toHaveTextContent('\u30cb\u30eb\u5931\u6557');
  });

  it('shows bid-made (with bags) and Nil-on-track variants', async () => {
    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [{ ...playPhaseState.players[0], bid: 2, trickCount: 4 }, ...playPhaseState.players.slice(1)],
      }),
    );
    const { unmount } = renderWithProviders(<SpadesPage />);
    expect(await screen.findByTestId('sp-bid-progress')).toHaveTextContent(
      '\u30d3\u30c3\u30c9\u9054\u6210 (+2 \u30d0\u30c3\u30b0)',
    );
    unmount();

    mockExec.mockResolvedValue(
      makeSpadesState({
        players: [{ ...playPhaseState.players[0], bid: 0, trickCount: 0 }, ...playPhaseState.players.slice(1)],
      }),
    );
    renderWithProviders(<SpadesPage />);
    expect(await screen.findByTestId('sp-bid-progress')).toHaveTextContent('\u30cb\u30eb\u7d99\u7d9a\u4e2d');
  });

  it('renders bid phase with a bid value button group and a Nil button', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument();
      expect(
        within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '\u30d3\u30c3\u30c9' }),
      ).toBeInTheDocument();
      expect(
        within(screen.getByTestId('game-footer-actions')).queryByRole('button', { name: '\u30cb\u30eb' }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '\u30cb\u30eb' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '13' })).toBeInTheDocument();
    });
  });

  it('shows bid phase instruction when human bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('\u30d3\u30c3\u30c9\u5ba3\u8a00 (0=\u30cb\u30eb, 1-13)')).toBeInTheDocument();
    });
  });

  it('does not show bid instruction when cpu bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseCpuTurnState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByText(/\u30d3\u30c3\u30c9\u3092\u5ba3\u8a00/)).not.toBeInTheDocument();
  });

  it('calls bid command with the selected value button', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 5));
  });

  it('bids zero via the Nil button', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '\u30cb\u30eb' }));
    expect(screen.getByRole('button', { name: '\u30cb\u30eb' })).toHaveAttribute('aria-pressed', 'true');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 0));
  });

  it('play button disabled when not 1 card selected', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u51fa\u3059' })).toBeDisabled());
  });

  it('play button enabled when 1 card selected', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '\u51fa\u3059' })).not.toBeDisabled();
  });

  it('does not show play button when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('CPU 1')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '\u51fa\u3059' })).not.toBeInTheDocument();
  });

  it('shows next trick button on trick end', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30c8\u30ea\u30c3\u30af' })).toBeInTheDocument(),
    );
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30e9\u30a6\u30f3\u30c9' })).toBeInTheDocument(),
    );
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-4 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());

    fireEvent.click(screen.getByText('\u8a2d\u5b9a'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 2,
        pointLimit: 500,
        nilBonus: 100,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('settings panel changes pointLimit', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());

    fireEvent.click(screen.getByText('\u8a2d\u5b9a'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '1000' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 1000,
        nilBonus: 100,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('settings panel changes nilBonus and passes it on reset', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByTestId('sp-setting-nil-bonus'), { target: { value: '200' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 500,
        nilBonus: 200,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('settings panel changes bagPenaltyThreshold and passes it on reset', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByTestId('sp-setting-bag-threshold'), { target: { value: '5' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 500,
        nilBonus: 100,
        bagPenaltyThreshold: 5,
      }),
    );
  });

  it('card selection toggle via aria-pressed', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('card buttons have aria-label with card name', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-label', '\u2660 A');

    const cardBtn2 = screen.getByAltText('\u2665 J').closest('button') as HTMLButtonElement;
    expect(cardBtn2).toHaveAttribute('aria-label', '\u2665 J');
  });

  it('reset button calls exec', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 500,
        nilBonus: 100,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('score table shows all players', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument();
      expect(screen.getByText('\u3042\u306a\u305f')).toBeInTheDocument();
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
      expect(screen.getByText('CPU 2')).toBeInTheDocument();
      expect(screen.getByText('CPU 3')).toBeInTheDocument();
    });
  });

  it('score table headers have scope="col" for accessibility', async () => {
    const { container } = renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u3042\u306a\u305f')).toBeInTheDocument());
    const ths = container.querySelectorAll('thead th');
    ths.forEach((th) => {
      expect(th).toHaveAttribute('scope', 'col');
    });
  });

  it.each([375, 800])('score table player cells are row headers at viewport width %i', async (width) => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
    try {
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByText('\u3042\u306a\u305f')).toBeInTheDocument());
      const rows = container.querySelectorAll('[data-tutorial="sp-score-table"] tbody tr');
      expect(rows).toHaveLength(4);
      rows.forEach((row) => {
        expect(row.querySelector('th')).toHaveAttribute('scope', 'row');
        expect(row.querySelector('td')).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('fits the score table at large desktop widths', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    try {
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() =>
        expect(container.querySelector('[data-tutorial="sp-score-table"] table')).toBeInTheDocument(),
      );
      const table = container.querySelector('[data-tutorial="sp-score-table"] table');
      expect(table?.className).toContain('table-fixed');
      expect(table?.className).not.toContain('min-w-[');
    } finally {
      innerWidthSpy.mockRestore();
    }
  });

  it('score table has horizontal scroll wrapper', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375);
    try {
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
      const scoreSection = container.querySelector('[data-tutorial="sp-score-table"]');
      const scrollWrapper = scoreSection?.querySelector('.overflow-x-auto');
      expect(scrollWrapper).toBeInTheDocument();
      const table = scrollWrapper?.querySelector('table');
      expect(table?.className).toContain('min-w-[360px]');
    } finally {
      innerWidthSpy.mockRestore();
    }
  });

  it('score table renders ScrollFadeHint on mobile', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375);
    try {
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
      const scoreSection = container.querySelector('[data-tutorial="sp-score-table"]');
      const fadeHint = scoreSection?.querySelector('.bg-gradient-to-l');
      expect(fadeHint).toBeInTheDocument();
    } finally {
      innerWidthSpy.mockRestore();
    }
  });

  it('shows spades broken text', async () => {
    mockExec.mockResolvedValue(spadesBrokenState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByText('\u30b9\u30da\u30fc\u30c9\u30d6\u30ec\u30a4\u30af\u6e08')).toBeInTheDocument(),
    );
  });

  it('shows spades not broken text', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByText('\u30b9\u30da\u30fc\u30c9\u672a\u30d6\u30ec\u30a4\u30af')).toBeInTheDocument(),
    );
  });

  it('shows current trick cards', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('\u73fe\u5728\u306e\u30c8\u30ea\u30c3\u30af')).toBeInTheDocument();
      expect(screen.getByAltText('\u2666 3')).toBeInTheDocument();
      expect(screen.getByAltText('\u2665 5')).toBeInTheDocument();
    });
  });

  it('does not show current trick when empty', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByText('\u73fe\u5728\u306e\u30c8\u30ea\u30c3\u30af')).not.toBeInTheDocument();
  });

  it('shows CPU player areas', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1.*13\u679a/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 2.*13\u679a/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 3.*13\u679a/)).toBeInTheDocument();
    });
  });

  it('shows loading state', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    let resolve!: (value: SpadesResponse) => void;
    const slow = new Promise<SpadesResponse>((r) => {
      resolve = r;
    });
    mockExec.mockReturnValueOnce(slow);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).toBeDisabled();

    resolve(playPhaseState);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());
  });

  it('calls play command when play button is clicked', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u51fa\u3059' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('calls next when next trick button is clicked', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30c8\u30ea\u30c3\u30af' })).toBeInTheDocument(),
    );

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u6b21\u306e\u30c8\u30ea\u30c3\u30af' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('calls nextround when next round button is clicked', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30e9\u30a6\u30f3\u30c9' })).toBeInTheDocument(),
    );

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u6b21\u306e\u30e9\u30a6\u30f3\u30c9' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('round and trick info displayed', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      expect(screen.getByText('\u30e9\u30a6\u30f3\u30c9 1')).toBeInTheDocument();
      expect(screen.getByText('\u30c8\u30ea\u30c3\u30af 1')).toBeInTheDocument();
    });
  });

  it('does not show message when empty', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByText('Game end!')).not.toBeInTheDocument();
  });

  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpadesPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent('Game end!');
  });

  // -- ConfirmDialog on reset --

  it('shows confirm dialog when reset button is clicked', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('dismisses confirm dialog on cancel', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '\u30ad\u30e3\u30f3\u30bb\u30eb' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('executes reset on confirm', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 500,
        nilBonus: 100,
        bagPenaltyThreshold: 10,
      }),
    );
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument());

    vi.mocked(actionLogApi.spades).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b'));

    await waitFor(() => expect(actionLogApi.spades).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('\u68cb\u8b5c')).toBeInTheDocument();

    fireEvent.click(screen.getByText('\u9589\u3058\u308b'));
    await waitFor(() => expect(screen.queryByText(/^\u68cb\u8b5c$/)).not.toBeInTheDocument());
    expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument();
  });

  it('does not show action log button when not game end', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByText('\u68cb\u8b5c\u3092\u898b\u308b')).not.toBeInTheDocument();
  });

  it('does not show bid controls in play phase', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '\u30cb\u30eb' })).not.toBeInTheDocument();
  });

  it('disables buttons while loading', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    let resolve!: (value: SpadesResponse) => void;
    const slow = new Promise<SpadesResponse>((r) => {
      resolve = r;
    });
    mockExec.mockReturnValueOnce(slow);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).toBeDisabled();

    resolve(playPhaseState);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());
  });

  it('trick card shows player name with fallback', async () => {
    const stateWithBadIdx: SpadesResponse = {
      ...trickEndState,
      currentTrick: [{ playerIdx: 99, card: { design: 'SPADE', value: 1 } }],
    };
    mockExec.mockResolvedValue(stateWithBadIdx);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('CPU 99')).toBeInTheDocument());
  });

  it('sets aria-busy on container', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    const container = screen
      .getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })
      .closest('[aria-busy]') as HTMLElement;
    expect(container).toHaveAttribute('aria-busy', 'false');
  });

  it('no human cards renders empty hand area', async () => {
    const noHuman: SpadesResponse = {
      ...playPhaseState,
      players: playPhaseState.players.map((p) => ({ ...p, isHuman: false })),
    };
    mockExec.mockResolvedValue(noHuman);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByAltText('\u2660 A')).not.toBeInTheDocument();
  });

  it('isHumanTurn false when currentPlayerIdx points to cpu', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '\u51fa\u3059' })).not.toBeInTheDocument();
  });

  // --- PhaseIndicator coverage ---

  it('phase indicator shows your turn during bid phase', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('\u3042\u306a\u305f\u306e\u30bf\u30fc\u30f3'),
    );
  });

  it('phase indicator shows your turn when human play turn', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() =>
      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('\u3042\u306a\u305f\u306e\u30bf\u30fc\u30f3'),
    );
  });

  it('phase indicator shows waiting when cpu turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('\u5f85\u6a5f\u4e2d'));
  });

  // -- Keyboard navigation --

  it('pressing number key toggles card in play phase', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('Enter key triggers play in play phase', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '1' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('Escape key clears selection', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('keyboard nav disabled when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('CPU 1')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reset hides the action log panel if open', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument());

    vi.mocked(actionLogApi.spades).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b'));
    await waitFor(() => expect(screen.getByText('\u68cb\u8b5c')).toBeInTheDocument());

    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u6b21\u306e\u30b2\u30fc\u30e0' }));

    await waitFor(() => expect(screen.queryByText('\u68cb\u8b5c')).not.toBeInTheDocument());
  });

  it('shows bid value for player with bid >= 0', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      // CPU 1 has bid=4
      const row = screen.getByText(/CPU 1/, { selector: 'span.whitespace-nowrap' }).closest('div.flex.flex-wrap');
      expect(row).toHaveTextContent(/CPU 1.*ビッド 4/);
      expect(row?.querySelectorAll('span.whitespace-nowrap').length).toBe(5);
    });
  });

  it('shows unbid text for player with bid < 0', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => {
      const row = screen.getByText(/CPU 1/, { selector: 'span.whitespace-nowrap' }).closest('div.flex.flex-wrap');
      expect(row).toHaveTextContent(/CPU 1.*未ビッド/);
      expect(row?.querySelectorAll('span.whitespace-nowrap').length).toBe(5);
    });
  });

  it('score table shows dash for bid < 0', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByText('\u30b9\u30b3\u30a2')).toBeInTheDocument());
    // All players have bid=-1, so bid column should show '-'
    const rows = screen.getAllByRole('row');
    // Header + 4 players = 5 rows
    expect(rows.length).toBe(5);
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('starts tutorial when tutorial button is clicked', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });

  it('tutorial can be skipped', async () => {
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  it('renders mobile viewport with 2-row hand grid', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const hand = document.querySelector('[data-tutorial="sp-player-hand"]');
      expect(hand).toBeInTheDocument();
      const rows = hand?.querySelectorAll('[data-testid="hand-row"]');
      expect(rows?.length).toBeGreaterThanOrEqual(1);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('renders desktop viewport with wrapping hand', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 800 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const hand = document.querySelector('[data-tutorial="sp-player-hand"]');
      expect(hand?.className).toContain('flex-wrap');
      expect(hand?.querySelectorAll('[data-testid="hand-row"]')).toHaveLength(0);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('renders CPU info as collapsible details on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const allDetails = container.querySelectorAll('details');
      const cpuDetails = Array.from(allDetails).find((d) =>
        d.querySelector('summary')?.textContent?.includes('CPU対戦相手'),
      );
      expect(cpuDetails).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('renders score table as collapsible details on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      const { container } = renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const scoreDetails = container.querySelector('details[data-tutorial="sp-score-table"]');
      expect(scoreDetails).toBeInTheDocument();
      const summary = scoreDetails?.querySelector('summary');
      expect(summary).toHaveTextContent('スコア');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  // ドメインは validatePlay / GetValidPlayIndices でフォロースートとスペード
  // ブレイク前のリード制限を判定済みなのに、画面が使っていなかった。違反札も
  // クリックでき、サーバーのエラーが返って初めて出せないと分かる状態だった。
  it('dims the cards the play rules forbid on the human play turn', async () => {
    // 手札は SPADE A / HEART J。合法なのは index 1 だけ。
    mockExec.mockResolvedValue(makeSpadesState({ currentPlayerIdx: 0, validPlayIndices: [1] }));
    renderWithProviders(<SpadesPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute('aria-disabled', 'true');
    expect(cards[1]).not.toHaveAttribute('aria-disabled', 'true');
  });

  // 空を「制限なし」と読まない。CPU の手番では制限そのものを送っていない。
  it('leaves every card enabled when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeSpadesState({ currentPlayerIdx: 1, validPlayIndices: [] }));
    renderWithProviders(<SpadesPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    for (const c of cards) {
      expect(c).not.toHaveAttribute('aria-disabled', 'true');
    }
  });
});

// #5498: この実装にはチーム/パートナーの概念が無く、4人が個別に得点を競う
// カットスロート方式なのに、そう書かれた場所がどこにも無かった。標準スペードを
// 知っているプレイヤーほど、パートナーが表示されないことに戸惑う。
describe('SpadesPage cutthroat explanation', () => {
  it('has a tutorial step that says there are no partnerships', () => {
    const keys = SP_TUTORIAL_STEPS.map((s) => s.messageKey);
    expect(keys).toContain('tutorial.cutthroat');
  });

  it('spells out what cutthroat means, not just the word', () => {
    // 「カットスロート」とだけ書いても、その語を知らないプレイヤーには伝わらない。
    const text = i18n.t('spades:tutorial.cutthroat');
    expect(text).toMatch(/パートナー/);
    expect(text).toMatch(/個別|一人ひとり/);
  });

  // このページのヒントは `hintAvailable` を使わないので、読み上げガードが
  // 一度も見ておらず aria-live が無いまま出荷されていた (#6663)。領域は
  // **常設**で、分岐ごとにその分岐だけが出す語を見る。
  describe('SpadesPage hint live region', () => {
    it('is mounted and empty before any hint arrives', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const region = screen.getByTestId('spades-hint-live');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toBeEmptyDOMElement();
    });

    it('names a bid recommendation', async () => {
      mockExec.mockResolvedValue(bidPhaseState);
      renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...bidPhaseState,
        hint: { bid: 4, reason: 'strategic_bid' },
      } as unknown as SpadesResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('spades-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨ビッド'));
      expect(region).toHaveTextContent('4');
      expect(region).not.toHaveTextContent('{{');
    });

    it('names the card to play', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<SpadesPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 2, reason: 'lead_strong' },
      } as unknown as SpadesResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('spades-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨'));
      expect(region).toHaveTextContent('[2]');
      expect(region).not.toHaveTextContent('推奨ビッド');
      expect(region).not.toHaveTextContent('{{');
    });
  });
});

describe('SpadesPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpadesPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<SpadesPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<SpadesPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

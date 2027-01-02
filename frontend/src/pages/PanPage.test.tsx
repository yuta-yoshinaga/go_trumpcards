import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, panApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { renderWithProviders } from '../test/renderWithProviders';
import type { PanPlayer, PanResponse } from '../types/card';
import { PanPage } from './PanPage';

vi.mock('../api/gameApi', () => ({
  panApi: { exec: vi.fn() },
  actionLogApi: { pan: vi.fn() },
}));

const mockExec = vi.mocked(panApi.exec);

function player(overrides: Partial<PanPlayer> = {}): PanPlayer {
  return {
    id: 0,
    isHuman: true,
    cardCount: 11,
    cards: [],
    laidMelds: [],
    meldedCount: 0,
    chips: 50,
    handPoints: 0,
    roundScore: 0,
    cumulativeScore: 0,
    ...overrides,
  };
}

const humanHand = [
  { design: 'SPADE', value: 1 },
  { design: 'CLOVER', value: 5 },
  { design: 'DIAMOND', value: 6 },
] as const;

const drawPhaseState: PanResponse = {
  players: [
    player({ cards: [...humanHand] }),
    player({ id: 1, isHuman: false, cardCount: 10, roundScore: 3, cumulativeScore: 10, chips: 45 }),
  ],
  phase: 0,
  roundNumber: 1,
  targetRounds: 3,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  discardTop: { design: 'HEART', value: 7 },
  drawPileCount: 250,
  deckSize: 320,
  winMeldCount: 11,
  gameEndFlag: false,
  winnerIdx: -1,
  panDeclarerIdx: -1,
  message: '',
  config: { playerCount: 4, cpuDifficulty: 1, targetRounds: 3 },
};

const playPhaseState: PanResponse = {
  ...drawPhaseState,
  phase: 1,
  players: [
    player({ cards: [...humanHand] }),
    player({
      id: 1,
      isHuman: false,
      cardCount: 7,
      chips: 45,
      meldedCount: 3,
      laidMelds: [
        {
          chipUnits: 0,
          cards: [
            { design: 'DIAMOND', value: 4 },
            { design: 'HEART', value: 4 },
            { design: 'CLOVER', value: 4 },
          ],
        },
      ],
    }),
  ],
};

// バジェ (3/5/7 のセット) を場に出した状態。4 のセットは valle ではない。
const valleMeldState: PanResponse = {
  ...drawPhaseState,
  phase: 1,
  players: [
    player({ cards: [...humanHand] }),
    player({
      id: 1,
      isHuman: false,
      cardCount: 7,
      laidMelds: [
        {
          chipUnits: 1,
          cards: [
            { design: 'DIAMOND', value: 5 },
            { design: 'HEART', value: 5 },
            { design: 'CLOVER', value: 5 },
          ],
        },
        {
          chipUnits: 0,
          cards: [
            { design: 'DIAMOND', value: 4 },
            { design: 'HEART', value: 4 },
            { design: 'CLOVER', value: 4 },
          ],
        },
      ],
    }),
  ],
};

const roundEndState: PanResponse = { ...drawPhaseState, phase: 2 };
const gameEndState: PanResponse = {
  ...drawPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};
const cpuTurnState: PanResponse = { ...drawPhaseState, currentPlayerIdx: 1 };
const noDiscardState: PanResponse = { ...drawPhaseState, discardTop: null };
const roundEndCpuCardsState: PanResponse = {
  ...drawPhaseState,
  phase: 2,
  players: [
    drawPhaseState.players[0],
    player({
      id: 1,
      isHuman: false,
      cardCount: 3,
      cards: [
        { design: 'DIAMOND', value: 5 },
        { design: 'CLOVER', value: 6 },
        { design: 'HEART', value: 7 },
      ],
      chips: 45,
      roundScore: 3,
      cumulativeScore: 10,
    }),
  ],
};

beforeEach(() => {
  mockExec.mockResolvedValue(drawPhaseState);
});

describe('PanPage', () => {
  it('preserves GUI settings on CLI reset', async () => {
    renderWithProviders(<PanPage />);
    try {
      fireEvent.click(await screen.findByText('設定'));
      fireEvent.change(screen.getByLabelText('プレイヤー数'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
      fireEvent.change(prompt, { target: { value: 'reset' } });
      fireEvent.keyDown(prompt, { key: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, {
          playerCount: 3,
          cpuDifficulty: 1,
          targetRounds: 3,
        }),
      );
    } finally {
      localStorage.removeItem('cli-mode-pan');
    }
  });
  it.each([
    {
      name: 'Pan declaration',
      state: { ...roundEndState, panDeclarerIdx: 1 },
      message: 'CPU 1がパンを宣言してラウンド終了',
    },
    { name: 'stock out', state: roundEndState, message: '山札切れでラウンド終了' },
  ])('shows the $name reason in the message box without repeating the phase label', async ({ state, message }) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<PanPage />);
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent(message);
    expect(screen.getAllByText('ラウンド終了')).toHaveLength(1);
  });

  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, message: 'Footer message test' });
    renderWithProviders(<PanPage />);
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent('Footer message test');
  });

  it('renders the game message in the play area on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      message: 'Mobile play-area message',
      messageCode: 'test.untranslated',
    });
    try {
      renderWithProviders(<PanPage />);
      await screen.findByText('Mobile play-area message');
      const status = screen.getByText('Mobile play-area message').closest('[role="status"]');
      if (!status) throw new Error('Mobile message must be inside its live region');
      expect(status).toHaveTextContent('Mobile play-area message');
      expect(status.closest('[data-testid="game-footer-message"]')).toBeNull();
      expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('collapses CPU details on mobile while keeping them in the DOM', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<PanPage />);
    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    expect(accordion).toHaveTextContent('CPU');
    expect(within(accordion).getByText(/10枚/)).not.toBeVisible();
    const scoreTable = screen.getByTestId('pan-score-table');
    expect(scoreTable).not.toHaveAttribute('open');
    expect(within(scoreTable).getByRole('table')).not.toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps the score table open on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    renderWithProviders(<PanPage />);
    const scoreTable = await screen.findByTestId('pan-score-table');
    expect(scoreTable).toHaveAttribute('open');
    expect(within(scoreTable).getByRole('table')).toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('prevents score table headers and dealer badge from wrapping', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<PanPage />);

    const scoreTable = await screen.findByTestId('pan-score-table');
    const headers = within(scoreTable).getAllByRole('columnheader');
    expect(headers).toHaveLength(5);
    for (const header of headers) {
      expect(header).toHaveClass('whitespace-nowrap');
    }

    expect(within(scoreTable).getByText('ディーラー')).toHaveClass('whitespace-nowrap');
  });

  it('keeps CPU melds and their chip units inside the CPU accordion', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<PanPage />);

    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    const chipUnits = within(accordion).getByTestId('pan-chip-units-1-0');
    expect(chipUnits).not.toBeVisible();
    expect(screen.queryByTestId('pan-chip-units-1-0')).toBe(chipUnits);

    fireEvent.click(within(accordion).getByText(/CPU対戦相手/));
    expect(chipUnits).toBeVisible();
    for (const meld of within(accordion).getAllByLabelText(/CPU 1 のメルド/)) {
      expect(meld).toBeVisible();
    }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('opens the mobile CPU accordion when a layoff target is available', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<PanPage />);

    const accordion = await screen.findByTestId('cpu-accordion');
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(accordion).toHaveAttribute('open');
    expect(within(accordion).getByTestId('pan-layoff-1-0')).toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps the desktop CPU accordion closed by default and opens it when a layoff target is available', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    renderWithProviders(<PanPage />);

    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(accordion).toHaveAttribute('open');
    expect(within(accordion).getByTestId('pan-chip-units-1-0')).toBeVisible();
    expect(within(accordion).getByTestId('pan-layoff-1-0')).toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PanPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 4,
        cpuDifficulty: 1,
        targetRounds: 3,
      }),
    );
  });

  it('renders draw phase with human cards', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♣ 5')).toBeInTheDocument();
    });
  });

  it('renders draw stock and draw discard buttons on human draw turn', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();
      expect(screen.getByTestId('pan-draw-pile-count')).toHaveTextContent('山札: 250枚');
      const actions = screen.getByTestId('game-footer-actions');
      expect(within(actions).getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
      expect(within(actions).getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();
      expect(actions.querySelector('[data-tutorial="pan-draw-area"]')).toBeInTheDocument();
      expect(
        actions.querySelector('[data-tutorial="pan-draw-area"] [data-testid="pan-draw-pile-count"]'),
      ).toBeInTheDocument();
    });
  });

  it('explains that drawing from an empty stock ends the round and keeps the action available', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, drawPileCount: 0 });
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByTestId('pan-draw-pile-count')).toHaveTextContent('山札: 0枚');
      expect(screen.getByText('山札が空です。山札から引くとラウンドが終了します。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeEnabled();
    });
  });

  it('draw discard button disabled when no discard top', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeDisabled());
  });

  it('calls drawstock when draw stock button clicked', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('calls drawdiscard when draw discard button clicked', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('renders meld and discard buttons on human play turn', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'メルド' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument();
    });
  });

  it('meld disabled with fewer than 3 cards, discard disabled without exactly 1', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルド' })).toBeDisabled());
    expect(screen.getByRole('button', { name: '捨てる' })).toBeDisabled();
  });

  it('meld enabled when 3 cards selected and calls meld', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♦ 6').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: 'メルド' })).not.toBeDisabled();
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', { cardIndices: [0, 1, 2] }));
  });

  it('discard enabled when 1 card selected and calls discard', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '捨てる' })).not.toBeDisabled();
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', { cardIndex: 0 }));
  });

  it('shows layoff button when 1 card selected in play phase and calls layoff', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    // No layoff target before selecting a card.
    expect(screen.queryByTestId('pan-layoff-1-0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    const layoffBtn = await screen.findByTestId('pan-layoff-1-0');
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(layoffBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', { meldOwner: 1, meldIdx: 0, cardIndex: 0 }));
  });

  it('does not show draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '捨て札から引く' })).not.toBeInTheDocument();
  });

  it('shows next round button on round end and calls nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows the round end reason and Pan declarer when applicable', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      panDeclarerIdx: 1,
      players: [player(), player({ id: 1, isHuman: false })],
    });
    renderWithProviders(<PanPage />);
    const reason = 'CPU 1がパンを宣言してラウンド終了';
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent(reason);
    expect(screen.getAllByText(reason)).toHaveLength(1);
  });

  it('shows stock out as the round end reason when there was no Pan declarer', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<PanPage />);
    const reason = '山札切れでラウンド終了';
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent(reason);
    expect(screen.getAllByText(reason)).toHaveLength(1);
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('shows CPU player area with chips', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1.*10枚/)).toBeInTheDocument());
  });

  it('score table shows all players and chips column', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByText('スコア')).toBeInTheDocument();
      expect(screen.getByText('あなた')).toBeInTheDocument();
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
      expect(screen.getByText('チップ')).toBeInTheDocument();
      expect(screen.queryByText('手札点')).not.toBeInTheDocument();
    });
  });

  it('marks the player at dealerIdx in the score table', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, dealerIdx: 1 });
    renderWithProviders(<PanPage />);
    const dealerBadge = await screen.findByText('ディーラー');
    expect(dealerBadge.closest('tr')).toHaveTextContent('CPU 1');
  });

  it('shows each player hand points in the score table at round end', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      players: [
        player({ handPoints: 0, roundScore: 0 }),
        player({ id: 1, isHuman: false, handPoints: 12, roundScore: 12 }),
      ],
    });
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('手札点')).toBeInTheDocument());
    const table = screen.getByText('スコア').parentElement?.querySelector('table');
    expect(table).toBeInTheDocument();
    expect(table).toHaveTextContent('手札点');
    expect(table).toHaveTextContent('0');
    expect(table).toHaveTextContent('12');
  });

  it('score table headers have scope="col"', async () => {
    const { container } = renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('あなた')).toBeInTheDocument());
    for (const th of container.querySelectorAll('th')) {
      expect(th).toHaveAttribute('scope', 'col');
    }
  });

  it('shows discard top card', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByText('捨て札')).toBeInTheDocument();
    });
  });

  it('does not show discard top label when null', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('捨て札')).not.toBeInTheDocument();
  });

  it('reveals CPU cards on round end', async () => {
    mockExec.mockResolvedValue(roundEndCpuCardsState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♦ 5')).toBeInTheDocument());
  });

  it('does not reveal CPU cards during draw phase', async () => {
    const drawWithCpuCards: PanResponse = {
      ...drawPhaseState,
      players: [
        drawPhaseState.players[0],
        player({ id: 1, isHuman: false, cardCount: 3, cards: [{ design: 'DIAMOND', value: 5 }] }),
      ],
    };
    mockExec.mockResolvedValue(drawWithCpuCards);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByAltText('♦ 5')).not.toBeInTheDocument();
  });

  it('card selection toggles aria-pressed', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('card buttons have aria-label with card name', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).toHaveAttribute('aria-label', '♠ A');
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 4,
        cpuDifficulty: 1,
        targetRounds: 3,
      }),
    );
  });

  it('shows and dismisses confirm dialog', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('settings panel changes playerCount', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '5' } });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 5,
        cpuDifficulty: 1,
        targetRounds: 3,
      }),
    );
  });

  it('round info displayed', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => {
      expect(screen.getByText('ラウンド 1/3')).toBeInTheDocument();
      expect(screen.getByText('山札: 250枚')).toBeInTheDocument();
    });
  });

  it('shows human meld progress toward the win condition', async () => {
    const progressState: PanResponse = {
      ...drawPhaseState,
      players: [player({ cards: [...humanHand], meldedCount: 4 }), drawPhaseState.players[1]],
    };
    mockExec.mockResolvedValue(progressState);
    renderWithProviders(<PanPage />);
    const bar = await screen.findByTestId('pan-meld-progress');
    expect(bar).toHaveTextContent('メルド 4/11');
    const progressbar = screen.getByRole('progressbar');
    expect(progressbar).toHaveAttribute('aria-valuenow', '4');
    expect(progressbar).toHaveAttribute('aria-valuemax', '11');
    // Not yet in the final stretch, so no "remaining" callout.
    expect(screen.queryByText('あと 2 枚')).not.toBeInTheDocument();
  });

  it('highlights remaining melds when close to going out', async () => {
    const closeState: PanResponse = {
      ...drawPhaseState,
      players: [player({ cards: [...humanHand], meldedCount: 9 }), drawPhaseState.players[1]],
    };
    mockExec.mockResolvedValue(closeState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByTestId('pan-meld-progress')).toHaveTextContent('メルド 9/11'));
    expect(screen.getByText('あと 2 枚')).toBeInTheDocument();
  });

  it('phase indicator shows your turn on human draw turn', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('あなたのターン'));
  });

  it('phase indicator shows waiting on cpu turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('待機中'));
  });

  it('number key toggles a card in play phase', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());
    vi.mocked(actionLogApi.pan).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));
    await waitFor(() => expect(actionLogApi.pan).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();
  });

  it('renders tutorial button and starts/skips tutorial', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });
});

describe('PanPage meld candidates', () => {
  // Hand with a set of three 5s (a legal meld candidate) plus a ♠4 that can be
  // laid off onto CPU 1's existing set of 4s (see playPhaseState).
  const meldableHand = [
    { design: 'SPADE', value: 5 },
    { design: 'HEART', value: 5 },
    { design: 'DIAMOND', value: 5 },
    { design: 'SPADE', value: 4 },
  ] as const;
  const meldablePlayState: PanResponse = {
    ...playPhaseState,
    players: [player({ cards: [...meldableHand] }), playPhaseState.players[1]],
  };

  // Near-miss: 6-J-Q of one suit LOOKS like a run, but 6 and J are not adjacent
  // in Pan's reduced deck (the 7 sits between them), so it is NOT a legal meld.
  const nearMissHand = [
    { design: 'SPADE', value: 6 },
    { design: 'SPADE', value: 11 },
    { design: 'SPADE', value: 12 },
  ] as const;
  const nearMissState: PanResponse = {
    ...playPhaseState,
    players: [player({ cards: [...nearMissHand] }), playPhaseState.players[1]],
  };

  afterEach(() => {
    localStorage.removeItem('hint_enabled_pan');
  });

  it('surfaces a set candidate when the hint toggle is on', async () => {
    localStorage.setItem('hint_enabled_pan', 'true');
    mockExec.mockResolvedValue(meldablePlayState);
    renderWithProviders(<PanPage />);
    expect(await screen.findByTestId('pan-meld-candidates')).toBeInTheDocument();
    expect(screen.getByTestId('pan-candidate-0-1-2')).toBeInTheDocument();
    expect(screen.getByText('セット')).toBeInTheDocument();
  });

  it('selecting a candidate selects those cards and enables meld', async () => {
    localStorage.setItem('hint_enabled_pan', 'true');
    mockExec.mockResolvedValue(meldablePlayState);
    renderWithProviders(<PanPage />);
    const candidate = await screen.findByTestId('pan-candidate-0-1-2');
    expect(screen.getByRole('button', { name: 'メルド' })).toBeDisabled();
    fireEvent.click(candidate);
    expect(screen.getByRole('button', { name: 'メルド' })).not.toBeDisabled();
    mockExec.mockClear();
    mockExec.mockResolvedValue(meldablePlayState);
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', { cardIndices: [0, 1, 2] }));
  });

  it('marks a layoff-able hand card', async () => {
    localStorage.setItem('hint_enabled_pan', 'true');
    mockExec.mockResolvedValue(meldablePlayState);
    renderWithProviders(<PanPage />);
    await screen.findByTestId('pan-meld-candidates');
    const layoffCard = screen.getByAltText('♠ 4').closest('button') as HTMLButtonElement;
    expect(layoffCard).toHaveAttribute('data-layoff-target', 'true');
  });

  it('does NOT surface a candidate for a near-but-invalid hand', async () => {
    localStorage.setItem('hint_enabled_pan', 'true');
    mockExec.mockResolvedValue(nearMissState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルド' })).toBeInTheDocument());
    expect(screen.queryByTestId('pan-meld-candidates')).not.toBeInTheDocument();
  });

  it('hides candidates when the hint toggle is off', async () => {
    localStorage.removeItem('hint_enabled_pan');
    mockExec.mockResolvedValue(meldablePlayState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルド' })).toBeInTheDocument());
    expect(screen.queryByTestId('pan-meld-candidates')).not.toBeInTheDocument();
  });

  // **チップ列が動いた理由を盤面から読めるようにする。**バジェ (3/5/7 のセット) は
  // 全員にチップを配るのに、どのメルドがそれなのか表示が無かった (#4853)。
  it('badges only the valle melds on the table', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    renderWithProviders(<PanPage />);

    await waitFor(() => expect(screen.getByTestId('pan-chip-units-1-0')).toBeInTheDocument());
    expect(screen.queryByTestId('pan-chip-units-1-1')).not.toBeInTheDocument();
  });
  it('groups each table meld with its owner and card names', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    renderWithProviders(<PanPage />);

    const firstMeld = await screen.findByRole('group', { name: 'CPU 1 のメルド: ♦ 5、♥ 5、♣ 5' });
    const secondMeld = screen.getByRole('group', { name: 'CPU 1 のメルド: ♦ 4、♥ 4、♣ 4' });
    expect(firstMeld).toBeInTheDocument();
    expect(secondMeld).toBeInTheDocument();
    expect(firstMeld).not.toBe(secondMeld);
  });
  it('overlaps only the second and later meld cards on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    const meld = await screen.findByRole('group', { name: 'CPU 1 のメルド: ♦ 4、♥ 4、♣ 4' });
    const images = within(meld).getAllByRole('img');
    const wrappers = images.map((image) => image.closest('.inline-block'));
    const overlap = `${-Math.round(Number.parseFloat(getComputedStyle(images[1]).width) * 0.6)}px`;
    expect(wrappers[0]).toHaveStyle({ marginLeft: '0px' });
    expect(wrappers[0]).not.toHaveClass('-ml-[60%]');
    expect(wrappers[1]).toHaveStyle({ marginLeft: overlap });
    expect(wrappers[2]).toHaveStyle({ marginLeft: overlap });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });
  it('uses compact overlapping meld cards on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    const meld = await screen.findByRole('group', { name: 'CPU 1 のメルド: ♦ 4、♥ 4、♣ 4' });
    const images = within(meld).getAllByRole('img');
    expect(images[0]).toHaveStyle({ width: '50px' });
    const wrappers = images.map((image) => image.closest('.inline-block'));
    expect(wrappers[0]).not.toHaveClass('-ml-[60%]');
    expect(wrappers[1]).toHaveStyle({ marginLeft: '-30px' });
    expect(wrappers[2]).toHaveStyle({ marginLeft: '-30px' });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });
  // **同じ「レイオフ」が卓の上に何個も並ぶ。**読み上げではどのプレイヤーの
  // どのメルド宛かが区別できなかった (#6502)。姉妹ゲーム Machiavelli は
  // 既に対象を読ませている。
  it('names the owner and the meld on every layoff button', async () => {
    mockExec.mockResolvedValue(valleMeldState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);

    const first = await screen.findByTestId('pan-layoff-1-0');
    const second = screen.getByTestId('pan-layoff-1-1');
    const labelOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? '';

    // 所有者と札そのものが読める。
    expect(labelOf(first)).toContain('CPU 1');
    expect(labelOf(first)).toContain('♦ 5');
    expect(labelOf(first)).not.toContain('{{');
    // 並んだ 2 つが**別物として**読める ── ここが本題。
    expect(labelOf(second)).toContain('♦ 4');
    expect(labelOf(first)).not.toBe(labelOf(second));
  });

  // プレイフェーズかつ自分の手番のときのみメルドボタンを表示する。
  it('renders pan-meld-button when play phase and human turn', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByTestId('pan-meld-button')).toBeInTheDocument());
  });

  it('does not render pan-meld-button outside play phase', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('pan-meld-button')).not.toBeInTheDocument();
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<PanPage />);
    expect(await screen.findByText('ドロー', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('draw', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('keeps the reset button and card shortcuts in the pinned footer, as the hand-wired page did', async () => {
    renderWithProviders(<PanPage />);
    const footer = await screen.findByTestId('game-footer-content');
    expect(footer).toContainElement(screen.getByRole('button', { name: 'リセット' }));
    expect(footer).toContainElement(screen.getByTestId('pan-kbd-shortcuts'));
  });
});

describe('PanPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PanPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<PanPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<PanPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

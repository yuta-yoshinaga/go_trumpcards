import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, indianRummyApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { renderWithProviders } from '../test/renderWithProviders';
import type { IndianRummyPlayer, IndianRummyResponse } from '../types/card';
import { IndianRummyPage } from './IndianRummyPage';

vi.mock('../api/gameApi', () => ({
  indianRummyApi: { exec: vi.fn() },
  actionLogApi: { indianrummy: vi.fn() },
}));

const mockExec = vi.mocked(indianRummyApi.exec);

function player(overrides: Partial<IndianRummyPlayer> = {}): IndianRummyPlayer {
  return {
    id: 0,
    isHuman: true,
    cardCount: 13,
    cards: [],
    roundScore: 0,
    cumulativeScore: 0,
    deadwood: 0,
    hasPureSequence: false,
    ...overrides,
  };
}

const drawPhaseState: IndianRummyResponse = {
  players: [
    player({
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
    }),
    player({ id: 1, isHuman: false, roundScore: 3, cumulativeScore: 10 }),
  ],
  phase: 0,
  roundNumber: 1,
  targetRounds: 3,
  currentPlayerIdx: 0,
  dealerIdx: 0,
  discardTop: { design: 'HEART', value: 7 },
  discardPile: [
    { design: 'SPADE', value: 3 },
    { design: 'HEART', value: 7 },
  ],
  drawPileCount: 40,
  wildJoker: { design: 'CLOVER', value: 5 },
  wildRank: 5,
  gameEndFlag: false,
  winnerIdx: -1,
  declarerIdx: -1,
  declarationValid: false,
  declarableDiscards: [],
  message: '',
  config: { playerCount: 4, cpuDifficulty: 1, targetRounds: 3 },
};

const discardPhaseState: IndianRummyResponse = { ...drawPhaseState, phase: 1 };

// 13-card arrangement that IS a valid declaration (two pure runs + two sets),
// verified against the Go domain. The 14th card (♣2) is the finish/discard card.
const declareValidHand: IndianRummyPlayer['cards'] = [
  { design: 'SPADE', value: 3 },
  { design: 'SPADE', value: 4 },
  { design: 'SPADE', value: 5 },
  { design: 'HEART', value: 7 },
  { design: 'HEART', value: 8 },
  { design: 'HEART', value: 9 },
  { design: 'DIAMOND', value: 10 },
  { design: 'CLOVER', value: 10 },
  { design: 'SPADE', value: 10 },
  { design: 'DIAMOND', value: 13 },
  { design: 'CLOVER', value: 13 },
  { design: 'HEART', value: 13 },
  { design: 'SPADE', value: 13 },
  { design: 'CLOVER', value: 2 }, // finish card (index 13)
];

const declareValidState: IndianRummyResponse = {
  ...discardPhaseState,
  wildJoker: null,
  wildRank: 0,
  players: [player({ cards: declareValidHand }), player({ id: 1, isHuman: false })],
};

// 13-card arrangement that is INVALID: only sets, no sequence at all (no pure
// sequence). The 14th card (♥8) is the finish card.
const declareNoPureHand: IndianRummyPlayer['cards'] = [
  { design: 'DIAMOND', value: 2 },
  { design: 'CLOVER', value: 2 },
  { design: 'SPADE', value: 2 },
  { design: 'DIAMOND', value: 6 },
  { design: 'CLOVER', value: 6 },
  { design: 'SPADE', value: 6 },
  { design: 'DIAMOND', value: 10 },
  { design: 'CLOVER', value: 10 },
  { design: 'SPADE', value: 10 },
  { design: 'DIAMOND', value: 13 },
  { design: 'CLOVER', value: 13 },
  { design: 'HEART', value: 13 },
  { design: 'SPADE', value: 13 },
  { design: 'HEART', value: 8 }, // finish card (index 13)
];

const declareNoPureState: IndianRummyResponse = {
  ...discardPhaseState,
  wildJoker: null,
  wildRank: 0,
  players: [player({ cards: declareNoPureHand }), player({ id: 1, isHuman: false })],
};

// 13-card arrangement that is INVALID: one pure run but 10 cards cannot all be
// melded (76 deadwood points). The 14th card (♣9) is the finish card.
const declareUncoveredHand: IndianRummyPlayer['cards'] = [
  { design: 'SPADE', value: 3 },
  { design: 'SPADE', value: 4 },
  { design: 'SPADE', value: 5 },
  { design: 'HEART', value: 7 },
  { design: 'DIAMOND', value: 9 },
  { design: 'CLOVER', value: 11 },
  { design: 'DIAMOND', value: 2 },
  { design: 'CLOVER', value: 13 },
  { design: 'SPADE', value: 8 },
  { design: 'HEART', value: 6 },
  { design: 'DIAMOND', value: 4 },
  { design: 'HEART', value: 12 },
  { design: 'SPADE', value: 1 },
  { design: 'CLOVER', value: 9 }, // finish card (index 13)
];

const declareUncoveredState: IndianRummyResponse = {
  ...discardPhaseState,
  wildJoker: null,
  wildRank: 0,
  players: [player({ cards: declareUncoveredHand }), player({ id: 1, isHuman: false })],
};
const roundEndState: IndianRummyResponse = { ...drawPhaseState, phase: 2 };
const gameEndState: IndianRummyResponse = {
  ...drawPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};
const gameEndByFlagState: IndianRummyResponse = {
  ...drawPhaseState,
  phase: 0,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};
const cpuTurnState: IndianRummyResponse = { ...drawPhaseState, currentPlayerIdx: 1 };
const noDiscardState: IndianRummyResponse = { ...drawPhaseState, discardTop: null };
const roundEndCpuCardsState: IndianRummyResponse = {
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
        { design: 'HEART', value: 8 },
      ],
      roundScore: 3,
      cumulativeScore: 10,
      deadwood: 19,
      hasPureSequence: true,
    }),
  ],
};

beforeEach(() => {
  mockExec.mockResolvedValue(drawPhaseState);
});

describe('IndianRummyPage', () => {
  it.each([
    { name: 'declaration', state: { ...roundEndState, declarerIdx: 1 }, message: 'CPU 1が宣言してラウンド終了' },
    { name: 'stock out', state: roundEndState, message: '山札切れでラウンド終了' },
  ])('shows the $name reason in the message box without repeating the phase label', async ({ state, message }) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<IndianRummyPage />);
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent(message);
    expect(screen.getAllByText('ラウンド終了')).toHaveLength(1);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<IndianRummyPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 4,
        cpuDifficulty: 1,
        targetRounds: 3,
      }),
    );
  });

  it('renders draw phase with human cards', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('renders discard history oldest first and marks the latest card', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('indianrummy-discard-history-details')).toBeInTheDocument());
    const history = screen.getByTestId('indianrummy-discard-history');
    fireEvent.click(within(history).getByText('捨て札の履歴（古い順）'));
    await waitFor(() => expect(screen.getByTestId('indianrummy-discard-latest')).toBeInTheDocument());
    expect(history).toHaveTextContent('捨て札の履歴（古い順）');
    expect(history.querySelectorAll('img')).toHaveLength(2);
    expect(screen.getByRole('img', { name: '♣ 5' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '♥ 7' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: '♥ 7' })).toHaveLength(1);
    expect(screen.getByTestId('indianrummy-discard-latest')).toHaveTextContent('最新');
  });

  it('keeps the discard history area empty without breaking when there are no discards', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: null, discardPile: [] });
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('indianrummy-discard-history')).toBeInTheDocument());
    expect(screen.getByTestId('indianrummy-discard-history')).toBeEmptyDOMElement();
  });

  it('marks wild-rank cards in the human hand with a WILD badge', async () => {
    const wildInHandState: IndianRummyResponse = {
      ...drawPhaseState,
      players: [
        player({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'DIAMOND', value: 5 }, // matches wildJoker rank 5 -> wild
            { design: 'JOKER', value: 0 }, // printed joker -> wild
          ],
        }),
        drawPhaseState.players[1],
      ],
    };
    mockExec.mockResolvedValue(wildInHandState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    // Two of the three hand cards are wild (the rank-5 card and the printed joker).
    expect(screen.getAllByTestId('ir-wild-badge')).toHaveLength(2);
    // The non-wild ace carries no wild annotation in its label.
    expect(screen.getByRole('button', { name: '♠ A' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /♦ 5 .*ワイルド/ })).toBeInTheDocument();
  });

  it('marks wild-rank cards in revealed CPU hands with a WILD badge', async () => {
    mockExec.mockResolvedValue(roundEndCpuCardsState);
    renderWithProviders(<IndianRummyPage />);
    // CPU hand has a rank-5 card (DIAMOND 5) matching the wild joker.
    await waitFor(() => expect(screen.getAllByTestId('ir-wild-badge').length).toBeGreaterThanOrEqual(1));
  });

  it('renders draw stock and draw discard buttons on human draw turn', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
      expect(
        within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();
    });
    expect(screen.getByTestId('indianrummy-discard-draw-target')).toHaveTextContent('対象: ♥ 7');
    expect(screen.getByRole('button', { name: '山札から引く' })).not.toHaveTextContent('♥ 7');
  });

  it('updates the discard draw target from the server state', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('indianrummy-discard-draw-target')).toHaveTextContent('♥ 7'));
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: { design: 'SPADE', value: 9 } });
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));
    await waitFor(() => expect(screen.getByTestId('indianrummy-discard-draw-target')).toHaveTextContent('対象: ♠ 9'));
    expect(screen.getByTestId('indianrummy-discard-draw-target')).not.toHaveTextContent('♥ 7');
  });

  it('draw discard button disabled when no discard top', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeDisabled());
  });

  it('calls drawstock when draw stock button clicked', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('calls drawdiscard when draw discard button clicked', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('renders discard and declare buttons on human discard turn', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '宣言' })).toBeInTheDocument();
    });
  });

  it('discard and declare disabled when not exactly 1 card selected', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨てる' })).toBeDisabled());
    expect(screen.getByRole('button', { name: '宣言' })).toBeDisabled();
  });

  it('discard button enabled when 1 card selected', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '捨てる' })).not.toBeDisabled();
  });

  it('calls discard command when discard button clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('calls declare command when declare button clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(screen.getByRole('button', { name: '宣言' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('declare', 0));
  });

  // -- Declaration preview (client-side) --
  it('does not show the declare preview until a finish card is selected', async () => {
    mockExec.mockResolvedValue(declareValidState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '宣言' })).toBeInTheDocument());
    expect(screen.getByTestId('indianrummy-declare-preview')).toBeEmptyDOMElement();
  });

  it('shows a valid declare preview when the remaining 13 cards form a valid declaration', async () => {
    mockExec.mockResolvedValue(declareValidState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♣ 2')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♣ 2').closest('button') as HTMLButtonElement);
    const preview = await screen.findByTestId('indianrummy-declare-preview');
    expect(preview).toBeInTheDocument();
    expect(screen.getByTestId('indianrummy-declare-preview-valid')).toBeInTheDocument();
    expect(screen.queryByTestId('indianrummy-declare-preview-invalid')).not.toBeInTheDocument();
    // Declare button is never blocked by the preview.
    expect(screen.getByRole('button', { name: '宣言' })).not.toBeDisabled();
  });

  it('warns about a missing pure sequence and the penalty for an invalid declaration', async () => {
    mockExec.mockResolvedValue(declareNoPureState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♥ 8')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♥ 8').closest('button') as HTMLButtonElement);
    await screen.findByTestId('indianrummy-declare-preview-invalid');
    expect(screen.getByText('純シーケンス未成立')).toBeInTheDocument();
    expect(screen.getByText('このまま宣言すると +80 点')).toBeInTheDocument();
    // Player can still force the declaration through.
    expect(screen.getByRole('button', { name: '宣言' })).not.toBeDisabled();
  });

  it('warns about unmelded cards when a pure sequence exists but cards are uncovered', async () => {
    mockExec.mockResolvedValue(declareUncoveredState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♣ 9')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♣ 9').closest('button') as HTMLButtonElement);
    await screen.findByTestId('indianrummy-declare-preview-invalid');
    expect(screen.queryByText('純シーケンス未成立')).not.toBeInTheDocument();
    expect(screen.getByText(/未メルド .*枚（76 点）/)).toBeInTheDocument();
  });

  it('does not show draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '捨て札から引く' })).not.toBeInTheDocument();
  });

  it('shows next round button on round end and calls nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-3 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());
  });

  it('shows error alert', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('shows CPU player area', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1.*13枚/)).toBeInTheDocument());
  });

  it('score table shows all players', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByText('スコア')).toBeInTheDocument();
      expect(screen.getByText('あなた')).toBeInTheDocument();
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
    });
  });

  it('collapses reference areas and CPU seats on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('ir-score-details')).toBeInTheDocument());
    expect(screen.getByTestId('ir-score-details')).not.toHaveAttribute('open');
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
    expect(screen.getByRole('table')).not.toBeVisible();
    expect(screen.getByText(/CPU 1.*13枚/)).not.toBeVisible();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it('opens score table and CPU seats on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('ir-score-details')).toHaveAttribute('open'));
    expect(screen.getByTestId('cpu-accordion')).toHaveAttribute('open');
    expect(screen.getByText('スコア')).toBeVisible();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });

  it('score table headers have scope="col"', async () => {
    const { container } = renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('あなた')).toBeInTheDocument());
    for (const th of container.querySelectorAll('th')) {
      expect(th).toHaveAttribute('scope', 'col');
    }
  });

  it('shows wild joker indicator', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByTestId('indianrummy-wild-joker')).toBeInTheDocument();
      expect(screen.getByText('ワイルドジョーカー')).toBeInTheDocument();
    });
  });

  it('shows discard top card', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByText('捨て札の履歴（古い順）')).toBeInTheDocument();
      expect(screen.getByAltText('♥ 7')).toBeInTheDocument();
    });
  });

  it('does not show discard top when null', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('捨て札')).not.toBeInTheDocument();
  });

  it('reveals CPU cards, deadwood, and pure-sequence badge on round end', async () => {
    mockExec.mockResolvedValue(roundEndCpuCardsState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♦ 5')).toBeInTheDocument();
      expect(screen.getByText(/デッドウッド 19/)).toBeInTheDocument();
      expect(screen.getByText('純シーケンス有')).toBeInTheDocument();
    });
  });

  it('does not reveal CPU cards during draw phase', async () => {
    const drawWithCpuCards: IndianRummyResponse = {
      ...drawPhaseState,
      players: [
        drawPhaseState.players[0],
        player({ id: 1, isHuman: false, cardCount: 3, cards: [{ design: 'DIAMOND', value: 5 }] }),
      ],
    };
    mockExec.mockResolvedValue(drawWithCpuCards);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByAltText('♦ 5')).not.toBeInTheDocument();
  });

  it('keeps only the hand in the footer and places reset and shortcuts in the play area', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('indianrummy-hand-status')).toBeInTheDocument());

    const footer = screen.getByTestId('game-footer-content');
    const playArea = footer.parentElement?.previousElementSibling;
    const handStatus = screen.getByTestId('indianrummy-hand-status');
    expect(footer).not.toContainElement(handStatus);
    expect(playArea).toContainElement(handStatus);
    expect(playArea).toHaveClass('overflow-y-auto');
    expect(within(footer).getByAltText('♠ A').closest('[data-tutorial="ir-player-hand"]')).toBeInTheDocument();

    const resetButton = document.querySelector<HTMLButtonElement>('[data-tutorial="ir-reset-button"]');
    const shortcuts = screen.getByTestId('indian-rummy-kbd-shortcuts');
    for (const element of [resetButton, shortcuts]) {
      expect(footer).not.toContainElement(element);
      expect(playArea).toContainElement(element);
    }
  });

  it('card selection toggles aria-pressed', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('card buttons have aria-label with card name', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).toHaveAttribute('aria-label', '♠ A');
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<IndianRummyPage />);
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
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('settings panel changes playerCount', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '3' } });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 3,
        cpuDifficulty: 1,
        targetRounds: 3,
      }),
    );
  });

  it('settings panel changes targetRounds', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[2], { target: { value: '5' } });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 4,
        cpuDifficulty: 1,
        targetRounds: 5,
      }),
    );
  });

  it('round info displayed', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => {
      expect(screen.getByText('ラウンド 1/3')).toBeInTheDocument();
      expect(screen.getByText('山札: 40枚')).toBeInTheDocument();
    });
  });

  it('shows loading state and disables reset while loading', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    let resolve!: (value: IndianRummyResponse) => void;
    const slow = new Promise<IndianRummyResponse>((r) => {
      resolve = r;
    });
    mockExec.mockReturnValueOnce(slow);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    expect(screen.getByRole('button', { name: 'リセット' })).toBeDisabled();
    resolve(drawPhaseState);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
  });

  it('sets aria-busy on container', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
    const container = screen.getByRole('button', { name: 'リセット' }).closest('[aria-busy]') as HTMLElement;
    expect(container).toHaveAttribute('aria-busy', 'false');
  });

  // -- PhaseIndicator --
  it('phase indicator shows your turn on human draw turn', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('あなたのターン'));
  });

  it('phase indicator shows waiting on cpu turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('待機中'));
  });

  // -- Keyboard navigation --
  it('number key toggles a card in discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects the thirteenth card with arrow keys and Space', async () => {
    const thirteenCardState = {
      ...discardPhaseState,
      players: [
        player({ cards: Array.from({ length: 13 }, (_, value) => ({ design: 'SPADE' as const, value: value + 1 })) }),
        discardPhaseState.players[1],
      ],
    };
    mockExec.mockResolvedValue(thirteenCardState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(13));
    for (let i = 0; i < 12; i++) fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: ' ' });
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
    expect(screen.getAllByRole('button', { pressed: true })[0]).toHaveAttribute('aria-label', '♠ K');
  });

  it('shows keyboard outline only after arrow navigation and on the focused card', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button', { pressed: false });
    expect(cardButtons[0]).not.toHaveClass('outline-2');
    expect(cardButtons[1]).not.toHaveClass('outline-2');

    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(cardButtons[0]).not.toHaveClass('outline-2');
    expect(cardButtons[1]).toHaveClass('outline-2', 'outline-offset-2', 'outline-ds-accent');
  });

  it('Enter key triggers discard in discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.keyDown(document, { key: '1' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('Escape key clears selection', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('keyboard nav disabled in draw phase', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('keyboard nav disabled when not human turn', async () => {
    mockExec.mockResolvedValue({ ...discardPhaseState, currentPlayerIdx: 1 });
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('CPU 1')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  // -- Action log --
  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());
    vi.mocked(actionLogApi.indianrummy).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));
    await waitFor(() => expect(actionLogApi.indianrummy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();
    fireEvent.click(screen.getByText('閉じる'));
    await waitFor(() => expect(screen.queryByText(/^棋譜$/)).not.toBeInTheDocument());
  });

  it('does not show action log button when not game end', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('棋譜を見る')).not.toBeInTheDocument();
  });

  // -- Tutorial --
  it('renders tutorial button and starts/skips tutorial', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  // **CUI は DISCARD の手番で毎ターン出している。**Web は「1 枚選んで残り 13 枚が
  // 成立するとき」しか出しておらず、思案中に確認できなかった (#4824)。
  it('always shows the deadwood and pure-sequence status during the discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);

    const status = await screen.findByTestId('indianrummy-hand-status');
    expect(status).toHaveTextContent('デッドウッド');
    // カードを 1 枚も選んでいない状態で出ている。
    expect(screen.getByTestId('indianrummy-declare-preview')).toBeEmptyDOMElement();
  });

  it('does not show the hand status outside the discard phase', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<IndianRummyPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('indianrummy-hand-status')).not.toBeInTheDocument();
  });

  it('marks declarable discard candidates in the hand and accessible name', async () => {
    mockExec.mockResolvedValue({ ...discardPhaseState, declarableDiscards: [0] });
    renderWithProviders(<IndianRummyPage />);

    const candidate = await screen.findByRole('button', { name: /♠ A.*上がり候補/ });
    expect(candidate).toHaveClass('ring-ds-success');
    expect(screen.getByRole('button', { name: '♥ J' })).not.toHaveClass('ring-ds-success');
  });

  it('does not mark cards when there are no declarable discard candidates', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    const card = await screen.findByRole('button', { name: '♠ A' });
    expect(card).not.toHaveClass('ring-ds-success');
  });

  it('does not mark candidate indices outside the discard phase', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<IndianRummyPage />);
    expect(await screen.findByRole('button', { name: '♠ A' })).not.toHaveClass('ring-ds-success');
  });
});

// #5501: 表示されるのは合計の未メルド点数だけで、なぜその数字になるのかを
// 個々のカードから逆算する手掛かりが無かった。
describe('IndianRummyPage points legend', () => {
  it('shows the card-point legend next to the deadwood readout', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<IndianRummyPage />);
    const legend = await screen.findByTestId('indianrummy-points-legend');
    // **A が 10 点であることが読み取れること。** ここが標準のジンラミー系と違う。
    expect(legend.textContent).toMatch(/A/);
    expect(legend.textContent).toMatch(/10/);
    // ワイルドが 0 点であることも同じ行で言う (tutorial.wildJoker と矛盾しない)。
    expect(legend.textContent).toMatch(/0/);
  });
  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, message: 'Footer guidance' });
    renderWithProviders(<IndianRummyPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage.querySelector('[role="status"], [role="alert"]')).toHaveTextContent('Footer guidance');
  });
  it('renders the game message in the play area instead of the footer on mobile', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, message: 'Mobile guidance' });
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    renderWithProviders(<IndianRummyPage />);

    const messageText = await screen.findByText('Mobile guidance');
    const message = messageText.closest('[role="status"], [role="alert"]');
    expect(message?.closest('.flex-1.overflow-y-auto')).not.toBeNull();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
  });
});

describe('IndianRummy win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 0 });
    renderWithProviders(<IndianRummyPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<IndianRummyPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

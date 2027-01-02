import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, chinchonApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { ChinchonResponse } from '../types/card';
import { ChinchonPage } from './ChinchonPage';

vi.mock('../api/gameApi', () => ({
  chinchonApi: { exec: vi.fn() },
  actionLogApi: { chinchon: vi.fn() },
}));

const mockExec = vi.mocked(chinchonApi.exec);

const RESET_CONFIG = { playerCount: 2, knockThreshold: 5, eliminationLimit: 100 };

const drawPhaseState: ChinchonResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 7,
      roundDeadwoodCards: [],
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
      eliminated: false,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 7,
      cards: [],
      roundDeadwoodCards: [],
      roundScore: 3,
      cumulativeScore: 10,
      eliminated: false,
    },
  ],
  phase: 0,
  roundNumber: 1,
  roundScoreHistory: [],
  currentPlayerIdx: 0,
  discardTop: { design: 'HEART', value: 7 },
  drawPileCount: 30,
  gameEndFlag: false,
  winnerIdx: -1,
  knockerIdx: -1,
  wonByChinchon: false,
  knockerMelds: [],
  layoffableIndices: [],
  message: '',
  config: { playerCount: 2, knockThreshold: 5, eliminationLimit: 100 },
};

const discardPhaseState: ChinchonResponse = { ...drawPhaseState, phase: 1 };

const layoffPhaseState: ChinchonResponse = {
  ...drawPhaseState,
  phase: 2,
  knockerIdx: 1,
  knockerMelds: [
    {
      cards: [
        { design: 'SPADE', value: 3 },
        { design: 'HEART', value: 3 },
        { design: 'DIAMOND', value: 3 },
      ],
    },
  ],
  layoffableIndices: [0],
};

const roundEndState: ChinchonResponse = { ...drawPhaseState, phase: 3 };

const gameEndState: ChinchonResponse = {
  ...drawPhaseState,
  phase: 4,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const gameEndByFlagState: ChinchonResponse = {
  ...drawPhaseState,
  phase: 0,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const cpuTurnState: ChinchonResponse = { ...drawPhaseState, currentPlayerIdx: 1 };

beforeEach(() => {
  mockExec.mockResolvedValue(drawPhaseState);
});

describe('ChinchonPage', () => {
  it('renders server round score history by round and player', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      roundScoreHistory: [
        [4, 7],
        [0, 12],
      ],
    });
    renderWithProviders(<ChinchonPage />);

    const history = await screen.findByTestId('chinchon-score-history');
    expect(history).toHaveTextContent('得点履歴');
    expect(history).toHaveTextContent('4');
    expect(history).toHaveTextContent('7');
    expect(history).toHaveTextContent('12');
    expect(within(history).getAllByRole('row')).toHaveLength(3);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<ChinchonPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, RESET_CONFIG));
  });

  it('shows server round deadwood cards and scores after knock and layoff', async () => {
    const scoredState: ChinchonResponse = {
      ...roundEndState,
      knockerIdx: 0,
      players: [
        {
          ...drawPhaseState.players[0],
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'CLOVER', value: 3 },
          ],
          roundDeadwoodCards: [
            { design: 'SPADE', value: 5 },
            { design: 'CLOVER', value: 3 },
          ],
          roundScore: 8,
        },
        {
          ...drawPhaseState.players[1],
          cards: [{ design: 'DIAMOND', value: 2 }],
          roundDeadwoodCards: [{ design: 'DIAMOND', value: 2 }],
          roundScore: 2,
        },
      ],
    };
    mockExec.mockResolvedValue(scoredState);
    renderWithProviders(<ChinchonPage />);

    expect(await screen.findByText('デッドウッド（ノック時）: ♠ 5、♣ 3 = 8点')).toBeInTheDocument();
    expect(screen.getByText('デッドウッド（レイオフ後）: ♦ 2 = 2点')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '内訳' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '8' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '0' })).toBeInTheDocument();
  });

  it('shows the server Chinchón win breakdown for the winner', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, wonByChinchon: true });
    renderWithProviders(<ChinchonPage />);
    expect(await screen.findByText('チンチョン勝利: 0点')).toBeInTheDocument();
    expect(screen.getByTestId('ch-score-breakdown-1')).toHaveTextContent('—');
  });

  it('shows live deadwood indicator during discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByTestId('chinchon-deadwood-indicator')).toBeInTheDocument());
  });

  it('pulses the knock button when deadwood is at or below the threshold', async () => {
    const lowDeadwoodHand: ChinchonResponse = {
      ...discardPhaseState,
      players: [
        {
          ...discardPhaseState.players[0],
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'SPADE', value: 6 },
            { design: 'SPADE', value: 7 },
            { design: 'HEART', value: 1 },
          ],
        },
        ...discardPhaseState.players.slice(1),
      ],
    };
    mockExec.mockResolvedValue(lowDeadwoodHand);
    renderWithProviders(<ChinchonPage />);
    const knockBtn = await screen.findByTestId('chinchon-knock-button');
    expect(knockBtn.className).toContain('animate-pulse');

    // **パルスと色は支援技術に届かない。**ノック可能になった瞬間を知る手立てが
    // 無く、毎回手札を数え直すしかなかった (#6461)。
    const live = screen.getByTestId('chinchon-knock-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('ノックできます');
    expect(live.textContent).not.toContain('{{');
  });

  // 領域は**常設**で中身だけが差し替わる。ノック可能でない間は空 ── これがあるから
  // 手番が続いても読み上げが繰り返されない (中身が変わったときだけ読まれる)。
  it('keeps the knock live region mounted and silent until knocking is possible', async () => {
    // 上限 5 に対しデッドウッド 8 (♠5 + ♣3、♥K を捨てた後) ── まだノックできない。
    const highDeadwoodHand: ChinchonResponse = {
      ...discardPhaseState,
      players: [
        {
          ...discardPhaseState.players[0],
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 13 },
            { design: 'CLOVER', value: 3 },
          ],
        },
        ...discardPhaseState.players.slice(1),
      ],
    };
    mockExec.mockResolvedValue(highDeadwoodHand);
    renderWithProviders(<ChinchonPage />);

    const live = await screen.findByTestId('chinchon-knock-live');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live.textContent).toBe('');
    // 視覚側もまだ光っていない。
    expect(screen.getByTestId('chinchon-knock-button').className).not.toContain('animate-pulse');
  });

  it('shows a per-card deadwood breakdown during the discard phase', async () => {
    // No melds possible; best discard drops ♥K, leaving ♠5 + ♣3 = 8 deadwood.
    const handWithDeadwood: ChinchonResponse = {
      ...discardPhaseState,
      players: [
        {
          ...discardPhaseState.players[0],
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 13 },
            { design: 'CLOVER', value: 3 },
          ],
        },
        ...discardPhaseState.players.slice(1),
      ],
    };
    mockExec.mockResolvedValue(handWithDeadwood);
    renderWithProviders(<ChinchonPage />);
    const bd = await screen.findByTestId('chinchon-deadwood-breakdown');
    expect(bd).toHaveTextContent('5 + 3 = 8');
  });

  it('renders draw phase with human cards', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('renders draw stock and draw discard buttons when human draw turn', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();
    });
  });

  it('calls drawstock command when draw stock button is clicked', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('calls drawdiscard command when draw discard button is clicked', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('renders discard and knock buttons when human discard turn', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'ノック' })).toBeInTheDocument();
    });
  });

  it('calls discard command when discard button is clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('calls knock command (which discards a card) when knock button is clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(layoffPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'ノック' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('knock', 0));
  });

  it('renders layoff and skip buttons when human layoff turn', async () => {
    mockExec.mockResolvedValue(layoffPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'レイオフ' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument();
    });
  });

  it('calls layoff command when layoff button is clicked', async () => {
    mockExec.mockResolvedValue(layoffPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(screen.getByRole('button', { name: 'レイオフ' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', undefined, undefined, [0]));
  });

  it('calls layoff with empty array when skip button is clicked', async () => {
    mockExec.mockResolvedValue(layoffPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', undefined, undefined, []));
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('calls nextround when next round button is clicked', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-4 phase (instant Chinchón win)', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('renders three opponents for a 4-player game', async () => {
    const fourPlayerState: ChinchonResponse = {
      ...drawPhaseState,
      players: [
        drawPhaseState.players[0],
        {
          id: 1,
          isHuman: false,
          cardCount: 7,
          cards: [],
          roundDeadwoodCards: [],
          roundScore: 0,
          cumulativeScore: 0,
          eliminated: false,
        },
        {
          id: 2,
          isHuman: false,
          cardCount: 7,
          cards: [],
          roundDeadwoodCards: [],
          roundScore: 0,
          cumulativeScore: 0,
          eliminated: false,
        },
        {
          id: 3,
          isHuman: false,
          cardCount: 7,
          cards: [],
          roundDeadwoodCards: [],
          roundScore: 0,
          cumulativeScore: 0,
          eliminated: false,
        },
      ],
      config: { ...drawPhaseState.config, playerCount: 4 },
    };
    mockExec.mockResolvedValue(fourPlayerState);
    renderWithProviders(<ChinchonPage />);
    // Each CPU appears in the sidebar (with a card count) and the score table.
    await waitFor(() => {
      expect(screen.getByText(/CPU 1.*7枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 2.*7枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 3.*7枚/)).toBeInTheDocument();
    });
  });

  it('marks an eliminated player in the score table', async () => {
    const eliminatedState: ChinchonResponse = {
      ...drawPhaseState,
      players: [
        drawPhaseState.players[0],
        {
          id: 1,
          isHuman: false,
          cardCount: 0,
          cards: [],
          roundDeadwoodCards: [],
          roundScore: 0,
          cumulativeScore: 120,
          eliminated: true,
        },
      ],
    };
    mockExec.mockResolvedValue(eliminatedState);
    const { container } = renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(container.querySelector('.line-through')).toBeInTheDocument();
  });

  it('card selection toggle via aria-pressed', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, RESET_CONFIG));
  });

  it('settings panel changes playerCount', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '4' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { ...RESET_CONFIG, playerCount: 4 }));
  });

  it('settings panel changes knockThreshold sent on reset', async () => {
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByTestId('chinchon-knock-threshold-select'), { target: { value: '10' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { ...RESET_CONFIG, knockThreshold: 10 }),
    );
  });

  it('does not show draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
  });

  it('Enter key triggers discard in discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '1' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.chinchon).mockResolvedValueOnce({
      entries: [
        {
          turnNumber: 1,
          playerIdx: 0,
          actionType: 'draw_stock',
          detail: 'あなたが山札から引いた',
          detailCode: 'chinchon.log.drawStock',
          detailParams: { name: 'あなた' },
          cards: [],
        },
      ],
    });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.chinchon).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();
    expect(await screen.findByText(/draw_stock: あなたが山札から引いた/)).toBeInTheDocument();
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  // Hand with a ♠5-6-7 run (idx 0-2) plus ♥5, ♥6 deadwood (idx 3-4).
  const meldHandState: ChinchonResponse = {
    ...discardPhaseState,
    players: [
      {
        ...discardPhaseState.players[0],
        cards: [
          { design: 'SPADE', value: 5 },
          { design: 'SPADE', value: 6 },
          { design: 'SPADE', value: 7 },
          { design: 'HEART', value: 5 },
          { design: 'HEART', value: 6 },
        ],
      },
      ...discardPhaseState.players.slice(1),
    ],
  };

  it('color-codes meld vs deadwood hand cards during the discard phase', async () => {
    mockExec.mockResolvedValue(meldHandState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByTestId('chinchon-hand-card-0')).toBeInTheDocument());

    // Run members are melds; the two loose hearts are deadwood.
    expect(screen.getByTestId('chinchon-hand-card-0')).toHaveAttribute('data-meld', 'meld');
    expect(screen.getByTestId('chinchon-hand-card-1')).toHaveAttribute('data-meld', 'meld');
    expect(screen.getByTestId('chinchon-hand-card-2')).toHaveAttribute('data-meld', 'meld');
    expect(screen.getByTestId('chinchon-hand-card-3')).toHaveAttribute('data-meld', 'deadwood');
    expect(screen.getByTestId('chinchon-hand-card-4')).toHaveAttribute('data-meld', 'deadwood');

    // Legend distinguishes the two categories with a non-color cue (label text).
    expect(screen.getByTestId('chinchon-meld-legend')).toHaveTextContent('メルド');
    expect(screen.getByTestId('chinchon-meld-legend')).toHaveTextContent('デッドウッド');
  });

  it('re-splits the meld coloring when a discard candidate is selected', async () => {
    mockExec.mockResolvedValue(meldHandState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByTestId('chinchon-hand-card-1')).toBeInTheDocument());

    // Projecting the discard of ♠5 breaks the run, so ♠6 is no longer a meld.
    fireEvent.click(screen.getByTestId('chinchon-hand-card-0'));
    expect(screen.getByTestId('chinchon-hand-card-1')).toHaveAttribute('data-meld', 'deadwood');
    expect(screen.getByTestId('chinchon-hand-card-2')).toHaveAttribute('data-meld', 'deadwood');
  });

  it('does not color-code hand cards outside the discard phase', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByTestId('chinchon-hand-card-0')).toBeInTheDocument());
    expect(screen.getByTestId('chinchon-hand-card-0')).not.toHaveAttribute('data-meld');
    expect(screen.queryByTestId('chinchon-meld-legend')).not.toBeInTheDocument();
  });

  it('rings layoffable hand cards and not unavailable cards', async () => {
    mockExec.mockResolvedValue(layoffPhaseState);
    renderWithProviders(<ChinchonPage />);
    await waitFor(() => expect(screen.getByTestId('chinchon-hand-card-0')).toBeInTheDocument());

    expect(screen.getByTestId('chinchon-hand-card-0')).toHaveAttribute('data-layoffable', 'true');
    expect(screen.getByTestId('chinchon-hand-card-0').style.outline).toContain('var(--color-ds-success)');
    expect(screen.getByTestId('chinchon-hand-card-1')).toHaveAttribute('data-layoffable', 'false');
    expect(screen.getByTestId('chinchon-hand-card-1').style.outline).not.toContain('var(--color-ds-success)');
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ChinchonPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
});

describe('Chinchon win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 0 });
    renderWithProviders(<ChinchonPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<ChinchonPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

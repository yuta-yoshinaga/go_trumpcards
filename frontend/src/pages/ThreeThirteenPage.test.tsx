import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, threethirteenApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { renderWithProviders } from '../test/renderWithProviders';
import type { ThreeThirteenResponse } from '../types/card';
import { ThreeThirteenPage } from './ThreeThirteenPage';

vi.mock('../api/gameApi', () => ({
  threethirteenApi: { exec: vi.fn() },
  actionLogApi: { threethirteen: vi.fn() },
}));

const mockExec = vi.mocked(threethirteenApi.exec);

const RESET_CONFIG = { cpuDifficulty: 1, playerCount: 2 };

const drawPhaseState: ThreeThirteenResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 4,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
      deadwood: 11,
      melds: [],
      deadwoodIndices: [],
      roundScore: 0,
      cumulativeScore: 0,
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 4,
      cards: [],
      deadwood: 0,
      melds: [],
      deadwoodIndices: [],
      roundScore: 3,
      cumulativeScore: 10,
    },
  ],
  phase: 0,
  round: 2,
  roundScoreHistory: [[3, 7]],
  maxRound: 11,
  wildRank: 4,
  dealCount: 4,
  currentPlayerIdx: 0,
  knockerIdx: -1,
  discardTop: { design: 'HEART', value: 7 },
  drawPileCount: 30,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, playerCount: 2 },
};

const discardPhaseState: ThreeThirteenResponse = { ...drawPhaseState, phase: 1 };
const roundEndState: ThreeThirteenResponse = { ...drawPhaseState, phase: 2 };
const gameEndState: ThreeThirteenResponse = {
  ...drawPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};
const cpuTurnState: ThreeThirteenResponse = { ...drawPhaseState, currentPlayerIdx: 1 };

beforeEach(() => {
  mockExec.mockResolvedValue(drawPhaseState);
});

describe('ThreeThirteenPage', () => {
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<ThreeThirteenPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, RESET_CONFIG));
  });

  it('shows round, wild rank, and deal count banner', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByTestId('threethirteen-round-banner')).toBeInTheDocument());
    const banner = screen.getByTestId('threethirteen-round-banner');
    expect(banner).toHaveTextContent('ワイルド: 4');
    expect(banner).toHaveTextContent('ラウンド 2 / 11');
    expect(screen.queryByTestId('threethirteen-final-round-badge')).not.toBeInTheDocument();
    expect(screen.getByText('山札: 30枚')).toHaveClass('whitespace-nowrap');
  });

  it('identifies the CPU knocker and warns the human that this is their final turn', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, knockerIdx: 1 });
    renderWithProviders(<ThreeThirteenPage />);

    const knocker = await screen.findByTestId('threethirteen-knocker-1');
    expect(knocker).toHaveTextContent('ノック済み');
    expect(screen.getByTestId('threethirteen-knock-banner')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('threethirteen-knock-banner')).toHaveTextContent(
      'CPU 1 がノックしました。あなたの最後のターンです。',
    );
  });

  it('announces a knock without calling it the human final turn while a CPU has the turn', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, knockerIdx: 1, currentPlayerIdx: 1 });
    renderWithProviders(<ThreeThirteenPage />);

    expect(await screen.findByTestId('threethirteen-knock-banner')).toHaveTextContent('CPU 1 がノックしました。');
    expect(screen.getByTestId('threethirteen-knock-banner')).not.toHaveTextContent('あなたの最後のターン');
  });

  it.each([
    ['round end', { ...roundEndState, knockerIdx: 1 }],
    ['game end', { ...gameEndState, knockerIdx: 1 }],
  ] as const)('does not show the knock banner at %s', async (_endState, state) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<ThreeThirteenPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, RESET_CONFIG));
    expect(screen.queryByTestId('threethirteen-knock-banner')).not.toBeInTheDocument();
  });

  it('shows a badge on the final round', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, round: 11 });
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByTestId('threethirteen-final-round-badge')).toBeInTheDocument());
    expect(screen.getByTestId('threethirteen-final-round-badge')).toHaveTextContent('最終ラウンド');
  });

  it('shows deadwood indicator during discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByTestId('threethirteen-deadwood-indicator')).toBeInTheDocument());
  });

  it.each([
    ['round end', roundEndState],
    ['game end', gameEndState],
  ] as const)('separates CPU meld and deadwood cards at %s', async (_name, state) => {
    mockExec.mockResolvedValue({
      ...state,
      players: [
        state.players[0],
        {
          ...state.players[1],
          cardCount: 4,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'SPADE', value: 6 },
            { design: 'SPADE', value: 7 },
            { design: 'HEART', value: 13 },
          ],
          melds: [[0, 1, 2]],
          deadwoodIndices: [3],
        },
      ],
    });
    renderWithProviders(<ThreeThirteenPage />);

    expect(await screen.findAllByText('メルド')).toHaveLength(1);
    expect(screen.getByText('デッドウッド', { selector: 'span' })).toBeInTheDocument();
    const meldLabel = screen.getByText('メルド');
    expect(meldLabel.parentElement?.querySelectorAll('img')).toHaveLength(3);
    expect(screen.getByText('デッドウッド', { selector: 'span' }).parentElement?.querySelectorAll('img')).toHaveLength(
      1,
    );
  });

  it('shows every player deadwood in the score table only after the round ends', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      players: [
        { ...roundEndState.players[0], deadwood: 6 },
        { ...roundEndState.players[1], deadwood: 17 },
      ],
    });
    renderWithProviders(<ThreeThirteenPage />);

    const table = await screen.findByTestId('threethirteen-score-table');
    expect(table).toHaveTextContent('デッドウッド');
    // Read the deadwood column cell by cell: '6' alone would also match other scores.
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    const deadwoodCol = headers.indexOf('デッドウッド');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[deadwoodCol]?.textContent)).toEqual(['6', '17']);

    cleanup();
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    const activeTable = await screen.findByTestId('threethirteen-score-table');
    expect(activeTable).not.toHaveTextContent('デッドウッド');
  });

  it('shows completed round scores by player in the score table', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    const table = await screen.findByTestId('threethirteen-score-table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toContain('第1ラウンド');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[1]?.textContent)).toEqual(['3', '7']);
  });

  it('shows predicted post-discard deadwood that changes with card selection', async () => {
    // ♠5-6-7 form a run; ♥K is the odd card. Wild rank 2 does not match any card.
    const meldHandState: ThreeThirteenResponse = {
      ...discardPhaseState,
      wildRank: 2,
      players: [
        {
          id: 0,
          isHuman: true,
          cardCount: 4,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'SPADE', value: 6 },
            { design: 'SPADE', value: 7 },
            { design: 'HEART', value: 13 },
          ],
          deadwood: 10,
          melds: [],
          deadwoodIndices: [],
          roundScore: 0,
          cumulativeScore: 0,
        },
        discardPhaseState.players[1],
      ],
    };
    mockExec.mockResolvedValue(meldHandState);
    renderWithProviders(<ThreeThirteenPage />);

    // No selection → best single discard drops ♥K, leaving the run → 0.
    await waitFor(() =>
      expect(screen.getByTestId('threethirteen-deadwood-indicator')).toHaveTextContent('予測デッドウッド: 0点'),
    );

    // Selecting a run card (♠5) breaks the meld → ♠6 + ♠7 + ♥K = 23.
    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    expect(screen.getByTestId('threethirteen-deadwood-indicator')).toHaveTextContent('予測デッドウッド: 23点');
  });

  // **ノックはデッドウッドが 0 でなければ拒否される**のに、ボタンは選択枚数しか
  // 見ておらず、見込みが無くても同じ見た目で押せた (#6463)。
  it('highlights the knock button only when the selected discard leaves no deadwood', async () => {
    // ♠5♠6♠7 のランに ♥K が余る手札 (ワイルドは 4)。♥K を捨てれば 0、
    // ラン札を捨てれば 23 ── 同じ手札で両方の枝を踏める。
    const meldHandState: ThreeThirteenResponse = {
      ...discardPhaseState,
      players: [
        {
          id: 0,
          isHuman: true,
          cardCount: 4,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'SPADE', value: 6 },
            { design: 'SPADE', value: 7 },
            { design: 'HEART', value: 13 },
          ],
          deadwood: 10,
          melds: [],
          deadwoodIndices: [],
          roundScore: 0,
          cumulativeScore: 0,
        },
        discardPhaseState.players[1],
      ],
    };
    mockExec.mockResolvedValue(meldHandState);
    renderWithProviders(<ThreeThirteenPage />);

    const knockButton = await screen.findByTestId('threethirteen-knock-button');
    const live = screen.getByTestId('threethirteen-knock-live');
    const indicator = screen.getByTestId('threethirteen-deadwood-indicator');

    // **未選択のうちは強調しない。**この時点の予測値は「どれか 1 枚捨てたときに
    // 届く最良値」で 0 だが、ノックボタン自体が 1 枚選択を要求している ──
    // 選択枚数を条件から外すと、押せないボタンが光る。
    expect(indicator).toHaveTextContent('予測デッドウッド: 0点');
    expect(knockButton.className).not.toContain('animate-pulse');
    expect(live).toBeEmptyDOMElement();

    // ラン札を捨てると 23 点残る → 強調しない。
    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    expect(indicator).toHaveTextContent('予測デッドウッド: 23点');
    expect(knockButton.className).not.toContain('animate-pulse');
    expect(indicator.className).toContain('text-ds-text-muted');
    expect(live).toBeEmptyDOMElement();

    // ♥K に持ち替えると 0 点 → 強調し、読み上げも出る。
    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♥ K').closest('button') as HTMLButtonElement);
    expect(indicator).toHaveTextContent('予測デッドウッド: 0点');
    expect(knockButton.className).toContain('animate-pulse');
    expect(knockButton.className).toContain('ring-ds-success');
    expect(indicator.className).toContain('text-ds-success');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('ノックできます');
    expect(live.textContent).not.toContain('{{');
  });

  it('badges wild-rank cards in the hand and on the discard top', async () => {
    // Aces wild: the ♠A in hand and the ♣A discard top both match wildRank 1.
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      wildRank: 1,
      discardTop: { design: 'CLOVER', value: 1 },
    });
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    // One hand card (♠A) + the discard top (♣A) → two wild badges. The ♥J is not wild.
    expect(screen.getAllByTestId('tt-wild-badge')).toHaveLength(2);
  });

  it('shows no wild badges when no card matches the wild rank', async () => {
    // Default wildRank 4: neither the ♠A/♥J hand nor the ♥7 discard top matches.
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.queryByTestId('tt-wild-badge')).not.toBeInTheDocument();
  });

  it('renders draw phase with human cards', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('calls drawstock command when draw stock button is clicked', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('calls drawdiscard command when draw discard button is clicked', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('announces the drawn card, source, and discard phase in the live status', async () => {
    const afterDraw: ThreeThirteenResponse = {
      ...discardPhaseState,
      players: [
        {
          ...discardPhaseState.players[0],
          cardCount: 5,
          cards: [...drawPhaseState.players[0].cards, { design: 'DIAMOND', value: 9 }],
        },
        discardPhaseState.players[1],
      ],
    };
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    mockExec.mockResolvedValue(afterDraw);

    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));

    const live = screen.getByTestId('threethirteen-knock-live');
    await waitFor(() => expect(live).toHaveTextContent('山札から ♦ 9 を引きました。捨て札フェーズです。'));
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live.textContent?.match(/山札から/g)).toHaveLength(1);
    expect(live).not.toHaveTextContent('ノックできます');
  });

  it('announces a stock card when the same card was already in hand', async () => {
    const duplicateCard = { design: 'HEART' as const, value: 7 };
    const beforeDraw: ThreeThirteenResponse = {
      ...drawPhaseState,
      players: [
        { ...drawPhaseState.players[0], cardCount: 3, cards: [...drawPhaseState.players[0].cards, duplicateCard] },
        drawPhaseState.players[1],
      ],
    };
    const afterDraw: ThreeThirteenResponse = {
      ...beforeDraw,
      phase: 1,
      players: [
        { ...beforeDraw.players[0], cardCount: 4, cards: [...beforeDraw.players[0].cards, { ...duplicateCard }] },
        beforeDraw.players[1],
      ],
    };
    mockExec.mockResolvedValue(beforeDraw);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    mockExec.mockResolvedValue(afterDraw);

    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));

    await waitFor(() =>
      expect(screen.getByTestId('threethirteen-knock-live')).toHaveTextContent(
        '山札から ♥ 7 を引きました。捨て札フェーズです。',
      ),
    );
  });

  it('announces a card drawn from the discard pile', async () => {
    const afterDraw: ThreeThirteenResponse = {
      ...discardPhaseState,
      players: [
        {
          ...discardPhaseState.players[0],
          cardCount: 5,
          cards: [...drawPhaseState.players[0].cards, { design: 'HEART', value: 7 }],
        },
        discardPhaseState.players[1],
      ],
    };
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());
    mockExec.mockResolvedValue(afterDraw);

    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));

    const live = screen.getByTestId('threethirteen-knock-live');
    await waitFor(() => expect(live).toHaveTextContent('捨て札から ♥ 7 を引きました。捨て札フェーズです。'));
    expect(live.textContent?.match(/捨て札から/g)).toHaveLength(1);
  });

  it('renders discard and knock buttons when human discard turn', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'ノック' })).toBeInTheDocument();
    });
  });

  it('calls discard command when discard button is clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('calls knock command (which discards a card) when knock button is clicked', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(screen.getByRole('button', { name: 'ノック' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('knock', 0));
  });

  it('shows next round button on round end and calls nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('renders three opponents for a 4-player game', async () => {
    const fourPlayerState: ThreeThirteenResponse = {
      ...drawPhaseState,
      players: [
        drawPhaseState.players[0],
        {
          id: 1,
          isHuman: false,
          cardCount: 4,
          cards: [],
          deadwood: 0,
          melds: [],
          deadwoodIndices: [],
          roundScore: 0,
          cumulativeScore: 0,
        },
        {
          id: 2,
          isHuman: false,
          cardCount: 4,
          cards: [],
          deadwood: 0,
          melds: [],
          deadwoodIndices: [],
          roundScore: 0,
          cumulativeScore: 0,
        },
        {
          id: 3,
          isHuman: false,
          cardCount: 4,
          cards: [],
          deadwood: 0,
          melds: [],
          deadwoodIndices: [],
          roundScore: 0,
          cumulativeScore: 0,
        },
      ],
      config: { ...drawPhaseState.config, playerCount: 4 },
    };
    mockExec.mockResolvedValue(fourPlayerState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1.*4枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 2.*4枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 3.*4枚/)).toBeInTheDocument();
    });
  });

  it('card selection toggle via aria-pressed', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('settings panel changes playerCount', async () => {
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '4' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { ...RESET_CONFIG, playerCount: 4 }));
  });

  it('does not show draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
  });

  it('Enter key triggers discard in discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '1' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ThreeThirteenPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.threethirteen).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.threethirteen).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ThreeThirteenPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
});

describe('ThreeThirteen win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 0 });
    renderWithProviders(<ThreeThirteenPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<ThreeThirteenPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

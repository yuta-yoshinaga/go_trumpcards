import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, conquianApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { ConquianResponse } from '../types/card';
import { ConquianPage } from './ConquianPage';

vi.mock('../api/gameApi', () => ({
  conquianApi: { exec: vi.fn() },
  actionLogApi: { conquian: vi.fn() },
}));

const mockExec = vi.mocked(conquianApi.exec);

const drawPhaseState: ConquianResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
      melds: [],
      wins: 0,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], melds: [], wins: 1 },
  ],
  layoffTargets: [],
  phase: 0,
  roundNumber: 1,
  roundHistory: [],
  currentPlayerIdx: 0,
  discardTop: { design: 'HEART', value: 7 },
  drawPileCount: 28,
  gameEndFlag: false,
  winnerIdx: -1,
  roundWinnerIdx: -1,
  tookDiscard: false,
  message: '',
  messageCode: '',
  config: { targetWins: 3 },
};

const meldPhaseState: ConquianResponse = {
  ...drawPhaseState,
  phase: 1,
};

const meldPhaseTookDiscard: ConquianResponse = {
  ...meldPhaseState,
  tookDiscard: true,
};

// Meld phase with a 3-card hand so all three can be selected to form a new meld.
const meldPhaseThreeCards: ConquianResponse = {
  ...meldPhaseState,
  players: [
    {
      ...drawPhaseState.players[0],
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 5 },
        { design: 'CLOVER', value: 5 },
      ],
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], melds: [], wins: 1 },
  ],
};

const roundEndState: ConquianResponse = {
  ...drawPhaseState,
  phase: 2,
};

const gameEndState: ConquianResponse = {
  ...drawPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const cpuTurnState: ConquianResponse = {
  ...drawPhaseState,
  currentPlayerIdx: 1,
};

const noDiscardState: ConquianResponse = {
  ...drawPhaseState,
  discardTop: null,
};

const meldsDisplayState: ConquianResponse = {
  ...roundEndState,
  players: [
    {
      ...drawPhaseState.players[0],
      melds: [
        {
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 5 },
            { design: 'CLOVER', value: 5 },
          ],
        },
      ],
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 3,
      cards: [{ design: 'DIAMOND', value: 5 }],
      melds: [],
      wins: 1,
    },
  ],
};

// Human has laid a 3-card set and a 6-card run (9 of 11 melded, 2 remaining ->
// the "close to winning" highlight should appear).
const meldProgressState: ConquianResponse = {
  ...meldPhaseState,
  players: [
    {
      ...drawPhaseState.players[0],
      melds: [
        {
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'HEART', value: 5 },
            { design: 'CLOVER', value: 5 },
          ],
        },
        {
          cards: [
            { design: 'DIAMOND', value: 3 },
            { design: 'DIAMOND', value: 4 },
            { design: 'DIAMOND', value: 5 },
            { design: 'DIAMOND', value: 6 },
            { design: 'DIAMOND', value: 7 },
            { design: 'DIAMOND', value: 8 },
          ],
        },
      ],
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], melds: [], wins: 1 },
  ],
};

beforeEach(() => {
  localStorage.clear();
  mockExec.mockResolvedValue(drawPhaseState);
});

describe('ConquianPage', () => {
  it('preserves GUI settings on CLI reset', async () => {
    renderWithProviders(<ConquianPage />);
    try {
      fireEvent.click(await screen.findByText('設定'));
      fireEvent.change(screen.getByLabelText('目標勝利数'), { target: { value: '5' } });
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
      fireEvent.change(prompt, { target: { value: 'reset' } });
      fireEvent.keyDown(prompt, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { targetWins: 5 }));
    } finally {
      localStorage.removeItem('cli-mode-conquian');
    }
  });
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<ConquianPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        targetWins: 3,
      }),
    );
  });

  it('renders draw phase with human cards and draw buttons', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
      expect(
        within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();
    });
  });

  it('draw discard button disabled when no discard top', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeDisabled());
  });

  it('calls drawstock when draw stock button clicked', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(meldPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('calls drawdiscard when draw discard button clicked', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(meldPhaseTookDiscard);
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('keyboard: "s" draws from the stock and "d" takes the discard', async () => {
    const { unmount } = renderWithProviders(<ConquianPage />);
    await screen.findByRole('button', { name: '山札から引く' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(meldPhaseState);
    fireEvent.keyDown(document.body, { key: 's' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
    unmount();

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ConquianPage />);
    await screen.findByRole('button', { name: '捨て札から引く' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(meldPhaseTookDiscard);
    fireEvent.keyDown(document.body, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('keyboard: "d" does nothing when there is no discard top', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<ConquianPage />);
    await screen.findByRole('button', { name: '捨て札から引く' });
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'd' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('drawdiscard');
  });

  it('keyboard: draw keys are disabled on a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, expect.anything()));
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 's' });
    fireEvent.keyDown(document.body, { key: 'd' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('drawstock');
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('drawdiscard');
  });

  it('advertises the draw keyboard shortcuts on the buttons', async () => {
    renderWithProviders(<ConquianPage />);
    const stockBtn = await screen.findByRole('button', { name: '山札から引く' });
    expect(stockBtn).toHaveAttribute('aria-keyshortcuts', 's');
    expect(stockBtn.querySelector('kbd')?.textContent).toBe('S');
    expect(screen.getByRole('button', { name: '捨て札から引く' })).toHaveAttribute('aria-keyshortcuts', 'd');
  });

  it('renders meld, layoff and discard buttons during meld phase', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'レイオフ' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument();
    });
  });

  it('meld and layoff buttons are both disabled with no selection', async () => {
    mockExec.mockResolvedValue({ ...meldPhaseThreeCards, layoffTargets: [[], [], []] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByTestId('conquian-meld-button')).toBeInTheDocument());
    expect(screen.getByTestId('conquian-meld-button')).toBeDisabled();
    expect(screen.getByTestId('conquian-layoff-button')).toHaveAttribute('aria-disabled', 'true');
  });

  it('layoff enabled and meld disabled when exactly 1 card selected; dispatches meld', async () => {
    mockExec.mockResolvedValue({ ...meldPhaseThreeCards, layoffTargets: [[0], [], []] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    expect(screen.getByTestId('conquian-layoff-button')).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByTestId('conquian-meld-button')).toBeDisabled();

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByTestId('conquian-layoff-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [[0]], undefined));
  });

  it('both meld and layoff disabled when exactly 2 cards selected', async () => {
    mockExec.mockResolvedValue(meldPhaseThreeCards);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♥ 5').closest('button') as HTMLButtonElement);
    expect(screen.getByTestId('conquian-meld-button')).toBeDisabled();
    expect(screen.getByTestId('conquian-layoff-button')).toHaveAttribute('aria-disabled', 'true');
  });

  it('meld enabled and layoff disabled when 3 cards selected; dispatches meld', async () => {
    mockExec.mockResolvedValue(meldPhaseThreeCards);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♥ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 5').closest('button') as HTMLButtonElement);
    expect(screen.getByTestId('conquian-meld-button')).not.toBeDisabled();
    expect(screen.getByTestId('conquian-layoff-button')).toHaveAttribute('aria-disabled', 'true');

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByTestId('conquian-meld-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [[0, 1, 2]], undefined));
  });

  it('discard button is aria-disabled when not exactly 1 card selected', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '捨てる' })).toHaveAttribute('aria-disabled', 'true'),
    );
  });

  it('blocks discard after taking the discard even when one card is selected', async () => {
    mockExec.mockResolvedValue(meldPhaseTookDiscard);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    const discardButton = screen.getByRole('button', { name: '捨てる' });
    expect(discardButton).toHaveAttribute('aria-disabled', 'true');
    mockExec.mockClear();
    fireEvent.click(discardButton);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('calls discard command when discard button clicked', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '捨てる' })).not.toHaveAttribute('aria-disabled');
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('shows forced-use hint when discard was taken', async () => {
    mockExec.mockResolvedValue(meldPhaseTookDiscard);
    renderWithProviders(<ConquianPage />);
    const liveRegion = await screen.findByTestId('conquian-forced-use');
    expect(liveRegion).toHaveAttribute('role', 'status');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toHaveTextContent('捨て札を引いたカードは必ずメルドに使ってください');
  });

  it('keeps the forced-use live region empty when discard was not taken', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument());
    const liveRegion = screen.getByRole('status');
    expect(liveRegion).toBeInTheDocument();
    expect(liveRegion).toBeEmptyDOMElement();
  });

  it('renders table melds and reveals CPU cards at round end', async () => {
    mockExec.mockResolvedValue(meldsDisplayState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♦ 5')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/テーブルメルド/).length).toBeGreaterThan(0);
  });

  it('shows next round button on round end and calls nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('keeps round winners and draws in history across rounds, then clears it on reset', async () => {
    mockExec.mockResolvedValue({ ...roundEndState, roundHistory: [-1] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByTestId('conquian-round-history')).toHaveTextContent('ラウンド 1'));
    expect(screen.getByTestId('conquian-round-history')).toHaveTextContent('このラウンドは山札切れによる引き分けです');

    mockExec.mockResolvedValue({
      ...drawPhaseState,
      roundNumber: 2,
      phase: 2,
      roundWinnerIdx: 1,
      roundHistory: [-1, 1],
    });
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() =>
      expect(screen.getByTestId('conquian-round-history')).toHaveTextContent('CPU 1 がこのラウンドを制しました'),
    );
    expect(screen.getByTestId('conquian-round-history')).toHaveTextContent('ラウンド 1');

    mockExec.mockResolvedValue({ ...drawPhaseState, roundNumber: 1, roundHistory: [] });
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.queryByTestId('conquian-round-history')).not.toBeInTheDocument());
  });

  it('does not show draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByText('勝利数')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
  });

  it('wins table shows all players', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByText('勝利数')).toBeInTheDocument();
      expect(screen.getByText('あなた')).toBeInTheDocument();
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
    });
  });

  it('shows discard top card', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByText('捨て札')).toBeInTheDocument();
      expect(screen.getByAltText('♥ 7')).toBeInTheDocument();
    });
  });

  it('round info displayed', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByText('ラウンド 1')).toBeInTheDocument();
      expect(screen.getByText('山札: 28枚')).toBeInTheDocument();
    });
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        targetWins: 3,
      }),
    );
  });

  it('settings panel changes targetWins', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByText('勝利数')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '5' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        targetWins: 5,
      }),
    );
  });

  it('selects a hand card with its number key in the meld phase', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    const index = screen
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-pressed'))
      .indexOf(cardBtn);
    fireEvent.keyDown(document, { key: String(index + 1) });
    await waitFor(() => expect(cardBtn).toHaveAttribute('aria-pressed', 'true'));
  });

  it('card selection toggle via aria-pressed', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows meld progress toward 11 for the human and CPU', async () => {
    renderWithProviders(<ConquianPage />);
    const humanProgress = await screen.findByTestId('conquian-meld-progress');
    // Fresh game: nobody has melded yet.
    expect(humanProgress).toHaveTextContent('メルド 0/11');
    expect(screen.getByTestId('conquian-meld-progress-cpu-1')).toHaveTextContent('メルド 0/11');
  });

  it('counts melded cards and highlights the final stretch', async () => {
    mockExec.mockResolvedValue(meldProgressState);
    renderWithProviders(<ConquianPage />);
    const humanProgress = await screen.findByTestId('conquian-meld-progress');
    // 3 + 6 = 9 melded of 11.
    expect(humanProgress).toHaveTextContent('メルド 9/11');
    expect(humanProgress).toHaveTextContent('あと 2 枚');
    const bar = humanProgress.querySelector('[role="progressbar"]');
    expect(bar).toHaveAttribute('aria-valuenow', '9');
    expect(bar).toHaveAttribute('aria-valuemax', '11');
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.conquian).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.conquian).toHaveBeenCalledTimes(1));
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<ConquianPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **延長先が一意とは限らない。**♠5 は「5 のセット」も「♦3-8 のラン」も延長でき、
  // バックエンドは先頭一致で決め打っていた (#4837)。
  it('lays off onto the meld the player clicks', async () => {
    // 1 枚目の札は 2 つ目のメルドにだけ足せる、という盤面。
    mockExec.mockResolvedValue({ ...meldProgressState, layoffTargets: [[1], []] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    // 手札を 1 枚選ぶとメルドがレイオフ先として押せるようになる。
    // 手札のボタンは aria-pressed を持つ (メルドのカードは持たない)。
    const handButtons = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(handButtons.length).toBeGreaterThan(0);
    fireEvent.click(handButtons[0]);

    // **足せるメルドだけが押せる。**2 つあるうち候補は 1 つ。
    const targets = document.querySelectorAll('[data-layoff-target]');
    expect(targets.length).toBe(1);
    expect(targets[0]).toHaveAccessibleName('2 番目のメルドに足す: ♦ 3、♦ 4、♦ 5、♦ 6、♦ 7、♦ 8');
    mockExec.mockClear();
    fireEvent.click(targets[0] as HTMLElement);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [expect.any(Array)], [1]));
  });

  it('offers no layoff target when the selected card fits none of the melds', async () => {
    mockExec.mockResolvedValue({ ...meldProgressState, layoffTargets: [[], []] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    fireEvent.click(handButtons[0]);
    expect(document.querySelectorAll('[data-layoff-target]')).toHaveLength(0);
    const layoffButton = screen.getByTestId('conquian-layoff-button');
    expect(layoffButton).toHaveAttribute('aria-disabled', 'true');
    mockExec.mockClear();
    fireEvent.click(layoffButton);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('does not offer layoff targets without exactly one selected card', async () => {
    mockExec.mockResolvedValue({ ...meldProgressState, layoffTargets: [[1], []] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(document.querySelectorAll('[data-layoff-target]')).toHaveLength(0);
  });
});

// `roundWinnerIdx` は毎レスポンスに乗っているのに一度も読まれておらず、誰が制したかは
// 累計勝利数の表を前後で見比べるしかなかった (#6460)。
describe('ConquianPage round winner', () => {
  it('names the winner at round end', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, phase: 2, roundWinnerIdx: 1 });
    renderWithProviders(<ConquianPage />);

    const line = await screen.findByTestId('conquian-round-winner');
    expect(line).toHaveTextContent('CPU 1');
    expect(line).toHaveTextContent('制しました');
    expect(line.textContent).not.toContain('{{');
  });

  it('names the human when they win', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, phase: 2, roundWinnerIdx: 0 });
    renderWithProviders(<ConquianPage />);

    expect(await screen.findByTestId('conquian-round-winner')).toHaveTextContent('あなた');
  });

  // -1 は山札切れの引き分け。勝者名を出すと嘘になる。
  it('says it was a draw when nobody went out', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, phase: 2, roundWinnerIdx: -1 });
    renderWithProviders(<ConquianPage />);

    const line = await screen.findByTestId('conquian-round-winner');
    expect(line).toHaveTextContent('引き分け');
    expect(line).not.toHaveTextContent('制しました');
  });

  // 決着した局でも同じ行が要る。ここを試さないと `isRoundEnd || isGameEnd` の
  // 片方の枝が一度も踏まれない。
  it('names the winner at game end too', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, phase: 3, gameEndFlag: true, roundWinnerIdx: 1 });
    renderWithProviders(<ConquianPage />);

    expect(await screen.findByTestId('conquian-round-winner')).toHaveTextContent('CPU 1');
  });

  // **山札切れで引き分けた局でも、マッチには勝者が立つことがある。**
  // `endMatchOnDraw` は累積勝利数から `matchWinnerIdx` を決めるので、
  // `targetWins > 1` なら roundWinnerIdx === -1 かつ winnerIdx >= 0 になりうる。
  // ここが「引き分けです」とだけ言うと、GameMessageBox が告げるマッチ勝者と
  // 食い違う (レビュー指摘)。文言をラウンドに限定して両立させる。
  it('keeps the draw line about the round when the match still has a winner', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      phase: 3,
      gameEndFlag: true,
      roundWinnerIdx: -1,
      winnerIdx: 0,
    });
    renderWithProviders(<ConquianPage />);

    const line = await screen.findByTestId('conquian-round-winner');
    expect(line).toHaveTextContent('このラウンド');
    expect(line).toHaveTextContent('引き分け');
  });

  it('says nothing mid-round', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, roundWinnerIdx: 1 });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByTestId('conquian-round-winner')).not.toBeInTheDocument();
  });

  it('renders server round history with winner and draw entries', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, roundHistory: [1, -1] });
    renderWithProviders(<ConquianPage />);
    const history = await screen.findByTestId('conquian-round-history');
    expect(history).toHaveTextContent('ラウンド 1');
    expect(history).toHaveTextContent('CPU 1');
    expect(history).toHaveTextContent('ラウンド 2');
    expect(history).toHaveTextContent('引き分け');
  });

  it('hides round history when the server history is empty', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, roundHistory: [] });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('conquian-round-history')).not.toBeInTheDocument();
  });

  it('renders the discard pile when discardTop is present', async () => {
    // 捨て札がある場合に一番上のカードを表示する (discardTop が truthy のときだけ表示)
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: { design: 'SPADE', value: 1 } });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.getByTestId('cq-discard-pile')).toBeInTheDocument());
  });

  it('hides the discard pile when discardTop is undefined', async () => {
    // 捨て札がない場合は表示しない
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: null });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.queryByTestId('cq-discard-pile')).not.toBeInTheDocument());
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<ConquianPage />);
    expect(await screen.findByText('ドロー', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('draw', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('keeps the reset button in the pinned footer and adds no shortcuts panel, as the hand-wired page did', async () => {
    renderWithProviders(<ConquianPage />);
    const footer = await screen.findByTestId('game-footer-content');
    expect(footer).toContainElement(screen.getByRole('button', { name: 'リセット' }));
    expect(footer.querySelector('details')).toBeNull();
  });
});

describe('ConquianPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ConquianPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<ConquianPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<ConquianPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

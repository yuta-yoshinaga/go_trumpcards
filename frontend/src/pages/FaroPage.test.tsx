import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { faroApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, FaroResponse } from '../types/card';
import { FaroPage } from './FaroPage';

vi.mock('../api/gameApi', () => ({
  faroApi: { exec: vi.fn() },
  actionLogApi: { faro: vi.fn() },
}));

const mockExec = vi.mocked(faroApi.exec);

const card = (design: Card['design'], value: number): Card => ({ design, value });

function makeState(overrides: Partial<FaroResponse> = {}): FaroResponse {
  return {
    phase: 1,
    chips: 1000,
    bets: [],
    soda: null,
    losingCard: null,
    winningCard: null,
    split: false,
    turnsPlayed: 0,
    turnsTotal: 25,
    remaining: 52,
    remainingByRank: Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 4)),
    callCards: [],
    callOrder: [],
    callWon: false,
    totalPayout: 0,
    gameEndFlag: false,
    message: '',
    ...overrides,
  };
}

const bettingState = makeState();
const turnState = makeState({
  phase: 2,
  bets: [{ rank: 7, amount: 100, copper: false }],
  losingCard: card('SPADE', 3),
  winningCard: card('HEART', 7),
  turnsPlayed: 1,
  remaining: 49,
});
const splitState = makeState({
  phase: 2,
  losingCard: card('SPADE', 5),
  winningCard: card('HEART', 5),
  split: true,
  turnsPlayed: 1,
});
const callState = makeState({
  phase: 3,
  callCards: [card('SPADE', 3), card('HEART', 9), card('DIAMOND', 12)],
});
const roundEndWinState = makeState({
  phase: 4,
  totalPayout: 200,
  chips: 1200,
  callWon: true,
});
const gameEndState = makeState({ phase: 5, gameEndFlag: true, chips: 0 });

beforeEach(() => {
  localStorage.clear();
  mockExec.mockReset();
  mockExec.mockResolvedValue(bettingState);
});

describe('FaroPage', () => {
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<FaroPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the chips and remaining cards', async () => {
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 1000/)).toBeInTheDocument());
    expect(screen.getByText(/残り: 52枚/)).toBeInTheDocument();
  });

  it('renders the 13-rank betting layout', async () => {
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByTestId('rank-1')).toBeInTheDocument());
    expect(screen.getByTestId('rank-13')).toBeInTheDocument();
  });

  it('places a bet when a rank is clicked during betting', async () => {
    renderWithProviders(<FaroPage />);
    const rankBtn = await screen.findByTestId('rank-7');
    mockExec.mockClear();
    fireEvent.click(rankBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', { rank: 7, amount: 10, copper: false }));
  });

  it('disables depleted ranks while leaving ranks with cards available', async () => {
    const counts = [...bettingState.remainingByRank];
    counts[2] = 0;
    mockExec.mockResolvedValue(makeState({ remainingByRank: counts }));
    renderWithProviders(<FaroPage />);

    expect(await screen.findByTestId('rank-2')).toBeDisabled();
    expect(screen.getByTestId('rank-7')).toBeEnabled();
  });

  // ドメインが拒むのは新規の資金だけ (Faro.PlayerPlaceBet)。既にベットがある
  // ランクは 0 枚になっても額や copper を調整できるので、押せないと道が塞がる。
  it('keeps a depleted rank clickable while a bet already sits on it', async () => {
    const counts = [...bettingState.remainingByRank];
    counts[2] = 0;
    mockExec.mockResolvedValue(makeState({ remainingByRank: counts, bets: [{ rank: 2, amount: 10, copper: false }] }));
    renderWithProviders(<FaroPage />);

    expect(await screen.findByTestId('rank-2')).toBeEnabled();
    const caseKeeperRank = screen.getByTestId('case-keeper-rank-2');
    expect(caseKeeperRank).toHaveAttribute('aria-label', expect.stringContaining('賭けられます'));
    expect(caseKeeperRank).not.toHaveTextContent('賭けられません');
    fireEvent.click(screen.getByTestId('rank-2'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', { rank: 2, amount: 10, copper: false }));
  });

  it('selects a chip amount and bets with it', async () => {
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('rank-7');
    fireEvent.click(screen.getByTestId('chip-100'));
    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('rank-7'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', { rank: 7, amount: 100, copper: false }));
  });

  it('blocks stakes above available chips and keeps an affordable selection after a balance change', async () => {
    mockExec.mockResolvedValue(makeState({ chips: 60 }));
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('rank-7');

    expect(screen.getByTestId('chip-100')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('rank-7')).toBeEnabled();
    fireEvent.click(screen.getByTestId('rank-7'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', { rank: 7, amount: 10, copper: false }));

    mockExec.mockResolvedValue(makeState({ chips: 0, bets: [{ rank: 7, amount: 10, copper: false }] }));
    fireEvent.click(screen.getByTestId('rank-7'));
    await waitFor(() => expect(screen.getByTestId('chip-10')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('rank-8')).toBeDisabled();
    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('chip-50'));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
    expect(screen.getByTestId('chip-50')).toHaveAttribute('aria-disabled', 'true');
  });

  it('toggles copper and bets to lose', async () => {
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('rank-7');
    fireEvent.click(screen.getByTestId('copper-toggle'));
    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('rank-7'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', { rank: 7, amount: 10, copper: true }));
  });

  it('shows the copper-mode hint on the layout when the copper toggle is on', async () => {
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('rank-7');
    expect(screen.queryByTestId('faro-copper-mode')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('copper-toggle'));
    expect(screen.getByTestId('faro-copper-mode')).toBeInTheDocument();
  });

  it('distinguishes a copper bet with accent styling and a coin marker', async () => {
    mockExec.mockResolvedValue(makeState({ bets: [{ rank: 7, amount: 100, copper: true }] }));
    renderWithProviders(<FaroPage />);
    const rankBtn = await screen.findByTestId('rank-7');
    expect(rankBtn.className).toContain('border-ds-accent');
    expect(rankBtn.textContent).toContain('🪙');
    // A normal (non-copper) rank stays on the warning palette.
    expect(screen.getByTestId('rank-8').className).not.toContain('border-ds-accent');
  });

  it('shows the no-bets message when no chips are placed', async () => {
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByText('まだベットがありません。')).toBeInTheDocument());
  });

  it('lists a placed bet and clears it', async () => {
    mockExec.mockResolvedValue(makeState({ bets: [{ rank: 7, amount: 100, copper: false }] }));
    renderWithProviders(<FaroPage />);
    const clearBtn = await screen.findByTestId('clear-bet-7');
    mockExec.mockClear();
    fireEvent.click(clearBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('clearBet', { rank: 7 }));
  });

  it('deals a turn from the deal button', async () => {
    renderWithProviders(<FaroPage />);
    const dealBtn = await screen.findByTestId('deal-button');
    mockExec.mockClear();
    fireEvent.click(dealBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('deal'));
  });

  it('reveals the losing and winning cards of the last turn', async () => {
    mockExec.mockResolvedValue(turnState);
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByText('直前のターン')).toBeInTheDocument());
    expect(screen.getByText('負け札（バンク回収）')).toBeInTheDocument();
    expect(screen.getByText('勝ち札（1:1配当）')).toBeInTheDocument();
  });

  it('shows the split indicator on a split turn', async () => {
    mockExec.mockResolvedValue(splitState);
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByText('スプリット（バンクが半分回収）')).toBeInTheDocument());
  });

  it('announces a newly dealt result with both cards and whether they split', async () => {
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('deal-button');
    expect(screen.getByTestId('faro-deal-result-live')).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(turnState);
    fireEvent.click(screen.getByTestId('deal-button'));
    expect(await screen.findByTestId('faro-deal-result-live')).toHaveTextContent(
      '負け札 ♠ 3、勝ち札 ♥ 7、スプリットなし',
    );
  });

  it('announces when the dealt cards split', async () => {
    mockExec.mockResolvedValue(bettingState);
    renderWithProviders(<FaroPage />);
    const dealButton = await screen.findByTestId('deal-button');
    mockExec.mockResolvedValue(splitState);
    fireEvent.click(dealButton);
    expect(await screen.findByTestId('faro-deal-result-live')).toHaveTextContent('負け札 ♠ 5、勝ち札 ♥ 5、スプリット');
  });

  it('submits a call once all three ranks are ordered by tapping the card images', async () => {
    mockExec.mockResolvedValue(callState);
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('call-card-3-0');
    expect(document.querySelector('[data-tutorial="faro-call"]')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('call-card-3-0'));
    fireEvent.click(screen.getByTestId('call-card-9-1'));
    fireEvent.click(screen.getByTestId('call-card-12-2'));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'コールする' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('call', { order: [3, 9, 12] }));
  });

  it('does not render the call tutorial target outside the call phase', async () => {
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('rank-1');
    expect(document.querySelector('[data-tutorial="faro-call"]')).not.toBeInTheDocument();
  });

  it('shows an order badge and marks the tapped card as pressed', async () => {
    mockExec.mockResolvedValue(callState);
    renderWithProviders(<FaroPage />);
    const secondCard = await screen.findByTestId('call-card-9-1');
    // Nothing selected yet: no badges and no pressed cards.
    expect(screen.queryByTestId('call-order-badge-9-1')).not.toBeInTheDocument();
    expect(secondCard).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('call-card-3-0'));
    fireEvent.click(secondCard);
    // The second tap becomes position 2.
    expect(screen.getByTestId('call-order-badge-9-1')).toHaveTextContent('2');
    expect(secondCard).toHaveAttribute('aria-pressed', 'true');

    // Tapping again clears the selection and its badge.
    fireEvent.click(secondCard);
    expect(screen.queryByTestId('call-order-badge-9-1')).not.toBeInTheDocument();
    expect(secondCard).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects duplicate ranks independently by index', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: 3, callCards: [card('SPADE', 5), card('HEART', 5), card('DIAMOND', 9)] }),
    );
    renderWithProviders(<FaroPage />);
    // Tap the second 5 first, then the first 5, then the 9.
    await screen.findByTestId('call-card-5-1');
    fireEvent.click(screen.getByTestId('call-card-5-1'));
    fireEvent.click(screen.getByTestId('call-card-5-0'));
    fireEvent.click(screen.getByTestId('call-card-9-2'));
    expect(screen.getByTestId('call-order-badge-5-1')).toHaveTextContent('1');
    expect(screen.getByTestId('call-order-badge-5-0')).toHaveTextContent('2');
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'コールする' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('call', { order: [5, 5, 9] }));
  });

  it('skips the call without an order', async () => {
    mockExec.mockResolvedValue(callState);
    renderWithProviders(<FaroPage />);
    const skipBtn = await screen.findByRole('button', { name: 'コールせずに終える' });
    mockExec.mockClear();
    fireEvent.click(skipBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('call', { order: [] }));
  });

  it('shows a negative round net in the header when the round ends in a loss', async () => {
    mockExec.mockResolvedValue({ ...roundEndWinState, totalPayout: -100, callWon: false });
    renderWithProviders(<FaroPage />);
    await screen.findByTestId('next-button');
    expect(document.querySelector('[data-tutorial="faro-info"]')).toHaveTextContent('今回の収支: -100');
  });

  it('shows a next button at round end and dispatches next', async () => {
    mockExec.mockResolvedValue(roundEndWinState);
    renderWithProviders(<FaroPage />);
    const nextBtn = await screen.findByTestId('next-button');
    expect(document.querySelector('[data-tutorial="faro-info"]')).toHaveTextContent('今回の収支: +200');
    mockExec.mockClear();
    fireEvent.click(nextBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('shows the game-over message when out of chips', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<FaroPage />);
    await waitFor(() => expect(screen.getByText('チップが尽きました。ゲーム終了です。')).toBeInTheDocument());
  });

  describe('case keeper', () => {
    it('explains bet availability by remaining cards, selected stake, and copper mode', async () => {
      const counts = Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 4));
      counts[2] = 0;
      mockExec.mockResolvedValue(makeState({ chips: 20, remainingByRank: counts }));
      renderWithProviders(<FaroPage />);

      const depleted = await screen.findByTestId('case-keeper-rank-2');
      expect(depleted).toHaveTextContent('賭けられません');
      expect(depleted).toHaveAttribute('aria-label', expect.stringContaining('残り0枚'));
      expect(depleted).toHaveAttribute('aria-label', expect.stringContaining('カードがありません'));

      const available = screen.getByTestId('case-keeper-rank-3');
      expect(available).toHaveTextContent('4');
      expect(available).not.toHaveTextContent('賭けられます');
      expect(available).toHaveAttribute('aria-label', expect.stringContaining('通常ベット'));

      fireEvent.click(screen.getByTestId('chip-50'));
      expect(screen.getByTestId('chip-50')).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByTestId('case-keeper-rank-3')).toHaveAttribute('aria-label', expect.stringContaining('10'));

      fireEvent.click(screen.getByTestId('copper-toggle'));
      expect(screen.getByTestId('case-keeper-rank-3')).toHaveAttribute(
        'aria-label',
        expect.stringContaining('カッパー'),
      );
    });

    it('starts every rank at four before any card is revealed', async () => {
      renderWithProviders(<FaroPage />);
      const grid = await screen.findByTestId('case-keeper');
      expect(grid).toBeInTheDocument();
      for (const rank of [1, 7, 13]) {
        expect(screen.getByTestId(`case-keeper-rank-${rank}`)).toHaveTextContent('4');
      }
    });

    // **残数はサーバが数える (#6471)。**公開札は 1 枚も渡さないので、
    // 以前のようにクライアントで積み上げる実装なら全ランク 4 のままになる ──
    // つまりこのテストは「サーバの値を読んでいる」ことだけを測る。
    it('renders the per-rank counts the server sent, not ones it derived', async () => {
      const counts: number[] = Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 4));
      counts[1] = 3;
      counts[3] = 3;
      counts[7] = 3;
      mockExec.mockResolvedValue(
        makeState({
          phase: 2,
          soda: null,
          losingCard: null,
          winningCard: null,
          turnsPlayed: 1,
          remainingByRank: counts,
        }),
      );
      renderWithProviders(<FaroPage />);
      await waitFor(() => expect(screen.getByTestId('case-keeper-rank-1')).toHaveTextContent('3'));
      expect(screen.getByTestId('case-keeper-rank-3')).toHaveTextContent('3');
      expect(screen.getByTestId('case-keeper-rank-7')).toHaveTextContent('3');
      // An untouched rank stays at four.
      expect(screen.getByTestId('case-keeper-rank-5')).toHaveTextContent('4');
    });

    // **これがこの issue の本体。**ラウンド途中でページを再読み込みすると、
    // ローカルに溜めた Set は空に戻る ── 実際には配られた札を「全ランク満数」と
    // 嘘をついていた。サーバ由来なら初回レンダーから正しい。
    it('shows depleted counts on a fresh mount mid-round', async () => {
      const counts: number[] = Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 4));
      counts[2] = 0; // 2 は 4 枚とも出きっている
      counts[9] = 1;
      mockExec.mockResolvedValue(
        makeState({
          phase: 2,
          turnsPlayed: 12,
          soda: null,
          losingCard: null,
          winningCard: null,
          remainingByRank: counts,
        }),
      );
      // 何も公開されていない状態からの初回マウント = リロード直後と同じ。
      renderWithProviders(<FaroPage />);

      await waitFor(() => expect(screen.getByTestId('case-keeper-rank-2')).toHaveTextContent('0'));
      expect(screen.getByTestId('case-keeper-rank-9')).toHaveTextContent('1');
      expect(screen.getByTestId('case-keeper-rank-5')).toHaveTextContent('4');
    });

    it('resets all ranks to four when the game is reset', async () => {
      const counts: number[] = Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 4));
      counts[3] = 3;
      mockExec.mockResolvedValue(
        makeState({
          phase: 2,
          losingCard: card('SPADE', 3),
          winningCard: card('HEART', 7),
          turnsPlayed: 1,
          remainingByRank: counts,
        }),
      );
      renderWithProviders(<FaroPage />);
      await waitFor(() => expect(screen.getByTestId('case-keeper-rank-3')).toHaveTextContent('3'));

      // Reset returns a fresh deck; the case keeper must clear back to four.
      mockExec.mockResolvedValue(bettingState);
      fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
      const confirm = await screen.findByRole('button', { name: '確認' });
      fireEvent.click(confirm);
      await waitFor(() => expect(screen.getByTestId('case-keeper-rank-3')).toHaveTextContent('4'));
    });
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(callState);
    renderWithProviders(<FaroPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
});

describe('FaroPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-faro', 'true');
    localStorage.removeItem('hint_enabled_faro');
    const view = renderWithProviders(<FaroPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-faro');
      localStorage.removeItem('hint_enabled_faro');
    }
  });
});

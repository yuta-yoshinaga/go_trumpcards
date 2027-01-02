import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { desmocheApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, DesmochePlayer, DesmocheResponse } from '../types/card';
import { DesmochePhase } from '../types/phases';
import { DesmochePage } from './DesmochePage';

const mobileState = vi.hoisted(() => ({
  isMobile: true,
  breakpoint: 'mobile' as 'mobile' | 'desktop' | 'largeDesktop',
}));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useBreakpoint: () => mobileState.breakpoint,
    useIsMobile: () => mobileState.isMobile,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileState.isMobile }),
  };
});

vi.mock('../api/gameApi', () => ({
  desmocheApi: { exec: vi.fn() },
  actionLogApi: { desmoche: vi.fn() },
}));

const mockExec = vi.mocked(desmocheApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<DesmochePlayer>): DesmochePlayer {
  return {
    id,
    isHuman,
    cardCount: 9,
    cards: isHuman ? [card('SPADE', 7), card('HEART', 7), card('CLOVER', 7), card('DIAMOND', 2)] : [],
    score: -10,
    meldedCount: 0,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<DesmocheResponse>): DesmocheResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: DesmochePhase.ACT,
    currentPlayerIdx: 0,
    stockCount: 15,
    discardTop: card('HEART', 9),
    melds: [{ owner: 0, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }],
    roundNo: 0,
    pot: 40,
    goOutSize: 10,
    roundWinner: -1,
    roundExhausted: false,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

/** Select the given hand indices by clicking them. */
function selectCards(indices: number[]) {
  const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
  for (const i of indices) {
    fireEvent.click(handButtons[i]);
  }
}

/** Returns the grid cells occupied by an element from its Tailwind placement classes. */
function occupiedGridCells(element: Element): Set<string> {
  const classes = element.className.toString().split(/\s+/);
  const value = (prefix: string, fallback: number) =>
    Number(classes.find((name) => name.startsWith(prefix))?.slice(prefix.length) ?? fallback);
  const colStart = value('col-start-', 1);
  const rowStart = value('row-start-', 1);
  const colSpan = value('col-span-', 1);
  const rowSpan = value('row-span-', 1);
  const cells = new Set<string>();
  for (let row = rowStart; row < rowStart + rowSpan; row += 1) {
    for (let col = colStart; col < colStart + colSpan; col += 1) cells.add(`${row}:${col}`);
  }
  return cells;
}

describe('DesmochePage', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    mobileState.breakpoint = 'mobile';
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('resets on mount', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps the hand in the large desktop grid without making it sticky', async () => {
    mobileState.breakpoint = 'largeDesktop';
    mobileState.isMobile = false;
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(document.querySelector('[data-tutorial="ds-hand"] button')).not.toBeNull());
    const hand = document.querySelector('[data-tutorial="ds-hand"]');
    expect(hand).not.toHaveClass('lg:sticky');
    expect(hand).toHaveClass('col-span-2', 'row-start-5');
    expect(document.querySelector('.grid-cols-2')).toBeInTheDocument();
    expect(document.querySelector('[data-tutorial="ds-seats"]')?.parentElement).toHaveClass(
      'col-start-1',
      'row-start-2',
    );
    expect(document.querySelector('[data-tutorial="ds-melds"]')).toHaveClass(
      'col-start-2',
      'row-start-1',
      'row-span-3',
    );
  });

  it('gives the round result a separate grid row from the board and hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.ROUND_END }));
    mobileState.breakpoint = 'largeDesktop';
    mobileState.isMobile = false;
    renderWithProviders(<DesmochePage />);

    const result = await screen.findByTestId('desmoche-round-result');
    const discard = result.parentElement?.querySelector('.text-center.mb-3');
    const melds = document.querySelector('[data-tutorial="ds-melds"]');
    const hand = document.querySelector('[data-tutorial="ds-hand"]');
    expect(result).toHaveClass('col-span-2', 'row-start-4');
    expect(document.querySelector('.grid-cols-2')?.className).toContain(
      'grid-rows-[auto_auto_auto_auto_auto_auto_auto]',
    );
    expect(discard).not.toBeNull();
    expect(melds).not.toBeNull();
    expect(hand).not.toBeNull();
    const placed = [result, discard, melds, hand].map((element) => occupiedGridCells(element as Element));
    for (let left = 0; left < placed.length; left += 1) {
      for (let right = left + 1; right < placed.length; right += 1) {
        expect([...placed[left]].some((cell) => placed[right].has(cell))).toBe(false);
      }
    }
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveClass('sr-only');
  });

  it('lays melds out in rows only on large desktop', async () => {
    mobileState.breakpoint = 'largeDesktop';
    mobileState.isMobile = false;
    const { unmount } = renderWithProviders(<DesmochePage />);
    const list = await screen.findByTestId('desmoche-meld-list');
    expect(list.className).toContain('flex-row');
    expect(list.className).toContain('flex-wrap');
    unmount();

    mobileState.breakpoint = 'desktop';
    renderWithProviders(<DesmochePage />);
    expect((await screen.findByTestId('desmoche-meld-list')).className).toContain('flex-col');
  });

  it('keeps the selected difficulty on CLI reset', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<DesmochePage />);
      await screen.findByTestId('desmoche-meld');
      mockExec.mockResolvedValue(makeState({ config: { cpuDifficulty: 2 } }));
      fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
      await waitFor(() => expect(screen.getByLabelText('CPU難易度')).toHaveValue('2'));
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, undefined, undefined, undefined, {
          cpuDifficulty: 2,
        }),
      );
    } finally {
      localStorage.clear();
    }
  });

  it('sends a changed difficulty in the reset request', async () => {
    renderWithProviders(<DesmochePage />);
    await screen.findByTestId('desmoche-meld');
    mockExec.mockClear();

    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, undefined, undefined, { cpuDifficulty: 2 }),
    );
  });

  it('shows both rules on demand and keeps the pot visible', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    fireEvent.click(screen.getByText('ルール', { exact: true }));
    // 上がりは配札 9 枚ではなく 10 枚、そしてポーカーの役は使わない。
    expect(screen.getByText(/ちょうど10枚/)).toBeInTheDocument();
    expect(screen.getByText(/ポーカーの役は使いません/)).toBeInTheDocument();
    expect(screen.getByText(/ポット40/)).toBeInTheDocument();
  });

  it('collapses CPU seats on mobile and desktop while keeping desktop rules open', async () => {
    mobileState.isMobile = true;
    const { unmount } = renderWithProviders(<DesmochePage />);
    const mobileRule = await screen.findByTestId('ds-rule-details');
    expect(mobileRule).not.toHaveAttribute('open');
    expect(screen.getByText(/ちょうど10枚/)).not.toBeVisible();
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');

    unmount();
    mobileState.isMobile = false;
    renderWithProviders(<DesmochePage />);
    const desktopRule = await screen.findByTestId('ds-rule-details');
    expect(desktopRule).toHaveAttribute('open');
    expect(screen.getByText(/ちょうど10枚/)).toBeVisible();
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
    expect(screen.getByTestId('desmoche-score-1')).not.toBeVisible();
  });

  it.each([
    ['during a round', DesmochePhase.ACT, false],
    ['after a round', DesmochePhase.ROUND_END, false],
    ['after the game', DesmochePhase.GAME_END, true],
  ])('shows cumulative scores %s', async (_label, phase, gameEndFlag) => {
    mockExec.mockResolvedValue(
      makeState({
        phase,
        gameEndFlag,
        players: [
          seat(0, true, { score: 25 }),
          seat(1, false, { score: 15 }),
          seat(2, false, { score: -5 }),
          seat(3, false, { score: 0 }),
        ],
      }),
    );
    renderWithProviders(<DesmochePage />);
    expect(await screen.findByTestId('desmoche-own-score')).toHaveTextContent('累計スコア: 25');
    expect(screen.getByTestId('desmoche-score-1')).toHaveTextContent('CPU1: 累計スコア15');
    expect(screen.getByTestId('desmoche-score-2')).toHaveTextContent('CPU2: 累計スコア-5');
    expect(screen.getByTestId('desmoche-score-3')).toHaveTextContent('CPU3: 累計スコア0');
  });

  it('offers the two draws only in the draw step', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.DRAW }));
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '捨て札を取る' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('guides the draw step and explains when the discard cannot be taken', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.DRAW, discardTop: undefined }));
    renderWithProviders(<DesmochePage />);
    await screen.findByRole('button', { name: '山札から引く' });

    expect(screen.getByTestId('desmoche-action-guide')).toHaveTextContent('捨て札は空です。山札から引いてください');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('asks before drawing from an empty stock', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.DRAW, stockCount: 0 }));
    renderWithProviders(<DesmochePage />);
    const stock = await screen.findByRole('button', { name: '山札から引く' });

    expect(stock).not.toHaveAttribute('aria-disabled', 'true');
    expect(stock).toHaveAttribute('aria-describedby', 'desmoche-draw-guide');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeEnabled();
    expect(screen.getByTestId('desmoche-action-guide')).toHaveTextContent(
      '山札は空です。山札から引くと勝者なしでラウンドが終了します。捨て札から引くこともできます',
    );
    mockExec.mockClear();
    fireEvent.click(stock);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      '山札は空です。引くと勝者なしでラウンドが終了します。終了しますか？',
    );
    expect(mockExec).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'ラウンドを終了する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('does nothing when an empty stock draw is cancelled', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.DRAW, stockCount: 0 }));
    renderWithProviders(<DesmochePage />);
    fireEvent.click(await screen.findByRole('button', { name: '山札から引く' }));
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await flushPendingDispatch();
    expect(mockExec).toHaveBeenCalledTimes(1); // initial reset only
  });

  it('allows confirming an empty-stock draw when both piles are empty', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.DRAW, stockCount: 0, discardTop: undefined }));
    renderWithProviders(<DesmochePage />);
    const stock = await screen.findByRole('button', { name: '山札から引く' });

    expect(stock).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('desmoche-action-guide')).toHaveTextContent(
      '山札も捨て札も空です。山札から引くと勝者なしでラウンドが終了します',
    );
    mockExec.mockClear();
    fireEvent.click(stock);
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(mockExec).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'ラウンドを終了する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('shows only the hand selection hint in the act step', async () => {
    renderWithProviders(<DesmochePage />);
    await screen.findByRole('button', { name: 'メルド' });

    expect(screen.queryByTestId('desmoche-action-guide')).not.toBeInTheDocument();
    expect(screen.getAllByText(/手札をクリックして選び/)).toHaveLength(1);
  });

  it('needs three selected cards before it will meld', async () => {
    // 2 枚では押せない。押せてしまうとサーバー往復が無駄になる。
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([0, 1]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    selectCards([2]);
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [0, 1, 2]));
  });

  it('lays off exactly one card onto a chosen meld', async () => {
    // 手札の添字と場の添字は別物なので、両方を選ばないと押せない。
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([3]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '付ける' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByTestId('desmoche-meld')[0]);
    fireEvent.click(screen.getByRole('button', { name: '付ける' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', 3, 0));
  });

  it('discards exactly one card', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([0, 1]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    selectCards([1]); // deselect, leaving one
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  // 組み替えは「場のカード」と「移し先のメルド」という、手札とは別の 2 つの
  // 選択を要る。片方だけでは押せない。
  it('needs a table card and a target meld before it will rearrange', async () => {
    mockExec.mockResolvedValue(
      makeState({
        melds: [
          { owner: 0, kind: 1, cards: [card('HEART', 4), card('HEART', 5), card('HEART', 6), card('HEART', 7)] },
          { owner: 0, kind: 0, cards: [card('SPADE', 7), card('CLOVER', 7), card('DIAMOND', 7)] },
        ],
      }),
    );
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '組み替え' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    // ラン ♥4-5-6-7 の 4 枚目 (♥7) を選び、セットへ移す。
    fireEvent.click(screen.getAllByTestId('desmoche-meld-card')[3]);
    fireEvent.click(screen.getAllByTestId('desmoche-meld')[1]);
    fireEvent.click(screen.getByRole('button', { name: '組み替え' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('desmoche', 3, undefined, undefined, {
        fromMeldIndex: 0,
        toMeldIndex: 1,
      }),
    );
  });

  it('will not rearrange a card back into the meld it came from', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    fireEvent.click(screen.getAllByTestId('desmoche-meld-card')[0]);
    fireEvent.click(screen.getAllByTestId('desmoche-meld')[0]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '組み替え' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  // セットとランで付けられる札が違うので、種別が見えている必要がある。
  // 1 つの it で 2 度 render すると前の DOM が残り、[0] が古い方を指すので分ける。
  it('names a set on the table', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(screen.getAllByTestId('desmoche-meld')[0]).toHaveTextContent('セット'));
  });

  it('names a run on the table', async () => {
    mockExec.mockResolvedValue(
      makeState({ melds: [{ owner: 0, kind: 1, cards: [card('SPADE', 5), card('SPADE', 6), card('SPADE', 7)] }] }),
    );
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(screen.getAllByTestId('desmoche-meld')[0]).toHaveTextContent('ラン'));
  });

  it('names the round winner', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.ROUND_END, roundWinner: 2 }));
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(screen.getByTestId('desmoche-round-result')).toHaveTextContent('席2'));
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveClass('sr-only');
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveTextContent('席2');

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のラウンドへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  // 勝者なしを黙って通すと、ポットが増えた理由が画面から読めない。
  it('says when nobody won, so the carried-over pot is explained', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: DesmochePhase.ROUND_END, roundWinner: -1, roundExhausted: true, pot: 80 }),
    );
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(screen.getByTestId('desmoche-round-result')).toHaveTextContent('80'));
    expect(screen.getByTestId('desmoche-round-result')).toHaveTextContent('持ち越し');
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveTextContent('誰も10枚を組めませんでした');
    expect(screen.getByTestId('desmoche-round-announcement')).toHaveTextContent('80');
  });

  it('reports each outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'desmoche.win', '最も多く稼ぎました'],
      [2, 'desmoche.lose', '及びませんでした'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: DesmochePhase.GAME_END, gameEndFlag: true, winnerIdx: winner, messageCode: code }),
      );
      renderWithProviders(<DesmochePage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **自分のメルドだけが上がり枚数に加算される。**番号を読んで暗算しないと、
  // 進捗の進まない先にレイオフして手番を捨てることになる (#4932)。
  describe('meld ownership', () => {
    const twoMelds = () =>
      makeState({
        melds: [
          { owner: 0, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] },
          { owner: 2, kind: 0, cards: [card('SPADE', 9), card('HEART', 9), card('CLOVER', 9)] },
        ],
      });

    it('marks which melds are yours', async () => {
      mockExec.mockResolvedValue(twoMelds());
      renderWithProviders(<DesmochePage />);
      await waitFor(() => expect(screen.getAllByTestId('desmoche-meld')).toHaveLength(2));

      const labels = screen.getAllByTestId('desmoche-meld');
      expect(labels[0]).toHaveTextContent('あなたのメルド');
      expect(labels[1]).not.toHaveTextContent('あなたのメルド');

      // 色でも区別が付く (テキストを読まずに済む)。
      const rows = document.querySelectorAll('[data-own-meld]');
      expect(rows[0]).toHaveAttribute('data-own-meld', 'true');
      expect(rows[1]).toHaveAttribute('data-own-meld', 'false');
    });

    it('warns when a foreign meld is picked as the lay-off target', async () => {
      mockExec.mockResolvedValue(twoMelds());
      renderWithProviders(<DesmochePage />);
      await waitFor(() => expect(screen.getAllByTestId('desmoche-meld')).toHaveLength(2));

      fireEvent.click(screen.getAllByTestId('desmoche-meld')[1]);
      expect(screen.getByTestId('desmoche-foreign-meld-warning')).toHaveTextContent('加算されません');
    });

    it('stays quiet for your own meld', async () => {
      mockExec.mockResolvedValue(twoMelds());
      renderWithProviders(<DesmochePage />);
      await waitFor(() => expect(screen.getAllByTestId('desmoche-meld')).toHaveLength(2));

      fireEvent.click(screen.getAllByTestId('desmoche-meld')[0]);
      expect(screen.queryByTestId('desmoche-foreign-meld-warning')).not.toBeInTheDocument();
    });
  });
  // **同じ画面で呼び方を変えない。**数行上のメルドは席 0 を「あなたの」と呼ぶのに、
  // 勝者だけ「席0が」と出ていた (#6517)。
  it('calls the human "you" when they take the pot', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.ROUND_END, roundWinner: 0 }));
    renderWithProviders(<DesmochePage />);
    const result = await screen.findByTestId('desmoche-round-result');
    expect(result).toHaveTextContent('あなたが10枚を組んで');
    // 席番号で呼ばない ── これが元の症状。
    expect(result).not.toHaveTextContent('席0');
    expect(result.textContent).not.toContain('{{');
  });
});

describe('DesmochePage opponent card backs by viewport', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders a fan with each opponent hand count on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<DesmochePage />);
    const fans = await screen.findAllByTestId('card-back-fan');
    expect(fans).toHaveLength(3);
    for (const fan of fans) expect(fan.querySelectorAll('img')).toHaveLength(9);
  });

  it('keeps the full-size individual backs on mobile', async () => {
    renderWithProviders(<DesmochePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('card-back-fan')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('カード裏面')).toHaveLength(27);
  });
});

describe('Desmoche win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.GAME_END, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<DesmochePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: DesmochePhase.GAME_END, gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<DesmochePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

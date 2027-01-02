import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pontoonApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, PontoonHand, PontoonResponse } from '../types/card';
import { PontoonPage } from './PontoonPage';

vi.mock('../api/gameApi', () => ({
  pontoonApi: { exec: vi.fn() },
  actionLogApi: { pontoon: vi.fn() },
}));

const mockExec = vi.mocked(pontoonApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function hand(overrides?: Partial<PontoonHand>): PontoonHand {
  return {
    cards: [card('SPADE', 10), card('HEART', 8)],
    bet: 100,
    total: 18,
    rank: 1,
    twisted: false,
    stuck: false,
    payout: 0,
    hidden: false,
    ...overrides,
  };
}

function makeState(overrides?: Partial<PontoonResponse>): PontoonResponse {
  return {
    seats: [
      { name: 'あなた', isCpu: false, hands: [hand()] },
      { name: 'CPU1', isCpu: true, hands: [] },
      { name: 'CPU2', isCpu: true, hands: [hand({ bet: 20 })] },
    ],
    bankerHand: hand({ bet: 0 }),
    bankerIdx: 1,
    isHumanBanker: false,
    chips: 900,
    drawPileCount: 24,
    activeSeat: 0,
    activeHand: 0,
    nextBanker: -1,
    lastResult: '',
    phase: 2,
    canStick: true,
    canTwist: true,
    canBuy: false,
    canSplit: false,
    stickMin: 15,
    cpuStickMin: 17,
    message: '',
    ...overrides,
  };
}

const bettingState = makeState({ phase: 1, seats: makeState().seats, bankerHand: undefined });

describe('PontoonPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls reset on initial render', async () => {
    mockExec.mockResolvedValue(bettingState);
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(mockExec.mock.calls[0]?.[0]).toBe('reset');
  });

  it.each([
    { isHumanBanker: false, human: 8, cpu: -4, celebrates: true },
    { isHumanBanker: false, human: -8, cpu: 4, celebrates: false },
    { isHumanBanker: false, human: 0, cpu: -4, celebrates: false },
    { isHumanBanker: true, human: 0, cpu: -8, celebrates: true },
    { isHumanBanker: true, human: 0, cpu: 8, celebrates: false },
  ])(
    'uses the human net payout for banker=$isHumanBanker, human=$human, cpu=$cpu',
    async ({ isHumanBanker, human, cpu, celebrates }) => {
      const seats = makeState().seats.map((seat) => ({
        ...seat,
        hands: seat.isCpu ? [hand({ payout: cpu })] : [hand({ payout: human })],
      }));
      mockExec.mockResolvedValue(makeState({ phase: 4, isHumanBanker, seats }));
      renderWithProviders(<PontoonPage />);
      if (celebrates) expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
      else {
        await new Promise((resolve) => setTimeout(resolve, 600));
        expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
      }
    },
  );

  it('shows the undealt cards remaining in the round', async () => {
    mockExec.mockResolvedValue(makeState({ drawPileCount: 24 }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByText('山札の残り: 24')).toBeInTheDocument());
  });

  it('renders chips and the banker', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 900/)).toBeInTheDocument());
    expect(screen.getByText(/親: CPU1/)).toBeInTheDocument();
  });

  // The server withholds a hidden hand's cards entirely, so the page renders
  // backs from `hidden` rather than deciding for itself what may be seen.
  it('renders a hand the server marked hidden as backs', async () => {
    mockExec.mockResolvedValue(
      makeState({
        bankerHand: hand({ hidden: true, cards: [null, null], total: 0, rank: 0 }),
        seats: [
          { name: 'あなた', isCpu: false, hands: [hand()] },
          { name: 'CPU1', isCpu: true, hands: [] },
          {
            name: 'CPU2',
            isCpu: true,
            hands: [hand({ hidden: true, cards: [null, null], total: 0, rank: 0, bet: 20 })],
          },
        ],
      }),
    );
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByLabelText('親の手は伏せられています')).toBeInTheDocument());
    expect(screen.getByLabelText('CPU2 の手は伏せられています')).toBeInTheDocument();
    // A hidden hand must not print a total, which is what a leak would look like.
    expect(screen.queryByText(/合計: 0/)).not.toBeInTheDocument();
  });

  it('reveals every hand once the round settles', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, lastResult: '親は 18' }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.queryByLabelText('親の手は伏せられています')).not.toBeInTheDocument());
    expect(screen.getByLabelText(/親の手 合計18/)).toBeInTheDocument();
  });

  it('marks only the active hand in its accessible name', async () => {
    mockExec.mockResolvedValue(
      makeState({
        activeHand: 1,
        seats: [
          { name: 'あなた', isCpu: false, hands: [hand(), hand({ total: 19 })] },
          { name: 'CPU1', isCpu: true, hands: [] },
          { name: 'CPU2', isCpu: true, hands: [hand({ bet: 20 })] },
        ],
      }),
    );
    renderWithProviders(<PontoonPage />);

    await waitFor(() => expect(screen.getByLabelText('あなた の手 合計19、現在の手札')).toBeInTheDocument());
    expect(screen.getByLabelText('あなた の手 合計18')).toBeInTheDocument();
  });

  it('offers the bet buttons while betting', async () => {
    mockExec.mockResolvedValue(bettingState);
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: '100' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 100));
  });

  it('disables a stake above the stack', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, chips: 50, bankerHand: undefined }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '500' })).toBeDisabled());
    expect(screen.getByRole('button', { name: '10' })).toBeEnabled();
  });

  it('offers a confirmed restart when chips are below the minimum bet', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, chips: 9, bankerHand: undefined }));
    renderWithProviders(<PontoonPage />);
    const restart = await screen.findByRole('button', { name: '再開する' });
    expect(screen.getByText('チップが足りません。リセットすると初期チップで再開できます。')).toBeInTheDocument();
    mockExec.mockClear();
    fireEvent.click(restart);
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('does not show the restart guidance when chips suffice or betting is over', async () => {
    mockExec.mockResolvedValueOnce(makeState({ phase: 1, chips: 10, bankerHand: undefined }));
    const { unmount } = renderWithProviders(<PontoonPage />);
    await screen.findByRole('button', { name: '10' });
    expect(screen.queryByText('チップが足りません。リセットすると初期チップで再開できます。')).not.toBeInTheDocument();
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: 2, chips: 0 }));
    renderWithProviders(<PontoonPage />);
    await screen.findByRole('button', { name: 'ツイスト' });
    expect(screen.queryByRole('button', { name: '再開する' })).not.toBeInTheDocument();
  });

  // The banker takes the other players' bets rather than making one, so the
  // stake buttons give way to a single deal.
  it('shows a deal button instead of stakes when the human banks', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, isHumanBanker: true, bankerIdx: 0, bankerHand: undefined }));
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: '配る' });
    expect(screen.queryByRole('button', { name: '100' })).not.toBeInTheDocument();
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('deal'));
  });

  // The server decides what is legal; the page renders exactly what it is told
  // rather than re-deriving the 15 minimum or the no-buy-after-twist rule.
  it('renders only the declarations the server allows', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'スティック' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'ツイスト' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'バイ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'スプリット' })).not.toBeInTheDocument();
  });

  it('hides stick when the total is below the minimum', async () => {
    mockExec.mockResolvedValue(makeState({ canStick: false }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ツイスト' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'スティック' })).not.toBeInTheDocument();
  });

  it.each([
    ['スティック', 'stick'],
    ['ツイスト', 'twist'],
  ])('%s dispatches %s', async (label, command) => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: label });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(command));
  });

  // Buy raises by the current stake, so the amount has to come off the hand on
  // turn rather than a constant.
  it('buys for the current stake', async () => {
    mockExec.mockResolvedValue(makeState({ canBuy: true }));
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: 'バイ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('buy', 100));
  });

  it('splits when the server allows it', async () => {
    mockExec.mockResolvedValue(makeState({ canSplit: true }));
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: 'スプリット' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('split'));
  });

  it.each([
    ['引く', 'bankertwist'],
    ['止める', 'bankerstay'],
  ])("the banker's %s dispatches %s", async (label, command) => {
    mockExec.mockResolvedValue(makeState({ phase: 3, isHumanBanker: true, bankerIdx: 0 }));
    renderWithProviders(<PontoonPage />);
    const btn = await screen.findByRole('button', { name: label });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(command));
  });

  it('labels the special ranks after the round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 4,
        seats: [
          { name: 'あなた', isCpu: false, hands: [hand({ rank: 3, total: 21, payout: 200 })] },
          { name: 'CPU1', isCpu: true, hands: [] },
          { name: 'CPU2', isCpu: true, hands: [hand({ rank: 2, total: 19 })] },
        ],
      }),
    );
    renderWithProviders(<PontoonPage />);
    // "ポンツーン" is both the page title and the rank label, so the count is
    // what distinguishes "the rank rendered" from "only the heading exists".
    await waitFor(() => expect(screen.getAllByText('ポンツーン')).toHaveLength(2));
    expect(screen.getByText('ファイブカード・トリック')).toBeInTheDocument();
    expect(screen.getByText(/\+200/)).toBeInTheDocument();
    expect(screen.getByLabelText('あなた の手 合計21、ポンツーン')).toBeInTheDocument();
    expect(screen.getByLabelText('CPU2 の手 合計19、ファイブカード・トリック')).toBeInTheDocument();
  });

  it('does not expose a hidden hand total or rank in its accessible label', async () => {
    mockExec.mockResolvedValue(
      makeState({
        bankerHand: hand({ hidden: true, cards: [null, null], total: 21, rank: 3 }),
      }),
    );
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByLabelText('親の手は伏せられています')).toBeInTheDocument());
    expect(screen.queryByLabelText(/親の手.*(?:合計|ポンツーン|ファイブカード|バースト)/)).not.toBeInTheDocument();
  });

  it('marks a losing payout as an error after the round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 4,
        seats: [
          { name: 'あなた', isCpu: false, hands: [hand({ payout: -100 })] },
          { name: 'CPU1', isCpu: true, hands: [] },
          { name: 'CPU2', isCpu: true, hands: [] },
        ],
      }),
    );
    renderWithProviders(<PontoonPage />);
    const payout = await screen.findByText('収支: -100');
    expect(payout).toHaveClass('text-ds-error-text');
    expect(payout).not.toHaveClass('text-ds-success');
  });

  it('shows a zero payout after the round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 4,
        seats: [
          { name: 'あなた', isCpu: false, hands: [hand({ payout: 0 })] },
          { name: 'CPU1', isCpu: true, hands: [] },
          { name: 'CPU2', isCpu: true, hands: [] },
        ],
      }),
    );
    renderWithProviders(<PontoonPage />);
    const payout = await screen.findByText('収支: ±0');
    expect(payout).toHaveClass('text-ds-text-muted');
  });

  it('marks the hand on turn', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByLabelText(/あなた の手 合計18/)).toBeInTheDocument());
  });

  it('swaps the board for a terminal when CLI mode is toggled', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByText(/チップ: 900/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ツイスト' })).not.toBeInTheDocument());
  });

  it('offers every legal buy stake, up to twice the current bet', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState({ canBuy: true }));
    renderWithProviders(<PontoonPage />);
    const select = (await screen.findByTestId('pontoon-buy-amount')) as HTMLSelectElement;
    // Pontoon.Buy accepts PontoonMinBet..bet*2; the stake here is 100.
    const offered = Array.from(select.options).map((o) => Number(o.value));
    expect(offered[0]).toBe(10);
    expect(offered[offered.length - 1]).toBe(200);
    // The default is the current stake, which is what the page always sent.
    expect(Number(select.value)).toBe(100);
  });

  it('buys for the chosen stake rather than always the minimum', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState({ canBuy: true }));
    renderWithProviders(<PontoonPage />);
    const select = await screen.findByTestId('pontoon-buy-amount');
    fireEvent.change(select, { target: { value: '150' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'バイ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('buy', 150));
  });
});

// Keyboard shortcuts are bound by useActionKeyboardNav and advertised by
// ActionShortcutsPanel; assert the keys actually run their action (#4429).
describe('PontoonPage keyboard shortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['s', 'stick'],
    ['t', 'twist'],
    ['p', 'split'],
  ])('pressing %s dispatches %s', async (key, command) => {
    mockExec.mockResolvedValue(makeState({ canBuy: true, canSplit: true }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(command));
  });

  it('pressing b buys for the current stake', async () => {
    mockExec.mockResolvedValue(makeState({ canBuy: true }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'b' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('buy', 100));
  });

  it('ignores shortcuts outside the player turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4 }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    for (const key of ['s', 't', 'b', 'p']) {
      fireEvent.keyDown(document, { key });
    }
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PontoonPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('shows no tooltip while betting', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_pontoon', 'true');
    mockExec.mockResolvedValue(bettingState);
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();
    localStorage.clear();
  });
});

// #5565: 「相手がどこで止まるか」は引き続けるかの判断材料の半分なのに、
// 停止ラインはどこにも出ていなかった。
describe('PontoonPage stop thresholds', () => {
  it('shows both thresholds on the player turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2 }));
    renderWithProviders(<PontoonPage />);
    const line = await screen.findByTestId('pontoon-thresholds');
    // **サーバから来た数字が出ること。**訳文に焼き込むと閾値を変えたとき嘘になる。
    expect(line).toHaveTextContent('17');
    expect(line).toHaveTextContent('15');
  });

  // サーバが別の閾値を返せば、そのまま出ること (定数を再実装していない証拠)。
  it('renders whatever the server sends', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, stickMin: 12, cpuStickMin: 19 }));
    renderWithProviders(<PontoonPage />);
    const line = await screen.findByTestId('pontoon-thresholds');
    expect(line).toHaveTextContent('19');
    expect(line).toHaveTextContent('12');
    expect(line).not.toHaveTextContent('17');
  });

  it('says nothing outside the player turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, lastResult: '親は 18' }));
    renderWithProviders(<PontoonPage />);
    await waitFor(() => expect(screen.getByLabelText(/親の手 合計18/)).toBeInTheDocument());
    expect(screen.queryByTestId('pontoon-thresholds')).not.toBeInTheDocument();
  });
});

describe('PontoonPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-pontoon', 'true');
    localStorage.removeItem('hint_enabled_pontoon');
    const view = renderWithProviders(<PontoonPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-pontoon');
      localStorage.removeItem('hint_enabled_pontoon');
    }
  });
});

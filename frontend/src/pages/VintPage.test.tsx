import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { vintApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, VintHandResult, VintPlayer, VintResponse } from '../types/card';
import { VintPhase } from '../types/phases';
import { VintPage } from './VintPage';

vi.mock('../api/gameApi', () => ({
  vintApi: { exec: vi.fn() },
  actionLogApi: { vint: vi.fn() },
}));

const mockExec = vi.mocked(vintApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<VintPlayer>): VintPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 1), card('HEART', 2), card('CLOVER', 3)] : [],
    tricksWon: 0,
    isDealer: id === 3,
    isDeclarer: false,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function result(overrides?: Partial<VintHandResult>): VintHandResult {
  return {
    trickPoints: [210, 180],
    honourPoints: [600, 0],
    acePoints: [1200, 0],
    penalty: [0, 0],
    made: true,
    declarerTricks: 9,
    trickValue: 30,
    ...overrides,
  };
}

function makeState(overrides?: Partial<VintResponse>): VintResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: VintPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 3,
    bids: [],
    highBid: { player: 0, level: 3, denom: 3, trickValue: 30 },
    declarerIdx: 0,
    trumpSuit: 3,
    trick: [],
    validPlays: [0, 1, 2],
    trickLeaderIdx: 0,
    trickNumber: 0,
    teamTricks: [0, 0],
    below: [0, 0],
    above: [0, 0],
    gamesWon: [0, 0],
    lastResult: null,
    trickValues: [4, 6, 8, 10, 12],
    gameTarget: 500,
    minLevel: 1,
    maxLevel: 7,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    ...overrides,
  };
}

/** The hand-card buttons, in order. */
function handButtons() {
  return screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
}

describe('VintPage', () => {
  it('renders the game message inside the footer message region', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message' }));
    renderWithProviders(<VintPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage.querySelector('[role="status"], [role="alert"]')).toHaveTextContent('Footer message');
  });

  it('renders the game message in the play area on mobile', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    mockExec.mockResolvedValue(makeState({ message: 'Mobile message' }));
    renderWithProviders(<VintPage />);

    const messageText = await screen.findByText('Mobile message');
    const message = messageText.closest('[role="status"]');
    expect(message).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    expect(message?.closest('footer')).not.toBeInTheDocument();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('collapses rules, scores, and CPU seats on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<VintPage />);

    const rules = await screen.findByTestId('vint-rules');
    const scores = screen.getByTestId('vint-scores');
    const cpu = screen.getByTestId('cpu-accordion');
    expect(rules).not.toHaveAttribute('open');
    expect(screen.getByTestId('vint-ladder')).not.toBeVisible();
    expect(scores).not.toHaveAttribute('open');
    expect(within(scores).getByText(/チーム0/)).not.toBeVisible();
    expect(cpu).not.toHaveAttribute('open');
    const humanRow = screen.getByText('あなた').closest('[data-testid="vint-player"]');
    expect(humanRow).not.toBeNull();
    expect(humanRow).toBeVisible();
    expect(humanRow?.closest('[data-testid="cpu-accordion"]')).toBeNull();
    expect(within(cpu).getAllByTestId('vint-player')).toHaveLength(3);
    expect(within(cpu).getAllByTestId('vint-player')[0]).not.toBeVisible();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps rules, scores, and CPU seats open on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    renderWithProviders(<VintPage />);

    expect(await screen.findByTestId('vint-rules')).toHaveAttribute('open');
    expect(screen.getByTestId('vint-scores')).toHaveAttribute('open');
    expect(screen.getByTestId('cpu-accordion')).toHaveAttribute('open');

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('resets on mount', async () => {
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // **ダミーが無いのがブリッジとの違い。**ルール詳細に残す。
  it('states that there is no dummy', async () => {
    renderWithProviders(<VintPage />);
    fireEvent.click(await screen.findByText('ルール'));
    await waitFor(() => expect(screen.getByTestId('vint-no-dummy')).toBeInTheDocument());
    expect(screen.getByTestId('vint-no-dummy')).toHaveTextContent('ダミーはありません');
  });

  // **♠ が最弱で NT が最強。**ブリッジと逆なので単価つきでルール詳細に残す。
  it('shows the reversed bidding order with its trick values', async () => {
    renderWithProviders(<VintPage />);
    fireEvent.click(await screen.findByText('ルール'));
    await waitFor(() => expect(screen.getByTestId('vint-ladder')).toBeInTheDocument());
    const ladder = screen.getByTestId('vint-ladder');
    const text = ladder.textContent ?? '';

    expect(text).toContain('♠ (4)');
    expect(text).toContain('♣ (6)');
    expect(text).toContain('NT (12)');
    // 並びは ♠ が先頭。
    expect(text.indexOf('♠')).toBeLessThan(text.indexOf('♣'));
    expect(text.indexOf('♣')).toBeLessThan(text.indexOf('NT'));
    expect(ladder).toHaveTextContent('♠が最弱でNTが最強');
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('announces the selected hand card while preserving its card name', async () => {
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(handButtons()).toHaveLength(3));

    const hand = handButtons();
    expect(hand[0]).toHaveAccessibleName('♠ A');
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(hand[0]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'true');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(hand[1]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'true');
    expect(hand[1]).toHaveAccessibleName('♥ 2');
  });

  // **追随は強制。**サーバーが出せる札を決め、それ以外は押せない。
  it('disables cards the server did not list as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [2] }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toBeDisabled();
    expect(hand[1]).toBeDisabled();
    expect(hand[2]).toBeEnabled();
  });

  it('bids a level and a denomination', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, highBid: null, declarerIdx: -1, trumpSuit: 0 }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByLabelText(/レベル/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/レベル/), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/スート/), { target: { value: '4' } });

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { level: 3, denom: 4 }));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('shows the selected bid trick value only on the human bidding turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, highBid: null, declarerIdx: -1 }));
    const { unmount } = renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-selected-trick-value')).toHaveTextContent('4'));

    fireEvent.change(screen.getByLabelText(/レベル/), { target: { value: '3' } });
    expect(screen.getByTestId('vint-selected-trick-value')).toHaveTextContent('24');
    fireEvent.change(screen.getByLabelText(/スート/), { target: { value: '4' } });
    expect(screen.getByTestId('vint-selected-trick-value')).toHaveTextContent('32');
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, bidPlayerIdx: 1 }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('vint-selected-trick-value')).not.toBeInTheDocument();
  });

  // レベルはサーバーが送る範囲どおりに出す。
  it('offers only the levels the server allows', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByLabelText(/レベル/)).toBeInTheDocument());

    const select = screen.getByLabelText(/レベル/) as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  // **パートナーは向かい合わせ。**
  it('shows each seat with its team', async () => {
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getAllByTestId('vint-player')).toHaveLength(4));
    const players = screen.getAllByTestId('vint-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[2]).toHaveTextContent('チーム0');
  });

  it('shows and updates the declarer side contract trick progress during play', async () => {
    const first = makeState({
      players: [seat(0, true, { tricksWon: 2, isDeclarer: true }), seat(1, false), seat(2, false), seat(3, false)],
      highBid: { player: 0, level: 3, denom: 3, trickValue: 30 },
      declarerIdx: 0,
      teamTricks: [2, 0],
    });
    const next = makeState({
      players: [seat(0, true, { tricksWon: 3, isDeclarer: true }), seat(1, false), seat(2, false), seat(3, false)],
      highBid: { player: 0, level: 3, denom: 3, trickValue: 30 },
      declarerIdx: 0,
      teamTricks: [3, 0],
    });
    mockExec.mockResolvedValue(first);
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-contract-progress')).toHaveTextContent('2 / 9'));

    mockExec.mockResolvedValue(next);
    fireEvent.click(handButtons()[0]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(screen.getByTestId('vint-contract-progress')).toHaveTextContent('3 / 9'));
  });

  it('shows both score lines and the game target', async () => {
    mockExec.mockResolvedValue(makeState({ below: [120, 340], above: [50, 0], gamesWon: [1, 0] }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-scores')).toBeInTheDocument());
    const scores = screen.getByTestId('vint-scores');
    expect(scores).toHaveTextContent('120');
    expect(scores).toHaveTextContent('340');
    expect(scores).toHaveTextContent('500');
  });

  // **両チームが線下に得点する。**ブリッジとの決定的な違いを精算に書く。
  it('reports both sides below-the-line points at the settlement', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-settlement')).toBeInTheDocument());
    const settlement = screen.getByTestId('vint-settlement');
    expect(settlement).toHaveTextContent('宣言達成');
    expect(settlement).toHaveTextContent('210');
    expect(settlement).toHaveTextContent('180');
    expect(settlement).toHaveTextContent('両チームとも');
    // オナーとエースは別勘定であることも書く。
    expect(settlement).toHaveTextContent('3枚以上から');
    expect(settlement).toHaveTextContent('多く持つ側が総取り');
  });

  // ペナルティは未達のときだけ出す。
  it('shows the penalty only when the contract failed', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-settlement')).toBeInTheDocument());
    expect(screen.queryByTestId('vint-penalty')).not.toBeInTheDocument();

    mockExec.mockResolvedValue(
      makeState({
        phase: VintPhase.HAND_END,
        lastResult: result({ made: false, declarerTricks: 6, penalty: [0, 1500] }),
      }),
    );
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getAllByTestId('vint-penalty').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/宣言失敗/).length).toBeGreaterThan(0);
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  // **勝敗はチームで決まる。**席ではない。
  it('reports the outcome by team', async () => {
    for (const [team, text] of [
      [0, /あなたのチームの勝利です！/],
      [1, /相手チームの勝利です。/],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: VintPhase.GAME_END, gameEndFlag: true, winnerTeam: team, lastResult: result() }),
      );
      renderWithProviders(<VintPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<VintPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **既存の宣言を上回らない組は出せない。**サーバは同格も弾くので、選ばせて
  // からエラーで返すのではなく、選べないようにする (#4940)。
  describe('bid must beat the standing bid', () => {
    const bidding = (over?: Partial<VintResponse>) =>
      makeState({ phase: VintPhase.BID, declarerIdx: -1, currentPlayerIdx: 0, ...over });

    it('leaves every level and denomination open before the first bid', async () => {
      mockExec.mockResolvedValue(bidding({ highBid: null }));
      renderWithProviders(<VintPage />);
      const levels = (await screen.findByLabelText(/レベル/)) as HTMLSelectElement;
      for (const o of Array.from(levels.options)) expect(o.disabled).toBe(false);
      const denoms = screen.getByLabelText(/スート|デノミ/) as HTMLSelectElement;
      for (const o of Array.from(denoms.options)) expect(o.disabled).toBe(false);
      expect(screen.getByTestId('vint-bid-button')).not.toBeDisabled();
    });

    it('closes the levels that no denomination can beat', async () => {
      // ♥4 が立っている → レベル 4 は NT だけ残り、1〜3 は全滅。
      mockExec.mockResolvedValue(bidding({ highBid: { player: 1, level: 4, denom: 3, trickValue: 40 } }));
      renderWithProviders(<VintPage />);
      const levels = (await screen.findByLabelText(/レベル/)) as HTMLSelectElement;
      const byValue = Object.fromEntries(Array.from(levels.options).map((o) => [o.value, o.disabled]));
      expect(byValue['3']).toBe(true);
      expect(byValue['4']).toBe(false);
      expect(byValue['5']).toBe(false);
    });

    // **選択が追い越されたら前に送る。**押せないだけで次に何を選べばよいか
    // 分からない状態を残さない（レビュー指摘）。
    it('moves the pickers to the next legal bid when outbid underneath', async () => {
      mockExec.mockResolvedValue(bidding({ highBid: { player: 1, level: 4, denom: 2, trickValue: 40 } }));
      renderWithProviders(<VintPage />);

      const levels = (await screen.findByLabelText(/レベル/)) as HTMLSelectElement;
      const denoms = screen.getByLabelText(/スート|デノミ/) as HTMLSelectElement;
      // 既定の 1/♠ のままではなく、♦4 の次 = ♥4 に送られている。
      await waitFor(() => expect(levels.value).toBe('4'));
      expect(denoms.value).toBe('3');
      expect(screen.getByTestId('vint-bid-button')).not.toBeDisabled();
      expect(screen.queryByTestId('vint-bid-too-low')).not.toBeInTheDocument();
    });

    // **同格も通らない。**「レベルが上でなければ不可」だと出せる宣言を潰しすぎ、
    // 「以上なら可」だと弾かれる宣言を残す。
    it('disables the denominations at or below the standing bid', async () => {
      mockExec.mockResolvedValue(bidding({ highBid: { player: 1, level: 3, denom: 2, trickValue: 30 } }));
      renderWithProviders(<VintPage />);
      const levels = (await screen.findByLabelText(/レベル/)) as HTMLSelectElement;
      fireEvent.change(levels, { target: { value: '3' } });

      const denoms = screen.getByLabelText(/スート|デノミ/) as HTMLSelectElement;
      const disabled = Array.from(denoms.options).map((o) => o.disabled);
      // 0(♠) 1(♣) 2(♦) は不可、3(♥) 4(NT) は可。
      expect(disabled).toEqual([true, true, true, false, false]);
    });
  });

  // **契約は最高入札によって決まる。**誰も宣言していなければ出ない。
  it('renders the contract only when a highBid exists', async () => {
    mockExec.mockResolvedValue(makeState({ highBid: { player: 0, level: 3, denom: 3, trickValue: 30 } }));
    const { unmount } = renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-contract')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ highBid: null }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.queryByTestId('vint-contract')).not.toBeInTheDocument());
  });

  // **場に出たカードがある場合のみトリック領域を描画する。**まだ誰も出していない時は出ない。
  it('renders the trick area only when there are cards in the trick', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('SPADE', 1)] }));
    const { unmount } = renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-trick')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.queryByTestId('vint-trick')).not.toBeInTheDocument());
  });

  it('shows each trick card under its leader-relative player and includes the player in its accessible name', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trickLeaderIdx: 2,
        trick: [card('SPADE', 1), card('HEART', 2)],
      }),
    );
    renderWithProviders(<VintPage />);

    await waitFor(() => expect(screen.getByTestId('vint-trick')).toBeInTheDocument());

    const trick = screen.getByTestId('vint-trick');
    expect(trick).toHaveTextContent('CPU 2');
    expect(trick).toHaveTextContent('CPU 3');
    const cards = trick.querySelectorAll('img');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAccessibleName('♠ A（CPU 2）');
    expect(cards[1]).toHaveAccessibleName('♥ 2（CPU 3）');
  });

  // **人間の入札手番でのみ注意事項を出す。**他人の手番やプレイ中には出ない。
  it('renders the bid notice only on human bid turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, bidPlayerIdx: 0, gameEndFlag: false }));
    const { unmount } = renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('vint-bid-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, bidPlayerIdx: 1, gameEndFlag: false }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.queryByTestId('vint-bid-notice')).not.toBeInTheDocument());
  });

  // #7389: 相方がどの組・レベルで宣言し、誰がどこで降りたかは公開情報で、
  // 続けるか降りるかの判断そのもの。
  it('lists who bid what, and who passed', async () => {
    mockExec.mockResolvedValue(
      makeState({
        bids: [
          { player: 0, level: 1, denom: 0, trickValue: 4 },
          { player: 1, level: 0, denom: 0, trickValue: 0 },
          { player: 2, level: 2, denom: 4, trickValue: 32 },
        ],
      }),
    );
    renderWithProviders(<VintPage />);

    const history = await screen.findByTestId('vint-bid-history');
    expect(history).toHaveTextContent('あなた');
    expect(history).toHaveTextContent('1 ♠');
    // パスは他の宣言と区別できる形で出る
    expect(screen.getByTestId('vint-bid-1')).toHaveTextContent('パス');
    expect(screen.getByTestId('vint-bid-1')).not.toHaveTextContent('0');
    // 組とレベルが出る (2 件目は 2 NT)
    expect(screen.getByTestId('vint-bid-2')).toHaveTextContent('2 NT');
    expect(history.textContent).not.toContain('{{');
  });

  // 負のコントロール: まだ誰も宣言していない局面では表ごと出さない。
  it('shows no history before the first bid', async () => {
    mockExec.mockResolvedValue(makeState({ bids: [] }));
    renderWithProviders(<VintPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('vint-bid-history')).not.toBeInTheDocument();
  });
  it('places the current turn action in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: VintPhase.BID, bids: [], highBid: { player: -1, level: 0, denom: -1, trickValue: 0 } }),
    );
    renderWithProviders(<VintPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByTestId('vint-bid-button')).toBeInTheDocument();
  });

  it('keeps only the hand and turn notice in the footer content', async () => {
    mockExec.mockResolvedValue(makeState({ phase: VintPhase.BID, bids: [] }));
    renderWithProviders(<VintPage />);

    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.closest('[aria-busy]')?.querySelectorAll('.overflow-y-auto')[0];
    expect(within(footer).getByText('あなたの手札')).toBeInTheDocument();
    expect(footer.querySelector('[data-tutorial="vint-reset-button"]')).not.toBeInTheDocument();
    expect((playArea as HTMLElement).querySelector('[data-tutorial="vint-reset-button"]')).toBeInTheDocument();
    expect(within(footer).queryByText('ヒント表示')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByText('ヒント表示')).toBeInTheDocument();
  });
});

describe('VintPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-vint', 'true');
    localStorage.removeItem('hint_enabled_vint');
    const view = renderWithProviders(<VintPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-vint');
      localStorage.removeItem('hint_enabled_vint');
    }
  });
});

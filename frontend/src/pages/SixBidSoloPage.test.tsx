import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sixBidSoloApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, SixBidSoloHandResult, SixBidSoloPlayer, SixBidSoloResponse } from '../types/card';
import { SixBidSoloPhase } from '../types/phases';
import { SixBidSoloPage } from './SixBidSoloPage';

vi.mock('../api/gameApi', () => ({
  sixBidSoloApi: { exec: vi.fn() },
  actionLogApi: { sixbidsolo: vi.fn() },
}));

const mockExec = vi.mocked(sixBidSoloApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<SixBidSoloPlayer>): SixBidSoloPlayer {
  return {
    id,
    isHuman,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 1), card('HEART', 10), card('CLOVER', 13)] : [],
    points: 0,
    tricksWon: 0,
    score: 0,
    isDealer: id === 2,
    isDeclarer: false,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function result(overrides?: Partial<SixBidSoloHandResult>): SixBidSoloHandResult {
  return {
    kind: 1,
    declarer: 0,
    declarerPoints: 65,
    widowPoints: 25,
    target: 61,
    made: true,
    value: 10,
    deltas: [20, -10, -10],
    ...overrides,
  };
}

function makeState(overrides?: Partial<SixBidSoloResponse>): SixBidSoloResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false)],
    phase: SixBidSoloPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 2,
    bids: [],
    highBid: { player: 0, kind: 1 },
    declarerIdx: 0,
    trumpSuit: 1,
    declared: true,
    calledCard: null,
    spreadOpen: false,
    widow: [],
    widowSize: 3,
    trick: [],
    validPlays: [0, 1, 2],
    trickLeaderIdx: 0,
    trickNumber: 0,
    lastResult: null,
    bidTargets: [0, 61, 61, 0, 80, 0, 120],
    totalPoints: 120,
    baseTarget: 60,
    handSize: 11,
    targetHands: 6,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    config: { targetHands: 6 },
    ...overrides,
  };
}

/** The hand-card buttons, in order. */
function handButtons() {
  return screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
}

describe('SixBidSoloPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('resets on mount', async () => {
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // **11枚ずつ＋ウィドウ3枚。**issue の「12枚ずつ・スキャットなし」は誤り。
  it('shows the widow face down and explains that it is credited to the declarer', async () => {
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-widow')).toBeInTheDocument());
    const widow = screen.getByTestId('sixbidsolo-widow');
    expect(widow).toHaveTextContent('伏せ 3枚');
    expect(widow).toHaveTextContent('11枚ずつ配って3枚がウィドウ');
    expect(widow).toHaveTextContent('宣言者の得点へ加算');
  });

  it('shows a zero target when a bid target is missing', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1, bidTargets: [] }),
    );
    renderWithProviders(<SixBidSoloPage />);
    const bidSelect = await screen.findByLabelText('宣言');
    expect(
      Array.from(bidSelect.querySelectorAll('option')).some((option) => option.textContent?.includes('目標 0')),
    ).toBe(true);
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());
    expect(within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '出す' })).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('keeps the hand in the footer and places supporting controls in the play area', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<SixBidSoloPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.parentElement?.previousElementSibling;
    const hand = footer.querySelector('[data-tutorial="sixbidsolo-hand"]');
    const hintToggle = screen.getByRole('checkbox', { name: /ヒント/ });
    const bidSelect = screen.getByLabelText('宣言');

    expect(hand).toBeInTheDocument();
    expect(footer).not.toContainElement(hintToggle);
    expect(playArea).toContainElement(hintToggle);
    expect(footer).not.toContainElement(bidSelect);
    expect(within(screen.getByTestId('game-footer-actions')).getByLabelText('宣言')).toBeInTheDocument();
  });

  it('announces hand-card selection and deselection', async () => {
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(handButtons()).toHaveLength(3));

    const hand = handButtons();
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(hand[0]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(hand[1]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not select hand cards outside the human play turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(handButtons()).toHaveLength(3));

    const hand = handButtons();
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[0]).toHaveAttribute('aria-disabled', 'true');
    expect(hand.every((button) => !button.className.includes('opacity-40'))).toBe(true);
    fireEvent.click(hand[0]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows each trick card with the player who played it', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trick: [card('SPADE', 1), card('HEART', 10)],
        trickLeaderIdx: 1,
      }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-trick')).toBeInTheDocument());
    expect(screen.getByTestId('sixbidsolo-trick')).toHaveTextContent('CPU 1');
    expect(screen.getByTestId('sixbidsolo-trick')).toHaveTextContent('CPU 2');
  });

  // **追随は強制。**サーバーが出せる札を決める。
  it('allows selecting only cards the server lists as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [2] }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toHaveAttribute('aria-disabled', 'true');
    expect(hand[1]).toHaveAttribute('aria-disabled', 'true');
    expect(hand[2]).not.toHaveAttribute('aria-disabled');
    fireEvent.click(hand[0]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(hand[2]);
    expect(hand[2]).toHaveAttribute('aria-pressed', 'true');
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 2 }));
  });

  // **通常ビッドは61点以上、ミゼールは0点。**入札画面で両方読めること。
  it('states the real targets while bidding', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-base-note')).toBeInTheDocument());

    expect(screen.getByTestId('sixbidsolo-base-note')).toHaveTextContent('60点ちょうどでは足りません');
    expect(screen.getByTestId('sixbidsolo-base-note')).toHaveTextContent('61点以上');
    expect(screen.getByTestId('sixbidsolo-misere-note')).toHaveTextContent('「0トリック」ではなく「0点」');
  });

  // **上回る宣言だけが通る。**通らない値は出さない。
  it('offers the six bids, then only the ones that can beat the standing bid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());
    expect(Array.from((screen.getByLabelText(/宣言/) as HTMLSelectElement).options).map((o) => o.value)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);

    mockExec.mockResolvedValue(
      makeState({ phase: SixBidSoloPhase.BID, highBid: { player: 1, kind: 4 }, declarerIdx: -1 }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() =>
      expect(
        Array.from((screen.getAllByLabelText(/宣言/)[1] as HTMLSelectElement).options).map((o) => o.value),
      ).toEqual(['5', '6']),
    );
  });

  it('bids and passes', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/宣言/), { target: { value: '3' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { bid: 3 }));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('declares a trump without a called card', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: SixBidSoloPhase.DECLARE, declarerIdx: 0, declared: false, highBid: { player: 0, kind: 1 } }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByLabelText(/^切札/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^切札/), { target: { value: '3' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '指定する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('declare', { suit: 3 }));

    // コール・ソロでないので指名欄は出ない。
    expect(screen.queryByLabelText(/指名スート/)).not.toBeInTheDocument();
  });

  // **コール・ソロだけが札を指名する。**持っていた人は交換に応じる。
  it('asks for a called card only at a call solo', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: SixBidSoloPhase.DECLARE, declarerIdx: 0, declared: false, highBid: { player: 0, kind: 6 } }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByLabelText(/指名スート/)).toBeInTheDocument());

    expect(screen.getByTestId('sixbidsolo-call-notice')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^切札/), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/指名スート/), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/指名ランク/), { target: { value: '13' } });

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '指定する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('declare', { suit: 2, calledSuit: 3, calledValue: 13 }));
  });

  it('shows each seat with its points, tricks and running total', async () => {
    mockExec.mockResolvedValue(
      makeState({ players: [seat(0, true, { points: 40, tricksWon: 3, score: 120 }), seat(1, false), seat(2, false)] }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getAllByTestId('sixbidsolo-player')).toHaveLength(3));
    const players = screen.getAllByTestId('sixbidsolo-player');
    expect(players[0]).toHaveTextContent('40');
    expect(players[0]).toHaveTextContent('120');
  });

  // **ウィドウ加算はミゼール系では 0。**精算でその区別が読めること。
  it('reports the widow credit at the settlement', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-settlement')).toBeInTheDocument());
    const settlement = screen.getByTestId('sixbidsolo-settlement');
    expect(settlement).toHaveTextContent('達成');
    expect(settlement).toHaveTextContent('65');
    expect(settlement).toHaveTextContent('61');
    expect(screen.getByTestId('sixbidsolo-widow-credit')).toHaveTextContent('25');

    mockExec.mockResolvedValue(
      makeState({
        phase: SixBidSoloPhase.HAND_END,
        lastResult: result({ kind: 3, made: false, declarerPoints: 8, widowPoints: 0, target: 0 }),
      }),
    );
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getAllByText(/失敗/).length).toBeGreaterThan(0));
    // ミゼール系はウィドウが加算されない。
    expect(screen.getAllByTestId('sixbidsolo-widow-credit')[1]).toHaveTextContent('0');
  });

  it('shows each player name with their signed settlement delta', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: SixBidSoloPhase.HAND_END,
        lastResult: result(),
      }),
    );

    renderWithProviders(<SixBidSoloPage />);

    const settlement = await screen.findByTestId('sixbidsolo-settlement');
    expect(settlement).toHaveTextContent('あなた: +20');
    expect(settlement).toHaveTextContent('CPU 1: -10');
    expect(settlement).toHaveTextContent('CPU 2: -10');
  });

  // **スプレッド・ミゼールでは宣言者の手札が公開される。**
  it('says when the declarer hand is exposed', async () => {
    mockExec.mockResolvedValue(makeState({ spreadOpen: true }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-spread')).toBeInTheDocument());
    expect(screen.getByTestId('sixbidsolo-spread')).toHaveTextContent('公開されます');
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports the outcome by seat', async () => {
    for (const [seatIdx, text] of [
      [0, /あなたの勝利です！/],
      [1, /CPUの勝利です。/],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: SixBidSoloPhase.GAME_END, gameEndFlag: true, winnerIdx: seatIdx, lastResult: result() }),
      );
      renderWithProviders(<SixBidSoloPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<SixBidSoloPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **高位入札があるときだけコントラクトが表示される。**
  it('shows the current contract when there is a standing bid', async () => {
    mockExec.mockResolvedValue(makeState({ highBid: { player: 1, kind: 3 } }));
    const { unmount } = renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-contract')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ highBid: null }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.queryByTestId('sixbidsolo-contract')).not.toBeInTheDocument());
  });

  it('shows ordered bids and passes during the bidding phase', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: SixBidSoloPhase.BID,
        bids: [
          { player: 0, kind: 0 },
          { player: 1, kind: 2 },
        ],
      }),
    );
    renderWithProviders(<SixBidSoloPage />);

    const history = await screen.findByTestId('sixbidsolo-bid-history');
    expect(history.querySelectorAll('li')).toHaveLength(2);
    expect(history.querySelectorAll('li')[0]).toHaveTextContent('あなた');
    expect(history.querySelectorAll('li')[0]).toHaveTextContent('パス');
    expect(history.querySelectorAll('li')[1]).toHaveTextContent('CPU 1');
    expect(history.querySelectorAll('li')[1]).toHaveTextContent('ハート・ソロ');
  });

  it('distinguishes an empty bid history from an unrecorded player bid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, bids: [] }));
    renderWithProviders(<SixBidSoloPage />);

    expect(await screen.findByTestId('sixbidsolo-bid-history-empty')).toHaveTextContent('まだ入札はありません');
  });

  // **コール・ソロで指名された札が表示される。**
  it('shows the called card when one is named', async () => {
    mockExec.mockResolvedValue(makeState({ calledCard: card('HEART', 13) }));
    const { unmount } = renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-called')).toBeInTheDocument());
    expect(screen.getByTestId('sixbidsolo-called')).toHaveTextContent('指名札');
    expect(screen.getByAltText('♥ K')).toBeInTheDocument();
    unmount();

    mockExec.mockResolvedValue(makeState({ calledCard: null }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.queryByTestId('sixbidsolo-called')).not.toBeInTheDocument());
  });

  // **トリックに札が出ているときだけトリック領域が表示される。**
  it('shows the trick area only when cards have been played to the trick', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('SPADE', 1)] }));
    const { unmount } = renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-trick')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.queryByTestId('sixbidsolo-trick')).not.toBeInTheDocument());
  });

  // **人間の入札手番のときだけビッドの注意書きが表示される。**
  it('shows the bid notice only on human bid turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, bidPlayerIdx: 0 }));
    const { unmount } = renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-bid-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.BID, bidPlayerIdx: 1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.queryByTestId('sixbidsolo-bid-notice')).not.toBeInTheDocument());
  });

  // **人間の宣言手番のときだけ宣言の注意書きが表示される。**
  it('shows the declare notice only on human declare turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.DECLARE, declarerIdx: 0 }));
    const { unmount } = renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.getByTestId('sixbidsolo-declare-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: SixBidSoloPhase.DECLARE, declarerIdx: 1 }));
    renderWithProviders(<SixBidSoloPage />);
    await waitFor(() => expect(screen.queryByTestId('sixbidsolo-declare-notice')).not.toBeInTheDocument());
  });

  it('renders the game message in the footer message region', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'footer placement check' }));
    renderWithProviders(<SixBidSoloPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage).toHaveTextContent('footer placement check');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'mobile placement check' }));
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<SixBidSoloPage />);
      const message = await screen.findByText('mobile placement check');
      expect(message.closest('[data-testid="game-footer-message"]')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });
});

describe('SixBidSoloPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-sixbidsolo', 'true');
    localStorage.removeItem('hint_enabled_sixbidsolo');
    const view = renderWithProviders(<SixBidSoloPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-sixbidsolo');
      localStorage.removeItem('hint_enabled_sixbidsolo');
    }
  });
});

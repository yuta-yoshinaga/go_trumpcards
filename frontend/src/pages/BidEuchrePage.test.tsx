import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bidEuchreApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BidEuchreHandResult, BidEuchrePlayer, BidEuchreResponse, CardDesign } from '../types/card';
import { BidEuchrePhase } from '../types/phases';
import { BidEuchrePage } from './BidEuchrePage';

vi.mock('../api/gameApi', () => ({
  bidEuchreApi: { exec: vi.fn() },
  actionLogApi: { bideuchre: vi.fn() },
}));

const mockExec = vi.mocked(bidEuchreApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<BidEuchrePlayer>): BidEuchrePlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 1), card('HEART', 11), card('CLOVER', 11)] : [],
    tricksWon: 0,
    isDealer: id === 3,
    isDeclarer: false,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function result(overrides?: Partial<BidEuchreHandResult>): BidEuchreHandResult {
  return {
    points: [4, 2],
    tricks: [4, 2],
    made: true,
    bid: 3,
    ...overrides,
  };
}

function makeState(overrides?: Partial<BidEuchreResponse>): BidEuchreResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: BidEuchrePhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 3,
    bids: [],
    highBid: { player: 0, value: 4 },
    declarerIdx: 0,
    trump: 0,
    trumpSuit: 1,
    trumpChosen: true,
    trick: [],
    validPlays: [0, 1, 2],
    trickLeaderIdx: 0,
    trickNumber: 0,
    teamTricks: [0, 0],
    scores: [0, 0],
    lastResult: null,
    gameTarget: 32,
    minBid: 3,
    maxBid: 6,
    handSize: 6,
    gameEndFlag: false,
    winnerTeam: -1,
    config: { allowNoTrump: true },
    message: '',
    ...overrides,
  };
}

/** The hand-card buttons, in order. */
function handButtons() {
  return screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
}

describe('BidEuchrePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('shows declarer contract progress and defender tricks, updating with the game state', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() =>
      expect(screen.getByTestId('bideuchre-contract-progress')).toHaveTextContent(
        'チーム0: 契約 4トリック中 0トリック獲得',
      ),
    );
    expect(screen.getByTestId('bideuchre-contract-progress')).toHaveTextContent('チーム1（守備側）: 0トリック獲得');

    mockExec.mockResolvedValue(makeState({ teamTricks: [2, 1] }));
    fireEvent.click(handButtons()[0]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() =>
      expect(screen.getByTestId('bideuchre-contract-progress')).toHaveTextContent(
        'チーム0: 契約 4トリック中 2トリック獲得',
      ),
    );
    expect(screen.getByTestId('bideuchre-contract-progress')).toHaveTextContent('チーム1（守備側）: 1トリック獲得');
  });

  it('resets on mount', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('announces which hand card is selected', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(handButtons()).toHaveLength(3));

    expect(handButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);

    fireEvent.click(handButtons()[1]);
    expect(handButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);

    fireEvent.click(handButtons()[2]);
    expect(handButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });

  it('shows the bidding history in order, including passes', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BidEuchrePhase.BID,
        bids: [
          { player: 0, value: 4 },
          { player: 1, value: 0 },
          { player: 2, value: 5 },
        ],
        highBid: { player: 2, value: 5 },
        declarerIdx: -1,
      }),
    );

    renderWithProviders(<BidEuchrePage />);

    const history = await screen.findByTestId('bideuchre-bid-history');
    expect(history).toHaveTextContent('競り履歴');
    expect(history).toHaveTextContent('あなた: 4トリック');
    expect(history).toHaveTextContent('CPU 1: パス');
    expect(history).toHaveTextContent('CPU 2: 5トリック');
    expect(Array.from(history.querySelectorAll('li')).map((item) => item.textContent)).toEqual([
      'あなた: 4トリック',
      'CPU 1: パス',
      'CPU 2: 5トリック',
    ]);
  });

  it('shows readable English names and bid actions', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue(
        makeState({
          phase: BidEuchrePhase.BID,
          bids: [
            { player: 0, value: 4 },
            { player: 1, value: 0 },
          ],
          highBid: { player: 0, value: 4 },
          declarerIdx: -1,
        }),
      );
      renderWithProviders(<BidEuchrePage />);
      const history = await screen.findByTestId('bideuchre-bid-history');
      expect(history).toHaveTextContent('Bidding history');
      expect(history).toHaveTextContent('You: 4 tricks');
      expect(history).toHaveTextContent('CPU 1: Pass');
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  // **24 / 4 = 6 でちょうど配り切るのでキティが無い。**常時表示する。
  it('states that there is no kitty', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-no-kitty')).toBeInTheDocument());
    expect(screen.getByTestId('bideuchre-no-kitty')).toHaveTextContent('キティはありません');
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  // **追随は強制で、左ボワーは切札扱い。**サーバーが出せる札を決める。
  it('disables cards the server did not list as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [2] }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toBeDisabled();
    expect(hand[1]).toBeDisabled();
    expect(hand[2]).toBeEnabled();
    expect(screen.getByTestId('bideuchre-play-notice')).toHaveTextContent('左ボワー');
  });

  it('bids a trick count', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BidEuchrePhase.BID, highBid: null, declarerIdx: -1, trumpChosen: false }),
    );
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/宣言/), { target: { value: '5' } });

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { value: 5 }));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  // **最低は 3。**サーバーが送る範囲どおりに出す。
  it('offers only three tricks and up', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());

    const select = screen.getByLabelText(/宣言/) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['3', '4', '5', '6']);
  });

  // **上回る宣言だけが通るので、通らない値は出さない。**
  it('offers only bids that can actually stand', async () => {
    // 人間は親ではない (dealerIdx=3)。立っている 4 を上回る 5-6 だけ。
    mockExec.mockResolvedValue(
      makeState({ phase: BidEuchrePhase.BID, highBid: { player: 1, value: 4 }, declarerIdx: -1, dealerIdx: 3 }),
    );
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());
    expect(Array.from((screen.getByLabelText(/宣言/) as HTMLSelectElement).options).map((o) => o.value)).toEqual([
      '5',
      '6',
    ]);
  });

  // **親だけは同額でも奪えるので、同額も出す。**
  it('lets the dealer pick the equal bid', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BidEuchrePhase.BID, highBid: { player: 1, value: 4 }, declarerIdx: -1, dealerIdx: 0 }),
    );
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/宣言/)).toBeInTheDocument());
    expect(Array.from((screen.getByLabelText(/宣言/) as HTMLSelectElement).options).map((o) => o.value)).toEqual([
      '4',
      '5',
      '6',
    ]);

    // 既定の 3 は選べないので、出せる最小値へ寄せて送る。
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { value: 4 }));
  });

  // **ノートランプは設定で切れる。**サーバーが弾く選択肢は出さない。
  it('hides the no-trump forms when the config switches them off', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BidEuchrePhase.CHOOSE_TRUMP,
        declarerIdx: 0,
        trumpChosen: false,
        config: { allowNoTrump: false },
      }),
    );
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/切札/)).toBeInTheDocument());
    expect(Array.from((screen.getByLabelText(/切札/) as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      '♠',
      '♣',
      '♦',
      '♥',
    ]);
  });

  // **親だけは同額でも奪える。**入札画面で読めること。
  it('explains that other seats must beat the standing bid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-dealer-note')).toBeInTheDocument());
    expect(screen.getByTestId('bideuchre-dealer-note')).toHaveTextContent('他の席は直前の宣言を上回る必要があります');
  });

  it('does not repeat bid guidance already shown in the server message', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BidEuchrePhase.BID,
        highBid: null,
        declarerIdx: -1,
        message: '宣言フェーズ — 最低3トリック。【親だけは同額でも奪えます】',
      }),
    );
    renderWithProviders(<BidEuchrePage />);

    const message = await screen.findByText('宣言フェーズ — 最低3トリック。【親だけは同額でも奪えます】');
    const page = document.body.textContent ?? '';
    expect(page.match(/最低/g)).toHaveLength(1);
    expect(page.match(/親だけは同額/g)).toHaveLength(1);
    expect(screen.getByTestId('bideuchre-dealer-note')).toHaveTextContent('他の席は直前の宣言を上回る必要があります');
    expect(message).toBeInTheDocument();
  });

  // **ノートランプが 2 種類あり、ローは序列が逆転する。**
  it('offers both no-trump forms and warns that low reverses the ranking', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.CHOOSE_TRUMP, declarerIdx: 0, trumpChosen: false }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByLabelText(/切札/)).toBeInTheDocument());

    const select = screen.getByLabelText(/切札/) as HTMLSelectElement;
    const labels = Array.from(select.options).map((o) => o.textContent);
    expect(labels).toEqual(['♠', '♣', '♦', '♥', 'NTハイ', 'NTロー']);
    expect(screen.getByTestId('bideuchre-ntlow-note')).toHaveTextContent('9が最強');

    fireEvent.change(select, { target: { value: '5' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '指定する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('trump', { trump: 5 }));
  });

  // **パートナーは向かい合わせ。**
  it('shows each seat with its team', async () => {
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getAllByTestId('bideuchre-player')).toHaveLength(4));
    const players = screen.getAllByTestId('bideuchre-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[2]).toHaveTextContent('チーム0');
  });

  it('shows both scores and the 32-point target', async () => {
    mockExec.mockResolvedValue(makeState({ scores: [18, 25] }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-scores')).toBeInTheDocument());
    const scores = screen.getByTestId('bideuchre-scores');
    expect(scores).toHaveTextContent('18');
    expect(scores).toHaveTextContent('25');
    expect(scores).toHaveTextContent('32');
  });

  // **未達で失うのは宣言額。**取ったトリック数ではない。
  it('explains that a set costs the bid, not the tricks taken', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BidEuchrePhase.HAND_END,
        lastResult: result({ made: false, bid: 5, points: [-5, 4], tricks: [2, 4] }),
      }),
    );
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-settlement')).toBeInTheDocument());
    const settlement = screen.getByTestId('bideuchre-settlement');
    expect(settlement).toHaveTextContent('宣言失敗');
    expect(settlement).toHaveTextContent('-5');
    expect(screen.getByTestId('bideuchre-set-note')).toHaveTextContent('未達で失うのは宣言額');
    expect(screen.getByTestId('bideuchre-set-note')).toHaveTextContent('守備側は未達でも取ったトリックを得点');
  });

  // 達成時はその注記を出さない。
  it('omits the set note when the contract was made', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.HAND_END, lastResult: result() }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-settlement')).toBeInTheDocument());
    expect(screen.getByTestId('bideuchre-settlement')).toHaveTextContent('宣言達成');
    expect(screen.queryByTestId('bideuchre-set-note')).not.toBeInTheDocument();
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.HAND_END, lastResult: result() }));
    renderWithProviders(<BidEuchrePage />);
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
        makeState({ phase: BidEuchrePhase.GAME_END, gameEndFlag: true, winnerTeam: team, lastResult: result() }),
      );
      renderWithProviders(<BidEuchrePage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BidEuchrePage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **高位入札があるときだけコントラクトが表示される。**
  it('shows the current contract when there is a standing bid', async () => {
    mockExec.mockResolvedValue(makeState({ highBid: { player: 1, value: 4 } }));
    const { unmount } = renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-contract')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ highBid: null }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.queryByTestId('bideuchre-contract')).not.toBeInTheDocument());
  });

  // **トリックに札が出ているときだけトリック領域が表示される。**
  it('shows the trick area only when cards have been played to the trick', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('SPADE', 1)] }));
    const { unmount } = renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('trick-display-cards')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.queryByTestId('trick-display-cards')).not.toBeInTheDocument());
  });

  it('labels trick cards with the player in seat order starting at the leader', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trick: [card('SPADE', 1), card('HEART', 11)],
        trickLeaderIdx: 2,
      }),
    );
    renderWithProviders(<BidEuchrePage />);

    await waitFor(() => expect(screen.getByTestId('trick-display-cards').querySelectorAll('img')).toHaveLength(2));
    const trickCards = screen.getByTestId('trick-display-cards');
    expect([...trickCards.querySelectorAll('img')].map((img) => img.getAttribute('alt'))).toEqual([
      'CPU 2が出した♠ A',
      'CPU 3が出した♥ J',
    ]);
    expect(trickCards).toHaveTextContent('CPU 2CPU 3');
  });

  // **人間の入札手番のときだけビッドの注意書きが表示される。**
  it('shows the bid notice only on human bid turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.BID, bidPlayerIdx: 0 }));
    const { unmount } = renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-bid-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.BID, bidPlayerIdx: 1 }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.queryByTestId('bideuchre-bid-notice')).not.toBeInTheDocument());
  });

  // **人間の宣言手番のときだけ宣言の注意書きが表示される。**
  it('shows the trump notice only on human declare turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.CHOOSE_TRUMP, declarerIdx: 0 }));
    const { unmount } = renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-trump-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.CHOOSE_TRUMP, declarerIdx: 1 }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.queryByTestId('bideuchre-trump-notice')).not.toBeInTheDocument());
  });

  it('repeats the no-trump-low ranking during play, but not for other trumps', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.PLAY, trump: 5, currentPlayerIdx: 0 }));
    const { unmount } = renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-ntlow-play-note')).toBeInTheDocument());
    expect(screen.getByTestId('bideuchre-ntlow-play-note')).toHaveTextContent('9が最強');
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: BidEuchrePhase.PLAY, trump: 0, currentPlayerIdx: 0 }));
    renderWithProviders(<BidEuchrePage />);
    await waitFor(() => expect(screen.getByTestId('bideuchre-play-notice')).toBeInTheDocument());
    expect(screen.queryByTestId('bideuchre-ntlow-play-note')).not.toBeInTheDocument();
  });

  it('renders the game message in the footer message region', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'footer placement check' }));
    renderWithProviders(<BidEuchrePage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage).toHaveTextContent('footer placement check');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'mobile placement check' }));
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<BidEuchrePage />);
      const message = await screen.findByText('mobile placement check');
      expect(message.closest('[data-testid="game-footer-message"]')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });
});

describe('BidEuchrePage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-bideuchre', 'true');
    localStorage.removeItem('hint_enabled_bideuchre');
    const view = renderWithProviders(<BidEuchrePage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-bideuchre');
      localStorage.removeItem('hint_enabled_bideuchre');
    }
  });
});

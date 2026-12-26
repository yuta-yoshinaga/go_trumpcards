import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bostonApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BostonBidOption, BostonPlayer, BostonResponse, CardDesign } from '../types/card';
import { BostonPhase } from '../types/phases';
import { BostonPage } from './BostonPage';

const mobileState = vi.hoisted(() => ({ isMobile: true }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useIsMobile: () => mobileState.isMobile,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileState.isMobile }),
  };
});

vi.mock('../api/gameApi', () => ({
  bostonApi: { exec: vi.fn() },
  actionLogApi: { boston: vi.fn() },
}));

const mockExec = vi.mocked(bostonApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function option(
  level: number,
  name: string,
  kind: number,
  tricks: number,
  overrides?: Partial<BostonBidOption>,
): BostonBidOption {
  return {
    level,
    name,
    kind,
    tricks,
    needsTrump: kind === 1,
    exposed: false,
    canCallPartner: kind === 1,
    payout: level,
    ...overrides,
  };
}

/** The ladder in rank order — the miseres sit BETWEEN the trick bids. */
const LADDER: BostonBidOption[] = [
  option(1, 'five', 1, 5),
  option(2, 'six', 1, 6),
  option(3, 'littleMisere', 2, 0),
  option(4, 'seven', 1, 7),
  option(5, 'piccolissimo', 3, 1),
  option(9, 'littleMisereTable', 2, 0, { exposed: true }),
];

function seat(id: number, isHuman: boolean, overrides?: Partial<BostonPlayer>): BostonPlayer {
  return {
    id,
    isHuman,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 1), card('HEART', 2), card('CLOVER', 3)] : [],
    tricksWon: 0,
    chips: 0,
    isDealer: id === 3,
    isDeclarer: false,
    isPartner: false,
    isDeclarerSide: false,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function makeState(overrides?: Partial<BostonResponse>): BostonResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: BostonPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 3,
    bids: [],
    highBid: { player: 0, level: 4, name: 'seven', suit: 3 },
    bidOptions: LADDER,
    declarerIdx: 0,
    partnerIdx: -1,
    trumpSuit: 3,
    exposed: false,
    trick: [],
    validPlays: [0, 1, 2],
    trickLeaderIdx: 0,
    trickNumber: 0,
    declarerTricks: 4,
    bidMade: false,
    handSize: 13,
    targetHands: 8,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

/** The hand-card buttons, in order. */
function handButtons() {
  return screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
}

describe('BostonPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('resets on mount', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps the bidding ladder collapsed on mobile and open on desktop', async () => {
    mobileState.isMobile = true;
    const mobileRender = renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-ladder')).toBeInTheDocument());

    const ladder = screen.getByTestId('boston-ladder');
    expect(ladder).not.toHaveAttribute('open');
    expect(screen.getByTestId('boston-ladder-summary')).toBeInTheDocument();
    expect(within(ladder).getByText(/ミゼールはトリック宣言の間に挟まります/)).not.toBeVisible();

    mobileRender.unmount();
    mobileState.isMobile = false;
    renderWithProviders(<BostonPage />);
    const desktopLadder = await screen.findByTestId('boston-ladder');
    expect(desktopLadder).toHaveAttribute('open');
    expect(within(desktopLadder).getByText(/ミゼールはトリック宣言の間に挟まります/)).toBeVisible();
  });

  // **序列はサーバーが送る順のまま出す。**ミゼールがトリック宣言の間に挟まる。
  it('shows the ladder in rank order with the miseres interleaved', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-ladder')).toBeInTheDocument());
    const ladder = screen.getByTestId('boston-ladder');
    const text = ladder.textContent ?? '';

    expect(text).toContain('6トリック');
    expect(text).toContain('リトル・ミゼール');
    expect(text).toContain('7トリック');
    // 並びは 6トリック < リトル・ミゼール < 7トリック。
    expect(text.indexOf('2. 6トリック')).toBeLessThan(text.indexOf('3. リトル・ミゼール'));
    expect(text.indexOf('3. リトル・ミゼール')).toBeLessThan(text.indexOf('4. 7トリック'));
    // 注意書きも出す。
    expect(ladder).toHaveTextContent('ミゼールはトリック宣言の間に挟まります');
  });

  it('shows declaring side progress beside a trick contract and uses misere wording for misere', async () => {
    mockExec.mockResolvedValue(
      makeState({
        highBid: { player: 0, level: 1, name: 'five', suit: 3 },
        declarerTricks: 2,
      }),
    );
    const { unmount } = renderWithProviders(<BostonPage />);
    await waitFor(() =>
      expect(screen.getByTestId('boston-contract-progress')).toHaveTextContent('宣言側: 2 / 5トリック'),
    );
    unmount();

    mockExec.mockResolvedValue(
      makeState({
        highBid: { player: 0, level: 3, name: 'littleMisere', suit: 0 },
        declarerTricks: 1,
      }),
    );
    renderWithProviders(<BostonPage />);
    await waitFor(() =>
      expect(screen.getByTestId('boston-contract-progress')).toHaveTextContent('宣言側: 1トリック獲得（目標: 0）'),
    );
  });

  // **ピッコリッシモはちょうど1トリック。**勝利条件が第3の型であることを書く。
  it('spells out what each kind of bid asks for', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-ladder')).toBeInTheDocument());
    const ladder = screen.getByTestId('boston-ladder');
    expect(ladder).toHaveTextContent('7トリック以上');
    expect(ladder).toHaveTextContent('1トリックも取らない');
    expect(ladder).toHaveTextContent('ちょうど1トリック');
    // 公開宣言とパートナー可否も出す。
    expect(ladder).toHaveTextContent('公開');
    expect(ladder).toHaveTextContent('味方を呼べる');
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('exposes hand card selection with pressed state while keeping card names', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toHaveAccessibleName();
    expect(hand[1]).toHaveAccessibleName();
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(hand[1]);
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('selects, plays, and clears cards with keyboard controls on the human play turn', async () => {
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-play-notice')).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '2' });
    expect(handButtons()[1].className).toContain('ring-2');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(handButtons()[1].className).not.toContain('ring-2');

    fireEvent.keyDown(document, { key: '2' });
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('does not play a selected card after the server marks it invalid', async () => {
    const response = makeState();
    mockExec.mockResolvedValue(response);
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-play-notice')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '2' });
    expect(handButtons()[1].className).toContain('ring-2');

    // Simulate a newer server response while preserving the page's old selection.
    response.validPlays = [0, 2];
    fireEvent.click(screen.getByRole('checkbox', { name: 'ヒント表示' }));

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'Enter' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('play', expect.anything());
  });

  it('does not activate card keyboard controls during another player’s turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    fireEvent.keyDown(document, { key: 'Enter' });
    await flushPendingDispatch();
    expect(handButtons()[0].className).not.toContain('ring-2');
    expect(mockExec).not.toHaveBeenCalledWith('play', expect.anything());
  });

  // **追随は強制。**サーバーが出せる札を決め、それ以外は押せない。
  it('disables cards the server did not list as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [2] }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toBeDisabled();
    expect(hand[1]).toBeDisabled();
    expect(hand[2]).toBeEnabled();
  });

  // **立っている宣言より上しか選べない。**
  it('offers only the steps that beat the standing bid', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BostonPhase.BID,
        highBid: { player: 1, level: 3, name: 'littleMisere', suit: 0 },
        declarerIdx: -1,
      }),
    );
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByLabelText(/契約/)).toBeInTheDocument());

    const select = screen.getByLabelText(/契約/) as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).not.toContain('2');
    expect(values).toContain('4');
    expect(values).toContain('5');
  });

  // **切札が要るのはトリック宣言だけ。**ミゼールを選んだらスート欄を出さない。
  it('asks for a suit only on a trick bid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.BID, highBid: null, declarerIdx: -1, trumpSuit: 0 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByLabelText(/契約/)).toBeInTheDocument());

    // ミゼール（段 3）を選ぶとスート欄は出ない。
    fireEvent.change(screen.getByLabelText(/契約/), { target: { value: '3' } });
    expect(screen.queryByLabelText(/切札/)).not.toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { level: 3, suit: undefined }));

    // トリック宣言（段 4）ならスート欄が出る。
    fireEvent.change(screen.getByLabelText(/契約/), { target: { value: '4' } });
    await waitFor(() => expect(screen.getByLabelText(/切札/)).toBeInTheDocument());
  });

  it('passes', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'パス' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  // **「各自個人戦」ではない。**トリック宣言なら 2 対 2 にできる。
  it('offers both a partner and going alone', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.CALL_PARTNER, declarerIdx: 0 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-partner-notice')).toBeInTheDocument());
    expect(screen.getByTestId('boston-partner-notice')).toHaveTextContent('2対2');

    // 自分は指名できない。
    expect(screen.queryByRole('button', { name: /あなた を味方に/ })).not.toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /CPU 2 を味方に/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('callpartner', { partner: 2 }));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '単独で戦う' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('callpartner', { partner: -1 }));
  });

  it('marks the declarer and the partner', async () => {
    mockExec.mockResolvedValue(
      makeState({
        partnerIdx: 2,
        players: [
          seat(0, true, { isDeclarer: true, isDeclarerSide: true }),
          seat(1, false),
          seat(2, false, { isPartner: true, isDeclarerSide: true }),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getAllByTestId('boston-player')).toHaveLength(4));
    const players = screen.getAllByTestId('boston-player');
    expect(players[0]).toHaveTextContent('宣言');
    expect(players[2]).toHaveTextContent('味方');
  });

  // 達成と失敗は取ったトリック数つきで区別する。
  it('tells a failed contract apart from a made one', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.HAND_END, bidMade: false, declarerTricks: 5 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-settlement')).toBeInTheDocument());
    expect(screen.getByTestId('boston-settlement')).toHaveTextContent('各相手に払います');

    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.HAND_END, bidMade: true, declarerTricks: 8 }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getAllByText(/各相手から受け取ります/).length).toBeGreaterThan(0));
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.HAND_END }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports each outcome', async () => {
    for (const [winner, text] of [
      [0, /あなたの勝利です！/],
      [2, /CPU 2 の勝利です。/],
    ] as const) {
      mockExec.mockResolvedValue(makeState({ phase: BostonPhase.GAME_END, gameEndFlag: true, winnerIdx: winner }));
      renderWithProviders(<BostonPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BostonPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
  // **サーバは公開しているのに、画面はそれを描いていなかった。**「on the Table」契約では
  // 最初のトリック後に落札者の手札が `cards` に載って届くのに、Web はどこにも
  // 並べていなかった (#6525)。CUI は以前から出している。
  it('shows an exposed hand as cards', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true),
          seat(1, false, { cards: [card('DIAMOND', 5), card('SPADE', 9)], isDeclarer: true }),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<BostonPage />);

    const exposed = await screen.findByTestId('boston-exposed-1');
    expect(exposed.querySelectorAll('img')).toHaveLength(2);
    // 伏せたままの席は従来どおり枚数だけ。
    expect(screen.queryByTestId('boston-exposed-2')).not.toBeInTheDocument();
  });

  // 負のコントロール: 誰も公開していない局面では 1 枚も並べない。
  it('keeps every hand face down while nothing is exposed', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getAllByTestId('boston-player').length).toBeGreaterThan(0));
    for (const id of [1, 2, 3]) {
      expect(screen.queryByTestId(`boston-exposed-${id}`)).not.toBeInTheDocument();
    }
  });

  // **契約は最高入札によって決まる。**誰も宣言していなければ出ない。
  it('renders the contract only when a highBid exists', async () => {
    mockExec.mockResolvedValue(makeState({ highBid: { player: 0, level: 4, name: 'seven', suit: 3 } }));
    const { unmount } = renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-contract')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ highBid: null }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.queryByTestId('boston-contract')).not.toBeInTheDocument());
  });

  // **場に出たカードがある場合のみトリック領域を描画する。**まだ誰も出していない時は出ない。
  it('renders the trick area only when there are cards in the trick', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('SPADE', 1)] }));
    const { unmount } = renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-trick')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.queryByTestId('boston-trick')).not.toBeInTheDocument());
  });

  it('shows each trick card with its player from the leader seat and in its accessible name', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trick: [card('SPADE', 1), card('HEART', 2)],
        trickLeaderIdx: 2,
      }),
    );
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const trick = screen.getByTestId('boston-trick');
    const images = trick.querySelectorAll('img');
    expect(trick).toHaveTextContent('CPU 2');
    expect(trick).toHaveTextContent('CPU 3');
    expect(images[0]).toHaveAttribute('alt', expect.stringMatching(/CPU 2/));
    expect(images[1]).toHaveAttribute('alt', expect.stringMatching(/CPU 3/));
  });

  // **人間の入札手番でのみ注意事項を出す。**他人の手番やプレイ中には出ない。
  it('renders the bid notice only on human bid turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.BID, bidPlayerIdx: 0, gameEndFlag: false }));
    const { unmount } = renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('boston-bid-notice')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ phase: BostonPhase.BID, bidPlayerIdx: 1, gameEndFlag: false }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.queryByTestId('boston-bid-notice')).not.toBeInTheDocument());
  });

  // #7388: 相方がどの段で宣言し、誰がどこで降りたかは公開情報で、続けるか降りるかの
  // 判断そのもの。
  it('lists who bid what, and who passed', async () => {
    mockExec.mockResolvedValue(
      makeState({
        bids: [
          { player: 0, level: 1, name: 'five', suit: 1 },
          { player: 1, level: 0, name: 'pass', suit: 0 },
          { player: 2, level: 3, name: 'littleMisere', suit: 0 },
        ],
      }),
    );
    renderWithProviders(<BostonPage />);

    const history = await screen.findByTestId('boston-bid-history');
    expect(history).toHaveTextContent('あなた');
    expect(history).toHaveTextContent('5トリック');
    // パスは他の宣言と区別できる形で出る
    expect(screen.getByTestId('boston-bid-1')).toHaveTextContent('パス');
    expect(screen.getByTestId('boston-bid-1')).not.toHaveTextContent('0');
    // 段の名前が出る (2 件目はリトル・ミゼール)
    expect(screen.getByTestId('boston-bid-2')).toHaveTextContent('リトル・ミゼール');
    expect(history.textContent).not.toContain('{{');
  });

  // 負のコントロール: まだ誰も宣言していない局面では表ごと出さない。
  it('shows no history before the first bid', async () => {
    mockExec.mockResolvedValue(makeState({ bids: [] }));
    renderWithProviders(<BostonPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('boston-bid-history')).not.toBeInTheDocument();
  });

  it('keeps the primary control in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BostonPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '出す' })).toBeInTheDocument();
  });

  it('keeps only the hand and turn notice in the footer content', async () => {
    renderWithProviders(<BostonPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.parentElement?.previousElementSibling;
    expect(playArea).toBeInTheDocument();

    expect(footer.querySelector('[data-tutorial="boston-hand"]')).toBeInTheDocument();
    expect(within(footer).getByTestId('boston-play-notice')).toBeInTheDocument();
    expect(within(footer).queryByLabelText('ヒント表示')).not.toBeInTheDocument();
    expect(footer.querySelector('[data-tutorial="boston-reset-button"]')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByLabelText('ヒント表示')).toBeInTheDocument();
    expect(playArea?.querySelector('[data-tutorial="boston-reset-button"]')).toBeInTheDocument();
  });
  it('renders the game message in the footer message slot', async () => {
    mobileState.isMobile = false;
    mockExec.mockResolvedValue({ ...makeState(), message: 'Footer guidance' });
    renderWithProviders(<BostonPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage.querySelector('[role="status"], [role="alert"]')).toHaveTextContent('Footer guidance');
  });
  it('renders the game message in the play area instead of the footer on mobile', async () => {
    mobileState.isMobile = true;
    mockExec.mockResolvedValue({ ...makeState(), message: 'Mobile guidance' });
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    renderWithProviders(<BostonPage />);

    const messageText = await screen.findByText('Mobile guidance');
    const message = messageText.closest('[role="status"], [role="alert"]');
    expect(message?.closest('.flex-1.overflow-y-auto')).not.toBeNull();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    window.dispatchEvent(new Event('resize'));
    mobileState.isMobile = false;
  });
});

describe('BostonPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-boston', 'true');
    localStorage.removeItem('hint_enabled_boston');
    const view = renderWithProviders(<BostonPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-boston');
      localStorage.removeItem('hint_enabled_boston');
    }
  });
});

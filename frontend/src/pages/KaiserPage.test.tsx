import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kaiserApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, KaiserPlayer, KaiserResponse } from '../types/card';
import { KaiserPhase } from '../types/phases';
import { KaiserPage } from './KaiserPage';

vi.mock('../api/gameApi', () => ({
  kaiserApi: { exec: vi.fn() },
  actionLogApi: { kaiser: vi.fn() },
}));

const mobileState = vi.hoisted(() => ({ isMobile: undefined as boolean | undefined }));
vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => {
      const d = actual.useCardDimensions();
      return mobileState.isMobile === undefined ? d : { ...d, isMobile: mobileState.isMobile };
    },
  };
});

const mockExec = vi.mocked(kaiserApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

/** The human hand: the two scoring cards plus an ordinary one. */
const HUMAN_HAND = [card('HEART', 5), card('SPADE', 3), card('CLOVER', 7)];

function seat(id: number, isHuman: boolean, overrides?: Partial<KaiserPlayer>): KaiserPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 3,
    cards: isHuman ? HUMAN_HAND : [],
    isDealer: id === 3,
    isDeclarer: false,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function makeState(overrides?: Partial<KaiserResponse>): KaiserResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: KaiserPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 3,
    bids: [],
    highBid: { player: 0, value: 8, contract: 0 },
    declarerIdx: 0,
    trumpSuit: 3,
    contract: 0,
    kittySize: 0,
    trick: [],
    trickLeaderIdx: 0,
    trickNumber: 0,
    validPlays: [0, 1, 2],
    teamHandPoints: [0, 0],
    teamScores: [0, 0],
    heartFiveBy: -1,
    spadeThreeBy: -1,
    bidMade: false,
    targetScore: 52,
    minBid: 7,
    maxBid: 12,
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

describe('KaiserPage', () => {
  it('keeps the kitty label on one line when shown', async () => {
    mockExec.mockResolvedValue(makeState({ kittySize: 3 }));
    renderWithProviders(<KaiserPage />);
    expect(await screen.findByTestId('kaiser-kitty')).toHaveClass('whitespace-nowrap');
  });

  // **サーバーが弾く選択肢は出さない。**設定でノートランプを切っていると
  // Bid が error を返すので、選べてしまうと押した瞬間に必ず失敗する。
  describe('the no-trump setting', () => {
    const biddingState = (allowNoTrump: boolean) =>
      makeState({
        phase: KaiserPhase.BID,
        highBid: null,
        declarerIdx: -1,
        trumpSuit: 0,
        config: { allowNoTrump },
      });

    it('offers all three contracts while it is on', async () => {
      mockExec.mockResolvedValue(biddingState(true));
      renderWithProviders(<KaiserPage />);
      await waitFor(() => expect(screen.getByLabelText(/契約/)).toBeInTheDocument());
      const select = screen.getByLabelText(/契約/) as HTMLSelectElement;
      expect(select.options).toHaveLength(3);
    });

    it('offers only the trump contract while it is off', async () => {
      mockExec.mockResolvedValue(biddingState(false));
      renderWithProviders(<KaiserPage />);
      await waitFor(() => expect(screen.getByLabelText(/契約/)).toBeInTheDocument());
      const select = screen.getByLabelText(/契約/) as HTMLSelectElement;
      expect(select.options).toHaveLength(1);
      expect(select.options[0]?.textContent).toBe('切札あり');
    });

    it('sends the selected setting on reset and uses the returned contract options', async () => {
      mockExec.mockResolvedValueOnce(biddingState(true)).mockResolvedValueOnce(biddingState(false));
      renderWithProviders(<KaiserPage />);

      await screen.findByLabelText(/契約/);
      fireEvent.click(screen.getByText('設定'));
      const setting = await screen.findByRole('checkbox', { name: 'ノートランプを許可' });
      expect(setting).toBeChecked();
      fireEvent.click(setting);
      expect(screen.getByText('設定変更は次の局から適用されます。')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
      fireEvent.click(await screen.findByRole('button', { name: '確認' }));
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { allowNoTrump: false } }));
      await waitFor(() => expect((screen.getByLabelText(/契約/) as HTMLSelectElement).options).toHaveLength(1));
    });

    it('keeps the selected setting when a play response has the same config', async () => {
      mockExec.mockResolvedValueOnce(makeState()).mockResolvedValueOnce(makeState());
      renderWithProviders(<KaiserPage />);

      await screen.findByTestId('kaiser-scores');
      fireEvent.click(screen.getByText('設定'));
      const setting = await screen.findByRole('checkbox', { name: 'ノートランプを許可' });
      fireEvent.click(setting);
      expect(setting).not.toBeChecked();

      fireEvent.click(handButtons()[0]);
      fireEvent.click(screen.getByRole('button', { name: '出す' }));
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('play', expect.anything()));
      expect(setting).not.toBeChecked();
    });
  });

  beforeEach(() => {
    mobileState.isMobile = undefined;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Mobile message' }));
    mobileState.isMobile = true;
    renderWithProviders(<KaiserPage />);

    const messageText = await screen.findByText('Mobile message');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Mobile message');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('resets on mount', async () => {
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps the hand and turn notice in the footer, with bidding controls in the play area', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.BID, highBid: null, declarerIdx: -1 }));
    renderWithProviders(<KaiserPage />);
    const footerContent = await screen.findByTestId('game-footer-content');
    const footer = within(footerContent);
    const playArea = footerContent.parentElement?.previousElementSibling;
    expect(playArea).toBeInTheDocument();

    expect(footer.getAllByRole('button').filter((button) => button.dataset.hintAction === 'play')).toHaveLength(3);
    expect(footer.getByTestId('kaiser-bid-notice')).toBeInTheDocument();
    expect(footer.queryByLabelText(/ノートランプを許可/)).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).queryByTestId('kaiser-bid-notice')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByRole('button', { name: '7 を宣言' })).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('kaiser-specials')).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByLabelText(/ノートランプを許可/)).toBeInTheDocument();
  });

  // The tutorial's actions step explains the 7–12 bid, so while bidding it must point at the bid row.
  it('points the tutorial actions anchor at the bid row while bidding', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.BID, highBid: null, declarerIdx: -1 }));
    const { container } = renderWithProviders(<KaiserPage />);
    await screen.findByRole('button', { name: '7 を宣言' });
    const anchors = container.querySelectorAll('[data-tutorial="kaiser-actions"]');
    expect(anchors).toHaveLength(1);
    expect(within(anchors[0] as HTMLElement).getByRole('button', { name: '7 を宣言' })).toBeInTheDocument();
  });

  it('keeps trump selection in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.DISCARD, declarerIdx: 0, contract: 0, trumpSuit: 0 }));
    renderWithProviders(<KaiserPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '♠ を切札に' })).toBeInTheDocument();
    // Outside bidding the anchor stays on the footer actions row.
    expect(actions.querySelector('[data-tutorial="kaiser-actions"]')).not.toBeNull();
  });

  // **♥5 と ♠3 でトリック8点と同じ重みが動く。**常時表示する。
  it('states both scoring cards permanently', async () => {
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-specials')).toBeInTheDocument());
    const specials = screen.getByTestId('kaiser-specials');
    expect(specials).toHaveTextContent('♥5 = +5点');
    expect(specials).toHaveTextContent('♠3 = −3点');
    // デッキが 34 枚であることも書く。issue の 32 枚が最大の誤り。
    expect(specials).toHaveTextContent('34枚');
  });

  it('shows the declarer team contract progress during play and distinguishes a made contract', async () => {
    mockExec.mockResolvedValue(makeState({ teamHandPoints: [5, 2] }));
    const { unmount } = renderWithProviders(<KaiserPage />);
    const progress = await screen.findByTestId('kaiser-contract-progress');
    expect(progress).toHaveTextContent('宣言側: 5/8点');
    expect(progress).toHaveTextContent('あと3点');
    expect(progress).toHaveClass('text-ds-warning');
    unmount();

    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState({ teamHandPoints: [8, 2] }));
    renderWithProviders(<KaiserPage />);
    const made = await screen.findByTestId('kaiser-contract-progress');
    expect(made).toHaveTextContent('宣言側: 8/8点');
    expect(made).toHaveTextContent('契約成立');
    expect(made).toHaveClass('text-ds-success');
  });

  it('announces team score changes without repeating unchanged scores', async () => {
    renderWithProviders(<KaiserPage />);
    await screen.findByTestId('kaiser-scores');
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();

    mockExec.mockResolvedValue(makeState({ teamHandPoints: [4, 2], teamScores: [10, 8] }));
    fireEvent.click(handButtons()[0]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(status).toHaveTextContent('得点更新。この局: 4 対 2。通算: 10 対 8'));

    try {
      await i18n.changeLanguage('en');
      mockExec.mockResolvedValue(makeState({ teamHandPoints: [4, 2], teamScores: [10, 8] }));
      fireEvent.click(handButtons()[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      await waitFor(() => expect(screen.getByTestId('kaiser-scores')).toHaveTextContent('This hand: 4 to 2'));
      expect(status).toHaveTextContent('得点更新。この局: 4 対 2。通算: 10 対 8');
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('does not show contract progress outside play or before a contract is awarded', async () => {
    for (const state of [
      makeState({ phase: KaiserPhase.BID, highBid: null, declarerIdx: -1 }),
      makeState({ phase: KaiserPhase.HAND_END }),
      makeState({ phase: KaiserPhase.PLAY, highBid: null, declarerIdx: -1 }),
    ]) {
      mockExec.mockResolvedValue(state);
      const { unmount } = renderWithProviders(<KaiserPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
      expect(screen.queryByTestId('kaiser-contract-progress')).not.toBeInTheDocument();
      unmount();
      vi.clearAllMocks();
    }
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('exposes hand card selection with aria-pressed and updates it after deselection', async () => {
    renderWithProviders(<KaiserPage />);
    const hand = await waitFor(() => {
      expect(handButtons()).toHaveLength(3);
      return handButtons();
    });

    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[0]).toHaveAccessibleName();
    fireEvent.click(hand[0]);
    expect(handButtons()[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(handButtons()[0]);
    expect(handButtons()[0]).toHaveAttribute('aria-pressed', 'false');
  });

  // **追随は強制。**サーバーが出せる札を決め、それ以外は押せない。
  it('disables cards the server did not list as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [2] }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-play-notice')).toBeInTheDocument());

    const hand = handButtons();
    expect(hand[0]).toBeDisabled();
    expect(hand[1]).toBeDisabled();
    expect(hand[2]).toBeEnabled();
  });

  // **宣言するのは点数でトリック数ではない。**最低は 7。
  it('bids points from the minimum the server sends', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.BID, highBid: null, declarerIdx: -1, trumpSuit: 0 }));
    renderWithProviders(<KaiserPage />);
    const footer = within(await screen.findByTestId('game-footer-content'));
    await waitFor(() => expect(footer.getByTestId('kaiser-bid-notice')).toBeInTheDocument());
    expect(footer.getByTestId('kaiser-bid-notice')).toHaveTextContent('トリック数ではありません');

    // 6 以下のボタンは出ない。
    expect(screen.queryByRole('button', { name: '6 を宣言' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '7 を宣言' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '12 を宣言' })).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '8 を宣言' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { bid: 8, contract: 0 }));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  // ロー・ノートランプはランクが逆転する別契約なので選べる必要がある。
  it('carries the chosen contract into the bid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.BID, highBid: null, declarerIdx: -1, trumpSuit: 0 }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByLabelText(/契約/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/契約/), { target: { value: '2' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '9 を宣言' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { bid: 9, contract: 2 }));
  });

  // **切札を決めてからでないと捨てられない。**捨てる判断が切札に依る。
  it('asks for trump before the discard', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.DISCARD, trumpSuit: 0, kittySize: 0 }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-trump-notice')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '捨てる' })).not.toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /♥ を切札に/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('trump', { suit: 3 }));
  });

  // **♥5 と ♠3 は捨てられない。**押せないようにする。
  it('refuses to select either scoring card for the discard', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.DISCARD }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-discard-notice')).toBeInTheDocument());
    expect(screen.getByTestId('kaiser-discard-notice')).toHaveTextContent('♥5 と ♠3 は捨てられません');

    const hand = handButtons();
    expect(hand[0]).toBeDisabled(); // ♥5
    expect(hand[1]).toBeDisabled(); // ♠3
    expect(hand[2]).toBeEnabled();
  });

  // 捨てるのはちょうど 2 枚。
  it('discards exactly two cards', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: KaiserPhase.DISCARD,
        players: [
          seat(0, true, {
            isDeclarer: true,
            cards: [card('CLOVER', 7), card('CLOVER', 8), card('CLOVER', 9)],
          }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument());

    const discard = screen.getByRole('button', { name: '捨てる' });
    expect(discard).toBeDisabled();

    fireEvent.click(handButtons()[0]);
    expect(screen.getByRole('button', { name: '捨てる' })).toBeDisabled();

    fireEvent.click(handButtons()[2]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', { indices: [0, 2] }));
  });

  // **パートナーは向かい合わせ。**誰が味方か読めないと戦えない。
  it('shows each seat with its team', async () => {
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getAllByTestId('kaiser-player')).toHaveLength(4));
    const players = screen.getAllByTestId('kaiser-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[2]).toHaveTextContent('チーム0');
  });

  it('reports where the scoring cards went', async () => {
    mockExec.mockResolvedValue(makeState({ heartFiveBy: 0, spadeThreeBy: 1 }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-heart-five-taken')).toBeInTheDocument());
    expect(screen.getByTestId('kaiser-spade-three-taken')).toBeInTheDocument();
  });

  // ベートは達成と意味がまるで違うので字面で分ける。
  it('tells a set hand apart from a made one', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.HAND_END, bidMade: false }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-settlement')).toBeInTheDocument());
    expect(screen.getByTestId('kaiser-settlement')).toHaveTextContent('宣言額がそのままマイナス');

    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.HAND_END, bidMade: true }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getAllByText(/両チームとも取った点を加算/).length).toBeGreaterThan(0));
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.HAND_END }));
    renderWithProviders(<KaiserPage />);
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
      mockExec.mockResolvedValue(makeState({ phase: KaiserPhase.GAME_END, gameEndFlag: true, winnerTeam: team }));
      renderWithProviders(<KaiserPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KaiserPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
  // **相方が何点で入札し、誰がどこで降りたかは公開情報で、続けるか降りるかの
  // 判断そのもの。**サーバは全履歴を毎回送っているのに、画面は最高値しか
  // 読んでいなかった (#6524)。
  it('lists who bid what, and who passed', async () => {
    mockExec.mockResolvedValue(
      makeState({
        bids: [
          { player: 0, value: 8, contract: 0 },
          { player: 1, value: 0, contract: 0 },
          { player: 2, value: 10, contract: 1 },
        ],
      }),
    );
    renderWithProviders(<KaiserPage />);

    const history = await screen.findByTestId('kaiser-bid-history');
    expect(history).toHaveTextContent('あなた');
    expect(history).toHaveTextContent('8');
    // **パスは他の入札と区別できる形で出る** ── 0 点の入札として並べない。
    expect(screen.getByTestId('kaiser-bid-1')).toHaveTextContent('パス');
    expect(screen.getByTestId('kaiser-bid-1')).not.toHaveTextContent('0');
    // 契約種別も出る (2 件目はノートランプ)。
    expect(screen.getByTestId('kaiser-bid-2')).toHaveTextContent('10');
    expect(history.textContent).not.toContain('{{');
  });

  // 負のコントロール: まだ誰も入札していない局面では表ごと出さない。
  it('shows no history before the first bid', async () => {
    mockExec.mockResolvedValue(makeState({ bids: [] }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('kaiser-bid-history')).not.toBeInTheDocument();
  });

  // **契約は最高入札によって決まる。**誰も宣言していなければ出ない。
  it('renders the contract only when a highBid exists', async () => {
    mockExec.mockResolvedValue(makeState({ highBid: { player: 0, value: 8, contract: 0 } }));
    const { unmount } = renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-contract')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ highBid: null }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.queryByTestId('kaiser-contract')).not.toBeInTheDocument());
  });

  // **キティがある場合のみ枚数を表示する。**0枚なら出さない。
  it('renders the kitty size only when kittySize > 0', async () => {
    mockExec.mockResolvedValue(makeState({ kittySize: 2 }));
    const { unmount } = renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-kitty')).toBeInTheDocument());
    unmount();

    mockExec.mockResolvedValue(makeState({ kittySize: 0 }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.queryByTestId('kaiser-kitty')).not.toBeInTheDocument());
  });

  // **場に出たカードがある場合のみトリック領域を描画する。**まだ誰も出していない時は出ない。
  it('renders the trick area only when there are cards in the trick', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trick: [card('SPADE', 1), card('HEART', 2), card('CLOVER', 3)],
        trickLeaderIdx: 2,
      }),
    );
    const { unmount } = renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByTestId('kaiser-trick')).toBeInTheDocument());
    const trick = screen.getByTestId('kaiser-trick');
    expect(trick).toHaveTextContent('CPU 2');
    expect(trick).toHaveTextContent('CPU 3');
    expect(trick).toHaveTextContent('あなた');
    expect(screen.getByAltText('CPU 2、♠ A')).toBeInTheDocument();
    expect(trick.querySelector('span[aria-hidden="true"]')).toHaveTextContent('CPU 2');
    unmount();

    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.queryByTestId('kaiser-trick')).not.toBeInTheDocument());
  });

  it('keeps the primary control in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KaiserPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '出す' })).toBeInTheDocument();
  });
});

it('keeps the CLI hint setting when returning to GUI', async () => {
  localStorage.removeItem('cli-mode-kaiser');
  try {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KaiserPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'CLIモードに切り替え' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    fireEvent.click(screen.getByText('設定'));
    const hint = screen.getByRole('checkbox', { name: 'ヒント表示' });
    const initial = (hint as HTMLInputElement).checked;
    fireEvent.click(hint);
    expect(hint).toHaveProperty('checked', !initial);
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(screen.getByRole('checkbox', { name: 'ヒント表示' })).toHaveProperty('checked', !initial);
  } finally {
    localStorage.removeItem('cli-mode-kaiser');
  }
});

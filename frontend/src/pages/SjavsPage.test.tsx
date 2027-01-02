import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, sjavsApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, SjavsPlayer, SjavsResponse } from '../types/card';
import { SjavsPhase } from '../types/phases';
import { SjavsPage } from './SjavsPage';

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
  sjavsApi: { exec: vi.fn() },
  actionLogApi: { sjavs: vi.fn() },
}));

const mockExec = vi.mocked(sjavsApi.exec);
const mockActionLog = vi.mocked(actionLogApi.sjavs);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<SjavsPlayer>): SjavsPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 8,
    cards: isHuman ? [card('CLOVER', 12), card('HEART', 1), card('SPADE', 7)] : [],
    bid: 0,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<SjavsResponse>): SjavsResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: SjavsPhase.BID,
    currentPlayerIdx: 0,
    dealerIdx: 3,
    trumpSuit: -1,
    trumpCount: 0,
    bidderIdx: -1,
    bidLength: 0,
    minBid: 5,
    myLongest: 6,
    trick: [],
    trickNo: 0,
    validIndices: [],
    trumpIndices: [],
    teamPoints: [0, 0],
    remaining: [24, 24],
    rubberPoints: 24,
    crosses: [0, 0],
    carryOver: 0,
    gameEndFlag: false,
    winnerTeam: -1,
    doubleVictory: false,
    message: '',
    ...overrides,
  };
}

describe('SjavsPage', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    // **ヒントのトグルは localStorage に残る。**消さないと次のテストが
    // 「チェック済みで始まり、クリックで off になる」ので、印が出ない理由が
    // すり替わる (レビュー指摘 #5033)。
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    mockActionLog.mockResolvedValue({ entries: [] });
  });

  it('opens the action log during bidding and shows its entries', async () => {
    mockActionLog.mockResolvedValueOnce({
      entries: [
        {
          turnNumber: 1,
          playerIdx: 1,
          actionType: 'bid',
          detailCode: 'sjavs.log.bid',
          detail: '',
          detailParams: { length: '6' },
          cards: [],
        },
      ],
    });
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '棋譜を見る' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '棋譜を見る' }));
    await waitFor(() => expect(screen.getByText(/6 枚をビッドしました/)).toBeInTheDocument());
  });

  it('resets on mount', async () => {
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the permanent trumps permanently', async () => {
    // 切札スートの札しか切札でないと思い込むのが、このゲーム最大の誤解。
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByText(/♣Q ＞ ♠Q ＞ ♣J ＞ ♠J ＞ ♥J ＞ ♦J/)).toBeInTheDocument();
  });

  it('describes unplayable cards during play and guards their clicks', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: SjavsPhase.PLAY,
        validIndices: [0],
        trick: [{ playerIdx: 1, card: card('HEART', 4) }],
      }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(document.querySelectorAll('[data-tutorial="sj-hand"] button')).toHaveLength(3));
    const cards = [...document.querySelectorAll<HTMLButtonElement>('[data-tutorial="sj-hand"] button')];
    expect(cards[0]).not.toHaveAttribute('aria-describedby');
    expect(cards[1]).toHaveAttribute('aria-describedby', 'sjavs-follow-reason');
    expect(cards[2]).toHaveAttribute('aria-describedby', 'sjavs-follow-reason');
    expect(document.getElementById('sjavs-follow-reason')).toHaveTextContent(
      'リードされたスート（切札を含む）に従う必要があります',
    );
    fireEvent.click(cards[1]);
    await flushPendingDispatch();
    expect(mockExec).toHaveBeenCalledTimes(1);
  });

  it('explains when cards cannot be played outside the play phase, but not on a CPU turn', async () => {
    mockExec.mockResolvedValue(makeState());
    const { unmount } = renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(document.querySelectorAll('[data-tutorial="sj-hand"] button')).toHaveLength(3));
    expect(document.querySelector('[data-tutorial="sj-hand"] button')).toHaveAttribute(
      'aria-describedby',
      'sjavs-bidding-reason',
    );
    expect(document.getElementById('sjavs-bidding-reason')).toHaveTextContent('ビッド中は札を出せません');

    unmount();
    mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.PLAY, currentPlayerIdx: 1, validIndices: [] }));
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    expect(document.getElementById('sjavs-bidding-reason')).not.toBeInTheDocument();
    expect(document.querySelector('[data-tutorial="sj-hand"] button')).not.toHaveAttribute('aria-describedby');
  });

  it.each([
    [SjavsPhase.HAND_END, false, 'sjavs-handEnd-reason', 'ハンド終了後は札を出せません'],
    [SjavsPhase.GAME_END, true, 'sjavs-gameEnd-reason', 'ゲーム終了後は札を出せません'],
  ])('explains why cards cannot be played in phase %s', async (phase, gameEndFlag, reasonId, reason) => {
    mockExec.mockResolvedValue(
      makeState({ phase, gameEndFlag, ...(phase === SjavsPhase.HAND_END ? { currentPlayerIdx: 2 } : {}) }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(document.querySelectorAll('[data-tutorial="sj-hand"] button')).toHaveLength(3));
    expect(document.querySelector('[data-tutorial="sj-hand"] button')).toHaveAttribute('aria-describedby', reasonId);
    expect(document.getElementById(reasonId)).toHaveTextContent(reason);
  });

  it('does not render a reason when every card is playable', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.PLAY, validIndices: [0, 1, 2] }));
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(document.querySelectorAll('[data-tutorial="sj-hand"] button')).toHaveLength(3));
    expect(document.getElementById('sjavs-follow-reason')).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-tutorial="sj-hand"] button[aria-disabled="true"]')).toHaveLength(0);
  });

  it('labels hand points with the same team identifiers shown by each player', async () => {
    const { unmount } = renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByTestId('phase-indicator')).toHaveTextContent('残り: チーム0 24 · チーム1 24');
    expect(screen.getByText('今ハンド: チーム0 0 / チーム1 0（合計120）')).toBeInTheDocument();
    expect(screen.getAllByText(/チーム0/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/チーム1/).length).toBeGreaterThan(0);

    unmount();
    mockExec.mockResolvedValue(
      makeState({
        phase: SjavsPhase.HAND_END,
        teamPoints: [8, 4],
        remaining: [20, 24],
        handResult: {
          declarerTeam: 0,
          declarerPoints: 60,
          trumpWasClubs: false,
          scoringTeam: 0,
          amount: 4,
          vol: false,
        },
      }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(screen.getByText('今ハンド: チーム0 8 / チーム1 4（合計120）')).toBeInTheDocument());
    expect(screen.getByTestId('sjavs-hand-result')).toHaveTextContent('チーム0');
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent?.includes('ラウンド終了。チーム0: +4 (合計 4)、チーム1: +0 (合計 0)')),
    ).toBe(true);
  });

  it('shows the trump as undecided while bidding and the count once it is fixed', async () => {
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(screen.getByText(/切札: 未定/)).toBeInTheDocument());

    mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.PLAY, trumpSuit: 2, trumpCount: 13, validIndices: [0] }));
    renderWithProviders(<SjavsPage />);
    // 13 はサーバーが数える。クライアントが切札スートだけ数えると必ず足りない。
    await waitFor(() => expect(screen.getAllByText(/切札13枚/).length).toBeGreaterThan(0));
  });

  it('labels each trick card with its player visually and accessibly', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: SjavsPhase.PLAY,
        trick: [
          { playerIdx: 1, card: card('SPADE', 7) },
          { playerIdx: 2, card: card('HEART', 9) },
        ],
      }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByText('CPU 1')).toBeInTheDocument();
    expect(screen.getByText('CPU 2')).toBeInTheDocument();
    expect(screen.getByAltText('CPU 1: ♠ 7')).toBeInTheDocument();
    expect(screen.getByAltText('CPU 2: ♥ 9')).toBeInTheDocument();
  });

  it('shows no player labels when the trick is empty', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.PLAY, trick: [] }));
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByText('CPU 1')).not.toBeInTheDocument();
  });

  it('offers only the bid lengths the rules allow', async () => {
    // 5 枚未満は申告できず、自分の最長を超える申告もできない。
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: '5枚を申告' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '6枚を申告' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '4枚を申告' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '7枚を申告' })).not.toBeInTheDocument();
  });

  it('sends a pass as a bid of zero', async () => {
    // 省略にすると必須項目エラーになる。0 は値として送らなければならない。
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 0));
  });

  it('sends the chosen bid length', async () => {
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '6枚を申告' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 6));
  });

  it('only plays the hand cards the server marked valid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.PLAY, trumpSuit: 2, trumpCount: 13, validIndices: [2] }));
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    mockExec.mockClear();

    fireEvent.click(handButtons[0]);
    // Without the flush this cannot fail: nothing has had a chance to dispatch.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons[2]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 2));
  });

  it('cannot play during the bidding phase', async () => {
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    mockExec.mockClear();
    fireEvent.click(handButtons[0]);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('reports a 60-60 hand as scoring nothing', async () => {
    // 何も出ないと、入力を取りこぼしたように見える。
    mockExec.mockResolvedValue(
      makeState({
        phase: SjavsPhase.HAND_END,
        handResult: {
          declarerTeam: 0,
          declarerPoints: 60,
          scoringTeam: -1,
          amount: 0,
          vol: false,
          trumpWasClubs: false,
        },
      }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(screen.getByTestId('sjavs-hand-result')).toHaveTextContent(/60-60/));
    expect(
      screen.getAllByRole('status').some((status) => status.textContent?.includes('ラウンド終了。チーム0: +0')),
    ).toBe(true);
    expect(screen.getByRole('button', { name: '次のハンドへ' })).toBeInTheDocument();
  });

  it('moves to the next hand on request', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: SjavsPhase.HAND_END,
        handResult: {
          declarerTeam: 0,
          declarerPoints: 95,
          scoringTeam: 0,
          amount: 4,
          vol: false,
          trumpWasClubs: false,
        },
      }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(screen.getByTestId('sjavs-hand-result')).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のハンドへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports each rubber outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'sjavs.win', 'ラバーを取りました'],
      [1, 'sjavs.lose', 'ラバーを取られました'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: SjavsPhase.GAME_END, gameEndFlag: true, winnerTeam: winner, messageCode: code }),
      );
      renderWithProviders(<SjavsPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  it('shows the double victory badge for a double victory', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: SjavsPhase.GAME_END, gameEndFlag: true, winnerTeam: 0, doubleVictory: true }),
    );
    renderWithProviders(<SjavsPage />);
    const badge = await screen.findByTestId('sjavs-double-victory');
    expect(badge).toHaveTextContent('ダブル勝利');
  });

  it('hides the double victory badge for a normal victory', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: SjavsPhase.GAME_END, gameEndFlag: true, winnerTeam: 0, doubleVictory: false }),
    );
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('sjavs-double-victory')).not.toBeInTheDocument();
  });

  // **CUI は sjavs.hintBid で推奨ビッド長を明示している。**Web はビッドボタンを
  // 素で並べていて、シャウス最大の判断点に手掛かりが無かった (#4883)。
  describe('bid hint', () => {
    const armed = (bidLength: number) => makeState({ hint: { bidLength, reason: 'x' } });

    it('rings the recommended bid length', async () => {
      mockExec.mockResolvedValue(armed(6));
      renderWithProviders(<SjavsPage />);
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);

      await waitFor(() => expect(document.querySelectorAll('[data-hint-bid="true"]')).toHaveLength(1));
      expect(screen.getByRole('button', { name: '6枚を申告' })).toHaveAttribute('data-hint-bid', 'true');
    });

    it('rings nothing when the recommended length is not among the buttons', async () => {
      // minBid 5 / myLongest 6 なので 8 のボタンは存在しない。
      mockExec.mockResolvedValue(armed(8));
      renderWithProviders(<SjavsPage />);
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);

      await waitFor(() => expect(screen.getByRole('button', { name: '5枚を申告' })).toBeInTheDocument());
      expect(document.querySelectorAll('[data-hint-bid="true"]')).toHaveLength(0);
    });

    it('rings the pass button when the hint recommends passing', async () => {
      mockExec.mockResolvedValue(armed(0));
      renderWithProviders(<SjavsPage />);
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);

      await waitFor(() => expect(document.querySelectorAll('[data-hint-bid="true"]')).toHaveLength(1));
      expect(screen.getByRole('button', { name: 'パス' })).toHaveAttribute('data-hint-bid', 'true');
    });

    it('rings nothing while hints are off', async () => {
      mockExec.mockResolvedValue(armed(6));
      renderWithProviders(<SjavsPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '6枚を申告' })).toBeInTheDocument());
      expect(document.querySelectorAll('[data-hint-bid="true"]')).toHaveLength(0);
    });
  });

  // #5575: 常時切札の 6 枚 (♣Q ♠Q ♣J ♠J ♥J ♦J) はスートを見ても分からないのに、
  // 手札のどれがそれかを示すものが無かった。
  describe('trump markers', () => {
    it('marks the indices the server sends', async () => {
      mockExec.mockResolvedValue(
        makeState({ phase: SjavsPhase.PLAY, trumpSuit: 2, trumpCount: 13, trumpIndices: [0, 2] }),
      );
      renderWithProviders(<SjavsPage />);
      await waitFor(() => expect(screen.getByTestId('sjavs-trump-0')).toBeInTheDocument());
      expect(screen.getByTestId('sjavs-trump-2')).toBeInTheDocument();
      // **送られていない札には付けない。**全部に付ける実装でも上だけなら通る。
      expect(screen.queryByTestId('sjavs-trump-1')).not.toBeInTheDocument();
    });

    // 切札未確定 (ビッド前) は出ない。
    it('marks nothing before a trump is named', async () => {
      mockExec.mockResolvedValue(makeState({ phase: SjavsPhase.BID, trumpSuit: -1, trumpIndices: [] }));
      renderWithProviders(<SjavsPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(screen.queryByTestId('sjavs-trump-0')).not.toBeInTheDocument();
    });
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<SjavsPage />);
    expect(await screen.findByText('ビッド', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('bid', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('SjavsPage opponent card backs by viewport', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders a fan with each opponent hand count on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<SjavsPage />);
    const fans = await screen.findAllByTestId('card-back-fan');
    expect(fans).toHaveLength(3);
    for (const fan of fans) expect(fan.querySelectorAll('img')).toHaveLength(8);
  });

  it('keeps the full-size individual backs on mobile', async () => {
    renderWithProviders(<SjavsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('card-back-fan')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('カード裏面')).toHaveLength(24);
  });
});

describe('SjavsPage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }));
    renderWithProviders(<SjavsPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }), winnerTeam: 1 });
    renderWithProviders(<SjavsPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }), winnerTeam: -1 });
    renderWithProviders(<SjavsPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

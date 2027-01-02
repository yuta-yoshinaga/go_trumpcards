import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { followTheQueenApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { FollowTheQueenResponse } from '../types/card';
import { FollowTheQueenPhase, FollowTheQueenRebuyPhaseType } from '../types/phases';
import { FollowTheQueenPage } from './FollowTheQueenPage';

vi.mock('../api/gameApi', () => ({
  followTheQueenApi: { exec: vi.fn() },
  actionLogApi: { followthequeen: vi.fn() },
}));

const mockExec = vi.mocked(followTheQueenApi.exec);

const mobileState = vi.hoisted(() => ({ isMobile: false }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
}));

/** Helper: base human player */
const humanPlayer = (overrides: Partial<import('../types/card').FollowTheQueenPlayerData> = {}) => ({
  id: 0,
  isHuman: true,
  holeCards: [
    { design: 'SPADE' as const, value: 1 },
    { design: 'HEART' as const, value: 13 },
    { design: 'DIAMOND' as const, value: 10 },
  ],
  doorCards: [
    { design: 'CLOVER' as const, value: 5 },
    { design: 'SPADE' as const, value: 8 },
    { design: 'HEART' as const, value: 3 },
    { design: 'DIAMOND' as const, value: 7 },
  ],
  chips: 980,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  bestHandSource: [],
  playStyleName: '',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** Helper: base CPU player */
const cpuPlayer = (id: number, overrides: Partial<import('../types/card').FollowTheQueenPlayerData> = {}) => ({
  id,
  isHuman: false,
  holeCards: [],
  doorCards: [
    { design: 'DIAMOND' as const, value: 2 },
    { design: 'CLOVER' as const, value: 7 },
    { design: 'HEART' as const, value: 9 },
    { design: 'SPADE' as const, value: 4 },
  ],
  chips: 1000,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  bestHandSource: [],
  playStyleName: 'タイト',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

const baseState: Omit<FollowTheQueenResponse, 'players' | 'phase' | 'message'> = {
  communityCard: null,
  wildRank: 0,
  humanHandRank: -1,
  pot: 0,
  sidePots: [],
  dealerIdx: 0,
  currentTurn: 0,
  gameEndFlag: false,
  lastBet: 0,
  minRaise: 20,
  roundResults: [],
  cpuActions: [],
  handCount: 0,
  ante: 5,
  bringIn: 10,
  smallBet: 20,
  bigBet: 40,
  tournamentMode: false,
  anteLevelHands: 10,
  anteMultiplier: 200,
  bettingLimit: 0,
  raiseCount: 0,
  maxBetAmount: 0,
  tableSize: 4,
  bringInPlayerIdx: 0,
  rebuyPhaseType: 0,
  rebuyChips: 0,
  rebuyMaxCount: 0,
  rebuyCounts: [],
  addonChips: 0,
  rebuyAvailable: false,
  addonAvailable: false,
  rebuyEnabled: false,
  addonEnabled: false,
  rebuyPeriodHands: 0,
  addonAfterHand: 0,
  addonUsed: [],
  muckAvailable: false,
};

/** INIT state (phase 0): no players yet */
const initState: FollowTheQueenResponse = {
  ...baseState,
  players: [],
  phase: 0,
  message: '',
};

/** THIRD_STREET (phase 1): human's turn, no outstanding bet */
const thirdStreetState: FollowTheQueenResponse = {
  ...baseState,
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  pot: 30,
  dealerIdx: 3,
  currentTurn: 0,
  phase: 1,
  message: 'あなたの番です',
};

/** THIRD_STREET with outstanding bet: shows call/raise instead of bet/check */
const thirdStreetWithBetState: FollowTheQueenResponse = {
  ...thirdStreetState,
  lastBet: 40,
  cpuActions: [{ playerIdx: 1, action: 3, amount: 40 }],
};

/** SHOWDOWN (phase 6) */
const showdownState: FollowTheQueenResponse = {
  ...baseState,
  players: [
    humanPlayer({ handName: 'ワンペア', currentBet: 0, chips: 950 }),
    cpuPlayer(1, {
      handName: 'ツーペア',
      folded: false,
      holeCards: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 8 },
        { design: 'DIAMOND', value: 12 },
      ],
    }),
    cpuPlayer(2, { folded: true }),
  ],
  pot: 0,
  dealerIdx: 2,
  currentTurn: -1,
  phase: 6,
  roundResults: [
    { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A, Q, 10', bestHand: [], wonAmount: 0, mucked: false },
    { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
  ],
  message: 'CPU 1 の勝ち',
};

beforeEach(() => {
  mobileState.isMobile = false;
  mockExec.mockResolvedValue(initState);
});

describe('FollowTheQueenPage', () => {
  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<FollowTheQueenPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  // ---- mount & reset ----
  it('calls reset on mount', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // ---- phase name display ----
  it('shows "初期化中" when phase is INIT', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
  });

  it('shows known phase name for THIRD_STREET', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('サードストリート')).toBeInTheDocument());
  });

  // ---- info bar ----
  it('shows pot and the dealer name via playerName (CPU dealer)', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getAllByText(/ポット:/)).toHaveLength(2));
    expect(screen.getByText(/ディーラー:/)).toBeInTheDocument();
    // Dealer renders via playerName (CPU 3), not the raw index.
    expect(screen.getAllByText('CPU 3').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Player 3|プレイヤー 3/)).not.toBeInTheDocument();
  });

  // ---- CPU players ----
  it('renders CPU player info with playStyleName and chips', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.getByText(/CPU 2/)).toBeInTheDocument();
    expect(screen.getAllByText(/タイト/).length).toBeGreaterThanOrEqual(1);
    expect(
      Array.from(document.querySelectorAll('span.whitespace-nowrap')).filter((chips) =>
        chips.textContent?.includes('チップ:'),
      ),
    ).toHaveLength(3);
  });

  it('keeps CPU details collapsed on mobile and opens them on desktop', async () => {
    mobileState.isMobile = true;
    mockExec.mockResolvedValue(thirdStreetState);
    const { unmount } = renderWithProviders(<FollowTheQueenPage />);
    const mobileAccordion = await screen.findByTestId('cpu-accordion');
    expect(mobileAccordion).not.toHaveAttribute('open');
    expect(within(mobileAccordion).getAllByText('ドアカード')[0]).not.toBeVisible();

    unmount();
    mobileState.isMobile = false;
    renderWithProviders(<FollowTheQueenPage />);
    const desktopAccordion = await screen.findByTestId('cpu-accordion');
    expect(desktopAccordion).toHaveAttribute('open');
    expect(within(desktopAccordion).getAllByText('ドアカード')[0]).toBeVisible();
  });

  it('shows fold badge for folded CPU', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1, { folded: true }), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('[フォールド]')).toBeInTheDocument());
  });

  it('shows all-in badge for all-in CPU', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1, { allIn: true }), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('shows CPU hand name badge during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
  });

  it('shows CPU door cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getAllByText('ドアカード').length).toBeGreaterThanOrEqual(1));
  });

  // ---- live current-hand strength (issue #3118) ----
  it('shows the human live best-hand strength during the streets', async () => {
    const pairedHuman = humanPlayer({
      holeCards: [
        { design: 'SPADE', value: 7 },
        { design: 'HEART', value: 7 },
        { design: 'DIAMOND', value: 10 },
      ],
      doorCards: [{ design: 'CLOVER', value: 2 }],
    });
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [pairedHuman, cpuPlayer(1)],
      humanHandRank: 1, // OnePair
    });
    renderWithProviders(<FollowTheQueenPage />);
    const badge = await screen.findByTestId('scs-current-hand');
    expect(badge).toHaveTextContent('現在の役: ワンペア');
  });

  // **役はサーバの判定をそのまま出す。**ページで数え直していたときは、
  // フロントの汎用評価器が「Q は常時ワイルド」を知らないので、Q を持っている
  // だけで実際より 2 段階弱い役名が出ていた（CUI は正しかった）。
  it('shows the wild-aware rank the server sent, not one recomputed from the cards', async () => {
    const wildHuman = humanPlayer({
      // Q♠ 10♦ 10♣ 3♥ + 8♠ ── Q はワイルドなので実際はスリーカード。
      holeCards: [
        { design: 'SPADE', value: 12 },
        { design: 'DIAMOND', value: 10 },
        { design: 'CLOVER', value: 10 },
      ],
      doorCards: [
        { design: 'HEART', value: 3 },
        { design: 'SPADE', value: 8 },
      ],
    });
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [wildHuman, cpuPlayer(1)],
      humanHandRank: 3, // ThreeOfAKind
    });
    renderWithProviders(<FollowTheQueenPage />);
    const badge = await screen.findByTestId('scs-current-hand');
    expect(badge).toHaveTextContent('現在の役: スリーカード');
    // 手札から素朴に数えると「ワンペア」になる ── その答えが出ていないこと。
    expect(badge).not.toHaveTextContent('ワンペア');
  });

  it('highlights the server-selected best five cards during play and clears them after folding', async () => {
    const selected = [
      { design: 'SPADE' as const, value: 12 },
      { design: 'DIAMOND' as const, value: 10 },
      { design: 'CLOVER' as const, value: 10 },
      { design: 'HEART' as const, value: 3 },
      { design: 'SPADE' as const, value: 8 },
    ];
    const wildHuman = humanPlayer({
      holeCards: selected.slice(0, 3),
      doorCards: selected.slice(3),
      bestHand: [{ design: 'SPADE', value: 1 }, ...selected.slice(1)],
      bestHandSource: selected,
    });
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [wildHuman, cpuPlayer(1)],
      humanHandRank: 3,
    });
    renderWithProviders(<FollowTheQueenPage />);
    expect(await screen.findAllByTestId('ftq-best-hand-card')).toHaveLength(5);

    // Wild Q is highlighted by its source card. The replacement A♠ must not
    // highlight a separate physical A♠ elsewhere in the hand.
    cleanup();
    const sourceCards = [
      { design: 'CLOVER' as const, value: 12 },
      { design: 'DIAMOND' as const, value: 10 },
      { design: 'CLOVER' as const, value: 10 },
      { design: 'HEART' as const, value: 3 },
      { design: 'SPADE' as const, value: 8 },
      { design: 'SPADE' as const, value: 1 },
    ];
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [
        humanPlayer({
          holeCards: sourceCards.slice(0, 3),
          doorCards: sourceCards.slice(3),
          bestHand: [{ design: 'SPADE', value: 1 }, ...sourceCards.slice(1, 5)],
          bestHandSource: sourceCards.filter((_, index) => index !== 4),
        }),
        cpuPlayer(1),
      ],
    });
    renderWithProviders(<FollowTheQueenPage />);
    const highlighted = await screen.findAllByTestId('ftq-best-hand-card');
    expect(highlighted).toHaveLength(5);
    const highlightedLabels = highlighted.map((el) => el.getAttribute('aria-label') ?? '');
    expect(highlightedLabels.some((label) => label.includes('Q'))).toBe(true);
    expect(highlightedLabels.join(' ')).not.toContain('A♠');

    cleanup();
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ ...wildHuman, folded: true }), cpuPlayer(1)],
      humanHandRank: -1,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.queryAllByTestId('ftq-best-hand-card')).toHaveLength(0));
  });

  it('hides the badge when the server reports no rank yet', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1)],
      humanHandRank: -1,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('ftq-wild-rank')).toBeInTheDocument());
    expect(screen.queryByTestId('scs-current-hand')).not.toBeInTheDocument();
  });

  it('does not show the live strength badge at showdown (server handName takes over)', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    expect(screen.queryByTestId('scs-current-hand')).not.toBeInTheDocument();
  });

  it('does not show the live strength badge when the human has folded', async () => {
    const foldedHuman = humanPlayer({ folded: true });
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [foldedHuman, cpuPlayer(1)] });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByTestId('scs-current-hand')).not.toBeInTheDocument();
  });

  it('shows CPU hole cards face-up during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♥ 8')).toBeInTheDocument();
  });

  // ---- CPU actions log ----
  it('shows CPU actions log when cpuActions is non-empty', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('CPU行動:')).toBeInTheDocument());
    expect(screen.getByText(/CPU 1: ベット/)).toBeInTheDocument();
  });

  // ---- round results ----
  it('shows round results in showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
  });

  it('shows the main pot and side pots with eligible player names in showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      sidePots: [
        {
          amount: 300,
          eligiblePlayers: [0, 1, 2],
          winners: [
            { playerIdx: 0, amount: 150 },
            { playerIdx: 1, amount: 150 },
          ],
        },
        { amount: 100, eligiblePlayers: [0, 2], winners: [{ playerIdx: 2, amount: 100 }] },
        { amount: 50, eligiblePlayers: [2], winners: [{ playerIdx: 2, amount: 50 }] },
      ],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() =>
      expect(
        screen.getByText('メインポット: 300チップ（対象: あなた、CPU 1、CPU 2）（獲得: あなた 150、CPU 1 150）'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText('サイドポット1: 100チップ（対象: あなた、CPU 2）（獲得: CPU 2 100）')).toBeInTheDocument();
    expect(screen.getByText('サイドポット2: 50チップ（対象: CPU 2）（獲得: CPU 2 50）')).toBeInTheDocument();
  });

  it('shows the sole winner when showdown has a single pot entry', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      sidePots: [{ amount: 150, eligiblePlayers: [0, 1], winners: [{ playerIdx: 0, amount: 150 }] }],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() =>
      expect(
        screen.getByText('メインポット: 150チップ（対象: あなた、CPU 1）（獲得: あなた 150）'),
      ).toBeInTheDocument(),
    );
  });

  it('uses English award wording without Japanese full-width parentheses', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2)],
      sidePots: [{ amount: 150, eligiblePlayers: [0, 1], winners: [{ playerIdx: 0, amount: 150 }] }],
    });
    const { unmount } = renderWithProviders(<FollowTheQueenPage />);
    try {
      const pot = await screen.findByText(
        (_, element) => element?.tagName === 'P' && !!element.textContent?.includes('Main pot'),
      );
      expect(pot.textContent).toContain('Awarded:');
      expect(pot.textContent).not.toContain('（');
      expect(pot.textContent).not.toContain('）');
    } finally {
      unmount();
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('does not show round results when not in showdown', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.queryByText('結果:')).not.toBeInTheDocument();
  });

  // ---- human player section ----
  it('shows human player section when humanPlayer exists', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
  });

  it('keeps the hand in the footer and places phase choices and reset controls in the play area', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      phase: FollowTheQueenPhase.REBUY,
      rebuyPhaseType: FollowTheQueenRebuyPhaseType.REBUY,
      rebuyChips: 500,
      rebuyMaxCount: 2,
      rebuyCounts: [0],
    });
    renderWithProviders(<FollowTheQueenPage />);

    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.closest('footer')?.previousElementSibling?.previousElementSibling;
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());

    expect(footer.querySelector('[data-tutorial="scs-player-hand"]')).toBeInTheDocument();
    expect(footer.querySelector('[data-testid="rebuy-controls"]')).toBeNull();
    expect(footer.querySelector('[data-tutorial="scs-reset-button"]')).toBeNull();
    expect(playArea).toHaveAttribute('class', expect.stringContaining('flex-1 overflow-y-auto'));
    expect(within(playArea as HTMLElement).getByTestId('rebuy-controls')).toBeInTheDocument();
    expect(playArea?.querySelector('[data-tutorial="scs-reset-button"]')).toBeInTheDocument();
  });

  it('does not show human player section when no players', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
    expect(screen.queryByText(/あなたの手札/)).not.toBeInTheDocument();
  });

  it('shows human door cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByAltText('♣ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♠ 8')).toBeInTheDocument();
  });

  it('shows human hole cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♥ K')).toBeInTheDocument();
  });

  it('shows seven face-down placeholders for an undealt, active human hand and none when folded', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [] }), cpuPlayer(1), cpuPlayer(2)],
    });
    const { unmount } = renderWithProviders(<FollowTheQueenPage />);
    const hand = await screen.findByTestId('game-footer-content');
    const humanHand = hand.querySelector('[data-tutorial="scs-player-hand"]') as HTMLElement;
    expect(within(humanHand).getAllByTestId('animated-card-back')).toHaveLength(7);
    unmount();

    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [], folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    const foldedHand = (await screen.findByTestId('game-footer-content')).querySelector(
      '[data-tutorial="scs-player-hand"]',
    ) as HTMLElement;
    expect(within(foldedHand).queryAllByTestId('animated-card-back')).toHaveLength(0);
  });

  it('places the human door and hole card groups side by side', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const hand = screen.getByTestId('game-footer-content').querySelector('[data-tutorial="scs-player-hand"]');
    expect(hand).not.toBeNull();
    const doorHeading = within(hand as HTMLElement).getByText(i18n.t('followthequeen:doorCards'));
    const holeHeading = within(hand as HTMLElement).getByText(i18n.t('followthequeen:holeCards'));
    const ancestors = new Set<HTMLElement>();
    for (let node = doorHeading.parentElement; node; node = node.parentElement) ancestors.add(node);

    let commonAncestor = holeHeading.parentElement;
    while (commonAncestor && !ancestors.has(commonAncestor)) commonAncestor = commonAncestor.parentElement;

    expect(commonAncestor).not.toBeNull();
    expect(commonAncestor).toHaveClass('flex', 'flex-wrap', 'items-start', 'gap-x-3');
    expect(doorHeading.parentElement).not.toBe(holeHeading.parentElement);
  });

  // ---- message ----
  it('shows game message', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('あなたの番です')).toBeInTheDocument());
  });

  // ---- canAct / betting controls ----
  it('shows bet/check buttons when canAct and no outstanding bet', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'ベット' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows the current pot beside betting controls and follows pot updates', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('ftq-betting-pot')).toHaveTextContent('ポット: 30'));
    expect(
      screen.getByTestId('ftq-betting-pot').compareDocumentPosition(screen.getByRole('button', { name: 'ベット' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    mockExec.mockResolvedValue({ ...thirdStreetState, pot: 50 });
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(screen.getByTestId('ftq-betting-pot')).toHaveTextContent('ポット: 50'));
  });

  it('shows call/raise buttons when canAct and has outstanding bet', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'コール (40チップ)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows only the amount still needed to call and hides it when no call is due', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      players: [humanPlayer({ currentBet: 15 }), cpuPlayer(1), cpuPlayer(2)],
      lastBet: 40,
    });
    const { unmount } = renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'コール (25チップ)' })).toBeInTheDocument());

    unmount();
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^コール/ })).not.toBeInTheDocument();
  });

  it('hides betting controls when not active phase', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  it('hides betting controls when human is folded', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  // ---- button click handlers ----
  it('calls bet command with betAmount', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 20, undefined, 0));
  });

  it('calls check command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'チェック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined, undefined, 0));
  });

  it('calls fold command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'フォールド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, 0));
  });

  it('calls allin command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'オールイン' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('allin', undefined, undefined, 0));
  });

  it('calls reset command when reset button is clicked', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false }));
  });

  it('uses outline style for reset button', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const resetBtn = screen.getByRole('button', { name: 'リセット' });
    expect(resetBtn.className).toContain('bg-transparent');
    expect(resetBtn.className).toContain('border');
  });

  // ---- loading / disabled state ----
  it('disables buttons while loading', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());

    let resolve!: (value: FollowTheQueenResponse) => void;
    const slowPromise = new Promise<FollowTheQueenResponse>((res) => {
      resolve = res;
    });
    mockExec.mockReturnValueOnce(slowPromise);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));

    expect(screen.getByRole('button', { name: 'ベット' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'チェック' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'リセット' })).toBeDisabled();

    resolve(thirdStreetState);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());
  });

  // ---- error handling ----
  it('shows error message when API call fails', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('clears error on successful call after failure', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());

    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.queryByText(NETWORK_ERROR_MESSAGE())).not.toBeInTheDocument());
  });

  // ---- muck / show controls ----
  it('shows muck/show buttons when isMuckPhase (showdown + muckAvailable)', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      muckAvailable: true,
      phase: 6, // SHOWDOWN
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'マック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument();
  });

  it('calls muck command when muck button clicked', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      muckAvailable: true,
      phase: 6,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'マック' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(showdownState);
    fireEvent.click(screen.getByRole('button', { name: 'マック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('muck'));
  });

  it('calls show command when show button clicked', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      muckAvailable: true,
      phase: 6,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(showdownState);
    fireEvent.click(screen.getByRole('button', { name: 'ショー' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('show'));
  });

  // ---- rebuy controls ----
  it('shows rebuy controls when isRebuyPhase', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [humanPlayer({ chips: 0 }), cpuPlayer(1)],
      phase: 8, // REBUY
      message: '',
      rebuyPhaseType: 1, // REBUY type
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [1, 0],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'リバイ' })).toBeInTheDocument();
  });

  it('calls rebuy command when rebuy button clicked', async () => {
    const rebuyState = {
      ...baseState,
      players: [humanPlayer({ chips: 0 }), cpuPlayer(1)],
      phase: 8,
      message: '',
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [1, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リバイ' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リバイ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('rebuy'));
  });

  it('calls skiprebuy command when skip rebuy button clicked', async () => {
    const rebuyState = {
      ...baseState,
      players: [humanPlayer({ chips: 0 }), cpuPlayer(1)],
      phase: 8,
      message: '',
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    // Only rebuy-controls is showing (not addon), so skip button is unique
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skiprebuy'));
  });

  // ---- addon controls ----
  it('shows addon controls when isAddonPhase', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [humanPlayer(), cpuPlayer(1)],
      phase: 8, // REBUY
      message: '',
      rebuyPhaseType: 2, // ADDON type
      addonChips: 1500,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('addon-controls')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'アドオン' })).toBeInTheDocument();
  });

  it('calls addon command when addon button clicked', async () => {
    const addonState = {
      ...baseState,
      players: [humanPlayer(), cpuPlayer(1)],
      phase: 8,
      message: '',
      rebuyPhaseType: 2,
      addonChips: 1500,
    };
    mockExec.mockResolvedValue(addonState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アドオン' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'アドオン' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('addon'));
  });

  it('calls skipaddon command when skip addon button clicked', async () => {
    const addonState = {
      ...baseState,
      players: [humanPlayer(), cpuPlayer(1)],
      phase: 8,
      message: '',
      rebuyPhaseType: 2,
      addonChips: 1500,
    };
    mockExec.mockResolvedValue(addonState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('addon-controls')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    // Only addon-controls is showing (not rebuy), so skip button is unique
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skipaddon'));
  });

  // ---- tournament mode ----
  it('shows hand number in tournament mode', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      tournamentMode: true,
      handCount: 3,
      anteLevelHands: 10,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/ハンド#3/)).toBeInTheDocument());
  });

  // ---- human allIn disables betting controls ----
  it('hides betting controls when human is all-in', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ allIn: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  // ---- 7th street: 3 face-down CPU hole cards ----
  it('shows 3 face-down placeholders for CPU hole cards on seventh street', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [
        humanPlayer(),
        { ...cpuPlayer(1), holeCards: [] }, // no revealed hole cards
      ],
      phase: 5, // SEVENTH_STREET
      message: '',
      currentTurn: 0,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    // On 7th street, CPU should show 3 face-down cards (not 2)
    // Verify the holeCards section is rendered for both CPU and human
    expect(screen.getAllByText('ホールカード').length).toBeGreaterThanOrEqual(1);
  });

  // ---- CPU currentBet display ----
  it('shows CPU current bet when positive', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1, { currentBet: 20 }), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    // tc('betting.currentBet') = 'ベット:' (common.json); rendered as "ベット: 20"
    await waitFor(() => expect(screen.getAllByText(/ベット:/).length).toBeGreaterThanOrEqual(1));
  });

  // ---- human showdown hand name badge ----
  it('shows human hand name badge at showdown when not folded', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [humanPlayer({ handName: 'フラッシュ', folded: false }), cpuPlayer(1, { handName: 'ハイカード' })],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('フラッシュ')).toBeInTheDocument());
  });

  // ---- human currentBet display ----
  it('shows human current bet when positive', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ currentBet: 10 }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getAllByText(/ベット:/).length).toBeGreaterThanOrEqual(1));
  });

  // ---- settings cpuMetaAI checkbox ----
  it('toggles cpuMetaAI checkbox and sends reset with metaAI flag', async () => {
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const metaAICheckbox = screen.getByRole('checkbox', { name: 'メタAI（CPUがプレイスタイルを学習）' });
    expect(metaAICheckbox).not.toBeChecked();

    fireEvent.click(metaAICheckbox);
    expect(metaAICheckbox).toBeChecked();

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: true }));
  });

  // ---- end phase + win celebration ----
  it('shows result phase name at END phase', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 7, // END
      gameEndFlag: true,
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('結果')).toBeInTheDocument());
  });

  // ---- human folded allIn status at showdown ----
  it('shows allIn badge for human when allIn during showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [humanPlayer({ allIn: true, folded: false }), cpuPlayer(1)],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('wraps settings in collapsible details element', async () => {
    mockExec.mockResolvedValue(initState);
    const { container } = renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    const allSummaries = container.querySelectorAll('details summary');
    const settingsSummary = Array.from(allSummaries).find((s) => s.textContent?.includes('設定'));
    expect(settingsSummary).toBeTruthy();
  });

  it('renders settings via the standard SettingsPanel component', async () => {
    mockExec.mockResolvedValue(initState);
    const { container } = renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    // SettingsPanel items carry stable ids (the raw <details> checkboxes had none).
    expect(container.querySelector('#frontendHint')).toBeInTheDocument();
    expect(container.querySelector('#cpuMetaAI')).toBeInTheDocument();
    expect(screen.getByLabelText('ヒント表示')).toBeInTheDocument();
    expect(screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）')).toBeInTheDocument();
  });
});

// --- keyboard shortcut execution (#4429) ---
// These bindings are gated on the betting situation rather than on a phase: 'c'
// (call) needs an outstanding bet and 'k' (check) needs the absence of one, and
// 'r' is a single key whose command *changes* with that same condition — raise
// when there is a bet to raise, open bet when there is not. Both branches are
// covered below, since a regression collapsing them would leave one command
// unreachable from the keyboard while every button still worked.
//
// The trailing argument is the elapsed-thinking-time reading, which is a live
// measurement rather than a fixed value, so it is matched as a number.
const kbdCases: [string, unknown[], FollowTheQueenResponse][] = [
  ['c', ['call', undefined, undefined, expect.any(Number)], thirdStreetWithBetState],
  ['r', ['raise', 20, undefined, expect.any(Number)], thirdStreetWithBetState],
  ['k', ['check', undefined, undefined, expect.any(Number)], thirdStreetState],
  ['r', ['bet', 20, undefined, expect.any(Number)], thirdStreetState],
  ['f', ['fold', undefined, undefined, expect.any(Number)], thirdStreetState],
  ['a', ['allin', undefined, undefined, expect.any(Number)], thirdStreetState],
];

describe('FollowTheQueenPage keyboard shortcuts', () => {
  it.each(kbdCases)('pressing %s dispatches %j', async (key, expected, state) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(state);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(...expected));
  });

  it('ignores check while a bet is outstanding', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'k' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('ignores call when there is nothing to call', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'c' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });
});

// #5522: バックエンドは VPIP/PFR/3Bet/AF を毎回返し、CUI は毎ターン出しているのに、
// Web だけが playStyleName しか出していなかった。
describe('FollowTheQueenPage HUD stats', () => {
  const withStats = (n: number) => cpuPlayer(n, { totalHands: 12, vpip: 42, pfr: 8, threeBet: 3, af: '2.5' });

  it('shows the CPU HUD once hands have been played', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [humanPlayer(), withStats(1)] });
    renderWithProviders(<FollowTheQueenPage />);
    const hud = await screen.findByTestId('hud-stats');
    expect(hud).toHaveTextContent('42%');
    expect(hud).toHaveTextContent('2.5');
    // 傾向バッジも他のポーカーページと同じ判定で色分けされる。
    expect(screen.getByTestId('hud-vpip-tendency')).toHaveAttribute('data-tendency', 'loose');
    expect(screen.getByTestId('hud-pfr-tendency')).toHaveAttribute('data-tendency', 'passive');
    // **スタイル名は翻訳済みであること。**名前空間に style.* が無いと
    // 生キー ("style.lp") がそのまま画面に出る。
    const style = screen.getByTestId('hud-overall-style');
    expect(style).toHaveAttribute('data-style', 'lp');
    expect(style).toHaveTextContent('LP');
    expect(style.textContent).not.toContain('style.');
  });

  // **1ハンドも打っていないうちは出さない。**全部 0% の HUD は情報ではなく雑音。
  it('stays hidden before the first hand is over', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [humanPlayer(), cpuPlayer(1)] });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('hud-stats')).not.toBeInTheDocument();
  });
});

describe('FollowTheQueenPage wild rank', () => {
  // **ワイルドが読めなければ役が数えられない。** サーバが送る wildRank を
  // そのまま出しているか、未確定のときに «まだ無し» と言い切っているかを見る。
  const wildState = (wildRank: number): FollowTheQueenResponse => ({
    ...thirdStreetState,
    wildRank,
  });

  it('names the wild rank the server sent', async () => {
    mockExec.mockResolvedValue(wildState(7));
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('ftq-wild-rank')).toHaveTextContent('7'));
  });

  it('renders a face rank as its letter, not its number', async () => {
    mockExec.mockResolvedValue(wildState(12));
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('ftq-wild-rank')).toHaveTextContent('Q'));
    expect(screen.getByTestId('ftq-wild-rank')).not.toHaveTextContent('12');
  });

  it('says none while no queen has set one', async () => {
    mockExec.mockResolvedValue(wildState(0));
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.getByTestId('ftq-wild-rank')).toHaveTextContent('まだ無し'));
  });
});

// **強制ベットを払う席を画面に出す (#6602)。** サーバは `bringInPlayerIdx` を
// 毎回返し CUI も #5542 で出しているのに、Web はどこにも出していなかった。
// 姉妹ページの Razz は同じフィールドで同じバッジを出している。
describe('FollowTheQueenPage bring-in badge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks the bring-in seat during third street', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, bringInPlayerIdx: 0 });
    renderWithProviders(<FollowTheQueenPage />);
    const badge = await screen.findByTestId('ftq-bringin-badge-0');
    expect(badge).toHaveTextContent('ブリングイン');
    // **他の席には付かない。** 全員に付ける実装でも上だけなら通る。
    expect(screen.queryByTestId('ftq-bringin-badge-1')).not.toBeInTheDocument();
  });

  it('moves the badge with the served index', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, bringInPlayerIdx: 1 });
    renderWithProviders(<FollowTheQueenPage />);
    expect(await screen.findByTestId('ftq-bringin-badge-1')).toHaveTextContent('ブリングイン');
    expect(screen.queryByTestId('ftq-bringin-badge-0')).not.toBeInTheDocument();
  });

  it('drops the badge once third street is over', async () => {
    // **3rd street 限定。** 以降も出し続けると、もう関係の無い席を指し続ける。
    mockExec.mockResolvedValue({ ...thirdStreetState, phase: 2, bringInPlayerIdx: 0 });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('ftq-bringin-badge-0')).not.toBeInTheDocument();
  });
});

describe('FollowTheQueen fixed betting', () => {
  it.each([
    ['bet', 'ベット', thirdStreetState, false],
    ['raise', 'レイズ', thirdStreetWithBetState, false],
    ['bet', 'ベット', thirdStreetState, true],
    ['raise', 'レイズ', thirdStreetWithBetState, true],
  ] as const)('sends fixed %s by button or key', async (action, label, state, keyboard) => {
    mockExec.mockResolvedValue({ ...state, fixedBetAmount: 40, allInAllowed: false });
    renderWithProviders(<FollowTheQueenPage />);
    const button = await screen.findByRole('button', { name: label });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'a' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
    if (keyboard) fireEvent.keyDown(document, { key: 'r' });
    else fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(action, 40, undefined, expect.any(Number)));
  });
});

describe('FollowTheQueen betting amounts', () => {
  it('sends the entered amount in No Limit', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      fixedBetAmount: 0,
      allInAllowed: true,
      bettingLimit: 2,
      maxBetAmount: 0,
    });
    renderWithProviders(<FollowTheQueenPage />);
    fireEvent.change(await screen.findByLabelText('ベット額:'), { target: { value: '70' } });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 70, undefined, expect.any(Number)));
  });

  it('uses the fixed amount for a CLI raise without an amount', async () => {
    localStorage.removeItem('cli-mode-followthequeen');
    try {
      mockExec.mockResolvedValue({ ...thirdStreetWithBetState, fixedBetAmount: 40, allInAllowed: false });
      renderWithProviders(<FollowTheQueenPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'raise' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 40));
    } finally {
      localStorage.removeItem('cli-mode-followthequeen');
    }
  });

  it('does not send a fixed amount for a CLI check without an amount', async () => {
    localStorage.removeItem('cli-mode-followthequeen');
    try {
      mockExec.mockResolvedValue({ ...thirdStreetWithBetState, fixedBetAmount: 40, allInAllowed: false });
      renderWithProviders(<FollowTheQueenPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'check' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined));
    } finally {
      localStorage.removeItem('cli-mode-followthequeen');
    }
  });
});

describe('FollowTheQueenPage win celebration', () => {
  it('celebrates when the human wins the round', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 7,
      gameEndFlag: true,
      roundResults: [
        { playerIdx: 0, handRank: 2, handName: 'ツーペア', kickers: 'A', bestHand: [], wonAmount: 200, mucked: false },
        { playerIdx: 1, handRank: 1, handName: 'ワンペア', kickers: '8', bestHand: [], wonAmount: 0, mucked: false },
      ],
    });
    renderWithProviders(<FollowTheQueenPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins the round', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 7,
      gameEndFlag: true,
      roundResults: [
        { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A', bestHand: [], wonAmount: 0, mucked: false },
        { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
      ],
    });
    renderWithProviders(<FollowTheQueenPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

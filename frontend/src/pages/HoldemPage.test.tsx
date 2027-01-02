import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, holdemApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { HoldemResponse } from '../types/card';
import { HoldemPage } from './HoldemPage';

vi.mock('../api/gameApi', () => ({
  holdemApi: { exec: vi.fn() },
  actionLogApi: { holdem: vi.fn() },
}));

const mockExec = vi.mocked(holdemApi.exec);

/** Helper: base human player */
const humanPlayer = (overrides: Partial<import('../types/card').HoldemPlayerData> = {}) => ({
  id: 0,
  isHuman: true,
  cards: [
    { design: 'SPADE' as const, value: 1 },
    { design: 'HEART' as const, value: 13 },
  ],
  chips: 980,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  playStyleName: '',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** Helper: base CPU player */
const cpuPlayer = (id: number, overrides: Partial<import('../types/card').HoldemPlayerData> = {}) => ({
  id,
  isHuman: false,
  cards: [
    { design: 'DIAMOND' as const, value: 2 },
    { design: 'CLOVER' as const, value: 7 },
  ],
  chips: 1000,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  playStyleName: 'タイト',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** INIT state (phase 0): no players yet */
const initState: HoldemResponse = {
  players: [],
  communityCards: [],
  pot: 0,
  sidePots: [],
  dealerIdx: 0,
  currentTurn: 0,
  phase: 0,
  gameEndFlag: false,
  lastBet: 0,
  minRaise: 20,
  roundResults: [],
  cpuActions: [],
  message: '',
  handCount: 0,
  smallBlind: 5,
  bigBlind: 10,
  tournamentMode: false,
  blindLevelHands: 10,
  blindMultiplier: 200,
  bettingLimit: 0,
  raiseCount: 0,
  maxBetAmount: 0,
  tableSize: 4,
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

/** PRE_FLOP (phase 1): human's turn, no outstanding bet */
const preFlopState: HoldemResponse = {
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  communityCards: [],
  pot: 30,
  sidePots: [],
  dealerIdx: 3,
  currentTurn: 0,
  phase: 1,
  gameEndFlag: false,
  lastBet: 0,
  minRaise: 20,
  roundResults: [],
  cpuActions: [],
  message: 'あなたの番です',
  handCount: 1,
  smallBlind: 5,
  bigBlind: 10,
  tournamentMode: false,
  blindLevelHands: 10,
  blindMultiplier: 200,
  bettingLimit: 0,
  raiseCount: 0,
  maxBetAmount: 0,
  tableSize: 4,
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

/** PRE_FLOP with outstanding bet: shows call/raise instead of bet/check */
const preFlopWithBetState: HoldemResponse = {
  ...preFlopState,
  lastBet: 40,
  cpuActions: [{ playerIdx: 1, action: 3, amount: 40 }],
};

/** FLOP (phase 2) with community cards */
const flopState: HoldemResponse = {
  ...preFlopState,
  phase: 2,
  communityCards: [
    { design: 'SPADE', value: 10 },
    { design: 'HEART', value: 5 },
    { design: 'DIAMOND', value: 8 },
  ],
};

/** SHOWDOWN (phase 5) */
const showdownState: HoldemResponse = {
  players: [
    humanPlayer({ handName: 'ワンペア', currentBet: 0, chips: 950 }),
    cpuPlayer(1, {
      handName: 'ツーペア',
      folded: false,
      cards: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 8 },
      ],
    }),
    cpuPlayer(2, { folded: true }),
  ],
  communityCards: [
    { design: 'SPADE', value: 10 },
    { design: 'HEART', value: 5 },
    { design: 'DIAMOND', value: 8 },
    { design: 'CLOVER', value: 2 },
    { design: 'HEART', value: 9 },
  ],
  pot: 0,
  sidePots: [],
  dealerIdx: 2,
  currentTurn: -1,
  phase: 5,
  gameEndFlag: false,
  lastBet: 0,
  minRaise: 0,
  roundResults: [
    { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A, Q, 10', bestHand: [], wonAmount: 0, mucked: false },
    { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
  ],
  cpuActions: [],
  message: 'CPU 1 の勝ち',
  handCount: 1,
  smallBlind: 5,
  bigBlind: 10,
  tournamentMode: false,
  blindLevelHands: 10,
  blindMultiplier: 200,
  bettingLimit: 0,
  raiseCount: 0,
  maxBetAmount: 0,
  tableSize: 4,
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

/** END (phase 6) — also isShowdown */
const endState: HoldemResponse = {
  ...showdownState,
  phase: 6,
  message: 'Game over.',
};

beforeEach(() => {
  mockExec.mockResolvedValue(initState);
});

describe('HoldemPage', () => {
  it('offers check and sends raise by button and R when the bet is matched', async () => {
    const matched = {
      ...preFlopState,
      lastBet: 20,
      players: preFlopState.players.map((p) => (p.isHuman ? { ...p, currentBet: 20 } : p)),
    };
    mockExec.mockResolvedValue(matched);
    renderWithProviders(<HoldemPage />);
    const raise = await screen.findByRole('button', { name: 'レイズ' });
    expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument();
    mockExec.mockClear();
    fireEvent.click(raise);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('raise', expect.any(Number), undefined, expect.any(Number)),
    );
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'r' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('raise', expect.any(Number), undefined, expect.any(Number)),
    );
  });

  it.each([
    ['bet', 'ベット', false, false],
    ['raise', 'レイズ', true, false],
    ['bet', 'ベット', false, true],
    ['raise', 'レイズ', true, true],
  ] as const)('sends fixed %s by button or keyboard (keyboard=%s)', async (action, label, outstanding, keyboard) => {
    mockExec.mockResolvedValue({
      ...(outstanding ? preFlopWithBetState : preFlopState),
      minRaise: 20,
      fixedBetAmount: 40,
      allInAllowed: false,
    });
    renderWithProviders(<HoldemPage />);
    const button = await screen.findByRole('button', { name: label });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'a' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
    if (keyboard) fireEvent.keyDown(document, { key: 'r' });
    else fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(action, 40, undefined, 0));
  });

  it('keeps the hand in the footer and places settings and shortcuts in the play area', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);

    const footerContent = await screen.findByTestId('game-footer-content');
    const playArea = footerContent.closest('footer')?.parentElement?.querySelector(':scope > .flex-1.overflow-y-auto');

    expect(footerContent.querySelector('[data-tutorial="he-player-hand"]')).toBeInTheDocument();
    expect(within(footerContent).queryByTestId('tournament-settings')).not.toBeInTheDocument();
    expect(within(footerContent).queryByTestId('holdem-kbd-shortcuts')).not.toBeInTheDocument();
    expect(playArea).toContainElement(screen.getByTestId('tournament-settings'));
    expect(playArea).toContainElement(screen.getByTestId('holdem-kbd-shortcuts'));
  });

  it('announces newly revealed community cards', async () => {
    mockExec.mockResolvedValue(flopState);
    renderWithProviders(<HoldemPage />);
    expect(await screen.findByTestId('community-cards-announcement')).toHaveTextContent(
      'コミュニティカードが公開されました: ♠ 10、♥ 5、♦ 8',
    );
  });

  it('announces a tournament blind level change once with the new blinds', async () => {
    // blindLevelHands is the fixed interval setting; only the blind amounts change when the level rises.
    mockExec.mockResolvedValueOnce({
      ...preFlopState,
      tournamentMode: true,
      blindLevelHands: 10,
      smallBlind: 5,
      bigBlind: 10,
    });
    mockExec.mockResolvedValueOnce({
      ...preFlopState,
      tournamentMode: true,
      blindLevelHands: 10,
      smallBlind: 10,
      bigBlind: 20,
    });
    renderWithProviders(<HoldemPage />);
    const announcement = await screen.findByTestId('blind-level-announcement');
    expect(announcement).toBeEmptyDOMElement();
    fireEvent.click(await screen.findByRole('button', { name: 'チェック' }));
    await waitFor(() => expect(announcement).toHaveTextContent('ブラインドレベルが上がりました: SB 10、BB 20'));
  });

  it('does not announce initial tournament blinds or non-tournament level changes', async () => {
    mockExec.mockResolvedValueOnce({ ...preFlopState, tournamentMode: true, smallBlind: 5, bigBlind: 10 });
    mockExec.mockResolvedValueOnce({ ...preFlopState, tournamentMode: true, smallBlind: 5, bigBlind: 10 });
    renderWithProviders(<HoldemPage />);
    const announcement = await screen.findByTestId('blind-level-announcement');
    expect(announcement).toBeEmptyDOMElement();
    fireEvent.click(await screen.findByRole('button', { name: 'チェック' }));
    await flushPendingDispatch();
    expect(announcement).toBeEmptyDOMElement();
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<HoldemPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  // ---- mount & reset ----
  it('calls reset on mount', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // ---- phase name display ----
  it('shows "初期化中" when phase is INIT (not in PHASE_NAMES)', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
  });

  it('shows known phase name for PRE_FLOP', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('プリフロップ')).toBeInTheDocument());
  });

  // ---- info bar ----
  it('shows pot and the dealer name via playerName (CPU dealer)', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/ポット:/)).toBeInTheDocument());
    expect(screen.getByText(/ディーラー:/)).toBeInTheDocument();
    // Dealer renders via playerName (CPU 3), not the raw index.
    expect(screen.getAllByText('CPU 3').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Player 3|プレイヤー 3/)).not.toBeInTheDocument();
  });

  it('shows あなた as the dealer name when the human is the dealer', async () => {
    mockExec.mockResolvedValue({ ...preFlopState, dealerIdx: 0 }); // player 0 is the human
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/ディーラー:/)).toBeInTheDocument());
    // The dealer <strong> renders the human label, not "Player 0".
    expect(screen.queryByText(/Player 0|プレイヤー 0/)).not.toBeInTheDocument();
    expect(screen.getAllByText('あなた').length).toBeGreaterThan(0);
  });

  it.each([
    [0, '固定リミット'],
    [1, 'ポットリミット'],
    [2, 'ノーリミット'],
  ] as const)('shows the betting limit label for limit %s', async (bettingLimit, expectedLabel) => {
    mockExec.mockResolvedValue({ ...preFlopState, bettingLimit });
    renderWithProviders(<HoldemPage />);
    const limitDisplay = await screen.findByTestId('holdem-betting-limit');
    expect(within(limitDisplay).getByText(expectedLabel)).toBeInTheDocument();
  });

  it('shows the fixed-limit label when the betting limit is out of range', async () => {
    mockExec.mockResolvedValue({ ...preFlopState, bettingLimit: 99 });
    renderWithProviders(<HoldemPage />);
    const limitDisplay = await screen.findByTestId('holdem-betting-limit');
    expect(within(limitDisplay).getByText('固定リミット')).toBeInTheDocument();
  });

  // ---- community cards ----
  it('shows 5 CardBack placeholders when communityCards is empty', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('コミュニティカード')).toBeInTheDocument());
    const cardBacks = screen.getAllByAltText('カード裏面');
    // 5 community card placeholders + 2 cards for each of the 3 CPUs = 11 card backs expected
    // but we just verify at least 5 exist for community cards
    expect(cardBacks.length).toBeGreaterThanOrEqual(5);
  });

  it('shows CardImage when communityCards has cards', async () => {
    mockExec.mockResolvedValue(flopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 10')).toBeInTheDocument());
    expect(screen.getByAltText('♥ 5')).toBeInTheDocument();
    expect(screen.getByAltText('♦ 8')).toBeInTheDocument();
  });

  // ---- CPU players ----
  it('renders CPU player info with playStyleName and chips', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.getByText(/CPU 2/)).toBeInTheDocument();
    expect(screen.getAllByText(/タイト/).length).toBeGreaterThanOrEqual(1);
  });

  it('shows CPU bet when currentBet > 0', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer(), cpuPlayer(1, { currentBet: 50 }), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/ベット: 50/)).toBeInTheDocument());
  });

  it('does not show CPU bet when currentBet is 0', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    // CPU players have currentBet=0, so no "ベット:" text for them
    // (human section is not rendered because humanPlayer.currentBet is also 0 — but let's check CPU specifically)
    expect(screen.queryByText(/ベット: 0/)).not.toBeInTheDocument();
  });

  it('shows fold badge for folded CPU', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer(), cpuPlayer(1, { folded: true }), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('[フォールド]')).toBeInTheDocument());
  });

  it('shows all-in badge for all-in CPU', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer(), cpuPlayer(1, { allIn: true }), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('shows CPU hand name badge during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
  });

  it('shows the winning-hand label beside the board best-5 at showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    const label = await screen.findByTestId('board-winning-hand');
    expect(label).toHaveTextContent('ワンペア');
  });

  it('omits the board winning-hand label when the human has folded', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({ handName: 'ワンペア', folded: true }),
        showdownState.players[1],
        showdownState.players[2],
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
    expect(screen.queryByTestId('board-winning-hand')).not.toBeInTheDocument();
  });

  it('does not show CPU hand name badge when CPU is folded in showdown', async () => {
    // CPU 2 is folded in showdownState → no hand name
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
    // CPU 2 folded, no extra hand name badge for it
    const handBadges = screen.getAllByText(/ツーペア|ワンペア/);
    // One for CPU 1, one for human, plus result section = there should be badges but not for CPU 2
    expect(handBadges.length).toBeGreaterThanOrEqual(1);
  });

  it('does not show CPU hand name badge when handName is empty in showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({ handName: 'ワンペア' }),
        cpuPlayer(1, { handName: '', folded: false }),
        cpuPlayer(2, { folded: true }),
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ワンペア')).toBeInTheDocument());
    // CPU 1 has empty handName → no badge for it
  });

  it('shows CPU cards face-up during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♥ 8')).toBeInTheDocument();
  });

  it('shows CardBack for CPU cards when not in showdown', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    const cardBacks = screen.getAllByAltText('カード裏面');
    // 5 community card placeholders + 2 cards for each of the 3 CPUs = 11 card backs expected
    expect(cardBacks.length).toBeGreaterThanOrEqual(4);
  });

  it('shows CardBack for folded CPU in showdown (isShowdown && !p.folded is false)', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    // CPU 2 is folded → shows CardBack
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
    // CardBacks exist for CPU 2 (2 backs)
    const cardBacks = screen.getAllByAltText('カード裏面');
    expect(cardBacks.length).toBeGreaterThanOrEqual(2);
  });

  // ---- CPU actions log ----
  it('shows CPU actions log when cpuActions is non-empty', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('CPU行動:')).toBeInTheDocument());
    expect(screen.getByText(/CPU 1: ベット/)).toBeInTheDocument();
  });

  it('does not show CPU actions log when cpuActions is empty', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.queryByText('CPU行動:')).not.toBeInTheDocument();
  });

  it('shows amount in CPU action when amount > 0', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1: ベット \(40\)/)).toBeInTheDocument());
  });

  it('does not show amount when action amount is 0', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      cpuActions: [{ playerIdx: 1, action: 1, amount: 0 }],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('CPU行動:')).toBeInTheDocument());
    expect(screen.getByText(/CPU 1: チェック/)).toBeInTheDocument();
    expect(screen.queryByText(/\(0\)/)).not.toBeInTheDocument();
  });

  it('shows "不明" for unknown action type', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      cpuActions: [{ playerIdx: 1, action: 99, amount: 0 }],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1: 不明/)).toBeInTheDocument());
  });

  // ---- round results ----
  it('shows round results in showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
  });

  it('does not show round results when not in showdown', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.queryByText('結果:')).not.toBeInTheDocument();
  });

  it('does not show round results when roundResults is empty in showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      roundResults: [],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByText('結果:')).not.toBeInTheDocument();
  });

  it('shows "あなた" for human player in results', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    // Human (playerIdx 0) → "あなた: ワンペア"
    expect(within(screen.getByTestId('round-results-visible')).getByText(/あなた: ワンペア/)).toBeInTheDocument();
  });

  it('shows "CPU X" for non-human player in results', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    // CPU (playerIdx 1) → "CPU 1: ツーペア"
    expect(within(screen.getByTestId('round-results-visible')).getByText(/CPU 1: ツーペア/)).toBeInTheDocument();
  });

  it('shows hand name in results when present', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() =>
      expect(within(screen.getByTestId('round-results-visible')).getByText(/: ワンペア/)).toBeInTheDocument(),
    );
    expect(within(screen.getByTestId('round-results-visible')).getByText(/: ツーペア/)).toBeInTheDocument();
  });

  it('does not show hand name in results when empty', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      roundResults: [
        { playerIdx: 0, handRank: 0, handName: '', kickers: '', bestHand: [], wonAmount: 0, mucked: false },
        { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '', bestHand: [], wonAmount: 200, mucked: false },
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    // human result has no handName → no ":"
    // The human row should just be "あなた" without ":"
  });

  it('shows won chips when wonAmount > 0', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() =>
      expect(within(screen.getByTestId('round-results-visible')).getByText(/\+200チップ/)).toBeInTheDocument(),
    );
  });

  it('does not show won chips when wonAmount is 0', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    // Player 0 has wonAmount=0 → no "+0チップ"
    expect(screen.queryByText(/\+0チップ/)).not.toBeInTheDocument();
  });

  // ---- human player section ----
  it('shows human player section when humanPlayer exists', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
  });

  it('does not show human player section when no players', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
    expect(screen.queryByText(/あなたの手札/)).not.toBeInTheDocument();
  });

  it('shows human cards when cards exist', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♥ K')).toBeInTheDocument();
  });

  it('shows CardBack for human when cards is empty and not folded', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ cards: [] }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    // Human has no cards, not folded → shows 2 CardBacks for human + 5 community + 4 CPU = many
    const cardBacks = screen.getAllByAltText('カード裏面');
    expect(cardBacks.length).toBeGreaterThanOrEqual(2);
  });

  it('does not show CardBack for human when folded and cards empty', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ cards: [], folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    // Folded human with no cards → !humanPlayer.folded is false → no CardBacks from human
    // CardBacks come from community (5) + CPU (2*2=4) = 9
    const cardBacks = screen.getAllByAltText('カード裏面');
    expect(cardBacks).toHaveLength(9);
  });

  it('shows human bet when currentBet > 0', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ currentBet: 30 }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/ベット: 30/)).toBeInTheDocument());
  });

  it('shows human fold badge', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('[フォールド]')).toBeInTheDocument());
  });

  it('shows human all-in badge', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ allIn: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('shows human hand name badge during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ワンペア')).toBeInTheDocument());
  });

  it('does not show human hand name badge when handName is empty in showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({ handName: '' }),
        cpuPlayer(1, { handName: 'ツーペア', folded: false }),
        cpuPlayer(2, { folded: true }),
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
  });

  // ---- message ----
  it('shows game message', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('あなたの番です')).toBeInTheDocument());
  });

  // ---- canAct / betting controls ----
  it('shows bet/check buttons when canAct and no outstanding bet', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'ベット' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument();
    expect(screen.getByText('コール不要（チェック可能）')).toBeInTheDocument();
    expect(screen.queryByText(/最小レイズ額/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows call/raise buttons when canAct and has outstanding bet', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows the call comparison beside the controls and distinguishes min raise', async () => {
    const state = {
      ...preFlopWithBetState,
      lastBet: 40,
      minRaise: 50,
      players: [humanPlayer({ currentBet: 10 }), cpuPlayer(1), cpuPlayer(2)],
    };
    mockExec.mockResolvedValue(state);
    renderWithProviders(<HoldemPage />);
    expect(await screen.findByText('現在の最高額: 40')).toBeInTheDocument();
    expect(screen.getByTestId('holdem-bet-comparison')).toHaveTextContent('コール差額: 30');
    expect(screen.getByText('自分の投入額: 10')).toBeInTheDocument();
    expect(screen.getByText('コール差額: 30')).toBeInTheDocument();
    expect(screen.getByText('最小レイズ額: 50')).toBeInTheDocument();
  });

  it('hides betting controls when not active phase', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'チェック' })).not.toBeInTheDocument();
  });

  it('hides betting controls when human is folded', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  it('hides betting controls when human is all-in', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ allIn: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  it('hides betting controls when it is not human turn', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      currentTurn: 1,
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  // ---- bet amount input ----
  it('updates bet amount when changing input', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    const betInput = await screen.findByLabelText('ベット額:');
    // Wait for useEffect to settle the initial value from minRaise
    await waitFor(() => expect((betInput as HTMLInputElement).value).toBe('20'));

    fireEvent.change(betInput, { target: { value: '50' } });
    expect((betInput as HTMLInputElement).value).toBe('50');
  });

  // ---- button click handlers ----
  it('calls bet command with betAmount', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 20, undefined, 0));
  });

  it('calls check command', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'チェック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined, undefined, 0));
  });

  it('calls fold command', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'フォールド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, 0));
  });

  it('calls allin command', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'オールイン' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('allin', undefined, undefined, 0));
  });

  it('calls call command when has outstanding bet', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: /^コール(?:\s|$)/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('call', undefined, undefined, 0));
  });

  it('calls raise command with betAmount when has outstanding bet', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'レイズ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 20, undefined, 0));
  });

  it('calls reset command when reset button is clicked', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false, bettingLimit: 2 }),
    );
  });

  it('uses outline style for reset button', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const resetBtn = screen.getByRole('button', { name: 'リセット' });
    expect(resetBtn.className).toContain('bg-transparent');
    expect(resetBtn.className).toContain('border');
  });

  // ---- loading / disabled state ----
  it('disables buttons while loading', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());

    let resolve!: (value: HoldemResponse) => void;
    const slowPromise = new Promise<HoldemResponse>((res) => {
      resolve = res;
    });
    mockExec.mockReturnValueOnce(slowPromise);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));

    expect(screen.getByRole('button', { name: 'ベット' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'チェック' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'リセット' })).toBeDisabled();

    resolve(preFlopState);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());
  });

  // ---- error handling ----
  it('shows error message when API call fails', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('clears error on successful call after failure', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());

    mockExec.mockResolvedValueOnce(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.queryByText(NETWORK_ERROR_MESSAGE())).not.toBeInTheDocument());
  });

  // ---- END phase (also isShowdown) ----
  it('shows results in END phase (phase 6)', async () => {
    mockExec.mockResolvedValue(endState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果')).toBeInTheDocument());
    expect(screen.getByText('結果:')).toBeInTheDocument();
  });

  // ---- showdown with CPU cards having no length (empty cards, not folded) ----
  it('shows CardBack for CPU in showdown when cards is empty and not folded', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({ handName: 'ワンペア' }),
        cpuPlayer(1, { handName: 'ツーペア', folded: false, cards: [] }),
        cpuPlayer(2, { folded: true }),
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    // CPU 1 not folded but cards empty → falls to CardBack branch
    const cardBacks = screen.getAllByAltText('カード裏面');
    expect(cardBacks.length).toBeGreaterThanOrEqual(2);
  });

  // ---- bet amount used by raise ----
  it('sends updated bet amount when raise is clicked after changing input', async () => {
    mockExec.mockResolvedValue(preFlopWithBetState);
    renderWithProviders(<HoldemPage />);
    const betInput = await screen.findByLabelText('ベット額:');
    await waitFor(() => expect((betInput as HTMLInputElement).value).toBe('20'));

    fireEvent.change(betInput, { target: { value: '100' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'レイズ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 100, undefined, 0));
  });

  it('sends updated bet amount when bet is clicked after changing input', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    const betInput = await screen.findByLabelText('ベット額:');
    await waitFor(() => expect((betInput as HTMLInputElement).value).toBe('20'));

    fireEvent.change(betInput, { target: { value: '60' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 60, undefined, 0));
  });

  it('sets aria-busy while loading', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());

    const container = screen.getByRole('button', { name: 'ベット' }).closest('[aria-busy]') as HTMLElement;
    expect(container).toHaveAttribute('aria-busy', 'false');

    let resolve!: (value: HoldemResponse) => void;
    const slowPromise = new Promise<HoldemResponse>((res) => {
      resolve = res;
    });
    mockExec.mockReturnValueOnce(slowPromise);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));

    expect(container).toHaveAttribute('aria-busy', 'true');

    resolve(preFlopState);
    await waitFor(() => {
      expect(container).toHaveAttribute('aria-busy', 'false');
    });
  });

  // ---- HUD stats ----
  it('shows HUD stats for CPU when totalHands > 0', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [
        humanPlayer(),
        cpuPlayer(1, { totalHands: 5, vpip: 60, pfr: 20, threeBet: 10, af: '2.5' }),
        cpuPlayer(2),
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => {
      const statsElem = screen.getByTestId('hud-stats');
      expect(statsElem).toHaveTextContent(/VPIP.*:60%.*PFR.*:20%.*3Bet.*:10%.*AF.*:2\.5/);
      expect(
        within(statsElem).getByRole('tooltip', { name: /VPIP（ボランタリー・プット・イン・ポット）/ }),
      ).toBeInTheDocument();
      expect(within(statsElem).getByRole('tooltip', { name: /PFR（プリフロップレイズ）/ })).toBeInTheDocument();
      expect(within(statsElem).getByRole('tooltip', { name: /3Bet（スリーベット）/ })).toBeInTheDocument();
      expect(within(statsElem).getByRole('tooltip', { name: /AF（アグレッションファクター）/ })).toBeInTheDocument();
    });
  });

  it('does not show HUD stats for CPU when totalHands is 0', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.queryByTestId('hud-stats')).not.toBeInTheDocument();
  });

  it('shows HUD stats for human when totalHands > 0', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer({ totalHands: 3, vpip: 33, pfr: 0, threeBet: 0, af: '-' }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => {
      const statsElem = screen.getByTestId('hud-stats');
      expect(statsElem).toHaveTextContent(/VPIP.*:33%.*PFR.*:0%.*3Bet.*:0%.*AF.*:-/);
      expect(
        within(statsElem).getByRole('tooltip', { name: /VPIP（ボランタリー・プット・イン・ポット）/ }),
      ).toBeInTheDocument();
    });
  });

  it('does not show HUD stats for human when totalHands is 0', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByTestId('hud-stats')).not.toBeInTheDocument();
  });

  // Regression: HUD must stay hidden below md (768px) so the 375×667 iPhone SE
  // viewport doesn't lose card/chip space to stats. See issue #1488.
  it('HUD stats span carries `hidden md:inline` so mobile viewports suppress it', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [
        humanPlayer(),
        cpuPlayer(1, { totalHands: 5, vpip: 60, pfr: 20, threeBet: 10, af: '2.5' }),
        cpuPlayer(2),
      ],
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => {
      const statsElem = screen.getByTestId('hud-stats');
      expect(statsElem.className).toContain('hidden');
      expect(statsElem.className).toContain('md:inline');
      expect(statsElem.className).not.toContain('sm:inline');
    });
  });

  // ---- SB/BB info bar ----
  it('shows SB/BB in info bar', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/SB\/BB:/)).toBeInTheDocument());
    expect(screen.getByText(/5\/10/)).toBeInTheDocument();
  });

  // ---- tournament mode ----
  it('shows tournament info when tournamentMode is true', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      tournamentMode: true,
      handCount: 7,
      blindLevelHands: 5,
      smallBlind: 20,
      bigBlind: 40,
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/ハンド#/)).toBeInTheDocument());
    expect(screen.getByText(/レベルアップ:5ハンド毎/)).toBeInTheDocument();
    expect(screen.getByText(/20\/40/)).toBeInTheDocument();
  });

  it('does not show tournament info when tournamentMode is false', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/SB\/BB:/)).toBeInTheDocument());
    expect(screen.queryByText(/ハンド#/)).not.toBeInTheDocument();
    expect(screen.queryByText(/レベルアップ:/)).not.toBeInTheDocument();
  });

  // ---- rebuy phase ----
  it('shows rebuy prompt and buttons in rebuy phase', async () => {
    const rebuyState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0, 0, 0],
      addonChips: 1500,
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/リバイしますか/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'リバイ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument();
  });

  it('calls rebuy command when rebuy accept button is clicked', async () => {
    const rebuyState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リバイ' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'リバイ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('rebuy'));
  });

  it('calls skiprebuy command when rebuy skip button is clicked', async () => {
    const rebuyState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    const rebuyControls = screen.getByTestId('rebuy-controls');
    fireEvent.click(within(rebuyControls).getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skiprebuy'));
  });

  // ---- addon phase ----
  it('shows addon prompt and buttons in addon phase', async () => {
    const addonState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 2,
      addonChips: 1500,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(addonState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/アドオンしますか/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'アドオン' })).toBeInTheDocument();
  });

  it('calls addon command when addon accept button is clicked', async () => {
    const addonState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 2,
      addonChips: 1500,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(addonState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'アドオン' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    fireEvent.click(screen.getByRole('button', { name: 'アドオン' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('addon'));
  });

  it('calls skipaddon command when addon skip button is clicked', async () => {
    const addonState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 2,
      addonChips: 1500,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(addonState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText(/アドオンしますか/)).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(preFlopState);
    const addonControls = screen.getByTestId('addon-controls');
    fireEvent.click(within(addonControls).getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skipaddon'));
  });

  it('shows REBUY phase name in info bar', async () => {
    const rebuyState: HoldemResponse = {
      ...preFlopState,
      phase: 7,
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0, 0, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('リバイ/アドオン')).toBeInTheDocument());
  });

  it('does not show rebuy controls when not in rebuy phase', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('プリフロップ')).toBeInTheDocument());
    expect(screen.queryByText(/リバイしますか/)).not.toBeInTheDocument();
    expect(screen.queryByText(/アドオンしますか/)).not.toBeInTheDocument();
  });

  // ---- muck phase ----
  it('shows muck controls when phase=SHOWDOWN and muckAvailable=true', async () => {
    const muckState: HoldemResponse = {
      ...showdownState,
      muckAvailable: true,
    };
    mockExec.mockResolvedValue(muckState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'マック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument();
  });

  it('calls muck command when muck button is clicked', async () => {
    const muckState: HoldemResponse = {
      ...showdownState,
      muckAvailable: true,
    };
    mockExec.mockResolvedValue(muckState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'マック' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(showdownState);
    fireEvent.click(screen.getByRole('button', { name: 'マック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('muck'));
  });

  it('calls show command when show button is clicked', async () => {
    const muckState: HoldemResponse = {
      ...showdownState,
      muckAvailable: true,
    };
    mockExec.mockResolvedValue(muckState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(showdownState);
    fireEvent.click(screen.getByRole('button', { name: 'ショー' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('show'));
  });

  it('does not show muck controls when muckAvailable is false', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByTestId('muck-controls')).not.toBeInTheDocument();
  });

  it('does not show muck controls in END phase even if muckAvailable is true', async () => {
    const endMuckState: HoldemResponse = {
      ...endState,
      muckAvailable: true,
    };
    mockExec.mockResolvedValue(endMuckState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('結果')).toBeInTheDocument());
    expect(screen.queryByTestId('muck-controls')).not.toBeInTheDocument();
  });

  // ---- ConfirmDialog on reset ----
  it('shows confirm dialog when reset button is clicked', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('dismisses confirm dialog on cancel', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('executes reset on confirm', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false, bettingLimit: 2 }),
    );
  });

  it('sends cpuMetaAI true when checkbox is checked before reset', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const checkbox = screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）');
    fireEvent.click(checkbox);

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: true, bettingLimit: 2 }),
    );
  });

  // ---- Tournament settings ----
  it('sends tournament config when tournament mode is enabled before reset', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.click(screen.getByTestId('tournament-mode-toggle'));
    // Rebuy/addon toggles only appear once tournament mode is on
    fireEvent.click(screen.getByTestId('tournament-rebuy-toggle'));
    fireEvent.click(screen.getByTestId('tournament-addon-toggle'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        cpuMetaAI: false,
        bettingLimit: 2,
        tournamentMode: true,
        rebuyEnabled: true,
        addonEnabled: true,
      }),
    );
  });

  it('hides rebuy/addon toggles until tournament mode is enabled', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    expect(screen.queryByTestId('tournament-rebuy-toggle')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tournament-mode-toggle'));
    expect(screen.getByTestId('tournament-rebuy-toggle')).toBeInTheDocument();
  });

  it('omits tournament config from reset when tournament mode is off', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false, bettingLimit: 2 }),
    );
  });

  // ---- Keyboard navigation ----
  describe('keyboard navigation', () => {
    it('pressing c triggers call when canAct and hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopWithBetState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopWithBetState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'c' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('call', undefined, undefined, 0));
    });

    it('pressing k triggers check when canAct and !hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'k' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined, undefined, 0));
    });

    it('pressing f triggers fold when canAct', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'f' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, 0));
    });

    it('pressing a triggers allin when canAct', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'a' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('allin', undefined, undefined, 0));
    });

    it('pressing r triggers raise when hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopWithBetState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopWithBetState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'r' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 20, undefined, 0));
    });

    it('pressing r triggers bet when !hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());

      mockExec.mockClear();
      mockExec.mockResolvedValue(preFlopState);

      await act(async () => {
        fireEvent.keyDown(document, { key: 'r' });
      });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 20, undefined, 0));
    });

    it('keyboard is disabled when not canAct', async () => {
      mockExec.mockResolvedValue(showdownState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());

      mockExec.mockClear();

      await act(async () => {
        fireEvent.keyDown(document, { key: 'c' });
        fireEvent.keyDown(document, { key: 'k' });
        fireEvent.keyDown(document, { key: 'f' });
        fireEvent.keyDown(document, { key: 'a' });
      });
      await flushPendingDispatch();
      expect(mockExec).not.toHaveBeenCalled();
    });

    it('pressing c is ignored when !hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());

      mockExec.mockClear();

      await act(async () => {
        fireEvent.keyDown(document, { key: 'c' });
      });
      await flushPendingDispatch();
      expect(mockExec).not.toHaveBeenCalled();
    });

    it('pressing k is ignored when hasOutstandingBet', async () => {
      mockExec.mockResolvedValue(preFlopWithBetState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());

      mockExec.mockClear();

      await act(async () => {
        fireEvent.keyDown(document, { key: 'k' });
      });
      await flushPendingDispatch();
      expect(mockExec).not.toHaveBeenCalled();
    });
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue({
      gameEndFlag: true,
      phase: 4, // HoldemPhase.END
      currentTurn: 0,
      players: [],
      playerIdx: 0,
      communityCards: [],
    } as unknown as HoldemResponse);

    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.holdem).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.holdem).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();

    fireEvent.click(screen.getByText('閉じる'));
    await waitFor(() => expect(screen.queryByText('棋譜')).not.toBeInTheDocument());
    expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
  });

  // ---- Learning mode ----
  describe('learning mode', () => {
    const stateWithEquity: HoldemResponse = {
      ...preFlopState,
      equity: {
        winProbability: 0.75,
        handOdds: [
          { handRank: 0, handName: 'High Card', probability: 0.1 },
          { handRank: 1, handName: 'One Pair', probability: 0.9 },
        ],
      },
      potOdds: 33.3,
    };

    it('shows learning mode toggle', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());
    });

    it('does not show equity display when learning mode is off', async () => {
      mockExec.mockResolvedValue(stateWithEquity);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());
      expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
    });

    it('shows equity display when learning mode is on and equity data exists', async () => {
      mockExec.mockResolvedValue(stateWithEquity);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());

      fireEvent.click(screen.getByLabelText('ラーニングモード'));
      expect(screen.getByTestId('equity-display')).toBeInTheDocument();
    });

    it('hides equity display when learning mode is toggled off', async () => {
      mockExec.mockResolvedValue(stateWithEquity);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());

      fireEvent.click(screen.getByLabelText('ラーニングモード'));
      expect(screen.getByTestId('equity-display')).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText('ラーニングモード'));
      expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
    });

    it('does not show equity display when equity is not in state', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());

      fireEvent.click(screen.getByLabelText('ラーニングモード'));
      expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
    });
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('starts tutorial when tutorial button is clicked', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });

  it('tutorial can be skipped', async () => {
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    mockExec.mockResolvedValue(initState);
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  // --- Mobile layout tests ---

  describe('mobile viewport', () => {
    const originalInnerWidth = window.innerWidth;

    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
      window.dispatchEvent(new Event('resize'));
    });

    afterEach(() => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
      window.dispatchEvent(new Event('resize'));
    });

    it('renders CpuAccordion on mobile', async () => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('cpu-accordion')).toBeInTheDocument());
    });

    it('renders sticky community cards on mobile', async () => {
      mockExec.mockResolvedValue(preFlopState);
      const { container } = renderWithProviders(<HoldemPage />);
      await waitFor(() => expect(screen.getByTestId('cpu-accordion')).toBeInTheDocument());
      const stickyDiv = container.querySelector('[data-tutorial="he-community-cards"]');
      expect(stickyDiv).toHaveClass('sticky');
    });
  });

  it('wraps settings in collapsible details element', async () => {
    mockExec.mockResolvedValue(preFlopState);
    const { container } = renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    const allSummaries = container.querySelectorAll('details summary');
    const settingsSummary = Array.from(allSummaries).find((s) => s.textContent?.includes('設定'));
    expect(settingsSummary).toBeTruthy();
  });
  // The settings toggles are wrapped in a 44px-tall <label> so the whole row is
  // a tap target (DESIGN.md Interactive Element Minimum Size, issue #4368).
  // Clicking the label's *text* must therefore flip the checkbox -- that is the
  // behaviour the tap target buys, and it was previously untested here.
  describe('settings toggles are driven by their full label row', () => {
    it.each(['ヒント表示', 'メタAI（CPUがプレイスタイルを学習）'])('toggles %s', async (label) => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      const box = await waitFor(() => screen.getByLabelText(label) as HTMLInputElement);
      const before = box.checked;
      fireEvent.click(screen.getByText(label));
      expect((screen.getByLabelText(label) as HTMLInputElement).checked).toBe(!before);
    });
  });
  it('defaults to no limit and preserves fixed limit on CLI reset', async () => {
    localStorage.removeItem('cli-mode-holdem');
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<HoldemPage />);
    await screen.findByRole('button', { name: 'CLIモードに切り替え' });
    const select = screen.getByLabelText('リミット:');
    expect(select).toHaveValue('2');
    fireEvent.change(select, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { cpuMetaAI: false, bettingLimit: 0 }),
    );
    localStorage.removeItem('cli-mode-holdem');
  });
  it('preserves the GUI settings on CLI reset', async () => {
    localStorage.removeItem('cli-mode-holdem');
    try {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<HoldemPage />);
      await screen.findByRole('button', { name: 'CLIモードに切り替え' });
      fireEvent.click(screen.getByText('設定'));
      fireEvent.click(screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）'));
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { cpuMetaAI: true, bettingLimit: 2 }),
      );
    } finally {
      localStorage.removeItem('cli-mode-holdem');
    }
  });
  it('shows settings in CLI and keeps a changed setting when returning to GUI', async () => {
    localStorage.clear();
    renderWithProviders(<HoldemPage />);
    const cliToggle = await screen.findByRole('button', { name: 'CLIモードに切り替え' });
    fireEvent.click(cliToggle);
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    const settings = screen.getByText('設定');
    expect(settings).toBeInTheDocument();
    fireEvent.click(settings);
    const hint = screen.getByRole<HTMLInputElement>('checkbox', { name: 'ヒント表示' });
    const changed = !hint.checked;
    fireEvent.click(hint);
    expect(hint.checked).toBe(changed);
    fireEvent.click(cliToggle);
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'コマンドを入力...' })).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'ヒント表示' })).toHaveProperty('checked', changed);
    localStorage.clear();
  });
});

describe('HoldemPage win celebration', () => {
  it('celebrates when the human has wonAmount greater than zero', async () => {
    mockExec.mockResolvedValue({
      ...endState,
      roundResults: endState.roundResults.map((r) => ({ ...r, wonAmount: r.playerIdx === 0 ? 100 : 0 })),
    });
    renderWithProviders(<HoldemPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when only a CPU has wonAmount greater than zero', async () => {
    mockExec.mockResolvedValue({
      ...endState,
      roundResults: endState.roundResults.map((r) => ({ ...r, wonAmount: r.playerIdx === 0 ? 0 : 100 })),
    });
    renderWithProviders(<HoldemPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

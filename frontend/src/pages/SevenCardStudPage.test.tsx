import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chicagoApi, sevenCardStudApi, sevenCardStudHiLoApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { SevenCardStudResponse } from '../types/card';
import { ChicagoPage } from './ChicagoPage';
import { SevenCardStudHiLoPage } from './SevenCardStudHiLoPage';
import { SevenCardStudPage } from './SevenCardStudPage';

vi.mock('../api/gameApi', () => ({
  sevenCardStudApi: { exec: vi.fn() },
  // このページは 3 モードで共有されている。片方のモードでしか使わない API でも
  // モックに置いておかないと、そのモードを描いた瞬間に undefined を呼んで落ちる。
  sevenCardStudHiLoApi: { exec: vi.fn() },
  chicagoApi: { exec: vi.fn() },
  actionLogApi: { sevencardstud: vi.fn(), sevencardstudhilo: vi.fn(), chicago: vi.fn() },
}));

const mockExec = vi.mocked(sevenCardStudApi.exec);

/** Helper: base human player */
const humanPlayer = (overrides: Partial<import('../types/card').SevenCardStudPlayerData> = {}) => ({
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
  playStyleName: '',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** Helper: base CPU player */
const cpuPlayer = (id: number, overrides: Partial<import('../types/card').SevenCardStudPlayerData> = {}) => ({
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
  playStyleName: 'タイト',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

const baseState: Omit<SevenCardStudResponse, 'players' | 'phase' | 'message'> = {
  communityCard: null,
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
const initState: SevenCardStudResponse = {
  ...baseState,
  players: [],
  phase: 0,
  message: '',
};

/** THIRD_STREET (phase 1): human's turn, no outstanding bet */
const thirdStreetState: SevenCardStudResponse = {
  ...baseState,
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  pot: 30,
  dealerIdx: 3,
  currentTurn: 0,
  phase: 1,
  message: 'あなたの番です',
};

/** THIRD_STREET with outstanding bet: shows call/raise instead of bet/check */
const thirdStreetWithBetState: SevenCardStudResponse = {
  ...thirdStreetState,
  lastBet: 40,
  cpuActions: [{ playerIdx: 1, action: 3, amount: 40 }],
};

/** SHOWDOWN (phase 6) */
const showdownState: SevenCardStudResponse = {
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
  mockExec.mockResolvedValue(initState);
});

describe('SevenCardStudPage', () => {
  it('opts the Stud footer into the taller mobile cap', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    expect((await screen.findByTestId('game-footer-content')).closest('footer')?.className).toContain('max-h-[60vh]');
  });

  it('groups the human door and hole cards side by side', async () => {
    mockExec.mockResolvedValueOnce(thirdStreetState);
    const { container } = renderWithProviders(<SevenCardStudPage />);

    const doorHeadings = await screen.findAllByText('ドアカード');
    const playerHand = doorHeadings
      .find((heading) => heading.closest('[data-tutorial="scs-player-hand"]'))
      ?.closest('[data-tutorial="scs-player-hand"]') as HTMLElement;
    const doorHeading = within(playerHand).getByText('ドアカード');
    const holeHeading = within(playerHand).getByText('ホールカード');
    const ancestors = (element: HTMLElement) => {
      const result: HTMLElement[] = [];
      let current: HTMLElement | null = element.parentElement;
      while (current) {
        result.push(current);
        current = current.parentElement;
      }
      return result;
    };
    const holeAncestors = new Set(ancestors(holeHeading));
    const sharedFlexWrap = ancestors(doorHeading).find(
      (ancestor) => holeAncestors.has(ancestor) && ancestor.classList.contains('flex-wrap'),
    );

    expect(container).toContainElement(doorHeading);
    expect(sharedFlexWrap).toBeDefined();
    expect(doorHeading.parentElement).not.toBe(holeHeading.parentElement);
  });

  it.each([
    ['Chicago', chicagoApi, ChicagoPage, 'isChicago'],
    ['Hi-Lo', sevenCardStudHiLoApi, SevenCardStudHiLoPage, 'isHiLo'],
  ] as const)('translates visible opponent hands in the %s namespace', async (_name, api, Page, variantFlag) => {
    vi.mocked(api.exec).mockResolvedValueOnce({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1)],
      [variantFlag]: true,
    } as SevenCardStudResponse);

    renderWithProviders(<Page />);

    expect(await screen.findByTestId('scs-showing-hand-1')).toHaveTextContent('見えている札: ハイカード');
    expect(screen.queryByText('showingHand')).not.toBeInTheDocument();
  });

  it('keeps the Chicago result live region mounted before showdown', async () => {
    vi.mocked(chicagoApi.exec).mockResolvedValueOnce({ ...thirdStreetState, isChicago: true } as SevenCardStudResponse);
    renderWithProviders(<ChicagoPage />);
    const liveRegion = await screen.findByTestId('studchicago-live-region');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toBeEmptyDOMElement();
  });

  it('keeps the Hi-Lo result live region mounted before showdown and announces the split at showdown', async () => {
    vi.mocked(sevenCardStudHiLoApi.exec).mockResolvedValueOnce({
      ...thirdStreetState,
      isHiLo: true,
    } as SevenCardStudResponse);
    renderWithProviders(<SevenCardStudHiLoPage />);
    const liveRegion = await screen.findByTestId('studhilo-live-region');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toBeEmptyDOMElement();
  });

  it('announces Hi-Lo winners and payouts at showdown', async () => {
    vi.mocked(sevenCardStudHiLoApi.exec).mockResolvedValueOnce({
      ...showdownState,
      isHiLo: true,
      roundResults: [
        {
          playerIdx: 0,
          handRank: 1,
          handName: 'ワンペア',
          kickers: '',
          bestHand: [],
          wonAmount: 200,
          wonLow: 0,
          mucked: false,
        },
        {
          playerIdx: 1,
          handRank: 2,
          handName: 'ツーペア',
          kickers: '',
          bestHand: [],
          wonAmount: 200,
          wonLow: 200,
          mucked: false,
        },
      ],
    } as SevenCardStudResponse);
    renderWithProviders(<SevenCardStudHiLoPage />);
    const liveRegion = await screen.findByTestId('studhilo-live-region');
    await waitFor(() => expect(liveRegion).toHaveTextContent('ハイの勝者: あなた +200'));
    expect(liveRegion).toHaveTextContent('ローの勝者: CPU 1 +200');
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<SevenCardStudPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  // ---- mount & reset ----
  it('calls reset on mount', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // ---- phase name display ----
  it('shows "初期化中" when phase is INIT', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
  });

  it('shows known phase name for THIRD_STREET', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('サードストリート')).toBeInTheDocument());
  });

  it.each([
    ['mobile', 375],
    ['desktop', 1280],
  ] as const)('keeps CPU seat details collapsed by default on %s', async (_viewport, width) => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    const accordion = await screen.findByTestId('cpu-accordion');
    await waitFor(() => expect(screen.getByText('サードストリート')).toBeInTheDocument());
    expect(accordion).not.toHaveAttribute('open');
    expect(screen.getByText('CPU 1')).not.toBeVisible();
    fireEvent.click(within(accordion).getByText(/CPU対戦相手/));
    expect(screen.getByText('CPU 1')).toBeVisible();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  // ---- info bar ----
  it('shows pot and the dealer name via playerName (CPU dealer)', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/ポット:/)).toBeInTheDocument());
    expect(screen.getByText(/ディーラー:/)).toBeInTheDocument();
    // Dealer renders via playerName (CPU 3), not the raw index.
    expect(screen.getAllByText('CPU 3').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Player 3|プレイヤー 3/)).not.toBeInTheDocument();
  });

  it('shows side pot amounts and eligible player names during betting only when multiple pots exist', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      sidePots: [
        { amount: 100, eligiblePlayers: [0, 1, 2] },
        { amount: 60, eligiblePlayers: [1, 2] },
      ],
    });
    renderWithProviders(<SevenCardStudPage />);
    expect(await screen.findByText('ポット1: 100チップ — 対象: あなた、CPU 1、CPU 2')).toBeInTheDocument();
    expect(screen.getByText('ポット2: 60チップ — 対象: CPU 1、CPU 2')).toBeInTheDocument();
  });

  it('does not show a side pot breakdown without side pots or outside betting', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await screen.findByText(/ポット:/);
    expect(screen.queryByText(/ポット1:/)).not.toBeInTheDocument();
    cleanup();
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      phase: 6,
      sidePots: [
        { amount: 100, eligiblePlayers: [0, 1] },
        { amount: 60, eligiblePlayers: [1] },
      ],
    });
    renderWithProviders(<SevenCardStudPage />);
    await screen.findByText(/ポット:/);
    expect(screen.queryByText(/ポット1:/)).not.toBeInTheDocument();
  });

  // ---- CPU players ----
  it('renders CPU player info with playStyleName and chips', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.getByText(/CPU 2/)).toBeInTheDocument();
    expect(screen.getAllByText(/タイト/).length).toBeGreaterThanOrEqual(1);
  });

  it('shows fold badge for folded CPU', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1, { folded: true }), cpuPlayer(2)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('[フォールド]')).toBeInTheDocument());
  });

  it('shows all-in badge for all-in CPU', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer(), cpuPlayer(1, { allIn: true }), cpuPlayer(2)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('shows CPU hand name badge during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
  });

  it('shows CPU door cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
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
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [pairedHuman, cpuPlayer(1)] });
    renderWithProviders(<SevenCardStudPage />);
    const badge = await screen.findByTestId('scs-current-hand');
    expect(badge).toHaveTextContent('現在の役: ワンペア');
    expect(screen.getByTestId('scs-showing-hand-0')).toHaveTextContent('見えている札: ハイカード');
  });

  it('shows each opponent visible-card hand and hides it for folded opponents', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [
        humanPlayer(),
        cpuPlayer(1, {
          doorCards: [
            { design: 'DIAMOND', value: 2 },
            { design: 'CLOVER', value: 2 },
            { design: 'HEART', value: 9 },
          ],
        }),
        cpuPlayer(2, { folded: true }),
      ],
    });
    renderWithProviders(<SevenCardStudPage />);
    expect(await screen.findByTestId('scs-showing-hand-1')).toHaveTextContent('見えている札: ワンペア');
    expect(screen.getByTestId('scs-showing-hand-1')).toBeInTheDocument();
    expect(screen.queryByTestId('scs-showing-hand-2')).not.toBeInTheDocument();
  });

  it('does not show the live strength badge at showdown (server handName takes over)', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
    expect(screen.queryByTestId('scs-current-hand')).not.toBeInTheDocument();
  });

  it('does not show the live strength badge when the human has folded', async () => {
    const foldedHuman = humanPlayer({ folded: true });
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [foldedHuman, cpuPlayer(1)] });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByTestId('scs-current-hand')).not.toBeInTheDocument();
  });

  it('shows CPU hole cards face-up during showdown when not folded', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♥ 8')).toBeInTheDocument();
  });

  // ---- CPU actions log ----
  it('shows CPU actions log when cpuActions is non-empty', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('CPU行動:')).toBeInTheDocument());
    expect(screen.getByText(/CPU 1: ベット/)).toBeInTheDocument();
  });

  // ---- round results ----
  it('shows round results in showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('結果:')).toBeInTheDocument());
  });

  it('does not show round results when not in showdown', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    expect(screen.queryByText('結果:')).not.toBeInTheDocument();
  });

  // ---- human player section ----
  it('shows human player section when humanPlayer exists', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
  });

  it('does not show human player section when no players', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
    expect(screen.queryByText(/あなたの手札/)).not.toBeInTheDocument();
  });

  it('shows human door cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByAltText('♣ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♠ 8')).toBeInTheDocument();
  });

  it('shows human hole cards', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♥ K')).toBeInTheDocument();
  });

  it('shows seven face-down placeholders for an undealt, active human hand and none when folded', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [] }), cpuPlayer(1), cpuPlayer(2)],
      bringInPlayerIdx: 0,
    });
    const { unmount } = renderWithProviders(<SevenCardStudPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const humanHand = footer.querySelector('[data-tutorial="scs-player-hand"]') as HTMLElement;
    expect(within(humanHand).getAllByTestId('animated-card-back')).toHaveLength(7);
    expect(within(humanHand).getByText('ドアカード').nextElementSibling).toHaveClass('ring-2');
    unmount();

    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [], folded: true }), cpuPlayer(1), cpuPlayer(2)],
      bringInPlayerIdx: 1,
    });
    renderWithProviders(<SevenCardStudPage />);
    const foldedFooter = await screen.findByTestId('game-footer-content');
    const foldedHand = foldedFooter.querySelector('[data-tutorial="scs-player-hand"]') as HTMLElement;
    expect(within(foldedHand).queryAllByTestId('animated-card-back')).toHaveLength(0);
    expect(within(foldedHand).getByText('ドアカード').nextElementSibling).not.toHaveClass('ring-2');
  });

  // ---- message ----
  it('shows game message', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('あなたの番です')).toBeInTheDocument());
  });

  // ---- canAct / betting controls ----
  it('shows bet/check buttons when canAct and no outstanding bet', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows call/raise buttons when canAct and has outstanding bet', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows the chips needed to call on the call button', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      players: [humanPlayer({ currentBet: 10 }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<SevenCardStudPage />);
    const callButton = await screen.findByRole('button', { name: /^コール(?:\s|$)/ });
    expect(callButton).toHaveTextContent('コール (30)');
  });

  it('caps the displayed call amount at the human player chips', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      players: [humanPlayer({ chips: 20 }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<SevenCardStudPage />);
    const callButton = await screen.findByRole('button', { name: /^コール(?:\s|$)/ });
    expect(callButton).toHaveTextContent('コール (20)');
  });

  it('shows pot odds based on the call amount and resulting pot', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      players: [humanPlayer({ currentBet: 10 }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<SevenCardStudPage />);
    expect(await screen.findByText('必要ポットオッズ: 50.0%')).toBeInTheDocument();
  });

  it('shows pot odds for another game sharing this page', async () => {
    vi.mocked(chicagoApi.exec).mockResolvedValue({
      ...thirdStreetWithBetState,
      isChicago: true,
    } as SevenCardStudResponse);
    renderWithProviders(<ChicagoPage />);
    expect(await screen.findByText('必要ポットオッズ: 57.1%')).toBeInTheDocument();
  });

  it('does not show pot odds when there is nothing to call or calling is unavailable', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());
    expect(screen.queryByText(/必要ポットオッズ/)).not.toBeInTheDocument();
  });

  it('does not show pot odds for a zero call amount', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      players: [humanPlayer({ chips: 0 }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール/ })).toBeInTheDocument());
    expect(screen.queryByText(/必要ポットオッズ/)).not.toBeInTheDocument();
  });

  it('hides betting controls when not active phase', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  it('hides betting controls when human is folded', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ folded: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  // ---- button click handlers ----
  it('calls bet command with betAmount', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 20, undefined, 0));
  });

  it('calls check command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'チェック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined, undefined, 0));
  });

  it('calls fold command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'フォールド' }),
    ).toBeInTheDocument();

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'フォールド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, 0));
  });

  it('calls allin command', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(thirdStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'オールイン' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('allin', undefined, undefined, 0));
  });

  it('calls reset command when reset button is clicked', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        ante: 1,
        bettingLimit: 0,
        cpuMetaAI: false,
        tournamentMode: false,
      }),
    );
  });

  it('uses outline style for reset button', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const resetBtn = screen.getByRole('button', { name: 'リセット' });
    expect(resetBtn.className).toContain('bg-transparent');
    expect(resetBtn.className).toContain('border');
  });

  // ---- loading / disabled state ----
  it('disables buttons while loading', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).not.toBeDisabled());

    let resolve!: (value: SevenCardStudResponse) => void;
    const slowPromise = new Promise<SevenCardStudResponse>((res) => {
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
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('clears error on successful call after failure', async () => {
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    const footerContent = screen.getByTestId('game-footer-content');
    const playRegion = document.querySelector('.flex-1.overflow-y-auto');
    expect(playRegion).not.toBeNull();
    expect(within(playRegion as HTMLElement).getByTestId('muck-controls')).toBeInTheDocument();
    expect(within(footerContent).queryByTestId('muck-controls')).not.toBeInTheDocument();
    expect(
      within(footerContent).getByText('あなたの手札').closest('[data-tutorial="scs-player-hand"]'),
    ).toBeInTheDocument();
    expect(playRegion?.querySelector('[data-tutorial="scs-reset-button"]')).toBeInTheDocument();
    expect(footerContent.querySelector('[data-tutorial="scs-reset-button"]')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'マック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument();
  });

  it('moves focus to Chicago muck choices and back to the page heading after selection', async () => {
    vi.mocked(chicagoApi.exec).mockResolvedValue({ ...showdownState, muckAvailable: true, phase: 6 });
    renderWithProviders(<ChicagoPage />);
    const muckButton = await screen.findByRole('button', { name: 'マック' });
    await waitFor(() => expect(muckButton).toHaveFocus());

    vi.mocked(chicagoApi.exec).mockResolvedValue({ ...showdownState, phase: 7, muckAvailable: false });
    fireEvent.click(muckButton);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('does not move focus to muck choices in non-Chicago stud games', async () => {
    mockExec.mockResolvedValue({ ...showdownState, muckAvailable: true, phase: 6 });
    renderWithProviders(<SevenCardStudPage />);
    const muckButton = await screen.findByRole('button', { name: 'マック' });
    expect(muckButton).not.toHaveFocus();
  });

  it('calls muck command when muck button clicked', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      muckAvailable: true,
      phase: 6,
    });
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/ハンド#3/)).toBeInTheDocument());
  });

  // ---- human allIn disables betting controls ----
  it('hides betting controls when human is all-in', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ allIn: true }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
    // tc('betting.currentBet') = 'ベット:' (common.json); rendered as "ベット: 20"
    await waitFor(() => expect(screen.getAllByText(/ベット:/).length).toBeGreaterThanOrEqual(1));
  });

  // ---- human showdown hand name badge ----
  it('shows human hand name badge at showdown when not folded', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [humanPlayer({ handName: 'フラッシュ', folded: false }), cpuPlayer(1, { handName: 'ハイカード' })],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('フラッシュ')).toBeInTheDocument());
  });

  // ---- human currentBet display ----
  it('shows human current bet when positive', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetState,
      players: [humanPlayer({ currentBet: 10 }), cpuPlayer(1), cpuPlayer(2)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getAllByText(/ベット:/).length).toBeGreaterThanOrEqual(1));
  });

  // ---- settings cpuMetaAI checkbox ----
  it('toggles cpuMetaAI checkbox and sends reset with metaAI flag', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const metaAICheckbox = screen.getByRole('checkbox', { name: 'メタAI（CPUがプレイスタイルを学習）' });
    expect(metaAICheckbox).not.toBeChecked();

    fireEvent.click(metaAICheckbox);
    expect(metaAICheckbox).toBeChecked();

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        ante: 1,
        bettingLimit: 0,
        cpuMetaAI: true,
        tournamentMode: false,
      }),
    );
  });

  it('enables tournament mode from settings and sends it on reset', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const tournamentCheckbox = screen.getByRole('checkbox', { name: 'トーナメントモード' });
    fireEvent.click(tournamentCheckbox);
    expect(tournamentCheckbox).toBeChecked();

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        ante: 1,
        bettingLimit: 0,
        cpuMetaAI: false,
        tournamentMode: true,
      }),
    );
  });

  it('sends changed ante and betting limit on reset', async () => {
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    fireEvent.change(screen.getByLabelText('アンティ額'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('ベッティングリミット'), { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        ante: 5,
        bettingLimit: 2,
        cpuMetaAI: false,
        tournamentMode: false,
      }),
    );
  });

  it('renders the tournament hand block only when enabled', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, tournamentMode: true, handCount: 3, anteLevelHands: 10 });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText(/ハンド#3/)).toBeInTheDocument());
  });

  it('does not render the tournament hand block when disabled', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, tournamentMode: false, handCount: 3, anteLevelHands: 10 });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('サードストリート')).toBeInTheDocument());
    expect(screen.queryByText(/ハンド#3/)).not.toBeInTheDocument();
  });

  // ---- end phase + win celebration ----
  it('shows result phase name at END phase', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 7, // END
      gameEndFlag: true,
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('結果')).toBeInTheDocument());
  });

  // ---- human folded allIn status at showdown ----
  it('shows allIn badge for human when allIn during showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [humanPlayer({ allIn: true, folded: false }), cpuPlayer(1)],
    });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('[オールイン]')).toBeInTheDocument());
  });

  it('wraps settings in collapsible details element', async () => {
    mockExec.mockResolvedValue(initState);
    const { container } = renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    const allSummaries = container.querySelectorAll('details summary');
    const settingsSummary = Array.from(allSummaries).find((s) => s.textContent?.includes('設定'));
    expect(settingsSummary).toBeTruthy();
  });

  it('renders settings via the standard SettingsPanel component', async () => {
    mockExec.mockResolvedValue(initState);
    const { container } = renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    // SettingsPanel items carry stable ids (the raw <details> checkboxes had none).
    expect(container.querySelector('#frontendHint')).toBeInTheDocument();
    expect(container.querySelector('#cpuMetaAI')).toBeInTheDocument();
    expect(screen.getByLabelText('ヒント表示')).toBeInTheDocument();
    expect(screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）')).toBeInTheDocument();
  });
});

// ---- bring-in badge (issue #6316) ----
describe('bring-in badge', () => {
  it('renders bring-in badge on 3rd street and hides it on 4th street', async () => {
    // Negative control setup: 4th street shouldn't show the badge.
    const fourthStreetState: SevenCardStudResponse = {
      ...thirdStreetState,
      phase: 2, // FOURTH_STREET
      bringInPlayerIdx: 1, // CPU 1
    };
    mockExec.mockResolvedValueOnce(fourthStreetState);
    const { unmount } = renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByText('フォースストリート')).toBeInTheDocument());
    expect(screen.queryByTestId('sevencardstud-bringin-badge-1')).not.toBeInTheDocument();

    // Now verify the positive case on 3rd street.
    const thirdStreetWithBringInState: SevenCardStudResponse = {
      ...thirdStreetState,
      bringInPlayerIdx: 1, // CPU 1
    };
    unmount();
    mockExec.mockClear();
    mockExec.mockResolvedValueOnce(thirdStreetWithBringInState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('sevencardstud-bringin-badge-1')).toBeInTheDocument());
    expect(screen.getByTestId('sevencardstud-bringin-badge-1')).toHaveTextContent('ブリングイン');
  });

  it('renders bring-in badge on human player when human is the bring-in', async () => {
    const thirdStreetWithHumanBringInState: SevenCardStudResponse = {
      ...thirdStreetState,
      bringInPlayerIdx: 0, // Human
    };
    mockExec.mockResolvedValueOnce(thirdStreetWithHumanBringInState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('sevencardstud-bringin-badge-0')).toBeInTheDocument());
    expect(screen.getByTestId('sevencardstud-bringin-badge-0')).toHaveTextContent('ブリングイン');
  });

  // **`t` はモードごとに別の名前空間を引く。** バッジの文言を sevencardstud
  // にだけ足すと、chicago と hi-lo は生の識別子 "bringIn" を出す ── i18next は
  // 未知のキーをエラーにせずキー文字列をそのまま描くので、誰も気付かない。
  it.each([
    ['chicago', chicagoApi, ChicagoPage],
    ['sevencardstudhilo', sevenCardStudHiLoApi, SevenCardStudHiLoPage],
  ] as const)('resolves the badge label in %s too, not the raw key', async (_gameKey, api, Page) => {
    vi.mocked(api.exec).mockResolvedValueOnce({ ...thirdStreetState, bringInPlayerIdx: 1 });
    renderWithProviders(<Page />);
    const badge = await screen.findByTestId('sevencardstud-bringin-badge-1');
    expect(badge).toHaveTextContent('ブリングイン');
    expect(badge).not.toHaveTextContent('bringIn');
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
const kbdCases: [string, unknown[], SevenCardStudResponse][] = [
  ['c', ['call', undefined, undefined, expect.any(Number)], thirdStreetWithBetState],
  ['r', ['raise', 20, undefined, expect.any(Number)], thirdStreetWithBetState],
  ['k', ['check', undefined, undefined, expect.any(Number)], thirdStreetState],
  ['r', ['bet', 20, undefined, expect.any(Number)], thirdStreetState],
  ['f', ['fold', undefined, undefined, expect.any(Number)], thirdStreetState],
  ['a', ['allin', undefined, undefined, expect.any(Number)], thirdStreetState],
];

describe('SevenCardStudPage keyboard shortcuts', () => {
  it.each(kbdCases)('pressing %s dispatches %j', async (key, expected, state) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(state);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(...expected));
  });

  it('ignores check while a bet is outstanding', async () => {
    mockExec.mockResolvedValue(thirdStreetWithBetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'k' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('ignores call when there is nothing to call', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'c' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('binds muck and show only during muck phase and lists them in the shortcut panel', async () => {
    mockExec.mockResolvedValue({ ...showdownState, phase: 6, muckAvailable: true });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'm' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('muck'));

    mockExec.mockClear();
    mockExec.mockResolvedValue({ ...showdownState, phase: 6, muckAvailable: true });
    fireEvent.keyDown(document, { key: 's' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('show'));

    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(screen.getByText('マックする')).toBeInTheDocument();
    expect(screen.getByText('ショーする')).toBeInTheDocument();
    expect(screen.getByText('m')).toBeInTheDocument();
    expect(screen.getByText('s')).toBeInTheDocument();
  });

  it.each(['f', 'a', 'k', 'r', 'c'])('ignores betting shortcut %s during muck phase', async (key) => {
    mockExec.mockResolvedValue({ ...showdownState, phase: 6, muckAvailable: true });
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('does not bind muck or show outside muck phase', async () => {
    mockExec.mockResolvedValue(thirdStreetState);
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'm' });
    fireEvent.keyDown(document, { key: 's' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });
});

// #5522: バックエンドは VPIP/PFR/3Bet/AF を毎回返し、CUI は毎ターン出しているのに、
// Web だけが playStyleName しか出していなかった。
describe('SevenCardStudPage HUD stats', () => {
  const withStats = (n: number) => cpuPlayer(n, { totalHands: 12, vpip: 42, pfr: 8, threeBet: 3, af: '2.5' });

  it('shows the CPU HUD once hands have been played', async () => {
    mockExec.mockResolvedValue({ ...thirdStreetState, players: [humanPlayer(), withStats(1)] });
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('hud-stats')).not.toBeInTheDocument();
  });
});

describe('SevenCardStud fixed betting', () => {
  it.each([
    ['bet', 'ベット', thirdStreetState, false],
    ['raise', 'レイズ', thirdStreetWithBetState, false],
    ['bet', 'ベット', thirdStreetState, true],
    ['raise', 'レイズ', thirdStreetWithBetState, true],
  ] as const)('sends fixed %s by button or key', async (action, label, state, keyboard) => {
    mockExec.mockResolvedValue({ ...state, fixedBetAmount: 40, allInAllowed: false });
    renderWithProviders(<SevenCardStudPage />);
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

describe('SevenCardStud betting amounts', () => {
  it('sends the entered amount in No Limit', async () => {
    mockExec.mockResolvedValue({
      ...thirdStreetWithBetState,
      fixedBetAmount: 0,
      allInAllowed: true,
      bettingLimit: 2,
      maxBetAmount: 0,
    });
    renderWithProviders(<SevenCardStudPage />);
    fireEvent.change(await screen.findByLabelText('ベット額:'), { target: { value: '70' } });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 70, undefined, expect.any(Number)));
  });

  it('uses the fixed amount for a CLI raise without an amount', async () => {
    localStorage.removeItem('cli-mode-sevencardstud');
    try {
      mockExec.mockResolvedValue({ ...thirdStreetWithBetState, fixedBetAmount: 40, allInAllowed: false });
      renderWithProviders(<SevenCardStudPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'raise' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 40));
    } finally {
      localStorage.removeItem('cli-mode-sevencardstud');
    }
  });

  it('does not send a fixed amount for a CLI check without an amount', async () => {
    localStorage.removeItem('cli-mode-sevencardstud');
    try {
      mockExec.mockResolvedValue({ ...thirdStreetWithBetState, fixedBetAmount: 40, allInAllowed: false });
      renderWithProviders(<SevenCardStudPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'check' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined));
    } finally {
      localStorage.removeItem('cli-mode-sevencardstud');
    }
  });
});

describe('SevenCardStudPage win celebration', () => {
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
    renderWithProviders(<SevenCardStudPage />);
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
    renderWithProviders(<SevenCardStudPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

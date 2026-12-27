import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fiveCardStudApi, sokoApi } from '../api/gameApi';
import { TutorialWrapper } from '../components/tutorial/TutorialWrapper';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { FiveCardStudPlayerData, FiveCardStudResponse } from '../types/card';
import { FiveCardStudPage, FiveCardStudPageContent } from './FiveCardStudPage';
import { SokoPage } from './SokoPage';

vi.mock('../api/gameApi', () => ({
  fiveCardStudApi: { exec: vi.fn() },
  sokoApi: { exec: vi.fn() },
  actionLogApi: { fivecardstud: vi.fn(), soko: vi.fn() },
}));

const mockExec = vi.mocked(fiveCardStudApi.exec);
const mockSokoExec = vi.mocked(sokoApi.exec);

/** Helper: base human player (1 hole card + up to 4 door cards). */
const humanPlayer = (overrides: Partial<FiveCardStudPlayerData> = {}): FiveCardStudPlayerData => ({
  id: 0,
  isHuman: true,
  holeCards: [{ design: 'SPADE', value: 1 }],
  doorCards: [
    { design: 'CLOVER', value: 5 },
    { design: 'SPADE', value: 8 },
    { design: 'HEART', value: 3 },
    { design: 'DIAMOND', value: 7 },
  ],
  chips: 980,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  bestHandCore: [],
  playStyleName: '',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** Helper: base CPU player. */
const cpuPlayer = (id: number, overrides: Partial<FiveCardStudPlayerData> = {}): FiveCardStudPlayerData => ({
  id,
  isHuman: false,
  holeCards: [],
  doorCards: [
    { design: 'DIAMOND', value: 2 },
    { design: 'CLOVER', value: 7 },
  ],
  chips: 1000,
  currentBet: 0,
  folded: false,
  allIn: false,
  handRank: 0,
  handName: '',
  bestHand: [],
  bestHandCore: [],
  playStyleName: 'タイト',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

const baseState: Omit<FiveCardStudResponse, 'players' | 'phase' | 'message'> = {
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
const initState: FiveCardStudResponse = { ...baseState, players: [], phase: 0, message: '' };

/** SECOND_STREET (phase 1): human's turn, no outstanding bet */
const secondStreetState: FiveCardStudResponse = {
  ...baseState,
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  pot: 30,
  dealerIdx: 3,
  currentTurn: 0,
  phase: 1,
  message: 'あなたの番です',
};

/** SECOND_STREET with outstanding bet: shows call/raise instead of bet/check */
const secondStreetWithBetState: FiveCardStudResponse = {
  ...secondStreetState,
  lastBet: 40,
  cpuActions: [{ playerIdx: 1, action: 3, amount: 40 }],
};

/** SHOWDOWN (phase 5) */
const showdownState: FiveCardStudResponse = {
  ...baseState,
  players: [
    humanPlayer({
      handName: 'ワンペア',
      currentBet: 0,
      chips: 950,
      bestHand: [{ design: 'SPADE', value: 1 }],
      bestHandCore: [],
    }),
    cpuPlayer(1, {
      handRank: 1,
      handName: 'ワンペア',
      folded: false,
      holeCards: [{ design: 'SPADE', value: 5 }],
      doorCards: [
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 2 },
        { design: 'CLOVER', value: 7 },
        { design: 'DIAMOND', value: 8 },
      ],
      bestHand: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 2 },
        { design: 'CLOVER', value: 7 },
        { design: 'DIAMOND', value: 8 },
      ],
      bestHandCore: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 5 },
      ],
    }),
    cpuPlayer(2, { folded: true, doorCards: [{ design: 'HEART', value: 13 }] }),
  ],
  pot: 0,
  dealerIdx: 2,
  currentTurn: -1,
  phase: 5,
  roundResults: [
    { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A', bestHand: [], wonAmount: 0, mucked: false },
    { playerIdx: 1, handRank: 1, handName: 'ワンペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
  ],
  message: 'CPU 1 の勝ち',
};

/** END (phase 6) where the human takes the pot (positive wonAmount). */
const endHumanWinState: FiveCardStudResponse = {
  ...showdownState,
  phase: 6,
  gameEndFlag: true,
  players: [
    humanPlayer({ handName: 'ツーペア', chips: 1200 }),
    cpuPlayer(1, { handName: 'ワンペア', holeCards: [{ design: 'SPADE', value: 5 }] }),
    cpuPlayer(2, { folded: true }),
  ],
  roundResults: [
    { playerIdx: 0, handRank: 2, handName: 'ツーペア', kickers: 'A', bestHand: [], wonAmount: 200, mucked: false },
    { playerIdx: 1, handRank: 1, handName: 'ワンペア', kickers: '5', bestHand: [], wonAmount: 0, mucked: false },
  ],
  message: 'あなたの勝ち',
};

/** END (phase 6) where a CPU wins and the human gets nothing. */
const endHumanLossState: FiveCardStudResponse = {
  ...showdownState,
  phase: 6,
  gameEndFlag: true,
  roundResults: [
    { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A', bestHand: [], wonAmount: 0, mucked: false },
    { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
  ],
  message: 'CPU 1 の勝ち',
};

beforeEach(() => {
  mockExec.mockResolvedValue(initState);
  mockSokoExec.mockResolvedValue(initState);
});

describe('FiveCardStudPage', () => {
  it.each([
    [11, 'ハンド#11 (アンテレベル2; 次のレベルアップまで10ハンド; レベルアップ:10ハンド毎)'],
    [15, 'ハンド#15 (アンテレベル2; 次のレベルアップまで6ハンド; レベルアップ:10ハンド毎)'],
    [19, 'ハンド#19 (アンテレベル2; 次のレベルアップまで2ハンド; レベルアップ:10ハンド毎)'],
  ])('shows ante level and remaining hands at hand %s', async (handCount, expected) => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [humanPlayer(), cpuPlayer(1)],
      phase: 1,
      message: '',
      tournamentMode: true,
      handCount,
    });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('fcs-tournament-info')).toHaveTextContent(expected));
  });

  it('does not show tournament ante details outside tournament mode', async () => {
    mockExec.mockResolvedValue({ ...secondStreetState, handCount: 15, tournamentMode: false });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.queryByTestId('fcs-tournament-info')).not.toBeInTheDocument());
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<FiveCardStudPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows "初期化中" when phase is INIT', async () => {
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
  });

  it('shows known phase name for SECOND_STREET', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByText('セカンドストリート')).toBeInTheDocument());
  });

  it('shows pot and the dealer name via playerName (CPU dealer)', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByText(/ポット:/)).toBeInTheDocument());
    expect(screen.getByText(/ディーラー:/)).toBeInTheDocument();
    expect(screen.getAllByText('CPU 3').length).toBeGreaterThan(0);
  });

  it('renders CPU player info and shows fold/all-in badges', async () => {
    mockExec.mockResolvedValue({
      ...secondStreetState,
      players: [humanPlayer(), cpuPlayer(1, { folded: true }), cpuPlayer(2, { allIn: true })],
    });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByText('[フォールド]')).toBeInTheDocument());
    expect(screen.getByText('[オールイン]')).toBeInTheDocument();
    expect(screen.getAllByText(/タイト/).length).toBeGreaterThanOrEqual(1);
    expect(
      Array.from(document.querySelectorAll('span.whitespace-nowrap')).filter((chips) =>
        chips.textContent?.includes('チップ:'),
      ),
    ).toHaveLength(2);
  });

  it('shows door and hole card labels and human cards', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByAltText('♣ 5')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A')).toBeInTheDocument();
    expect(screen.getAllByText('ドアカード').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('ホールカード').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByLabelText('♠ A、役の構成札')).not.toBeInTheDocument();
  });

  it('shows two face-down placeholders for an undealt active hand and none when folded', async () => {
    mockExec.mockResolvedValue({
      ...secondStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [] }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    const { unmount } = renderWithProviders(<FiveCardStudPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const humanHand = footer.querySelector('[data-tutorial="fcs-player-hand"]') as HTMLElement;
    expect(within(humanHand).getAllByTestId('animated-card-back')).toHaveLength(2);
    unmount();

    mockExec.mockResolvedValue({
      ...secondStreetState,
      players: [humanPlayer({ doorCards: [], holeCards: [], folded: true }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<FiveCardStudPage />);
    const foldedFooter = await screen.findByTestId('game-footer-content');
    const foldedHand = foldedFooter.querySelector('[data-tutorial="fcs-player-hand"]') as HTMLElement;
    expect(within(foldedHand).queryAllByTestId('animated-card-back')).toHaveLength(0);
  });

  it('lays out the human door and hole card groups in a shared wrapping row', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await screen.findByTestId('latest-door-human');
    const humanHand = document.querySelector<HTMLElement>('[data-tutorial="fcs-player-hand"]');
    expect(humanHand).not.toBeNull();
    const doorHeading = within(humanHand as HTMLElement).getByText('ドアカード');
    const holeHeading = within(humanHand as HTMLElement).getByText('ホールカード');
    const ancestors = (element: HTMLElement) => {
      const result: HTMLElement[] = [];
      let current: HTMLElement | null = element;
      while (current) {
        result.push(current);
        current = current.parentElement;
      }
      return result;
    };
    const holeAncestors = new Set(ancestors(holeHeading));
    const sharedWrapper = ancestors(doorHeading).find((ancestor) => holeAncestors.has(ancestor));

    expect(sharedWrapper).toBeDefined();
    expect(sharedWrapper).toHaveClass('flex', 'flex-wrap');
    expect(doorHeading.parentElement).not.toBe(holeHeading.parentElement);
  });

  it('highlights the latest door card for the human and each CPU', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    // Human's newest door card (last of 4) gets a ring highlight.
    const humanLatest = await screen.findByTestId('latest-door-human');
    expect(humanLatest.className).toContain('ring-2');
    expect(humanLatest.className).toContain('motion-safe:animate-pulse');
    // The newest door card is the last in the array (♦ 7), not an earlier one.
    expect(humanLatest.querySelector('img')).toHaveAttribute('alt', '♦ 7');
    // Each CPU also has exactly one highlighted latest door card.
    expect(screen.getByTestId('latest-door-cpu-1')).toBeInTheDocument();
    expect(screen.getByTestId('latest-door-cpu-2')).toBeInTheDocument();
  });

  it('announces Soko latest door cards with their card names for the human and CPUs only', async () => {
    mockSokoExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<SokoPage />);
    expect(await screen.findByRole('img', { name: '♦ 7、最新' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: '♣ 7、最新' })).toHaveLength(3);
  });

  it('announces Five Card Stud latest door cards with their card names for the human and CPUs', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    expect(await screen.findByRole('img', { name: '♦ 7、最新' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: '♣ 7、最新' })).toHaveLength(3);
  });

  it('reveals CPU hand name and hole card during showdown and shows round results', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getAllByText('ワンペア')).toHaveLength(2));
    expect(screen.getByAltText('♠ 5')).toBeInTheDocument();
    expect(screen.getByText('結果:')).toBeInTheDocument();
    expect(screen.getByLabelText('♠ 5、役の構成札')).toBeInTheDocument();
    expect(screen.getByLabelText('♥ 5、役の構成札')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /役の構成札/ })).toHaveLength(2);
    expect(screen.queryByLabelText('♦ 2、役の構成札')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('♣ 7、役の構成札')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('♦ 8、役の構成札')).not.toBeInTheDocument();
    expect(screen.getByAltText('♥ K')).toBeInTheDocument();
    expect(screen.queryByLabelText('♥ K、役の構成札')).not.toBeInTheDocument();
  });

  it('shows side pot eligibility and showdown awards only when side pots exist', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      sidePots: [
        { amount: 120, eligiblePlayers: [0, 1], winners: [{ playerIdx: 1, amount: 120 }] },
        { amount: 80, eligiblePlayers: [1, 2], winners: [{ playerIdx: 2, amount: 80 }] },
      ],
    });
    const { unmount } = renderWithProviders(<FiveCardStudPage />);
    expect(await screen.findByText(/メインポット: 120チップ（対象: あなた、CPU 1）/)).toHaveTextContent(
      '獲得: CPU 1 120',
    );
    expect(screen.getByText(/サイドポット1: 80チップ（対象: CPU 1、CPU 2）/)).toHaveTextContent('獲得: CPU 2 80');
    unmount();

    mockExec.mockResolvedValue({
      ...showdownState,
      sidePots: [{ amount: 200, eligiblePlayers: [0, 1, 2], winners: [{ playerIdx: 1, amount: 200 }] }],
    });
    renderWithProviders(<FiveCardStudPage />);
    expect(await screen.findByText('結果:')).toBeInTheDocument();
    expect(screen.queryByText(/メインポット:|サイドポット/)).not.toBeInTheDocument();
    unmount();

    mockExec.mockResolvedValue({ ...showdownState, sidePots: [] });
    renderWithProviders(<FiveCardStudPage />);
    expect(screen.queryByText(/メインポット:|サイドポット/)).not.toBeInTheDocument();
    unmount();
  });

  it('marks only human hole cards in the best hand at showdown', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({
          holeCards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 8 },
          ],
          bestHandCore: [{ design: 'SPADE', value: 1 }],
        }),
        ...showdownState.players.slice(1),
      ],
    });
    renderWithProviders(<FiveCardStudPage />);

    expect(await screen.findByLabelText('♠ A、役の構成札')).toBeInTheDocument();
    expect(screen.getByAltText('♥ 8')).toBeInTheDocument();
    expect(screen.queryByLabelText('♥ 8、役の構成札')).not.toBeInTheDocument();
  });

  it('does not mark human hole cards during normal play', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);

    expect(await screen.findByAltText('♠ A')).toBeInTheDocument();
    expect(screen.queryByLabelText('♠ A、役の構成札')).not.toBeInTheDocument();
  });

  it('shows bet/check buttons when canAct and no outstanding bet', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeInTheDocument();
  });

  it('shows call/raise buttons when canAct and has outstanding bet', async () => {
    mockExec.mockResolvedValue(secondStreetWithBetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'レイズ' })).toBeInTheDocument();
    const callStatus = screen
      .getAllByRole('status')
      .find((element) => element.textContent?.includes('コールに必要な額: 40'));
    expect(callStatus).toHaveTextContent('コールに必要な額: 40、必要ポットオッズ: 57.1%');
  });

  it("caps the displayed call amount at the human player's remaining chips", async () => {
    mockExec.mockResolvedValue({
      ...secondStreetWithBetState,
      players: [humanPlayer({ chips: 15 }), ...secondStreetWithBetState.players.slice(1)],
    });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => {
      const callStatus = screen
        .getAllByRole('status')
        .find((element) => element.textContent?.includes('コールに必要な額: 15'));
      expect(callStatus).toHaveTextContent('コールに必要な額: 15、必要ポットオッズ: 33.3%');
    });
  });

  it('shows Soko pot odds based on the call amount and resulting pot', async () => {
    mockSokoExec.mockResolvedValue(secondStreetWithBetState);
    renderWithProviders(
      <TutorialWrapper gameName="soko" steps={[]}>
        <FiveCardStudPageContent gameKey="soko" />
      </TutorialWrapper>,
    );
    await waitFor(() => {
      const callStatus = screen
        .getAllByRole('status')
        .find((element) => element.textContent?.includes('コールに必要な額: 40'));
      expect(callStatus).toHaveTextContent('コールに必要な額: 40、必要ポットオッズ: 57.1%');
    });
  });

  it('shows check availability instead of a call amount when no bet is outstanding', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チェック' })).toBeInTheDocument());
    expect(screen.getByText('チェック可能')).toBeInTheDocument();
    expect(screen.queryByText(/必要ポットオッズ/)).not.toBeInTheDocument();
    expect(screen.queryByText(/コールに必要な額/)).not.toBeInTheDocument();
  });

  it('hides betting controls when not active phase', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByText('ショーダウン')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'ベット' })).not.toBeInTheDocument();
  });

  it('calls bet command with betAmount', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ベット' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(secondStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 20, undefined, 0));
  });

  it('calls fold command', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'フォールド' }),
    ).toBeInTheDocument();
    mockExec.mockClear();
    mockExec.mockResolvedValue(secondStreetState);
    fireEvent.click(screen.getByRole('button', { name: 'フォールド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, 0));
  });

  it('preserves the GUI settings on CLI reset', async () => {
    localStorage.removeItem('cli-mode-fivecardstud');
    try {
      mockExec.mockResolvedValue(secondStreetState);
      renderWithProviders(<FiveCardStudPage />);
      await screen.findByRole('button', { name: 'CLIモードに切り替え' });
      fireEvent.click(screen.getByText('設定'));
      fireEvent.click(screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）'));
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { cpuMetaAI: true }));
    } finally {
      localStorage.removeItem('cli-mode-fivecardstud');
    }
  });
  it('calls reset command when reset button is clicked', async () => {
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false }));
  });

  it('shows error message when API call fails', async () => {
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('shows muck/show controls and calls muck command', async () => {
    mockExec.mockResolvedValue({ ...showdownState, muckAvailable: true, phase: 5 });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'ショー' })).toBeInTheDocument();
    mockExec.mockClear();
    mockExec.mockResolvedValue(showdownState);
    fireEvent.click(screen.getByRole('button', { name: 'マック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('muck'));
  });

  it('shows rebuy controls and calls rebuy command', async () => {
    const rebuyState: FiveCardStudResponse = {
      ...baseState,
      players: [humanPlayer({ chips: 0 }), cpuPlayer(1)],
      phase: 7,
      message: '',
      rebuyPhaseType: 1,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [1, 0],
    };
    mockExec.mockResolvedValue(rebuyState);
    const { container } = renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());
    const footerContent = screen.getByTestId('game-footer-content');
    const playArea = container.querySelector('.flex-1.overflow-y-auto');
    expect(playArea).not.toBeNull();
    expect(within(footerContent).queryByTestId('rebuy-controls')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('rebuy-controls')).toBeInTheDocument();
    expect(footerContent.querySelector('[data-tutorial="fcs-player-hand"]')).toBeInTheDocument();
    expect(footerContent.querySelector('[data-tutorial="fcs-reset-button"]')).toBeNull();
    expect(playArea?.querySelector('[data-tutorial="fcs-reset-button"]')).toBeInTheDocument();
    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リバイ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('rebuy'));
  });

  it('shows addon controls and toggles cpuMetaAI on reset', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [humanPlayer(), cpuPlayer(1)],
      phase: 7,
      message: '',
      rebuyPhaseType: 2,
      addonChips: 1500,
    });
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('addon-controls')).toBeInTheDocument());

    const metaAICheckbox = screen.getByRole('checkbox', { name: 'メタAI（CPUがプレイスタイルを学習）' });
    fireEvent.click(metaAICheckbox);
    expect(metaAICheckbox).toBeChecked();

    mockExec.mockClear();
    mockExec.mockResolvedValue(initState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: true }));
  });

  it('plays the win celebration when the human wins the pot', async () => {
    mockExec.mockResolvedValue(endHumanWinState);
    renderWithProviders(<FiveCardStudPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the human loses the hand', async () => {
    mockExec.mockResolvedValue(endHumanLossState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    // Outwait the celebration's 400ms delay so a wrongly-fired overlay would be visible.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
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
const kbdCases: [string, unknown[], FiveCardStudResponse][] = [
  ['c', ['call', undefined, undefined, expect.any(Number)], secondStreetWithBetState],
  ['r', ['raise', 20, undefined, expect.any(Number)], secondStreetWithBetState],
  ['k', ['check', undefined, undefined, expect.any(Number)], secondStreetState],
  ['r', ['bet', 20, undefined, expect.any(Number)], secondStreetState],
  ['f', ['fold', undefined, undefined, expect.any(Number)], secondStreetState],
  ['a', ['allin', undefined, undefined, expect.any(Number)], secondStreetState],
];

describe('FiveCardStudPage keyboard shortcuts', () => {
  it.each(kbdCases)('pressing %s dispatches %j', async (key, expected, state) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(state);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(...expected));
  });

  it('ignores check while a bet is outstanding', async () => {
    mockExec.mockResolvedValue(secondStreetWithBetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'k' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('ignores call when there is nothing to call', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'c' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **CUI は fivecardstud.playerStats で VPIP/PFR/3Bet/AF を全員分出しているのに、
  // Web はプレイスタイル名しか出していなかった (#4730)。**同じレスポンスに乗って
  // いる数字が Web だけ捨てられている状態だった。
  it('shows the play-history statistics once hands have been played', async () => {
    const stats = { totalHands: 40, vpip: 25, pfr: 12, threeBet: 5, af: '2.3' };
    mockExec.mockResolvedValue({
      ...secondStreetState,
      players: [humanPlayer(stats), cpuPlayer(1, stats), cpuPlayer(2, stats), cpuPlayer(3, stats)],
    });
    renderWithProviders(<FiveCardStudPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const badges = screen.getAllByTestId('hud-stats');
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0]).toHaveTextContent('25');
  });

  // 逆側。1ハンドも打っていないうちは出さない (既定は totalHands: 0)。
  it('shows no statistics before any hand has been played', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryAllByTestId('hud-stats')).toHaveLength(0);
  });

  // ソッコでは独自の役順位リファレンスを表示する。
  it('shows soko hand ranking when gameKey is soko', async () => {
    mockSokoExec.mockResolvedValue(secondStreetState);
    renderWithProviders(
      <TutorialWrapper gameName="soko" steps={[]}>
        <FiveCardStudPageContent gameKey="soko" />
      </TutorialWrapper>,
    );
    const ranking = await screen.findByTestId('soko-hand-ranking');
    expect(ranking).not.toHaveAttribute('open');
    expect(within(ranking).getByText('役の強さ（強い順）')).not.toBeVisible();
    fireEvent.click(within(ranking).getByText('役一覧'));
    expect(within(ranking).getByText('役の強さ（強い順）')).toBeVisible();
  });

  it('keeps the CPU accordion open on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).toHaveAttribute('open');
    const cpuCards = within(accordion).getAllByText(/^CPU [0-9]+$/);
    expect(cpuCards.length).toBeGreaterThan(0);
    expect(cpuCards[0].parentElement?.parentElement).toHaveClass('sm:grid-cols-3');
    expect(cpuCards[0].parentElement).toHaveClass('sm:mb-0');
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
  });

  // 通常のファイブカードスタッドではソッコ役順位リファレンスを表示しない。
  it('hides soko hand ranking when gameKey is fivecardstud', async () => {
    mockExec.mockResolvedValue(secondStreetState);
    renderWithProviders(<FiveCardStudPage />);
    await waitFor(() => expect(screen.getByTestId('five-card-stud-kbd-shortcuts')).toBeInTheDocument());
    expect(screen.queryByTestId('soko-hand-ranking')).not.toBeInTheDocument();
  });
});

describe('FiveCardStud fixed betting', () => {
  it.each([
    ['bet', 'ベット', secondStreetState, false],
    ['raise', 'レイズ', secondStreetWithBetState, false],
    ['bet', 'ベット', secondStreetState, true],
    ['raise', 'レイズ', secondStreetWithBetState, true],
  ] as const)('sends fixed %s by button or key', async (action, label, state, keyboard) => {
    mockExec.mockResolvedValue({ ...state, fixedBetAmount: 40, allInAllowed: false });
    renderWithProviders(<FiveCardStudPage />);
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

describe('FiveCardStud betting amounts', () => {
  it('sends the entered amount in No Limit', async () => {
    mockExec.mockResolvedValue({
      ...secondStreetWithBetState,
      fixedBetAmount: 0,
      allInAllowed: true,
      bettingLimit: 2,
      maxBetAmount: 0,
    });
    renderWithProviders(<FiveCardStudPage />);
    fireEvent.change(await screen.findByLabelText('ベット額:'), { target: { value: '70' } });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 70, undefined, expect.any(Number)));
  });

  it('uses the fixed amount for a CLI raise without an amount', async () => {
    localStorage.removeItem('cli-mode-fivecardstud');
    try {
      mockExec.mockResolvedValue({ ...secondStreetWithBetState, fixedBetAmount: 40, allInAllowed: false });
      renderWithProviders(<FiveCardStudPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'raise' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 40));
    } finally {
      localStorage.removeItem('cli-mode-fivecardstud');
    }
  });
});

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crazyPineappleApi, irishPokerApi, pineappleApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { PineappleResponse } from '../types/card';
import { HoldemRebuyPhaseType, PineapplePhase } from '../types/phases';
import { PineapplePage } from './PineapplePage';

vi.mock('../components/tutorial/TutorialButton', () => ({ TutorialButton: () => null }));
vi.mock('../providers/TutorialProvider', () => ({
  TutorialProvider: ({
    children,
    config,
  }: {
    children: React.ReactNode;
    config: { steps: { messageKey: string; target: string }[] };
  }) => (
    <div
      data-testid="tutorial-learning-target"
      data-target={config.steps.find((step) => step.messageKey === 'tutorial.learningMode')?.target}
    >
      {children}
    </div>
  ),
}));

vi.mock('../api/gameApi', () => ({
  pineappleApi: { exec: vi.fn() },
  irishPokerApi: { exec: vi.fn() },
  crazyPineappleApi: { exec: vi.fn() },
  actionLogApi: { pineapple: vi.fn(), irishpoker: vi.fn(), crazypineapple: vi.fn() },
}));

const mockExec = vi.mocked(pineappleApi.exec);
const mockIrishExec = vi.mocked(irishPokerApi.exec);
const mockCrazyExec = vi.mocked(crazyPineappleApi.exec);

/** Helper: base human player */
const humanPlayer = (overrides: Partial<import('../types/card').HoldemPlayerData> = {}) => ({
  id: 0,
  isHuman: true,
  cards: [
    { design: 'SPADE' as const, value: 1 },
    { design: 'HEART' as const, value: 13 },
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
  playStyleName: '',
  totalHands: 0,
  vpip: 0,
  pfr: 0,
  threeBet: 0,
  af: '-',
  ...overrides,
});

/** INIT state (phase 0): no players yet */
const initState: PineappleResponse = {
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
  isDiscardPhase: false,
  discardDone: [],
  initialDealCount: 3,
  liveBestHand: '',
};

/** PRE_FLOP (phase 1): human's turn, no outstanding bet */
const preFlopState: PineappleResponse = {
  ...initState,
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  pot: 30,
  dealerIdx: 3,
  currentTurn: 0,
  phase: 1,
  message: 'あなたの番です',
  handCount: 1,
  discardDone: [false, false, false, false],
};

/** Discard phase state */
const discardState: PineappleResponse = {
  ...preFlopState,
  phase: 8,
  isDiscardPhase: true,
  discardDone: [false, true, true, true],
  discardPreviews: [
    { cardIdx: 0, handRank: 1, recommended: true },
    { cardIdx: 1, handRank: 1, recommended: true },
    { cardIdx: 2, handRank: 1, recommended: true },
  ],
  communityCards: [
    { design: 'SPADE', value: 10 },
    { design: 'HEART', value: 5 },
    { design: 'DIAMOND', value: 8 },
  ],
};

/** SHOWDOWN (phase 5) */
const showdownState: PineappleResponse = {
  ...initState,
  players: [
    humanPlayer({
      handName: 'ワンペア',
      currentBet: 0,
      chips: 950,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 13 },
      ],
    }),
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
  dealerIdx: 2,
  currentTurn: -1,
  phase: 5,
  roundResults: [
    { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A, Q, 10', bestHand: [], wonAmount: 0, mucked: false },
    { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
  ],
  message: 'CPU 1 の勝ち',
  handCount: 1,
  discardDone: [true, true, true],
};

beforeEach(() => {
  mockExec.mockResolvedValue(initState);
});

describe('PineapplePage', () => {
  it('sends bet when R is pressed with no open bet', async () => {
    mockExec.mockResolvedValue({ ...preFlopState, lastBet: 0 });
    renderWithProviders(<PineapplePage />);
    await screen.findByRole('button', { name: 'ベット' });
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', expect.any(Number), undefined, 0));
  });

  it('offers check and sends raise by button and R when the bet is matched', async () => {
    const matched = {
      ...preFlopState,
      lastBet: 20,
      players: preFlopState.players.map((p) => (p.isHuman ? { ...p, currentBet: 20 } : p)),
    };
    mockExec.mockResolvedValue(matched);
    renderWithProviders(<PineapplePage />);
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

  it('allows Irish Poker hints to be toggled and persists the game-specific setting', async () => {
    mockIrishExec.mockResolvedValue({
      ...preFlopState,
      initialDealCount: 4,
      phase: PineapplePhase.DISCARD,
      isDiscardPhase: true,
      discardDone: [false, false, false, false],
    });
    renderWithProviders(<PineapplePage variant="irishpoker" />);

    const hintToggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(hintToggle).not.toBeChecked();
    fireEvent.click(hintToggle);

    expect(hintToggle).toBeChecked();
    expect(localStorage.getItem('hint_enabled_irishpoker')).toBe('true');
    expect(await screen.findByTestId('hint-tooltip')).toHaveTextContent('最も弱いカードを捨てましょう');

    fireEvent.click(hintToggle);
    expect(hintToggle).not.toBeChecked();
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();
    expect(localStorage.getItem('hint_enabled_irishpoker')).toBe('false');
  });

  it('uses fixed wager for button and shortcut and blocks all-in', async () => {
    mockExec.mockResolvedValue({ ...preFlopState, lastBet: 40, fixedBetAmount: 40, allInAllowed: false });
    renderWithProviders(<PineapplePage />);
    await screen.findByRole('button', { name: 'レイズ' });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'レイズ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 40, undefined, 0));
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'r' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('raise', 40, undefined, 0));
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'a' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });
  it('shows each CPU its initial hole-card count until that CPU discards', async () => {
    mockCrazyExec.mockResolvedValue({
      ...preFlopState,
      initialDealCount: 3,
      discardDone: [false, false, false, false],
    });
    const firstRender = renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(mockCrazyExec).toHaveBeenCalled());
    expect(firstRender.container.querySelectorAll('img[alt="カード裏面"]').length).toBe(14);
    firstRender.unmount();

    mockCrazyExec.mockResolvedValue({
      ...preFlopState,
      initialDealCount: 3,
      discardDone: [false, true, true, true],
    });
    const secondRender = renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(secondRender.container.querySelectorAll('img[alt="カード裏面"]').length).toBe(11));
  });

  it('shows HUD stats for CPUs with completed hands', async () => {
    mockExec.mockResolvedValue({
      ...preFlopState,
      players: [humanPlayer(), cpuPlayer(1, { totalHands: 1, vpip: 40 })],
    });
    const { container } = renderWithProviders(<PineapplePage />);
    const hudStats = await screen.findByTestId('hud-stats');
    expect(hudStats).toBeInTheDocument();
    expect(container.querySelector('[data-testid="hud-vpip-tendency"]')).toHaveAttribute('data-tendency', 'loose');
  });

  it('uses the Irish Poker initial deal count until CPU discards', async () => {
    mockIrishExec.mockResolvedValue({
      ...preFlopState,
      initialDealCount: 4,
      discardDone: [false, false, false, false],
    });
    const { container } = renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(mockIrishExec).toHaveBeenCalled());
    expect(container.querySelectorAll('img[alt="カード裏面"]').length).toBe(17);
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PineapplePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // **3 枚配って 1 枚捨てる game なので、どの 2 枚を残すかの判断材料が要る。**
  // Omaha は暫定ベストを常時出しているのに Pineapple には無かった (#5488)。
  it('shows the live best hand the server sent', async () => {
    mockExec.mockResolvedValue({
      ...initState,
      players: [humanPlayer(), cpuPlayer(1)],
      liveBestHand: 'fullHouse',
    });
    renderWithProviders(<PineapplePage />);
    const badge = await screen.findByTestId('pineapple-live-besthand-name');
    // キーではなく訳文が出ること。キーのまま出ていたら i18n を素通りしている。
    expect(badge).toHaveTextContent('フルハウス');
    expect(badge).not.toHaveTextContent('fullHouse');
  });

  it('shows no live best hand when the server sent none', async () => {
    mockExec.mockResolvedValue({ ...initState, players: [humanPlayer(), cpuPlayer(1)], liveBestHand: '' });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('pineapple-live-besthand')).not.toBeInTheDocument();
  });

  it('shows phase name "初期化中" for INIT phase', async () => {
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('初期化中')).toBeInTheDocument());
  });

  it('shows pot and the dealer name via playerName (CPU dealer)', async () => {
    mockExec.mockResolvedValue(preFlopState); // dealerIdx 3 → CPU
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText(/ポット:/)).toBeInTheDocument());
    expect(screen.getByText(/ディーラー:/)).toBeInTheDocument();
    // Dealer renders via playerName (CPU 3), not the raw index.
    expect(screen.getAllByText('CPU 3').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Player 3|プレイヤー 3/)).not.toBeInTheDocument();
  });

  it('shows betting controls during pre-flop when it is human turn', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cp-cpu-discard-log')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'チェック' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド' })).toBeInTheDocument();
  });

  it('keeps the hand in the footer and places the discard notice in the play area', async () => {
    mockCrazyExec.mockResolvedValue({
      ...preFlopState,
      phase: PineapplePhase.FLOP,
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
    });
    renderWithProviders(<PineapplePage variant="crazypineapple" />);

    await screen.findByTestId('cp-discard-upcoming-banner');
    const footer = screen.getByTestId('game-footer-content');
    const playArea = footer.parentElement?.previousElementSibling;
    expect(within(footer).getByText('あなたの手札')).toBeInTheDocument();
    expect(within(footer).queryByTestId('cp-discard-upcoming-banner')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('cp-discard-upcoming-banner')).toBeInTheDocument();
  });

  it('shows only the outstanding bet difference as the call amount', async () => {
    mockCrazyExec.mockResolvedValue({
      ...preFlopState,
      lastBet: 35,
      players: [humanPlayer({ currentBet: 15 }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
    });
    renderWithProviders(<PineapplePage variant="crazypineapple" />);

    const callButton = await screen.findByRole('button', { name: /コール.*20チップ/ });
    expect(callButton).toHaveTextContent(/コール\s+（20チップ）/);
  });

  it('does not show a call amount when there is no outstanding bet', async () => {
    mockCrazyExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);

    expect(await screen.findByRole('button', { name: 'チェック' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /コール/ })).not.toBeInTheDocument();
  });

  it('shows only currently usable betting shortcuts on the human turn', async () => {
    mockExec.mockResolvedValue({ ...preFlopState, lastBet: 10 });
    renderWithProviders(<PineapplePage />);
    const panel = await screen.findByTestId('pineapple-kbd-shortcuts');
    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(panel).toHaveTextContent('コール');
    expect(panel).toHaveTextContent('レイズ / ベット');
    expect(panel).not.toHaveTextContent('チェック');
    expect(panel).toHaveTextContent('フォールド');
    expect(panel).toHaveTextContent('オールイン');
  });

  it.each([
    ['opponent turn', { ...preFlopState, currentTurn: 1 }],
    ['discard phase', discardState],
  ])('hides betting shortcuts during %s', async (_name, response) => {
    mockExec.mockResolvedValue(response);
    renderWithProviders(<PineapplePage />);
    const panel = await screen.findByTestId('pineapple-kbd-shortcuts');
    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(panel).not.toHaveTextContent('コール');
    expect(panel).not.toHaveTextContent('チェック');
    expect(panel).not.toHaveTextContent('フォールド');
    expect(panel).not.toHaveTextContent('オールイン');
  });

  it('renders discard controls during discard phase', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    expect(screen.getByText('捨てるカードを選択してください')).toBeInTheDocument();
  });

  it('disables discard candidate buttons while the discard API call is pending', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    mockExec.mockClear();
    const cards = screen.getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') !== null);
    fireEvent.click(cards[0]);
    fireEvent.click(screen.getByRole('button', { name: '1枚捨ててください。' }));
    let resolvePending!: (state: PineappleResponse) => void;
    mockExec.mockReturnValue(
      new Promise((resolve) => {
        resolvePending = resolve;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '確定' }));

    await waitFor(() => expect(cards[0]).toBeDisabled());
    fireEvent.click(cards[0]);
    expect(cards[0]).toHaveAttribute('aria-pressed', 'false');
    expect(cards[1]).toBeDisabled();
    resolvePending(discardState);
    mockExec.mockClear();
  });

  it('announces CPU discards by player name when Crazy Pineapple discard completes', async () => {
    const pending = { ...discardState, discardDone: [false, false, false, false] };
    const completed = { ...discardState, discardDone: [true, true, true, true] };
    mockCrazyExec.mockResolvedValueOnce(pending).mockResolvedValue(completed);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    const cardButton = screen.getAllByRole('button').find((btn) => btn.getAttribute('aria-pressed') !== null);
    expect(cardButton).toBeDefined();
    fireEvent.click(cardButton as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: '1枚捨ててください。' }));
    fireEvent.click(screen.getByRole('button', { name: '確定' }));

    const log = await screen.findByTestId('cp-cpu-discard-log');
    expect(log).toHaveTextContent('CPU 1がディスカードしました');
    expect(log).toHaveTextContent('CPU 2がディスカードしました');
    expect(log).toHaveTextContent('CPU 3がディスカードしました');
  });

  it('allows selecting a card and clicking discard', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    // Discard button should be disabled until a card is selected
    const discardBtn = screen.getByRole('button', { name: '1枚捨ててください。' });
    expect(discardBtn).toBeDisabled();

    // Click the first card
    const cardButtons = screen.getAllByRole('button').filter((btn) => btn.getAttribute('aria-pressed') !== null);
    fireEvent.click(cardButtons[0]);

    // Now discard button should be enabled
    await waitFor(() => expect(discardBtn).not.toBeDisabled());

    // Pressing discard now opens an inline confirm step rather than committing immediately.
    fireEvent.click(discardBtn);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('discard', undefined, { cardIdxs: [0] });
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '確定' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', undefined, { cardIdxs: [0] }));
  });

  it('warns via a live region when clicking past the discard cap', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);

    // Cap is 1 (3 dealt → discard 1). Selecting card 0 reaches the cap; no warning yet.
    fireEvent.click(cardButtons[0]);
    expect(screen.queryByTestId('pn-discard-limit-announce')).not.toBeInTheDocument();

    // Clicking a second, unselected card is over the cap → the warning appears.
    fireEvent.click(cardButtons[1]);
    const announce = await screen.findByTestId('pn-discard-limit-announce');
    expect(announce).toHaveAttribute('role', 'status');
    expect(announce).toHaveAttribute('aria-live', 'polite');
    expect(announce).toHaveTextContent('選択できるのは1枚まで');
  });

  it('describes the discard cap on the hand group and does not warn on normal deselect', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);

    const group = cardButtons[0].parentElement?.parentElement;
    expect(group).toHaveAttribute('aria-describedby', 'pn-discard-limit-desc');
    expect(document.getElementById('pn-discard-limit-desc')).toHaveTextContent('最大1枚');

    // Selecting then deselecting the same card is normal — no warning.
    fireEvent.click(cardButtons[0]);
    fireEvent.click(cardButtons[0]);
    expect(screen.queryByTestId('pn-discard-limit-announce')).not.toBeInTheDocument();
  });

  it('a card click is inert once the confirm step has started', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    // Select the first card and open the confirm step.
    fireEvent.click(cardButtons[0]);
    const discardBtn = screen.getByRole('button', { name: '1枚捨ててください。' });
    await waitFor(() => expect(discardBtn).not.toBeDisabled());
    fireEvent.click(discardBtn);
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();
    // Clicking another card during confirm must not change the selection or
    // dismiss the dialog (consistent with the keyboard behavior).
    fireEvent.click(cardButtons[1]);
    expect(cardButtons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();
  });

  it('keyboard: a number key selects a card and Enter steps through confirm to commit', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    mockExec.mockClear();
    // "1" selects the first hole card.
    fireEvent.keyDown(document.body, { key: '1' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true'));
    // First Enter opens the confirm step without committing.
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('discard', undefined, { cardIdxs: [0] });
    // Second Enter commits the discard.
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', undefined, { cardIdxs: [0] }));
  });

  it('keyboard: Escape deselects a discard candidate', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    fireEvent.keyDown(document.body, { key: '1' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'false'));
  });

  it('keyboard: re-pressing deselects, the 1-card cap blocks a second pick, and empty Enter is a no-op', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    mockExec.mockClear();
    // Select card 0.
    fireEvent.keyDown(document.body, { key: '1' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true'));
    // Crazy Pineapple discards exactly 1, so pressing "2" must not also select card 1.
    fireEvent.keyDown(document.body, { key: '2' });
    expect(cardButtons[1]).toHaveAttribute('aria-pressed', 'false');
    // Re-pressing "1" deselects card 0.
    fireEvent.keyDown(document.body, { key: '1' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'false'));
    // With nothing selected, Enter neither opens the confirm step nor commits.
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(screen.queryByTestId('discard-confirm')).not.toBeInTheDocument();
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('discard', undefined, expect.anything());
  });

  it('keyboard: Escape from the confirm step returns to selection without committing', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: '1' });
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();
    // Number keys are inert while confirming — the selection can't be changed.
    fireEvent.keyDown(document.body, { key: '2' });
    expect(cardButtons[1]).toHaveAttribute('aria-pressed', 'false');
    // Escape backs out of the confirm step; the selection is kept.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('discard-confirm')).not.toBeInTheDocument());
    expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(mockExec).not.toHaveBeenCalledWith('discard', undefined, expect.anything());
  });

  it('previews the kept cards and tentative hand for Irish Poker discard', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    // Discard ♦5 and ♣8, keeping the pair of Aces.
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);

    const preview = await screen.findByTestId('irishpoker-discard-preview');
    // Kept ♠A ♥A + board makes one pair.
    expect(preview).toHaveTextContent('ワンペア');
    expect(preview).toHaveTextContent('比較札');
    expect(screen.getByTestId('irishpoker-discard-preview-announce')).toHaveTextContent('強さ比較に使った札');
  });

  it('labels and announces the two Irish Poker cards as the playable hand after discard', async () => {
    mockIrishExec
      .mockResolvedValueOnce({
        ...discardState,
        initialDealCount: 4,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'HEART', value: 1 },
              { design: 'DIAMOND', value: 5 },
              { design: 'CLOVER', value: 8 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
      })
      .mockResolvedValueOnce({
        ...preFlopState,
        initialDealCount: 4,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'HEART', value: 1 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
        discardDone: [true, true, true, true],
        communityCards: discardState.communityCards,
      });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await screen.findByTestId('discard-controls');
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByTestId('discard-controls').querySelector('button:not(:disabled)') as HTMLButtonElement);
    await screen.findByTestId('discard-confirm');
    fireEvent.click(screen.getByRole('button', { name: '確定' }));

    expect(await screen.findByTestId('irishpoker-playable-hand-label')).toHaveTextContent('プレイに使う手札');
    const live = screen.getByTestId('irishpoker-playable-hand-announce');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('プレイに使う手札');
    expect(live).toHaveTextContent('♠ A');
    expect(live).toHaveTextContent('♥ A');
  });

  // #5490: 残す2枚と役はディスカード確定前の重要なフィードバックなのに、
  // 同じフッター内の上限超過通知 (pn-discard-limit-announce) が aria-live を
  // 持つのに対し、こちらは無音だった。
  it('announces the kept cards and the hand to a screen reader', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        {
          ...discardState.players[0],
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        },
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);

    const live = await screen.findByTestId('irishpoker-discard-preview-announce');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveClass('sr-only');
    // **残す2枚と役の両方を読ませる。** どちらが欠けても選択を確認できない。
    expect(live.textContent).toContain('♠ A');
    expect(live.textContent).toContain('♥ A');
    expect(live.textContent).toContain('♠ A、♥ A');
    expect(live.textContent).toContain('ワンペア');
    const previousLanguage = i18n.language;
    try {
      await i18n.changeLanguage('en');
      expect(live.textContent).toContain('♠ A, ♥ A');
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('separates kept cards in the Pineapple discard announcement', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♦ 7').closest('button') as HTMLButtonElement);

    const live = await screen.findByTestId('cp-discard-preview-announce');
    expect(live.textContent).toContain('♠ A、♥ K');
    expect(live.textContent).not.toContain('listSeparator');
  });

  // 1枚しか選んでいない間は出さない。確定した選択だけを読み上げる。
  it('stays silent until the second discard is chosen', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        {
          ...discardState.players[0],
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        },
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    expect(screen.queryByTestId('irishpoker-discard-preview-announce')).not.toBeInTheDocument();
  });

  it('annotates each remaining Irish Poker card once the first discard is chosen', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    // Choose only the FIRST discard (♦5): a staged preview should appear for each
    // of the three still-selectable cards (the candidate second discards).
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);

    const labels = await screen.findAllByTestId('irishpoker-discard-candidate');
    expect(labels).toHaveLength(3); // one per remaining card, excluding the chosen one
    // Every kept pair (Aces or eights) makes at least one pair with the board.
    for (const label of labels) expect(label).toHaveTextContent('ワンペア');
    // Same category, different pair rank: discarding ♣8 keeps AA and is uniquely strongest.
    expect(
      labels.find((label) => label.parentElement?.querySelector('button img')?.getAttribute('alt') === '♣ 8'),
    ).toHaveTextContent('比較札:');
    expect(await screen.findAllByTestId('irishpoker-discard-recommended')).toHaveLength(1);
    // The preview is attached to original hand index 3 (♣8), the actual card button.
    const secondDiscard = screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement;
    fireEvent.click(secondDiscard);
    expect(secondDiscard).toHaveAttribute('aria-pressed', 'true');
    // The full two-card kept preview is not shown yet (only one card selected).
    expect(await screen.findByTestId('irishpoker-discard-preview')).toHaveTextContent('比較札:');
  });

  it('switches from staged candidates to the kept preview at the second Irish Poker discard', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 2,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 2,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    expect(await screen.findAllByTestId('irishpoker-discard-candidate')).toHaveLength(3);

    // Selecting the second discard hands off to the full kept-cards preview.
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);
    const preview = await screen.findByTestId('irishpoker-discard-preview');
    expect(preview).toHaveTextContent('ツーペア');
    expect(preview).toHaveTextContent('♥ K');
    expect(screen.queryAllByTestId('irishpoker-discard-candidate')).toHaveLength(0);

    // Deselecting one card returns to the staged, per-candidate previews.
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);
    expect(await screen.findAllByTestId('irishpoker-discard-candidate')).toHaveLength(3);
    expect(screen.queryByTestId('irishpoker-discard-preview')).not.toBeInTheDocument();
  });

  it('does not stage Irish Poker candidate previews before any card is chosen', async () => {
    const irishDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
    };
    mockIrishExec.mockResolvedValue(irishDiscardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    // No discard chosen yet → no staged candidate annotations.
    expect(screen.queryByTestId('irishpoker-discard-candidate')).not.toBeInTheDocument();
  });

  it('evaluates the best five when the board has more than three cards', async () => {
    const irishRiverState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      // Five board cards → kept(2) + board(5) = 7, so holdemBestFive picks the best 5.
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
        { design: 'CLOVER', value: 2 },
        { design: 'HEART', value: 9 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        { discardIdx0: 0, discardIdx1: 1, handRank: 1, strengthCards: [], strengthOrder: 1 },
        { discardIdx0: 0, discardIdx1: 2, handRank: 1, strengthCards: [], strengthOrder: 1 },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        { discardIdx0: 1, discardIdx1: 2, handRank: 1, strengthCards: [], strengthOrder: 1 },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(irishRiverState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);
    const preview = await screen.findByTestId('irishpoker-discard-preview');
    expect(preview).toHaveTextContent('ワンペア');
  });

  it('shows kept cards without a hand badge when the board is too small to evaluate', async () => {
    const irishNoBoardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [], // fewer than 3 board cards → no hand can be formed
      discardDone: [false, true, true, true],
    };
    mockIrishExec.mockResolvedValue(irishNoBoardState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    fireEvent.click(screen.getByAltText('♣ 8').closest('button') as HTMLButtonElement);
    const preview = await screen.findByTestId('irishpoker-discard-preview');
    // Kept cards are shown, but no tentative-hand badge.
    expect(preview).toHaveTextContent('残す札');
    expect(preview).not.toHaveTextContent('暫定役');
  });

  it('does not show the Irish Poker discard preview outside the discard phase', async () => {
    mockIrishExec.mockResolvedValue({ ...preFlopState, initialDealCount: 4 });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    expect(screen.queryByTestId('irishpoker-discard-preview')).not.toBeInTheDocument();
  });

  it('shows the Irish Poker discard-upcoming banner during the flop bet phase', async () => {
    // phase 2 = FLOP betting round; Irish Poker discards two cards afterwards.
    mockIrishExec.mockResolvedValue({ ...preFlopState, phase: 2, initialDealCount: 4 });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('cp-discard-upcoming-banner')).toBeInTheDocument());
    expect(screen.getByTestId('cp-discard-upcoming-banner')).toHaveTextContent(
      'フロップベット終了後にカードを2枚捨てます',
    );
  });

  it('does not show the Irish Poker discard-upcoming banner outside the flop bet phase', async () => {
    // preFlopState is phase 1 (PRE_FLOP), before the flop betting round.
    mockIrishExec.mockResolvedValue({ ...preFlopState, initialDealCount: 4 });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    expect(screen.queryByTestId('cp-discard-upcoming-banner')).not.toBeInTheDocument();
  });

  it('does not show the discard-upcoming banner for the plain Pineapple variant during the flop', async () => {
    // Plain Pineapple discards before the flop, so no forewarning banner applies.
    mockExec.mockResolvedValue({ ...preFlopState, phase: 2 });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    expect(screen.queryByTestId('cp-discard-upcoming-banner')).not.toBeInTheDocument();
  });

  it('annotates each Crazy Pineapple hole card with the keep-hand if discarded', async () => {
    const crazyDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
    };
    mockCrazyExec.mockResolvedValue(crazyDiscardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const labels = screen.getAllByTestId('cp-discard-candidate');
    expect(labels).toHaveLength(3); // one per hole card
    // Each keep makes at least a pair (Aces or fives), so a hand name is shown.
    expect(labels[0]).toHaveTextContent('ワンペア');
  });

  it('flags the single optimal Crazy Pineapple discard with a recommended badge', async () => {
    // hole 10♠ 10♥ 2♦, board 10♣ 5♥ 8♦.
    // Discard 2♦ → keep 10♠ 10♥ → three tens (best). The two 10-discards only
    // leave a pair of tens, so only the 2♦ discard is recommended.
    const crazyDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 10 },
            { design: 'HEART', value: 10 },
            { design: 'DIAMOND', value: 2 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'CLOVER', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        { cardIdx: 0, handRank: 1, recommended: false },
        { cardIdx: 1, handRank: 1, recommended: false },
        { cardIdx: 2, handRank: 3, recommended: true },
      ],
    };
    mockCrazyExec.mockResolvedValue(crazyDiscardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const badges = screen.getAllByTestId('cp-discard-recommended');
    expect(badges).toHaveLength(1); // only the strongest keep is recommended
    expect(badges[0]).toHaveTextContent('おすすめ');
    // The recommended card (3rd, discarding 2♦) keeps three of a kind.
    const labels = screen.getAllByTestId('cp-discard-candidate');
    expect(labels[2]).toHaveTextContent('スリーカード');
  });

  it('flags every tied-best Crazy Pineapple discard as recommended', async () => {
    // hole A♠ A♥ 5♦, board 10♠ 5♥ 8♦. Every discard leaves exactly one pair,
    // so all three tie for the best rank and all get the badge.
    const crazyDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        { cardIdx: 0, handRank: 1, recommended: true },
        { cardIdx: 1, handRank: 1, recommended: true },
        { cardIdx: 2, handRank: 1, recommended: true },
      ],
    };
    mockCrazyExec.mockResolvedValue(crazyDiscardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    expect(screen.getAllByTestId('cp-discard-recommended')).toHaveLength(3);
  });

  it('uses the server recommended flag for Crazy Pineapple badges', async () => {
    const serverRecommendationState: PineappleResponse = {
      ...discardState,
      discardPreviews: [
        { cardIdx: 0, handRank: 3, recommended: false },
        { cardIdx: 1, handRank: 1, recommended: true },
        { cardIdx: 2, handRank: 9, recommended: false },
      ],
    };
    mockCrazyExec.mockResolvedValue(serverRecommendationState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const labels = screen.getAllByTestId('cp-discard-candidate');
    expect(screen.getAllByTestId('cp-discard-recommended')).toHaveLength(1);
    expect(labels[1].previousElementSibling).toHaveClass('ring-2', 'ring-ds-info');
    expect(labels[0].previousElementSibling).not.toHaveClass('ring-ds-info');
    expect(labels[2].previousElementSibling).not.toHaveClass('ring-ds-info');
  });

  it('shows server discard previews during Crazy Pineapple flop betting', async () => {
    mockCrazyExec.mockResolvedValue({
      ...preFlopState,
      phase: PineapplePhase.FLOP,
      isDiscardPhase: false,
      players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardPreviews: [
        { cardIdx: 0, handRank: 1, recommended: false },
        { cardIdx: 1, handRank: 1, recommended: false },
        { cardIdx: 2, handRank: 3, recommended: true },
      ],
    });
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getAllByTestId('cp-discard-candidate')).toHaveLength(3));
    expect(screen.getAllByTestId('cp-discard-recommended')).toHaveLength(1);
    expect(screen.getAllByTestId('cp-discard-candidate')[2]).toHaveTextContent('スリーカード');
  });

  it('shows no Crazy Pineapple recommended badge when the board is too small', async () => {
    const crazyNoBoardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [],
      discardDone: [false, true, true, true],
      discardPreviews: [],
    };
    mockCrazyExec.mockResolvedValue(crazyNoBoardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    expect(screen.queryByTestId('cp-discard-recommended')).not.toBeInTheDocument();
  });

  it('shows candidate labels and a recommended badge for the plain Pineapple variant with a board', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const candidates = screen.getAllByTestId('cp-discard-candidate');
    expect(candidates.length).toBeGreaterThan(0);
    const candidate = candidates[0];
    const button = candidate.closest('div')?.querySelector('button');
    expect(candidate.id).toBeTruthy();
    expect(button).toHaveAttribute('aria-describedby', expect.stringContaining(candidate.id));
    expect(button).toHaveAttribute('aria-describedby', expect.stringContaining('pn-discard-limit-desc'));
    expect(screen.getAllByTestId('cp-discard-recommended').length).toBeGreaterThan(0);
  });

  it('omits Crazy Pineapple candidate labels when the board is too small to evaluate', async () => {
    const crazyNoBoardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [], // keep(2) + board(0) < 5 → no hand can be evaluated
      discardDone: [false, true, true, true],
      discardPreviews: [],
    };
    mockCrazyExec.mockResolvedValue(crazyNoBoardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    expect(screen.queryByTestId('cp-discard-candidate')).not.toBeInTheDocument();
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('cp-discard-candidate-'),
    );
  });

  it('does not show Crazy Pineapple candidate labels outside the discard phase', async () => {
    mockCrazyExec.mockResolvedValue({ ...preFlopState, initialDealCount: 3 });
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    expect(screen.queryByTestId('cp-discard-candidate')).not.toBeInTheDocument();
  });

  it('does not show the Irish Poker discard preview for the Pineapple variant', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const cardButtons = screen.getAllByRole('button').filter((btn) => btn.getAttribute('aria-pressed') !== null);
    fireEvent.click(cardButtons[0]);
    expect(screen.queryByTestId('irishpoker-discard-preview')).not.toBeInTheDocument();
  });

  it('cancels the discard confirm step and returns to selection', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    mockExec.mockClear(); // isolate from prior tests' discard calls (beforeEach doesn't clear history)

    const cardButtons = screen.getAllByRole('button').filter((btn) => btn.getAttribute('aria-pressed') !== null);
    fireEvent.click(cardButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: '1枚捨ててください。' }));
    expect(screen.getByTestId('discard-confirm')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    // Back to selection; nothing discarded.
    expect(screen.queryByTestId('discard-confirm')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1枚捨ててください。' })).toBeInTheDocument();
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('discard', undefined, { cardIdxs: [0] });
  });

  it('shows round results during showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('ワンペア')).toBeInTheDocument());
  });

  it('highlights the winning best-5 cards at showdown', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('ワンペア')).toBeInTheDocument());
    // 2 hole + 3 board cards form the best 5.
    expect(screen.getAllByTestId('pn-best5-card').length).toBe(5);
  });

  it('does not highlight best-5 when the human has folded', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      players: [
        humanPlayer({ handName: 'ワンペア', folded: true, cards: showdownState.players[0].cards }),
        showdownState.players[1],
        showdownState.players[2],
      ],
    });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('ツーペア')).toBeInTheDocument());
    expect(screen.queryByTestId('pn-best5-card')).not.toBeInTheDocument();
  });

  it('shows reset button and triggers reset flow', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());

    const resetBtn = screen.getByRole('button', { name: 'リセット' });
    expect(resetBtn).toBeInTheDocument();
    fireEvent.click(resetBtn);
    expect(screen.getByText('本当にゲームをリセットしますか？')).toBeInTheDocument();
  });

  it('wraps settings in collapsible details element', async () => {
    mockExec.mockResolvedValue(preFlopState);
    const { container } = renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByText('あなたの手札')).toBeInTheDocument());
    const allSummaries = container.querySelectorAll('details summary');
    const settingsSummary = Array.from(allSummaries).find((s) => s.textContent?.includes('設定'));
    expect(settingsSummary).toBeTruthy();
  });

  it('shows 次のゲーム at game-end and fires reset directly (no confirm)', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuMetaAI: false }));
    expect(screen.queryByRole('button', { name: '確認' })).not.toBeInTheDocument();
  });

  // The settings toggles are wrapped in a 44px-tall <label> so the whole row is
  // a tap target (DESIGN.md Interactive Element Minimum Size, issue #4368).
  // Clicking the label's *text* must therefore flip the checkbox -- that is the
  // behaviour the tap target buys, and it was previously untested here.
  describe('settings toggles are driven by their full label row', () => {
    it.each(['ラーニングモード', 'ヒント表示', 'メタAI（CPUがプレイスタイルを学習）'])('toggles %s', async (label) => {
      mockExec.mockResolvedValue(preFlopState);
      renderWithProviders(<PineapplePage />);
      const box = await waitFor(() => screen.getByLabelText(label) as HTMLInputElement);
      const before = box.checked;
      fireEvent.click(screen.getByText(label));
      expect((screen.getByLabelText(label) as HTMLInputElement).checked).toBe(!before);
    });
  });

  it('recommends the Irish discard only when one candidate is strictly better', async () => {
    const st: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        {
          ...discardState.players[0],
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 1 },
            { design: 'DIAMOND', value: 5 },
            { design: 'CLOVER', value: 8 },
          ],
        },
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 2,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(st);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    // Throw ♠A first. Then throwing ♥A keeps 5♦8♣, which pairs BOTH board cards
    // (two pair) -- strictly better than the one pair either other choice leaves.
    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    const badges = await screen.findAllByTestId('irishpoker-discard-recommended');
    expect(badges).toHaveLength(1);
  });

  it('stays silent when rank cannot separate the Irish candidates', async () => {
    const st: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        {
          ...discardState.players[0],
          cards: [
            { design: 'DIAMOND', value: 5 },
            { design: 'SPADE', value: 8 },
            { design: 'HEART', value: 8 },
            { design: 'CLOVER', value: 8 },
          ],
        },
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'CLOVER', value: 8 }],
          strengthOrder: 1,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(st);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    // Throwing ♦5 leaves three equivalent candidates: each keeps two eights and
    // the board's eight, so all have exactly the same trips and kickers.
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);
    await screen.findAllByTestId('irishpoker-discard-candidate');
    expect(screen.queryAllByTestId('irishpoker-discard-recommended')).toHaveLength(0);
  });

  it('compares Irish candidates by kickers within the same hand category', async () => {
    const st: PineappleResponse = {
      ...discardState,
      initialDealCount: 4,
      players: [
        humanPlayer({
          cards: [
            { design: 'DIAMOND', value: 5 },
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 13 },
            { design: 'CLOVER', value: 12 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'SPADE', value: 8 },
        { design: 'HEART', value: 8 },
        { design: 'DIAMOND', value: 10 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        {
          discardIdx0: 0,
          discardIdx1: 1,
          handRank: 1,
          strengthCards: [{ design: 'HEART', value: 13 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 0,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 1,
          discardIdx1: 2,
          handRank: 1,
          strengthCards: [{ design: 'DIAMOND', value: 5 }],
          strengthOrder: 1,
        },
        {
          discardIdx0: 1,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
        {
          discardIdx0: 2,
          discardIdx1: 3,
          handRank: 1,
          strengthCards: [{ design: 'SPADE', value: 1 }],
          strengthOrder: 2,
        },
      ],
    };
    mockIrishExec.mockResolvedValue(st);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♦ 5').closest('button') as HTMLButtonElement);

    const candidates = await screen.findAllByTestId('irishpoker-discard-candidate');
    expect(candidates).toHaveLength(3);
    expect(candidates.every((candidate) => candidate.textContent?.includes('ワンペア'))).toBe(true);
    const winner = candidates.find((candidate) => candidate.textContent?.includes('♠ A'));
    expect(winner).toBeDefined();
    if (!winner) throw new Error('Expected a kicker comparison containing the ace');
    expect(winner).toHaveTextContent('♠ A');
    expect(winner.closest('div')?.querySelector('button')).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining(winner.id),
    );
    const recommendation = await screen.findAllByTestId('irishpoker-discard-recommended');
    expect(recommendation).toHaveLength(1);
    expect(recommendation[0].parentElement?.querySelector('button img')).toHaveAttribute('alt', '♣ Q');
  });
  it('announces the chosen Crazy Pineapple discard candidate and recommendation status to a screen reader', async () => {
    const crazyDiscardState: PineappleResponse = {
      ...discardState,
      initialDealCount: 3,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 10 },
            { design: 'HEART', value: 10 },
            { design: 'DIAMOND', value: 2 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
      communityCards: [
        { design: 'CLOVER', value: 10 },
        { design: 'HEART', value: 5 },
        { design: 'DIAMOND', value: 8 },
      ],
      discardDone: [false, true, true, true],
      discardPreviews: [
        { cardIdx: 0, handRank: 1, recommended: false },
        { cardIdx: 1, handRank: 1, recommended: false },
        { cardIdx: 2, handRank: 3, recommended: true },
      ],
    };
    mockCrazyExec.mockResolvedValue(crazyDiscardState);
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    const live = screen.getByTestId('cp-discard-preview-announce');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toBeEmptyDOMElement();

    // Select the recommended discard (index 2: 2♦)
    fireEvent.click(screen.getByAltText('♦ 2').closest('button') as HTMLButtonElement);

    await waitFor(() => expect(live).toHaveTextContent('スリーカード'));
    expect(live).toHaveClass('sr-only');
    expect(live.textContent).toContain('スリーカード');
    expect(live.textContent).toContain('おすすめ');
    expect(live.textContent).toContain('♦ 2');
    expect(live.textContent).toContain('♠ 10');
    expect(live.textContent).toContain('♥ 10');

    // Re-selecting toggles it off
    fireEvent.click(screen.getByAltText('♦ 2').closest('button') as HTMLButtonElement);
    expect(screen.getByTestId('cp-discard-preview-announce')).toBeEmptyDOMElement();

    // Select a non-recommended discard (index 1: 10♥)
    fireEvent.click(screen.getByAltText('♥ 10').closest('button') as HTMLButtonElement);
    const live2 = await screen.findByTestId('cp-discard-preview-announce');
    expect(live2.textContent).toContain('ワンペア');
    expect(live2.textContent).toContain('♥ 10');
    expect(live2.textContent).toContain('♠ 10');
    expect(live2.textContent).toContain('♦ 2');
    expect(live2.textContent).toContain('残すカード: ♠ 10、♦ 2');
    expect(live2.textContent).not.toContain('残すカード: ♠ 10、♥ 10、♦ 2');
    expect(live2.textContent).not.toContain('おすすめ');
    // A key looked up in the wrong namespace comes back as the identifier itself,
    // which would still satisfy every assertion above except this one.
    expect(live2.textContent).not.toContain('cpPreviewAria');
  });

  it('omits the selected discard preview when the server provides no candidate', async () => {
    mockCrazyExec.mockResolvedValue({ ...discardState, discardPreviews: [] });
    renderWithProviders(<PineapplePage variant="crazypineapple" />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);

    expect(screen.getByTestId('cp-discard-preview-announce')).toBeEmptyDOMElement();
  });

  // 複数枚のカードを捨てるゲーム（Irish Poker 等）の場合のみ、選択枚数カウントを表示する。
  it('renders discard-count when discardCount is greater than one', async () => {
    mockExec.mockResolvedValue({ ...discardState, initialDealCount: 4 });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-count')).toBeInTheDocument());
  });

  it('does not render discard-count when discardCount is one', async () => {
    mockExec.mockResolvedValue(discardState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('discard-controls')).toBeInTheDocument());
    expect(screen.queryByTestId('discard-count')).not.toBeInTheDocument();
  });

  // ショーダウン時にマックが選択可能な場合のみ、マック／ショー操作ボタンを表示する。
  it('renders muck-controls when isMuckPhase is true', async () => {
    mockExec.mockResolvedValue({ ...showdownState, muckAvailable: true });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('muck-controls')).toBeInTheDocument());
  });

  it('does not render muck-controls when muckAvailable is false', async () => {
    mockExec.mockResolvedValue(showdownState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('muck-controls')).not.toBeInTheDocument();
  });

  // リバイフェーズの場合のみ、リバイ購入・スキップの操作ボタンを表示する。
  it('renders rebuy-controls when isRebuyPhase is true', async () => {
    mockExec.mockResolvedValue({
      ...initState,
      phase: PineapplePhase.REBUY,
      rebuyPhaseType: HoldemRebuyPhaseType.REBUY,
      rebuyChips: 1000,
      rebuyMaxCount: 3,
      rebuyCounts: [0, 0, 0, 0],
    });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('rebuy-controls')).toBeInTheDocument());
  });

  it('does not render rebuy-controls outside rebuy phase', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('rebuy-controls')).not.toBeInTheDocument();
  });

  // アドオンフェーズの場合のみ、アドオン購入・スキップの操作ボタンを表示する。
  it('renders addon-controls when isAddonPhase is true', async () => {
    mockExec.mockResolvedValue({
      ...initState,
      phase: PineapplePhase.REBUY,
      rebuyPhaseType: HoldemRebuyPhaseType.ADDON,
      addonChips: 2000,
    });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('addon-controls')).toBeInTheDocument());
  });

  it('does not render addon-controls outside addon phase', async () => {
    mockExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('addon-controls')).not.toBeInTheDocument();
  });

  it('shows Irish equity in a collapsible panel without learning mode when values exist', async () => {
    mockIrishExec.mockResolvedValue({
      ...preFlopState,
      equity: { winProbability: 0.42, handOdds: [] },
      potOdds: 30,
    });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.getByText('ベット判断の情報')).toBeInTheDocument();
    fireEvent.click(screen.getByText('ベット判断の情報'));
    expect(screen.getByTestId('equity-display')).toBeInTheDocument();
    expect(screen.getByTestId('equity-display')).toBeVisible();
    expect(screen.queryByTestId('learning-mode-toggle')).not.toBeInTheDocument();
    expect(screen.getByTestId('tutorial-learning-target')).toHaveAttribute(
      'data-target',
      '[data-tutorial="pn-betting-info"]',
    );
  });

  it.each(['pineapple', 'crazypineapple'] as const)(
    'keeps learning mode and its tutorial target for %s',
    async (variant) => {
      const api = variant === 'pineapple' ? mockExec : mockCrazyExec;
      api.mockResolvedValue(preFlopState);
      renderWithProviders(<PineapplePage variant={variant} />);
      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());
      expect(screen.getByTestId('tutorial-learning-target')).toHaveAttribute(
        'data-target',
        '[data-tutorial="pn-learning-mode"]',
      );
    },
  );

  it.each(['pineapple', 'crazypineapple'] as const)(
    'shows equity in learning mode for %s when values exist',
    async (variant) => {
      const api = variant === 'pineapple' ? mockExec : mockCrazyExec;
      api.mockResolvedValue({
        ...preFlopState,
        equity: { winProbability: 0.42, handOdds: [] },
        potOdds: 30,
      });
      renderWithProviders(<PineapplePage variant={variant} />);

      await waitFor(() => expect(screen.getByTestId('learning-mode-toggle')).toBeInTheDocument());
      expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
      fireEvent.click(screen.getByLabelText('ラーニングモード'));
      expect(screen.getByTestId('equity-display')).toBeInTheDocument();
    },
  );

  it('does not show Irish equity values when they are unavailable', async () => {
    mockIrishExec.mockResolvedValue(preFlopState);
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.getByText('ベット判断の情報')).toBeInTheDocument();
    expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
  });

  it('does not show Irish equity when pot odds are unavailable', async () => {
    mockIrishExec.mockResolvedValue({
      ...preFlopState,
      equity: { winProbability: 0.42, handOdds: [] },
      potOdds: undefined,
    });
    renderWithProviders(<PineapplePage variant="irishpoker" />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.getByText('ベット判断の情報')).toBeInTheDocument();
    expect(screen.queryByTestId('equity-display')).not.toBeInTheDocument();
  });
  it.each([
    ['pineapple', mockExec],
    ['crazypineapple', mockCrazyExec],
    ['irishpoker', mockIrishExec],
  ] as const)('preserves GUI settings on CLI reset for %s', async (variant, api) => {
    localStorage.removeItem(`cli-mode-${variant}`);
    try {
      api.mockResolvedValue(preFlopState);
      renderWithProviders(<PineapplePage variant={variant} />);
      await screen.findByRole('button', { name: 'CLIモードに切り替え' });
      fireEvent.click(screen.getByText('設定'));
      if (variant !== 'irishpoker') fireEvent.click(screen.getByLabelText('メタAI（CPUがプレイスタイルを学習）'));
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() =>
        expect(api).toHaveBeenLastCalledWith('reset', undefined, { cpuMetaAI: variant !== 'irishpoker' }),
      );
    } finally {
      localStorage.removeItem(`cli-mode-${variant}`);
    }
  });
  it('shows settings in CLI and keeps a changed setting when returning to GUI', async () => {
    localStorage.clear();
    renderWithProviders(<PineapplePage />);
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

describe('PineapplePage win celebration', () => {
  it('celebrates when the human wins the round', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 6,
      gameEndFlag: true,
      roundResults: [
        { playerIdx: 0, handRank: 2, handName: 'ツーペア', kickers: 'A', bestHand: [], wonAmount: 200, mucked: false },
        { playerIdx: 1, handRank: 1, handName: 'ワンペア', kickers: '8', bestHand: [], wonAmount: 0, mucked: false },
      ],
    });
    renderWithProviders(<PineapplePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins the round', async () => {
    mockExec.mockResolvedValue({
      ...showdownState,
      phase: 6,
      gameEndFlag: true,
      roundResults: [
        { playerIdx: 0, handRank: 1, handName: 'ワンペア', kickers: 'A', bestHand: [], wonAmount: 0, mucked: false },
        { playerIdx: 1, handRank: 2, handName: 'ツーペア', kickers: '8', bestHand: [], wonAmount: 200, mucked: false },
      ],
    });
    renderWithProviders(<PineapplePage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { karnoffelApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, KarnoffelHandResult, KarnoffelPlayer, KarnoffelResponse } from '../types/card';
import { KarnoffelPhase } from '../types/phases';
import { KarnoffelPage } from './KarnoffelPage';

vi.mock('../api/gameApi', () => ({
  karnoffelApi: { exec: vi.fn() },
  actionLogApi: { karnoffel: vi.fn() },
}));

const mobileState = { isMobile: false, breakpoint: 'largeDesktop' as 'mobile' | 'desktop' | 'largeDesktop' };
vi.mock('../hooks/useCardDimensions', () => ({
  useCardDimensions: () => ({ cardWidth: 40, isMobile: mobileState.isMobile }),
  useIsMobile: () => mobileState.isMobile,
  useBreakpoint: () => mobileState.breakpoint,
}));

const mockExec = vi.mocked(karnoffelApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<KarnoffelPlayer>): KarnoffelPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 3,
    cards: isHuman ? [card('SPADE', 13), card('HEART', 11), card('CLOVER', 6)] : [],
    upCard: card('HEART', 3 + id),
    tricksWon: 0,
    isDealer: id === 3,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function result(overrides?: Partial<KarnoffelHandResult>): KarnoffelHandResult {
  return { winnerTeam: 0, tricks: [3, 1], chosenSuit: 3, ...overrides };
}

function makeState(overrides?: Partial<KarnoffelResponse>): KarnoffelResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: KarnoffelPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    dealerIdx: 3,
    chosenSuit: 3,
    trick: [],
    validPlays: [0, 1, 2],
    trickLeaderIdx: 0,
    trickNumber: 0,
    teamTricks: [0, 0],
    handsWon: [0, 0],
    lastResult: null,
    tricksToWin: 3,
    handSize: 5,
    targetHands: 3,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    config: { targetHands: 3 },
    ...overrides,
  };
}

/** The hand-card buttons, in order. */
function handButtons() {
  return screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
}

describe('KarnoffelPage', () => {
  it('renders the game message inside the footer message region', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message' }));
    renderWithProviders(<KarnoffelPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage.querySelector('[role="status"], [role="alert"]')).toHaveTextContent('Footer message');
  });

  it('renders the game message in the play area on mobile', async () => {
    mobileState.isMobile = true;
    mockExec.mockResolvedValue(makeState({ message: 'Mobile message' }));
    renderWithProviders(<KarnoffelPage />);

    const messageText = await screen.findByText('Mobile message');
    const message = messageText.closest('[role="status"]');
    expect(message).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    expect(message?.closest('footer')).not.toBeInTheDocument();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mobileState.isMobile = false;
    mobileState.breakpoint = 'largeDesktop';
    mockExec.mockResolvedValue(makeState());
  });

  it('keeps reference details closed and places the seat, trick, and CPU panels by breakpoint', async () => {
    mobileState.isMobile = true;
    const { unmount } = renderWithProviders(<KarnoffelPage />);
    await screen.findByTestId('karnoffel-scores');
    const details = screen.getAllByText(/切札の決め方|序列/).map((summary) => summary.closest('details'));
    expect(details).toHaveLength(2);
    for (const detail of details) expect(detail).not.toHaveAttribute('open');
    expect(screen.getByTestId('karnoffel-ladder')).not.toBeVisible();
    expect(screen.getByTestId('karnoffel-chosen-note')).not.toBeVisible();
    expect(screen.getByTestId('karnoffel-ladder-summary')).toHaveTextContent('序列');
    expect(screen.getByTestId('karnoffel-chosen-note-summary')).toHaveTextContent('切札の決め方');
    const settings = screen.getByText('設定', { exact: true }).closest('details');
    expect(screen.getByTestId('karnoffel-settings-summary')).toHaveTextContent('設定');
    expect(settings).not.toHaveAttribute('open');
    expect(screen.getByLabelText('目標局数')).not.toBeVisible();
    const cpuAccordion = screen.getByTestId('cpu-accordion');
    expect(cpuAccordion).not.toHaveAttribute('open');
    const players = screen.getAllByTestId('karnoffel-player');
    expect(players).toHaveLength(4);
    const humanPlayer = screen.getByTestId('karnoffel-human-player');
    expect(screen.getByText('プレイヤー', { exact: true })).toBeVisible();
    expect(screen.getByTestId('karnoffel-players')).toContainElement(humanPlayer);
    expect(humanPlayer).toContainElement(players[0]);
    expect(cpuAccordion).not.toContainElement(players[0]);
    expect(players[0]).toBeVisible();
    for (const player of players.slice(1)) {
      expect(cpuAccordion).toContainElement(player);
      expect(player).not.toBeVisible();
    }

    unmount();
    mobileState.isMobile = false;
    mobileState.breakpoint = 'largeDesktop';
    mockExec.mockResolvedValueOnce(makeState({ trick: [card('HEART', 5)] }));
    renderWithProviders(<KarnoffelPage />);
    await screen.findByTestId('karnoffel-scores');
    const referenceDetails = [
      screen.getByText('設定', { exact: true }).closest('details'),
      screen.getByTestId('karnoffel-chosen-note-summary').closest('details'),
      screen.getByTestId('karnoffel-ladder-summary').closest('details'),
    ];
    expect(referenceDetails).toHaveLength(3);
    for (const detail of referenceDetails) expect(detail).not.toHaveAttribute('open');
    expect(screen.getByTestId('karnoffel-ladder')).not.toBeVisible();
    expect(screen.getByTestId('karnoffel-chosen-note')).not.toBeVisible();
    const row = screen.getByTestId('karnoffel-seat-trick-row');
    const humanSeat = screen.getByTestId('karnoffel-human-player');
    const trick = screen.getByTestId('karnoffel-trick');
    const desktopAccordion = screen.getByTestId('cpu-accordion');
    expect(row).toHaveClass('flex', 'flex-wrap', 'items-start', 'gap-4');
    expect(row).toContainElement(humanSeat);
    expect(row).toContainElement(trick);
    expect(humanSeat.compareDocumentPosition(trick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(desktopAccordion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('cpu-accordion')).toHaveAttribute('open');
    for (const player of screen.getAllByTestId('karnoffel-player')) expect(player).toBeVisible();
    expect(
      screen.getAllByTestId('karnoffel-player').filter((player) => desktopAccordion.contains(player)),
    ).toHaveLength(3);

    cleanup();
    mobileState.breakpoint = 'desktop';
    mockExec.mockResolvedValueOnce(makeState({ trick: [card('HEART', 5)] }));
    renderWithProviders(<KarnoffelPage />);
    await screen.findByTestId('karnoffel-scores');
    const smallSeat = screen.getByTestId('karnoffel-human-player');
    const smallAccordion = screen.getByTestId('cpu-accordion');
    const smallTrick = screen.getByTestId('karnoffel-trick');
    expect(smallSeat).toHaveClass('grid-cols-2');
    expect(screen.getByTestId('karnoffel-human-player')).not.toHaveClass('grid-cols-4');
    expect(smallSeat.compareDocumentPosition(smallAccordion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(smallAccordion.compareDocumentPosition(smallTrick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('karnoffel-seat-trick-row')).not.toBeInTheDocument();
  });

  it('resets on mount', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the active target and applies the selected target on reset', async () => {
    renderWithProviders(<KarnoffelPage />);
    await screen.findByTestId('karnoffel-scores');
    expect(screen.getByTestId('karnoffel-scores')).toHaveTextContent('3局先取');

    fireEvent.change(screen.getByLabelText('目標局数'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { targetHands: 5 } }));
  });

  // **切札は表向きの4枚のうち最も低い札が決める。**「最後の1枚をめくる」ではない。
  it('explains how the chosen suit was picked', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('karnoffel-chosen-note')).toBeInTheDocument());
    expect(screen.getByTestId('karnoffel-chosen-note')).toHaveTextContent('表向きに配られた4枚のうち最も低い札');
    expect(screen.getByTestId('karnoffel-chosen')).toHaveTextContent('♥');
  });

  // **序列が普通と違うので常時表示する。**悪魔の特殊性は文章でしか伝わらない。
  it('shows the irregular ranking with the devil rule', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('karnoffel-ladder')).toBeInTheDocument());
    const ladder = screen.getByTestId('karnoffel-ladder');
    expect(ladder).toHaveTextContent('J（カルニッフェル）');
    expect(ladder).toHaveTextContent('7（悪魔・リード時のみ）');
    expect(ladder).toHaveTextContent('6（法王）');
    // **部分切札の負け方も出す。**
    expect(ladder).toHaveTextContent('3はKに、4はK・Qに、5は絵札すべてに負けます');
    expect(ladder).toHaveTextContent('追随して出した7はあらゆる札に負けます');

    const text = ladder.textContent ?? '';
    expect(text.indexOf('J（カルニッフェル）')).toBeLessThan(text.indexOf('7（悪魔'));
  });

  // **表向きの札は全員ぶん見える。**切札の根拠がそこにある。
  it('shows every seat face-up card', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getAllByTestId('karnoffel-player')).toHaveLength(4));
    for (const player of screen.getAllByTestId('karnoffel-player')) {
      expect(player).toHaveTextContent('表');
    }
  });

  it('keeps hidden-hand labels on one line for CPU players without visible cards', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getAllByTestId('karnoffel-player')).toHaveLength(4));
    const cpuPlayers = screen.getAllByTestId('karnoffel-player').slice(1);
    expect(cpuPlayers).toHaveLength(3);
    cpuPlayers.forEach((player) => {
      expect(player.querySelector('span.whitespace-nowrap')).toBeInTheDocument();
    });
  });

  it('plays exactly one card', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons()[1]);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 1 }));
  });

  it('keeps the play instruction out of the footer while the phase message remains visible', async () => {
    renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByRole('button', { name: '出す' })).toBeInTheDocument();
    expect(screen.queryByTestId('karnoffel-play-notice')).not.toBeInTheDocument();
  });

  // その一つの制限はサーバーが決める。
  it('disables cards the server did not list as playable', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [1, 2] }));
    renderWithProviders(<KarnoffelPage />);
    await screen.findByRole('button', { name: '出す' });

    const hand = handButtons();
    expect(hand[0]).toBeDisabled();
    expect(hand[1]).toBeEnabled();
    expect(hand[2]).toBeEnabled();
  });

  it('exposes hand selection and turn legality accessibly', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [1, 2] }));
    renderWithProviders(<KarnoffelPage />);
    await screen.findByRole('button', { name: '出す' });

    const hand = handButtons();
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[0]).toHaveAccessibleName(/この手番には出せません/);
    expect(hand[1]).toHaveAttribute('aria-pressed', 'false');
    expect(hand[1]).toHaveAccessibleName(/この手番に出せます/);

    fireEvent.click(hand[1]);
    expect(hand[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('only describes turn legality during the human play phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KarnoffelPhase.HAND_END, validPlays: [1] }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());

    expect(handButtons()[0]).toHaveAttribute('aria-pressed', 'false');
    expect(handButtons()[0]).not.toHaveAccessibleName(/この手番/);
  });

  // **パートナーは向かい合わせ。**
  it('shows each seat with its team', async () => {
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getAllByTestId('karnoffel-player')).toHaveLength(4));
    const players = screen.getAllByTestId('karnoffel-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[2]).toHaveTextContent('チーム0');
  });

  // **3トリック先取で1局、規定局数先取で勝ち。**
  it('shows the hands won and what it takes to win', async () => {
    mockExec.mockResolvedValue(makeState({ handsWon: [2, 1], teamTricks: [1, 2] }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('karnoffel-scores')).toBeInTheDocument());
    const scores = screen.getByTestId('karnoffel-scores');
    expect(scores).toHaveTextContent('2局');
    expect(scores).toHaveTextContent('3局先取');
    expect(scores).toHaveTextContent('3トリック先取');
  });

  // **3トリックに届かなければ勝者なし。**その区別を出す。
  it('reports the hand result, drawn hands included', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KarnoffelPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('karnoffel-result')).toBeInTheDocument());
    expect(screen.getByTestId('karnoffel-result')).toHaveTextContent('チーム0が局を取りました');

    mockExec.mockResolvedValue(
      makeState({
        phase: KarnoffelPhase.HAND_END,
        lastResult: result({ winnerTeam: -1, tricks: [2, 2] }),
      }),
    );
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getAllByText(/どちらも3トリックに届きませんでした/).length).toBeGreaterThan(0));
  });

  it('advances to the next hand', async () => {
    mockExec.mockResolvedValue(makeState({ phase: KarnoffelPhase.HAND_END, lastResult: result() }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  // **勝敗はチームで決まる。**
  it('reports the outcome by team', async () => {
    for (const [team, text] of [
      [0, /あなたのチームの勝利です！/],
      [1, /相手チームの勝利です。/],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: KarnoffelPhase.GAME_END, gameEndFlag: true, winnerTeam: team, lastResult: result() }),
      );
      renderWithProviders(<KarnoffelPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KarnoffelPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('renders one hint checkbox and puts reset last in the actions row', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KarnoffelPage />);

    await screen.findByText('プレイ', { exact: true });
    expect(screen.getAllByRole('checkbox', { name: 'ヒント表示' })).toHaveLength(1);
    const actions = document.querySelector('[data-tutorial="karnoffel-actions"]');
    expect(actions?.lastElementChild).toHaveAttribute('data-tutorial', 'karnoffel-reset-button');
  });

  it('shows the target hand setting in CLI mode while keeping it out of the GUI settings panel', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KarnoffelPage />);

    await screen.findByText('プレイ', { exact: true });
    expect(screen.getAllByRole('combobox', { name: '目標局数' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));

    const targetHands = await screen.findByRole('combobox', { name: '目標局数' });
    expect(targetHands).toHaveValue('3');
    expect(screen.getAllByRole('combobox', { name: '目標局数' })).toHaveLength(1);
  });

  it('renders the hand area with no human seat', async () => {
    localStorage.clear();
    mockExec.mockReset();
    const base = makeState();
    mockExec.mockResolvedValue({ ...base, players: base.players.filter((p) => !p.isHuman) });
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(document.querySelectorAll('[data-testid^="karnoffel-rank-"]')).toHaveLength(0);
  });

  it('badges only the titled cards of the suit chosen this deal', async () => {
    localStorage.clear();
    mockExec.mockReset();
    // Hand is ♠K, ♥J, ♣6 with hearts chosen: only the ♥J is the Karnöffel.
    // The ♣6 would be the Pope in clubs, which is exactly the trap.
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('karnoffel-rank-karnoffel')).toBeInTheDocument());
    expect(screen.queryByTestId('karnoffel-rank-pope')).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-testid^="karnoffel-rank-"]')).toHaveLength(1);
  });

  it('distinguishes the devil badge and aria label when leading versus following', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0, true, { cards: [card('HEART', 7)] }), seat(1, false), seat(2, false), seat(3, false)],
        trick: [],
      }),
    );
    const { unmount } = renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByTestId('karnoffel-rank-devilLead')).toHaveTextContent('悪魔（リード）');
    expect(screen.getByRole('button', { name: /悪魔（リード）/ })).toBeInTheDocument();
    unmount();

    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0, true, { cards: [card('HEART', 7)] }), seat(1, false), seat(2, false), seat(3, false)],
        trick: [card('SPADE', 13)],
      }),
    );
    renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByTestId('karnoffel-rank-devilFollow')).toHaveTextContent('悪魔（追随・最弱）');
    expect(screen.getByRole('button', { name: /悪魔（追随・最弱）/ })).toBeInTheDocument();
  });
  // **上札自身が称号札のこともある。**手札にはバッジを出しているのに上札には
  // 出していないと、同じ札が場所によって別の重みに見える (#6529)。
  it('badges an up-card that carries a title', async () => {
    // chosenSuit = 3 (♥)。席 0 の上札は ♥3 = オーバーシュテッヒャー。
    mockExec.mockResolvedValue(makeState({ chosenSuit: 3 }));
    renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByTestId('karnoffel-up-rank-0')).toBeInTheDocument();
  });

  // 負のコントロール: 選ばれたスートでなければ称号は付かない。
  it('leaves an up-card of another suit unbadged', async () => {
    mockExec.mockResolvedValue(makeState({ chosenSuit: 1 }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('karnoffel-up-rank-0')).not.toBeInTheDocument();
  });

  // 場にカードが出ている時だけトリック領域を出す（0枚だと余白が浮くため）。
  it('hides trick area when no cards are played', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [] }));
    renderWithProviders(<KarnoffelPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('karnoffel-trick')).not.toBeInTheDocument();
  });

  it('shows trick area when cards are played', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('HEART', 7)] }));
    renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByTestId('karnoffel-trick')).toBeInTheDocument();
  });

  it('shows the zero-based player seat above each trick card as the trick grows', async () => {
    mockExec.mockResolvedValue(
      makeState({ trick: [card('HEART', 7), card('SPADE', 6), card('CLOVER', 5)], trickLeaderIdx: 2 }),
    );
    renderWithProviders(<KarnoffelPage />);

    const trick = await screen.findByTestId('karnoffel-trick');
    expect(trick).toHaveTextContent('席2: CPU 2');
    expect(trick).toHaveTextContent('席3: CPU 3');
    expect(trick).toHaveTextContent('席0: あなた');
    expect(screen.getByRole('img', { name: '席2: CPU 2、♥ 7、悪魔（リード）' })).toBeInTheDocument();
  });

  it('shows effective title badges and includes them in trick card accessible names', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('HEART', 11), card('HEART', 7)] }));
    renderWithProviders(<KarnoffelPage />);

    const trick = await screen.findByTestId('karnoffel-trick');
    expect(trick.querySelector('[data-testid="karnoffel-trick-rank-0"]')).toHaveTextContent('カルニッフェル');
    expect(trick.querySelector('[data-testid="karnoffel-trick-rank-1"]')).toHaveTextContent('悪魔（追随・最弱）');
    expect(screen.getByRole('img', { name: '席0: あなた、♥ J、カルニッフェル' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '席1: CPU 1、♥ 7、悪魔（追随・最弱）' })).toBeInTheDocument();
  });

  it('labels a leading devil, a following devil, and an unranked trick card accessibly', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [card('HEART', 7), card('HEART', 7), card('CLOVER', 4)] }));
    renderWithProviders(<KarnoffelPage />);

    const trick = await screen.findByTestId('karnoffel-trick');
    expect(trick.querySelector('[data-testid="karnoffel-trick-rank-0"]')).toHaveTextContent('悪魔（リード）');
    expect(trick.querySelector('[data-testid="karnoffel-trick-rank-1"]')).toHaveTextContent('悪魔（追随・最弱）');
    expect(trick.querySelector('[data-testid="karnoffel-trick-rank-2"]')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: '席0: あなた、♥ 7、悪魔（リード）' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '席1: CPU 1、♥ 7、悪魔（追随・最弱）' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '席2: CPU 2、♣ 4' })).toBeInTheDocument();
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<KarnoffelPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

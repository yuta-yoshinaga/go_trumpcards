import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jassApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, JassResponse } from '../types/card';
import { JassPhase } from '../types/phases';
import { JassPage } from './JassPage';

vi.mock('../api/gameApi', () => ({
  jassApi: { exec: vi.fn() },
  actionLogApi: { jass: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };
vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const mobileState = vi.hoisted(() => ({ isMobile: undefined as boolean | undefined }));
vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => {
      const dimensions = actual.useCardDimensions();
      return mobileState.isMobile === undefined ? dimensions : { ...dimensions, isMobile: mobileState.isMobile };
    },
  };
});

const mockExec = vi.mocked(jassApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<JassResponse> = {}): JassResponse {
  return {
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 9,
        cards: [card('SPADE', 11), card('HEART', 10), card('CLOVER', 9)],
        team: 0,
        trickCount: 0,
      },
      { id: 1, isHuman: false, cardCount: 9, cards: [], team: 1, trickCount: 0 },
      { id: 2, isHuman: false, cardCount: 9, cards: [], team: 0, trickCount: 0 },
      { id: 3, isHuman: false, cardCount: 9, cards: [], team: 1, trickCount: 0 },
    ],
    phase: JassPhase.BID_TRUMP,
    roundNumber: 1,
    trickNumber: 0,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    dealerIdx: 3,
    forehandIdx: 0,
    trumpSuit: 0,
    schieben: false,
    makerTeam: -1,
    makerPlayerIdx: -1,
    currentTrick: [],
    lastTrick: [],
    lastTrickWinner: -1,
    teamScores: [0, 0],
    roundPoints: [0, 0],
    roundWeisPoints: [0, 0],
    roundStockPoints: [0, 0],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    validPlayIndices: [0, 1, 2],
    message: '',
    config: {
      cpuDifficulty: 1,
      targetScore: 1000,
      lastTrickBonus: 5,
      enableWeis: true,
    },
    ...overrides,
  };
}

const initialState = makeState();
const gameEndState = makeState({
  phase: JassPhase.GAME_END,
  gameEndFlag: true,
  winnerTeam: 0,
  teamScores: [1010, 600],
});

beforeEach(() => {
  mobileState.isMobile = undefined;
  mockExec.mockReset();
  mockPlaySound.mockClear();
  mockExec.mockResolvedValue(initialState);
});

describe('JassPage', () => {
  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message location' }));
    renderWithProviders(<JassPage />);

    const messageSlot = await screen.findByTestId('game-footer-message');
    expect(messageSlot).toHaveTextContent('Footer message location');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message location' }));
    mobileState.isMobile = true;
    renderWithProviders(<JassPage />);

    const messageText = await screen.findByText('Footer message location');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Footer message location');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('collapses CPU details and the score table on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<JassPage />);
    const cpuAccordion = await screen.findByTestId('cpu-accordion');
    const scoreDetails = await screen.findByTestId('ja-score-table');
    expect(cpuAccordion).not.toHaveAttribute('open');
    expect(cpuAccordion.querySelector('div')).not.toBeVisible();
    expect(scoreDetails).not.toHaveAttribute('open');
    expect(scoreDetails).toHaveAttribute('data-tutorial', 'ja-score-table');
    expect(scoreDetails.querySelector('summary')).not.toHaveAttribute('data-tutorial');
    expect(scoreDetails.querySelector('table')).not.toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps CPU details and the score table open on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    renderWithProviders(<JassPage />);
    expect(await screen.findByTestId('cpu-accordion')).toHaveAttribute('open');
    expect(await screen.findByTestId('ja-score-table')).toHaveAttribute('open');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('marks the dealer in the player list and above the human hand', async () => {
    const { unmount } = renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByTestId('jass-dealer-3')).toHaveTextContent('ディーラー'));
    expect(screen.getAllByTestId(/^jass-dealer-/)).toHaveLength(1);

    unmount();
    mockExec.mockResolvedValue(makeState({ dealerIdx: 0 }));
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByTestId('jass-dealer-0')).toHaveTextContent('ディーラー'));
    expect(screen.getAllByTestId(/^jass-dealer-/)).toHaveLength(1);
  });

  it('localizes the dealer label in English', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<JassPage />);
      await waitFor(() => expect(screen.getByTestId('jass-dealer-3')).toHaveTextContent('Dealer'));
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        targetScore: 1000,
        lastTrickBonus: 5,
        enableWeis: true,
      }),
    );
  });

  // The phase key map must hold bare keys; usePhaseNames adds the `phase.`
  // prefix itself, so a prefixed key resolved to the literal
  // "phase.phase.bidTrump" on screen. See issue #4374.
  it('renders the translated phase name, not the raw i18n key', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('切り札を選ぶ'));
    expect(screen.getByTestId('phase-indicator')).not.toHaveTextContent('phase.');
  });

  it('shows the four trump suit buttons and Schieben in the trump-bid phase', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ スペード' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '♣ クラブ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ ハート' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ ダイヤ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'シーバー' })).toBeInTheDocument();
  });

  it('dispatches calltrump with the picked suit', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() => screen.getByRole('button', { name: '♥ ハート' }));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '♥ ハート' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('calltrump', 3));
  });

  it('dispatches schieben when the Schieben button is clicked', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() => screen.getByRole('button', { name: 'シーバー' }));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'シーバー' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('schieben'));
  });

  it('hides Schieben but shows all suits in the partner-bid phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.BID_PARTNER }));
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ スペード' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '♥ ハート' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'シーバー' })).not.toBeInTheDocument();
  });

  it('dispatches play with the selected card index during play', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0 }));
    renderWithProviders(<JassPage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ J (切り札) (プレイ可能)' });
    fireEvent.click(cardBtn);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('marks only trump suit cards in hand during play and leaves cards unmarked before trump is set', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0 }));
    const { unmount } = renderWithProviders(<JassPage />);
    expect(await screen.findByRole('button', { name: '♠ J (切り札) (プレイ可能)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ 10 (プレイ可能)' })).toBeInTheDocument();

    unmount();
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, trumpSuit: 0, currentPlayerIdx: 0 }));
    renderWithProviders(<JassPage />);
    expect(await screen.findByRole('button', { name: '♠ J (プレイ可能)' })).toBeInTheDocument();
  });

  it('dims cards outside validPlayIndices on the human play turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, validPlayIndices: [1] }));
    renderWithProviders(<JassPage />);

    const cards = await screen.findAllByRole('button', { name: /♠ J|♥ 10|♣ 9/ });
    expect(cards[0]).toHaveAttribute('aria-disabled', 'true');
    expect(cards[1]).not.toHaveAttribute('aria-disabled', 'true');
    expect(cards[2]).toHaveAttribute('aria-disabled', 'true');
  });

  it('announces legal and illegal card status only during the human play turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, validPlayIndices: [1] }));
    renderWithProviders(<JassPage />);

    expect(await screen.findByRole('button', { name: '♠ J (プレイ不可)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ 10 (プレイ可能)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♣ 9 (プレイ不可)' })).toBeInTheDocument();
  });

  it('does not announce stale legality outside a human play turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.BID_TRUMP, validPlayIndices: [1] }));
    renderWithProviders(<JassPage />);

    expect(await screen.findByRole('button', { name: '♠ J' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ 10' })).toBeInTheDocument();
  });

  it('does not restrict cards during a CPU play turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, currentPlayerIdx: 1, validPlayIndices: [] }));
    renderWithProviders(<JassPage />);

    const cards = await screen.findAllByRole('button', { name: /♠ J|♥ 10|♣ 9/ });
    for (const card of cards) expect(card).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: '♠ J' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /♠ J \(プレイ可能\)/ })).not.toBeInTheDocument();
  });

  it('renders the team score table during play', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, trumpSuit: 1, teamScores: [40, 25] }));
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
  });

  it('marks the human team in its score heading without changing team order or scores', async () => {
    for (const [humanTeam, expectedHeadings] of [
      [0, ['チーム0 (あなた)', 'チーム1']],
      [1, ['チーム0', 'チーム1 (あなた)']],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({
          players: initialState.players.map((player, index) => (index === 0 ? { ...player, team: humanTeam } : player)),
          teamScores: [40, 25],
        }),
      );
      const { unmount } = renderWithProviders(<JassPage />);
      const headers = await screen.findAllByRole('columnheader');
      expect(headers.slice(1).map((header) => header.textContent)).toEqual(expectedHeadings);
      const scoreRow = screen.getByRole('row', { name: /累計/ });
      expect(Array.from(scoreRow.querySelectorAll('td')).map((cell) => cell.textContent)).toEqual(['40', '25']);
      unmount();
    }
  });

  it('uses the English teamYou translation in the score heading', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<JassPage />);
      const headers = await screen.findAllByRole('columnheader');
      expect(headers.slice(1).map((header) => header.textContent)).toEqual(['Team 0 (You)', 'Team 1']);
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('associates every score row with a row heading, including conditional rows', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: JassPhase.ROUND_END,
        teamScores: [40, 25],
        roundPoints: [35, 20],
        roundWeisPoints: [20, 0],
        roundStockPoints: [0, 5],
        lastTrickWinner: 0,
      }),
    );
    renderWithProviders(<JassPage />);

    const rowHeadings = await screen.findAllByRole('rowheader');
    expect(rowHeadings.map((heading) => heading.textContent)).toEqual([
      '累計',
      'ラウンド',
      'Weis',
      'Stöck',
      'ラストトリック',
    ]);
    for (const heading of rowHeadings) {
      expect(heading).toHaveAttribute('scope', 'row');
      expect(heading).toHaveClass('sr-only');
    }
  });

  it('shows the Weis panel with per-team totals and a counted marker when Weis is declared', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.TRICK_END, trumpSuit: 1, roundWeisPoints: [20, 0] }));
    renderWithProviders(<JassPage />);
    const panel = await screen.findByTestId('jass-weis-panel');
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveAttribute('open');
    expect(panel).toHaveTextContent('Weis（メルド）宣言');
    // Human is on team 0, so the (You) marker appears on team 0.
    expect(panel).toHaveTextContent('チーム0（あなた）');
    expect(panel).toHaveTextContent('20点');
    // Only the scoring team (team 0) gets the "獲得" marker.
    expect(screen.getAllByText('獲得')).toHaveLength(1);
  });

  it('collapses the Weis panel on mobile while keeping its summary visible', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.TRICK_END, trumpSuit: 1, roundWeisPoints: [20, 0] }));
    renderWithProviders(<JassPage />);
    const panel = await screen.findByTestId('jass-weis-panel');
    expect(panel).not.toHaveAttribute('open');
    expect(panel.querySelector('summary')).toHaveTextContent('Weis（メルド）宣言');
    expect(panel.querySelector('section')).not.toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('hides the Weis panel when the feature is disabled', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: JassPhase.TRICK_END,
        trumpSuit: 1,
        roundWeisPoints: [20, 0],
        config: { cpuDifficulty: 1, targetScore: 1000, lastTrickBonus: 5, enableWeis: false },
      }),
    );
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.queryByTestId('jass-weis-panel')).not.toBeInTheDocument();
  });

  it('hides the Weis panel when no Weis points were declared', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.TRICK_END, trumpSuit: 1, roundWeisPoints: [0, 0] }));
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.queryByTestId('jass-weis-panel')).not.toBeInTheDocument();
  });

  it('translates a known hint reason', async () => {
    const playState = makeState({ phase: JassPhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0 });
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValueOnce({ ...playState, hint: { cardIndex: 0, reason: 'trump_cut' } });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/切り札でカット/)).toBeInTheDocument());
  });

  it('falls back to a generic label for an unknown hint reason', async () => {
    const playState = makeState({ phase: JassPhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0 });
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    // Omit cardIndex to also exercise the `?? '-'` fallback for a missing index.
    mockExec.mockResolvedValueOnce({ ...playState, hint: { reason: 'brand_new_reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/最善手/)).toBeInTheDocument());
    expect(screen.queryByText(/brand_new_reason/)).not.toBeInTheDocument();
  });

  it('shows an empty previous-trick reviewer when no trick has completed yet', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, trumpSuit: 1, lastTrick: [], lastTrickWinner: -1 }));
    renderWithProviders(<JassPage />);
    const panel = await screen.findByTestId('ja-previous-trick');
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveTextContent('このラウンドにはまだ前のトリックがありません');
  });

  it('renders the previous trick cards and the winner label when a trick has completed', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: JassPhase.PLAY,
        trumpSuit: 1,
        trickNumber: 2,
        lastTrick: [
          { playerIdx: 1, card: card('SPADE', 3) },
          { playerIdx: 2, card: card('SPADE', 1) },
          { playerIdx: 3, card: card('SPADE', 5) },
          { playerIdx: 0, card: card('SPADE', 7) },
        ],
        lastTrickWinner: 2,
      }),
    );
    renderWithProviders(<JassPage />);
    const panel = await screen.findByTestId('ja-previous-trick');
    expect(panel).toBeInTheDocument();
    // Winner label references the winning player's name.
    await waitFor(() => expect(panel).toHaveTextContent('が獲得'));
  });

  it('shows reset button mid-game and opens confirm dialog', async () => {
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('shows 次のゲーム at game end with no confirm', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  // **ラストトリックボーナスは roundPoints に無言で足されていた。**Weis と Stock は
  // それぞれ行を持つのに、これだけ内訳が無く、設定値も画面に出ていなかった (#6481)。
  it('breaks out the last-trick bonus for the team that took it', async () => {
    // 席 2 はチーム 0。ラウンドが終わって加点が確定している。
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.ROUND_END, lastTrickWinner: 2 }));
    renderWithProviders(<JassPage />);

    const row = await screen.findByTestId('ja-last-trick-bonus');
    const cells = row.querySelectorAll('td');
    // 設定値がそのまま出る (fixture は 5)。
    expect(cells[0]).toHaveTextContent('5');
    // **取っていないチームの側は空。**両方に出すと、相手も貰ったように読める。
    expect(cells[1]).toBeEmptyDOMElement();
    expect(row.textContent).not.toContain('{{');
  });

  it('puts the bonus on the other team when they took the last trick', async () => {
    // 席 3 はチーム 1。
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.ROUND_END, lastTrickWinner: 3 }));
    renderWithProviders(<JassPage />);

    const cells = (await screen.findByTestId('ja-last-trick-bonus')).querySelectorAll('td');
    expect(cells[0]).toBeEmptyDOMElement();
    expect(cells[1]).toHaveTextContent('5');
  });

  // **まだ加点されていないうちは出さない。**`lastTrickWinner` は毎トリック
  // 更新されるので、プレイ中に出すと誰も取っていないボーナスを名指しする。
  it('does not claim a last-trick bonus mid-round', async () => {
    mockExec.mockResolvedValue(makeState({ phase: JassPhase.PLAY, lastTrickWinner: 2 }));
    renderWithProviders(<JassPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.queryByTestId('ja-last-trick-bonus')).not.toBeInTheDocument();
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<JassPage />);
    expect(await screen.findByText('切り札を選ぶ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('bidTrump', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('JassPage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<JassPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<JassPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<JassPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

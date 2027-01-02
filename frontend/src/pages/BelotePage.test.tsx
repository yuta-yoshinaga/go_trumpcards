import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beloteApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BeloteResponse, Card } from '../types/card';
import { BelotePhase } from '../types/phases';
import { BelotePage } from './BelotePage';

vi.mock('../api/gameApi', () => ({
  beloteApi: { exec: vi.fn() },
  actionLogApi: { belote: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };
/**
 * Counts calls for one sound name. The central taps (useGameApi / GamePageShell)
 * play through this same mocked context, so aggregate assertions on
 * mockPlaySound would also count deal/card sounds this page does not own.
 */
const soundCalls = (name: string) => mockPlaySound.mock.calls.filter((c) => c[0] === name).length;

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

const mockExec = vi.mocked(beloteApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<BeloteResponse> = {}): BeloteResponse {
  return {
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 5,
        cards: [card('SPADE', 11), card('HEART', 10), card('CLOVER', 9)],
        team: 0,
        trickCount: 0,
      },
      { id: 1, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
      { id: 2, isHuman: false, cardCount: 5, cards: [], team: 0, trickCount: 0 },
      { id: 3, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
    ],
    phase: BelotePhase.BID_PICK_UP,
    roundNumber: 1,
    trickNumber: 0,
    currentPlayerIdx: 0,
    validPlays: [],
    bidPlayerIdx: 0,
    dealerIdx: 3,
    trumpSuit: 0,
    faceUpCard: card('HEART', 11),
    makerTeam: 0,
    makerPlayerIdx: -1,
    currentTrick: [],
    teamScores: [0, 0],
    roundPoints: [0, 0],
    roundBeloteBonus: [0, 0],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    message: '',
    config: {
      cpuDifficulty: 1,
      targetScore: 1000,
      dixDeDer: 10,
      enableBeloteRebelote: true,
    },
    ...overrides,
  };
}

const initialState = makeState();
const gameEndState = makeState({
  phase: BelotePhase.GAME_END,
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

afterEach(() => localStorage.removeItem('cli-mode-belote'));

describe('BelotePage', () => {
  it('sends the GUI reset tuple from CLI', async () => {
    renderWithProviders(<BelotePage />);
    await screen.findByRole('button', { name: 'CLIモードに切り替え' });
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 2,
        targetScore: 1000,
        dixDeDer: 10,
        enableBeloteRebelote: true,
      }),
    );
  });

  it('keeps the trump label on one line', async () => {
    mockExec.mockResolvedValue(makeState({ trumpSuit: 4 }));
    renderWithProviders(<BelotePage />);

    expect(await screen.findByText('切り札: ♦ ダイヤ')).toHaveClass('whitespace-nowrap');
  });

  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message location' }));
    renderWithProviders(<BelotePage />);

    const messageSlot = await screen.findByTestId('game-footer-message');
    expect(messageSlot).toHaveTextContent('Footer message location');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Footer message location' }));
    mobileState.isMobile = true;
    renderWithProviders(<BelotePage />);

    const messageText = await screen.findByText('Footer message location');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Footer message location');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('shows localized player names in fixed-width team score headers', async () => {
    renderWithProviders(<BelotePage />);

    const teamHeaders = await screen.findAllByRole('columnheader');
    expect(teamHeaders).toHaveLength(2);
    expect(teamHeaders[0]).toHaveTextContent('チーム0');
    expect(teamHeaders[0]).toHaveTextContent('あなた');
    expect(teamHeaders[0]).toHaveTextContent('CPU 2');
    expect(teamHeaders[0].querySelector('span')).toHaveTextContent('あなた、CPU 2');
    expect(teamHeaders[1]).toHaveTextContent('チーム1');
    expect(teamHeaders[1]).toHaveTextContent('CPU 1');
    expect(teamHeaders[1]).toHaveTextContent('CPU 3');
    expect(teamHeaders[1].querySelector('span')).toHaveTextContent('CPU 1、CPU 3');
    expect(teamHeaders[0].className).toContain('break-words');
    expect(teamHeaders[0].closest('table')?.className).toContain('table-fixed');
  });

  it('associates cumulative score cells with translated row and team headers', async () => {
    renderWithProviders(<BelotePage />);

    const cumulativeHeader = await screen.findByRole('rowheader', { name: '累計得点' });
    expect(cumulativeHeader).toHaveAttribute('id', 'belote-cumulative-score-header');
    const teamHeaders = screen.getAllByRole('columnheader');
    const scoreRow = cumulativeHeader.closest('tr');
    expect(scoreRow?.querySelectorAll('td')).toHaveLength(2);
    expect(scoreRow?.querySelector('td')).toHaveAttribute(
      'headers',
      `${teamHeaders[0].id} belote-cumulative-score-header`,
    );
    expect(scoreRow?.querySelectorAll('td')[1]).toHaveAttribute(
      'headers',
      `${teamHeaders[1].id} belote-cumulative-score-header`,
    );
    expect(screen.getByRole('row', { name: /累計得点/ })).toHaveTextContent('0');
    expect(screen.getByRole('row', { name: /ラウンド: 0点/ })).toBeInTheDocument();
  });

  it('aligns round points cells under their team columns', async () => {
    mockExec.mockResolvedValue(makeState({ roundPoints: [82, 70] }));
    renderWithProviders(<BelotePage />);

    const row = await screen.findByRole('row', { name: /ラウンド: 82点.*ラウンド: 70点/ });
    const cells = within(row).getAllByRole('cell');
    expect(cells).toHaveLength(3);
    expect(cells[1]).toHaveTextContent('ラウンド: 82点');
    expect(cells[2]).toHaveTextContent('ラウンド: 70点');
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<BelotePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        targetScore: 1000,
        dixDeDer: 10,
        enableBeloteRebelote: true,
      }),
    );
  });

  it('explains card points and round bonuses beside the score table', async () => {
    renderWithProviders(<BelotePage />);
    fireEvent.click(await screen.findByText('ルール'));
    const explanation = await screen.findByTestId('belote-scoring-explanation');
    expect(explanation).toHaveTextContent('カード点合計152');
    expect(explanation).toHaveTextContent('切り札はJ=20、9=14');
    expect(explanation).toHaveTextContent('最終トリックは+10点');
    expect(explanation).toHaveTextContent('切り札のKとQでベロート／レベロート+20点');
    expect(screen.getByTestId('belote-target-score')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('0');
  });

  it('collapses CPU details, score table, and scoring rules on mobile while keeping scores visible', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<BelotePage />);
      const cpu = await screen.findByTestId('cpu-accordion');
      const score = screen.getByTestId('belote-score-details');
      const rules = screen.getByText('ルール').closest('details');
      expect(cpu).not.toHaveAttribute('open');
      expect(score).not.toHaveAttribute('open');
      expect(rules).not.toHaveAttribute('open');
      expect(screen.getByTestId('belote-team-score-summary')).toHaveTextContent('チーム0 0');
      expect(screen.getByTestId('belote-target-score')).toBeVisible();
      expect(screen.getByTestId('belote-scoring-explanation')).not.toBeVisible();
      fireEvent.click(screen.getByText('ルール'));
      expect(screen.getByTestId('belote-scoring-explanation')).toBeVisible();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('opens CPU details and the score table on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<BelotePage />);
      expect(await screen.findByTestId('cpu-accordion')).toHaveAttribute('open');
      expect(screen.getByTestId('belote-score-details')).toHaveAttribute('open');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('shows the configured target score beside the team scores', async () => {
    const state = makeState({ config: { ...initialState.config, targetScore: 750 } });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<BelotePage />);
    const target = await screen.findByTestId('belote-target-score');
    expect(target).toHaveTextContent('目標: 750点');
    expect(target).not.toHaveTextContent('targetScore');

    mockExec.mockResolvedValue(makeState({ config: { ...initialState.config, targetScore: 1500 } }));
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await waitFor(() => expect(screen.getByTestId('belote-target-score')).toHaveTextContent('目標: 1500点'));
  });

  // The phase key map must hold bare keys; usePhaseNames adds the `phase.`
  // prefix itself, so a prefixed key resolved to the literal
  // "phase.phase.bidPickUp" on screen. See issue #4374.
  it('renders the translated phase name, not the raw i18n key', async () => {
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('ターンアップを取る'));
    expect(screen.getByTestId('phase-indicator')).not.toHaveTextContent('phase.');
  });

  it('shows the orderup and pass buttons in pick-up phase when human is bid turn', async () => {
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '取る' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'パス' })).toBeInTheDocument();
  });

  it('renders the face-up card as a card image (not text) during bidding', async () => {
    renderWithProviders(<BelotePage />);
    // faceUpCard is J♥ → AnimatedCard/CardImage exposes it via alt text.
    expect(await screen.findByAltText('♥ J')).toBeInTheDocument();
    // The old plain-text "HEART 11" rendering is gone.
    expect(screen.queryByText(/HEART 11/)).not.toBeInTheDocument();
  });

  it('dispatches orderup when "取る" is clicked', async () => {
    renderWithProviders(<BelotePage />);
    await waitFor(() => screen.getByRole('button', { name: '取る' }));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('orderup'));
  });

  it('shows trump suit buttons during call-trump phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.BID_CALL_TRUMP }));
    renderWithProviders(<BelotePage />);
    // 3 callable suits (face-up suit HEART excluded): ♠ ♣ ♦
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ スペード' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '♣ クラブ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ ダイヤ' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '♥ ハート' })).not.toBeInTheDocument();
  });

  it('dispatches calltrump with the picked suit', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.BID_CALL_TRUMP }));
    renderWithProviders(<BelotePage />);
    await waitFor(() => screen.getByRole('button', { name: '♠ スペード' }));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '♠ スペード' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('calltrump', undefined, 1));
  });

  it('shows reset button mid-game and opens confirm dialog', async () => {
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('renders bonus trackers (dim by default) during play after trump is set', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 3, makerTeam: 0 }));
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('belote-bonus-trackers')).toBeInTheDocument());
    expect(screen.getByTestId('dix-de-der-badge')).not.toHaveAttribute('data-active');
    expect(screen.getByTestId('belote-rebelote-badge')).not.toHaveAttribute('data-active');
  });

  it('shows the maker team during play', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, makerTeam: 1 }));
    renderWithProviders(<BelotePage />);
    expect(await screen.findByText('メイカー: チーム1')).toBeInTheDocument();
  });

  it('does not show the maker team during bidding', async () => {
    mockExec.mockResolvedValue(makeState({ trumpSuit: 0 }));
    renderWithProviders(<BelotePage />);
    await screen.findByText('ターンアップを取る');
    expect(screen.queryByText('メイカー: チーム0')).not.toBeInTheDocument();
  });

  it('activates the dix-de-der badge on the 8th trick', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 8, makerTeam: 0 }));
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('dix-de-der-badge')).toHaveAttribute('data-active', 'true'));
  });

  // #5592: バッジの点数は設定から。訳文に +10 と書くと、設定を変えたとき
  // バッジだけが古い数字を出す。
  it('shows the configured dix-de-der points, not a hardcoded 10', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        trickNumber: 8,
        makerTeam: 0,
        config: { ...makeState().config, dixDeDer: 25 },
      }),
    );
    renderWithProviders(<BelotePage />);
    const badge = await screen.findByTestId('dix-de-der-badge');
    expect(badge).toHaveTextContent('25');
    expect(badge).not.toHaveTextContent('10');
  });

  it('activates the belote/rebelote badge once the maker team earns the bonus', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 5, makerTeam: 0, roundBeloteBonus: [20, 0] }),
    );
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('belote-rebelote-badge')).toHaveAttribute('data-active', 'true'));
  });

  it('activates the belote/rebelote badge when the defender team earns the bonus too', async () => {
    // Backend awards the bonus to whichever team plays K+Q of trump, not the maker.
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 5, makerTeam: 0, roundBeloteBonus: [0, 20] }),
    );
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('belote-rebelote-badge')).toHaveAttribute('data-active', 'true'));
  });

  it('identifies the team and points awarded Belote/Rebelote in the tracker and score table', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, makerTeam: 0, roundBeloteBonus: [0, 20] }),
    );
    renderWithProviders(<BelotePage />);
    expect(await screen.findByTestId('belote-rebelote-badge')).toHaveTextContent('チーム1に20点');
    const scoreTable = screen.getByTestId('belote-score-details');
    expect(scoreTable).not.toBeNull();
    expect(scoreTable).toHaveTextContent('チーム1に20点');
  });

  it('aligns the score row with the team headers', async () => {
    renderWithProviders(<BelotePage />);
    const scoreTable = await screen.findByRole('table');
    const headerRow = scoreTable.querySelector('thead tr');
    const scoreRow = scoreTable.querySelector('tbody tr');
    expect(headerRow).toBeDefined();
    expect(scoreRow).toBeDefined();
    expect(headerRow?.querySelectorAll(':scope > th, :scope > td').length).toBe(
      scoreRow?.querySelectorAll(':scope > th, :scope > td').length,
    );

    const teamZeroHeader = scoreTable.querySelector('#belote-team-0-header');
    const teamZeroScore = scoreRow?.querySelector('[headers~="belote-team-0-header"]');
    expect(teamZeroHeader).not.toBeNull();
    expect(teamZeroScore).not.toBeNull();
    expect((teamZeroScore as HTMLTableCellElement).cellIndex).toBe((teamZeroHeader as HTMLTableCellElement).cellIndex);
  });

  it('chimes and shows a confirmation banner when the belote bonus is freshly earned', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 3, currentPlayerIdx: 0, makerTeam: 0 }),
    );
    renderWithProviders(<BelotePage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ J' });
    fireEvent.click(cardBtn);
    // The play that lands the K+Q-of-trump bonus.
    mockExec.mockResolvedValueOnce(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        trickNumber: 3,
        currentPlayerIdx: 1,
        makerTeam: 0,
        roundBeloteBonus: [20, 0],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(screen.getByTestId('belote-bonus-confirmed')).toBeInTheDocument());
    expect(mockPlaySound).toHaveBeenCalledWith('winFanfare');
  });

  it('translates a known hint reason', async () => {
    const playState = makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0, makerTeam: 0 });
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValueOnce({ ...playState, hint: { cardIndex: 0, reason: 'trump_cut' } });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/切り札でカット/)).toBeInTheDocument());
  });

  it('falls back to a generic label for an unknown hint reason', async () => {
    const playState = makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, currentPlayerIdx: 0, makerTeam: 0 });
    mockExec.mockResolvedValue(playState);
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    // Omit cardIndex to also exercise the `?? '-'` fallback for a missing index.
    mockExec.mockResolvedValueOnce({ ...playState, hint: { reason: 'brand_new_reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    // Unknown reason -> hintReason.fallback, not the raw identifier.
    await waitFor(() => expect(screen.getByText(/最善手/)).toBeInTheDocument());
    expect(screen.queryByText(/brand_new_reason/)).not.toBeInTheDocument();
  });

  it('auto-hides the confirmation banner after the display window closes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockExec.mockResolvedValue(
        makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 3, currentPlayerIdx: 0, makerTeam: 0 }),
      );
      renderWithProviders(<BelotePage />);
      const cardBtn = await screen.findByRole('button', { name: '♠ J' });
      fireEvent.click(cardBtn);
      mockExec.mockResolvedValueOnce(
        makeState({
          phase: BelotePhase.PLAY,
          trumpSuit: 1,
          trickNumber: 3,
          currentPlayerIdx: 1,
          makerTeam: 0,
          roundBeloteBonus: [20, 0],
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: '出す' }));
      await waitFor(() => expect(screen.getByTestId('belote-bonus-confirmed')).toBeInTheDocument());
      await act(async () => {
        vi.advanceTimersByTime(2600);
      });
      await waitFor(() => expect(screen.queryByTestId('belote-bonus-confirmed')).not.toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not chime on a plain play that earns no new bonus', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 3, currentPlayerIdx: 0, makerTeam: 0 }),
    );
    renderWithProviders(<BelotePage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ J' });
    fireEvent.click(cardBtn);
    mockExec.mockResolvedValueOnce(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 4, currentPlayerIdx: 1, makerTeam: 0 }),
    );
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
    await waitFor(() => expect(screen.queryByTestId('belote-bonus-confirmed')).not.toBeInTheDocument());
    expect(soundCalls('winFanfare')).toBe(0);
  });

  it('does not chime when loaded into a round that already has the bonus', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: BelotePhase.PLAY, trumpSuit: 1, trickNumber: 5, makerTeam: 0, roundBeloteBonus: [20, 0] }),
    );
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByTestId('belote-rebelote-badge')).toHaveAttribute('data-active', 'true'));
    expect(soundCalls('winFanfare')).toBe(0);
    expect(screen.queryByTestId('belote-bonus-confirmed')).not.toBeInTheDocument();
  });

  it('shows 次のゲーム at game end with no confirm', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BelotePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('shows the hint button during the bid phase and requests a hint', async () => {
    renderWithProviders(<BelotePage />); // default state is BID_PICK_UP, human's bid turn
    const btn = await screen.findByRole('button', { name: 'ヒント' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(initialState);
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('hint'));
  });

  it('renders an order-up bid hint (take/pass) after requesting it', async () => {
    mockExec.mockResolvedValue(makeState({ hint: { orderUp: true, reason: 'strong' } }));
    renderWithProviders(<BelotePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/おすすめ: 取る/)).toBeInTheDocument());
  });

  it('renders a call-trump suit bid hint after requesting it', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BelotePhase.BID_CALL_TRUMP, hint: { suit: 1, reason: 'strong' } }));
    renderWithProviders(<BelotePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/を宣言/)).toBeInTheDocument());
  });

  it('rings exactly server indices even when they disagree with client rules', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        currentPlayerIdx: 0,
        validPlays: [0],
        makerTeam: 0,
        currentTrick: [{ playerIdx: 1, card: card('HEART', 13) }],
      }),
    );
    renderWithProviders(<BelotePage />);
    const serverLegalCard = await screen.findByRole('button', { name: '♠ J' });
    const followSuitCard = screen.getByRole('button', { name: '♥ 10' });
    expect(serverLegalCard).toHaveAttribute('data-legal', 'true');
    expect(followSuitCard).not.toHaveAttribute('data-legal');
  });

  it('rings exactly the server-specified index set', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        currentPlayerIdx: 0,
        validPlays: [1],
        makerTeam: 0,
        currentTrick: [{ playerIdx: 1, card: card('HEART', 13) }],
      }),
    );
    renderWithProviders(<BelotePage />);
    const serverLegalCard = await screen.findByRole('button', { name: '♥ 10' });
    expect(serverLegalCard).toHaveAttribute('data-legal', 'true');
    expect(screen.getByRole('button', { name: '♠ J' })).not.toHaveAttribute('data-legal');
  });

  it('keeps a card outside validPlays clickable so the backend still validates the play', async () => {
    // The ring is additive only and never blocks clicks (see hearts #3977).
    mockExec.mockResolvedValue(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        currentPlayerIdx: 0,
        validPlays: [1],
        makerTeam: 0,
        currentTrick: [{ playerIdx: 1, card: card('HEART', 13) }],
      }),
    );
    renderWithProviders(<BelotePage />);
    const unringedCard = await screen.findByRole('button', { name: '♠ J' });
    expect(unringedCard).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('button', { name: '出す' })).toBeDisabled();
    fireEvent.click(unringedCard);
    expect(unringedCard).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '出す' })).not.toBeDisabled();
  });

  it('does not ring any card during a CPU play turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: BelotePhase.PLAY,
        trumpSuit: 1,
        currentPlayerIdx: 1,
        validPlays: [0, 1],
        makerTeam: 0,
        currentTrick: [{ playerIdx: 1, card: card('HEART', 13) }],
      }),
    );
    renderWithProviders(<BelotePage />);
    const humanCard = await screen.findByRole('button', { name: '♥ 10' });
    expect(humanCard).not.toHaveAttribute('data-legal');
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<BelotePage />);
    expect(await screen.findByText('ターンアップを取る', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('bidPickUp', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('BelotePage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BelotePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<BelotePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<BelotePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

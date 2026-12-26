import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openfacechineseApi } from '../api/gameApi';
import { useCliMode } from '../hooks/useCliMode';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, OpenFaceChinesePlayer, OpenFaceChineseResponse } from '../types/card';
import { isOfcRowFull, OpenFaceChinesePage } from './OpenFaceChinesePage';

vi.mock('../api/gameApi', () => ({
  openfacechineseApi: { exec: vi.fn() },
  actionLogApi: { openfacechinese: vi.fn() },
}));

const cliModeDisabled = {
  cliEnabled: false,
  toggleCli: vi.fn(),
  logEntries: [],
  addInput: vi.fn(),
  addOutput: vi.fn(),
  addError: vi.fn(),
  clearLog: vi.fn(),
};
vi.mock('../hooks/useCliMode', () => ({ useCliMode: vi.fn() }));

const mockExec = vi.mocked(openfacechineseApi.exec);

const card = (design: Card['design'], value: number): Card => ({ design, value });

function makePlayer(overrides: Partial<OpenFaceChinesePlayer> = {}): OpenFaceChinesePlayer {
  return {
    id: 0,
    isHuman: true,
    front: [],
    middle: [],
    back: [],
    pending: [],
    roundScore: 0,
    royalty: 0,
    fouled: false,
    fantasyland: false,
    totalScore: 0,
    rowDetails: [],
    scoopScore: 0,
    royaltyAdjustment: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<OpenFaceChineseResponse> = {}): OpenFaceChineseResponse {
  return {
    phase: 0,
    roundNumber: 1,
    currentPlayerIdx: 0,
    dealerIdx: 0,
    currentCard: card('SPADE', 1),
    gameEndFlag: false,
    winnerIdx: -1,
    isHumanTurn: true,
    players: [makePlayer(), makePlayer({ id: 1, isHuman: false })],
    config: { cpuDifficulty: 0, playerCount: 2, targetRounds: 1 },
    message: '',
    ...overrides,
  };
}

const placingState = makeState();
const roundEndState = makeState({
  phase: 1,
  isHumanTurn: false,
  currentCard: undefined,
  players: [
    makePlayer({
      front: [card('SPADE', 2), card('HEART', 3), card('CLOVER', 4)],
      middle: [card('SPADE', 5), card('HEART', 6), card('CLOVER', 7), card('DIAMOND', 8), card('SPADE', 9)],
      back: [card('SPADE', 10), card('HEART', 11), card('CLOVER', 12), card('DIAMOND', 13), card('SPADE', 1)],
      roundScore: 10,
      royalty: 4,
      totalScore: 10,
      scoopScore: 3,
      royaltyAdjustment: 4,
      rowDetails: [
        { row: 0, rank: 1, score: 1, comparisons: [{ opponentId: 1, outcome: 1 }] },
        { row: 1, rank: 0, score: 1, comparisons: [{ opponentId: 1, outcome: 0 }] },
        { row: 2, rank: 0, score: 1, comparisons: [{ opponentId: 1, outcome: 1 }] },
      ],
    }),
    makePlayer({ id: 1, isHuman: false, roundScore: -10, fouled: true, totalScore: -10 }),
  ],
});
const gameEndState = makeState({
  phase: 2,
  gameEndFlag: true,
  isHumanTurn: false,
  winnerIdx: 0,
  currentCard: undefined,
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(placingState);
  vi.mocked(useCliMode).mockReturnValue(cliModeDisabled);
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
});

describe('OpenFaceChinesePage', () => {
  it('renders turn guidance in the footer on desktop', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
    mockExec.mockResolvedValue({ ...placingState, message: 'Footer guidance' });
    renderWithProviders(<OpenFaceChinesePage />);
    const message = await screen.findByText('Footer guidance');
    expect(message.closest('[data-testid="game-footer-message"]')).toBeInTheDocument();
  });

  it('keeps turn guidance in the play area on mobile', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    mockExec.mockResolvedValue({ ...placingState, message: 'Mobile guidance' });
    renderWithProviders(<OpenFaceChinesePage />);
    const message = await screen.findByText('Mobile guidance');
    expect(message.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<OpenFaceChinesePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps selected settings on CLI reset', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<OpenFaceChinesePage />);
      await screen.findByTestId('player-0');
      mockExec.mockResolvedValue(makeState({ config: { cpuDifficulty: 2, playerCount: 2, targetRounds: 1 } }));
      fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
      vi.mocked(useCliMode).mockReturnValue({ ...cliModeDisabled, cliEnabled: true });
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, playerCount: 2 } }),
      );
    } finally {
      localStorage.clear();
    }
  });

  it('sends the selected difficulty and player count when resetting settings', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await screen.findByTestId('player-0');
    mockExec.mockClear();

    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2, playerCount: 2 } }),
    );
  });

  it('shows the round number and the player boards', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('player-0')).toBeInTheDocument());
    expect(screen.getByTestId('player-1')).toBeInTheDocument();
    expect(screen.getByText(/ラウンド: 1/)).toBeInTheDocument();
    expect(screen.queryByText(/次のラウンドは13枚/)).not.toBeInTheDocument();
  });

  it('places the pending card and human board in the same large desktop grid', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    renderWithProviders(<OpenFaceChinesePage />);
    const humanBoard = await screen.findByTestId('player-0');
    const layout = screen.getByTestId('ofc-large-desktop-layout');
    expect(layout).toHaveClass('grid', 'grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]');
    expect(layout).toContainElement(humanBoard);
    expect(layout).toContainElement(document.querySelector('[data-tutorial="ofc-place"]'));
    expect(layout).toContainElement(screen.getByTestId('cpu-accordion'));
    const rowsTarget = document.querySelector('[data-tutorial="ofc-rows"]');
    expect(rowsTarget).toBe(humanBoard.parentElement);
    expect(rowsTarget).toHaveClass('col-start-2', 'row-start-1');
    expect(layout.querySelector('.contents')).not.toHaveAttribute('data-tutorial', 'ofc-rows');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('starts CPU grid rows at one regardless of player order', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    mockExec.mockResolvedValue(
      makeState({
        config: { cpuDifficulty: 0, playerCount: 3, targetRounds: 1 },
        players: [makePlayer({ id: 1, isHuman: false }), makePlayer({ id: 0 }), makePlayer({ id: 2, isHuman: false })],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    await screen.findByTestId('player-0');
    expect(screen.getByTestId('player-1').closest('[style]')).toHaveStyle({ gridRowStart: '1' });
    expect(screen.getByTestId('player-2').closest('[style]')).toHaveStyle({ gridRowStart: '2' });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('collapses only the CPU board on mobile and leaves it open on desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    const { unmount } = renderWithProviders(<OpenFaceChinesePage />);
    const mobileCpu = await screen.findByTestId('cpu-accordion');
    expect(mobileCpu).not.toHaveAttribute('open');
    expect(mobileCpu).toContainElement(screen.getByTestId('player-1'));
    expect(document.querySelector('[data-tutorial="ofc-rows"]')).toContainElement(screen.getByTestId('player-0'));
    expect(mobileCpu).not.toContainElement(screen.getByTestId('player-0'));

    unmount();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId('cpu-accordion')).toHaveAttribute('open');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('explains Fantasyland earned at round end', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        isHumanTurn: false,
        players: [makePlayer({ fantasyland: true }), makePlayer({ id: 1, isHuman: false })],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    expect(
      await screen.findByText(
        'ファンタジーランド獲得（トップでクイーン以上のペアまたはスリーカード）。次のラウンドは13枚まとめて配置します。',
      ),
    ).toBeInTheDocument();
  });

  it('explains the current Fantasyland placing round', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [makePlayer({ fantasyland: true }), makePlayer({ id: 1, isHuman: false })],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    const note = await screen.findByText('ファンタジーランドのラウンドです。13枚をまとめて配置します。');
    expect(note.tagName).toBe('P');
    expect(note).toHaveClass('text-xs', 'mb-2');
  });

  it('shows the earned Fantasyland note at game end', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        gameEndFlag: true,
        isHumanTurn: false,
        players: [makePlayer({ fantasyland: true }), makePlayer({ id: 1, isHuman: false })],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);

    expect(
      await screen.findByText(
        'ファンタジーランド獲得（トップでクイーン以上のペアまたはスリーカード）。次のラウンドは13枚まとめて配置します。',
      ),
    ).toHaveClass('text-xs', 'mb-2');
  });

  it('shows every player total during placing and refreshes scores with game state', async () => {
    const fourPlayerState = makeState({
      config: { cpuDifficulty: 0, playerCount: 4, targetRounds: 1 },
      players: [
        makePlayer({ totalScore: 12 }),
        makePlayer({ id: 1, isHuman: false, totalScore: -4 }),
        makePlayer({ id: 2, isHuman: false, totalScore: 8 }),
        makePlayer({ id: 3, isHuman: false, totalScore: 0 }),
      ],
    });
    const updatedState = makeState({
      config: fourPlayerState.config,
      players: fourPlayerState.players.map((player) => ({ ...player, totalScore: player.totalScore + 3 })),
    });
    mockExec.mockResolvedValueOnce(fourPlayerState).mockResolvedValueOnce(updatedState);
    renderWithProviders(<OpenFaceChinesePage />);

    expect(await screen.findByTestId('ofc-total-score-0')).toBeInTheDocument();
    expect(screen.getByTestId('ofc-total-score-0')).toHaveTextContent(/あなた\s*累計: 12/);
    expect(screen.getByTestId('ofc-total-score-1')).toHaveTextContent(/CPU 1\s*累計: -4/);
    expect(screen.getByTestId('ofc-total-score-2')).toHaveTextContent(/CPU 2\s*累計: 8/);
    expect(screen.getByTestId('ofc-total-score-3')).toHaveTextContent(/CPU 3\s*累計: 0/);

    fireEvent.click(screen.getByTestId('place-front'));
    await waitFor(() => expect(screen.getByTestId('ofc-total-score-0')).toHaveTextContent(/累計: 15/));
    expect(screen.getByTestId('ofc-total-score-1')).toHaveTextContent(/CPU 1\s*累計: -1/);
  });

  it('shows row breakdowns, a visibly distinct tie, and the score equation after scoring', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId('row-result-0-front')).toHaveTextContent('トップ（3枚）');
    expect(screen.getByTestId('row-result-0-front')).toHaveTextContent('CPU 1 に勝ち');
    expect(screen.getByTestId('row-result-0-middle')).toHaveTextContent('引き分け');
    expect(screen.getByTestId('round-score-total-0')).toHaveTextContent(
      '行得点 3 + スクープ 3 + ロイヤリティ差 4 = ラウンド得点 10',
    );
  });

  it('renders the three place buttons during placing', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('place-front')).toBeInTheDocument());
    expect(screen.getByTestId('place-middle')).toBeInTheDocument();
    expect(screen.getByTestId('place-back')).toBeInTheDocument();
  });

  it('announces the pending card and labels rows for screen readers', async () => {
    renderWithProviders(<OpenFaceChinesePage />); // currentCard ♠A, human placing
    const announce = await screen.findByTestId('ofc-pending-announce');
    expect(announce).toHaveAttribute('role', 'status');
    expect(announce).toHaveAttribute('aria-live', 'polite');
    expect(announce).toHaveTextContent('配置待ち: ♠ A');
    // Each row is a named group; both players' empty top rows report their count.
    expect(screen.getAllByRole('group', { name: /トップ（3枚） 残り3枠 0枚/ }).length).toBeGreaterThanOrEqual(1);
  });

  it('shows remaining slots in row headings and placement button labels', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await screen.findByTestId('place-front');

    expect(screen.getByTestId('ofc-row-front-0')).toHaveTextContent('トップ（3枚） 残り3枠');
    expect(screen.getByTestId('ofc-row-middle-0')).toHaveTextContent('ミドル（5枚） 残り5枠');
    expect(screen.getByTestId('ofc-row-back-0')).toHaveTextContent('ボトム（5枚） 残り5枠');
    expect(screen.getByTestId('place-front')).toHaveAccessibleName('トップ（3枚） 残り3枠 に置く');
  });

  it('shows full rows as full in headings and placement button labels', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<OpenFaceChinesePage />);
    await screen.findByTestId('player-0');

    expect(screen.getByTestId('ofc-row-front-0')).toHaveTextContent('トップ（3枚） 満杯');
    expect(screen.getByTestId('ofc-row-middle-0')).toHaveTextContent('ミドル（5枚） 満杯');
    expect(screen.getByTestId('ofc-row-back-0')).toHaveTextContent('ボトム（5枚） 満杯');
  });

  it('updates the remaining slots after placing a card', async () => {
    mockExec
      .mockResolvedValueOnce(placingState)
      .mockResolvedValueOnce(
        makeState({ players: [makePlayer({ front: [card('SPADE', 1)] }), makePlayer({ id: 1, isHuman: false })] }),
      );
    renderWithProviders(<OpenFaceChinesePage />);
    fireEvent.click(await screen.findByTestId('place-front'));

    await waitFor(() => expect(screen.getByTestId('ofc-row-front-0')).toHaveTextContent('トップ（3枚） 残り2枠'));
    expect(screen.getByTestId('place-front')).toHaveAccessibleName('トップ（3枚） 残り2枠 に置く');
  });

  it('names a filled row with its card contents', async () => {
    mockExec.mockResolvedValue(roundEndState); // human top row = ♠2 ♥3 ♣4
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'トップ（3枚） 満杯 3枚: ♠ 2, ♥ 3, ♣ 4' })).toBeInTheDocument(),
    );
  });

  it('places into the top row', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    const btn = await screen.findByTestId('place-front');
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('place', { row: 0 }));
  });

  it('places into the middle row', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    const btn = await screen.findByTestId('place-middle');
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('place', { row: 1 }));
  });

  it('shows a lost row comparison for the losing player', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      players: roundEndState.players.map((p) =>
        p.id === 1
          ? { ...p, rowDetails: [{ row: 0, rank: 1, score: -1, comparisons: [{ opponentId: 0, outcome: -1 }] }] }
          : p,
      ),
    });
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId('row-result-1-front')).toHaveTextContent('に負け');
  });

  it('places into the bottom row', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    const btn = await screen.findByTestId('place-back');
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('place', { row: 2 }));
  });

  it('hides place buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ isHumanTurn: false, currentCard: undefined }));
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('player-0')).toBeInTheDocument());
    expect(screen.queryByTestId('place-front')).not.toBeInTheDocument();
  });

  it('renders round-end scores, royalty and foul, then dispatches nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('round-score-0')).toBeInTheDocument());
    expect(screen.getByTestId('row-result-0-front')).toHaveTextContent('トップ（3枚） ハイカード CPU 1 に勝ち 1点');
    expect(screen.getByTestId('row-result-0-front')).not.toHaveTextContent('ワンペア');
    expect(screen.getByTestId('player-1')).toHaveTextContent('CPU 1');
    expect(screen.getByTestId('round-score-total-0')).toHaveTextContent('スクープ 3');
    expect(screen.getByTestId('round-score-total-0')).toHaveTextContent('ロイヤリティ差 4');
    expect(screen.getByText(/ロイヤリティ: \+4/)).toBeInTheDocument();
    expect(screen.getByText('ファウル（無効な並び）')).toBeInTheDocument();
    const nextBtn = screen.getByTestId('next-button');
    mockExec.mockClear();
    fireEvent.click(nextBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('distinguishes a tied row comparison from a win or loss', async () => {
    const tied = makeState({
      ...roundEndState,
      players: roundEndState.players.map((player) =>
        player.id === 0
          ? {
              ...player,
              rowDetails: player.rowDetails?.map((detail) =>
                detail.row === 1
                  ? { ...detail, comparisons: [{ opponentId: 1, outcome: 0, score: 0 }], score: 0 }
                  : detail,
              ),
            }
          : player,
      ),
    });
    mockExec.mockResolvedValue(tied);
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId('row-result-0-middle')).toHaveTextContent('引き分け');
  });

  it('shows the game-over label at game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getAllByText('ゲーム終了').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument();
  });

  it('renders the CLI terminal and hides the board when CLI mode is enabled', async () => {
    vi.mocked(useCliMode).mockReturnValue({ ...cliModeDisabled, cliEnabled: true });
    mockExec.mockResolvedValue(placingState);
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByRole('log')).toBeInTheDocument());
    expect(screen.queryByTestId('place-front')).not.toBeInTheDocument();
  });

  it('dispatches hint when the hint button is clicked', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    const btn = await screen.findByRole('button', { name: 'ヒント' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('hint'));
  });

  it('renders the suggested row and reason when a hint is present', async () => {
    mockExec.mockResolvedValue(
      makeState({ hint: { row: 2, reason: 'strong_back' }, messageCode: 'openfacechinese.hintRequested' }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    const hint = await screen.findByTestId('ofc-hint');
    expect(hint).toHaveTextContent('強い組み合わせはボトムに寄せましょう');
  });

  it('falls back to the back row label for an unknown hinted row', async () => {
    mockExec.mockResolvedValue(
      makeState({ hint: { row: 99, reason: 'strong_back' }, messageCode: 'openfacechinese.hintRequested' }),
    );
    renderWithProviders(<OpenFaceChinesePage />);

    expect(await screen.findByTestId('ofc-hint')).toHaveTextContent('ボトム');
  });

  it('disables the place button for a full row', async () => {
    // Human top row already holds its 3-card maximum.
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({ front: [card('SPADE', 2), card('HEART', 3), card('CLOVER', 4)] }),
          makePlayer({ id: 1, isHuman: false }),
        ],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('place-front')).toBeDisabled());
    // Non-full rows stay enabled.
    expect(screen.getByTestId('place-middle')).not.toBeDisabled();
    expect(screen.getByTestId('place-back')).not.toBeDisabled();
  });

  it('places the pending card by tapping a non-full board row', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    const row = await screen.findByTestId('ofc-place-row-middle-0');
    mockExec.mockClear();
    fireEvent.click(row);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('place', { row: 1 }));
  });

  it('sends nothing when a full board row is tapped', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({ front: [card('SPADE', 2), card('HEART', 3), card('CLOVER', 4)] }),
          makePlayer({ id: 1, isHuman: false }),
        ],
      }),
    );
    renderWithProviders(<OpenFaceChinesePage />);
    const row = await screen.findByTestId('ofc-place-row-front-0');
    expect(row).toBeDisabled();
    mockExec.mockClear();
    fireEvent.click(row);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('place', expect.anything());
  });

  it('does not make CPU board rows tappable', async () => {
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('player-1')).toBeInTheDocument());
    expect(screen.queryByTestId('ofc-place-row-front-1')).not.toBeInTheDocument();
  });
});

describe('isOfcRowFull', () => {
  const p = (front: Card[], middle: Card[], back: Card[]): OpenFaceChinesePlayer => makePlayer({ front, middle, back });
  const c = card('SPADE', 1);

  it('returns false for a null player', () => {
    expect(isOfcRowFull(null, 0)).toBe(false);
  });

  it('detects a full front row (capacity 3)', () => {
    expect(isOfcRowFull(p([c, c, c], [], []), 0)).toBe(true);
    expect(isOfcRowFull(p([c, c], [], []), 0)).toBe(false);
  });

  it('detects full middle and back rows (capacity 5)', () => {
    expect(isOfcRowFull(p([], [c, c, c, c, c], []), 1)).toBe(true);
    expect(isOfcRowFull(p([], [], [c, c, c, c, c]), 2)).toBe(true);
    expect(isOfcRowFull(p([], [c, c, c, c], []), 1)).toBe(false);
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（codecov が #4600 でその 3 ファイルを未到達と報告した）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.removeItem('hint_enabled_openfacechinese');
    mockExec.mockResolvedValue(makeState({ hint: { row: 2, reason: 'strong_back' } }));
    renderWithProviders(<OpenFaceChinesePage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('shows the hint tooltip when the toggle is already on', async () => {
    localStorage.setItem('hint_enabled_openfacechinese', 'true');
    mockExec.mockResolvedValue(makeState({ hint: { row: 0, reason: 'weak_front' } }));
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
    localStorage.removeItem('hint_enabled_openfacechinese');
  });
});

// **反則になる置き方でも、これまでは fouled バッジがラウンド終了後に出るだけで
// 置く前の警告が無かった (#4731)。**
describe('OpenFaceChinesePage foul-risk warning', () => {
  /** フロントに ♣A を置くと ♠A ♥A ♣A のスリーカードになり、ハイカードの
   *  ミドルを上回って反則が確定する局面。 */
  const aboutToFoul = makeState({
    currentCard: card('CLOVER', 1),
    players: [
      makePlayer({
        front: [card('SPADE', 1), card('HEART', 1)],
        middle: [card('SPADE', 9), card('HEART', 7), card('CLOVER', 5), card('DIAMOND', 4), card('SPADE', 3)],
        back: [card('HEART', 13), card('CLOVER', 11), card('DIAMOND', 8), card('SPADE', 6), card('HEART', 2)],
      }),
      makePlayer({ id: 1, isHuman: false }),
    ],
  });

  it('marks the row that would foul and leaves the others alone', async () => {
    mockExec.mockResolvedValue(aboutToFoul);
    renderWithProviders(<OpenFaceChinesePage />);
    const front = await screen.findByTestId('place-front');

    expect(front).toHaveAttribute('data-foul-risk', 'true');
    // **付かないことも確かめる。**全部に印を付ける実装でも「付く」だけなら通る。
    expect(screen.getByTestId('place-middle')).not.toHaveAttribute('data-foul-risk');
    expect(screen.getByTestId('place-back')).not.toHaveAttribute('data-foul-risk');
  });

  it.each([
    {
      row: 'middle',
      state: makeState({
        currentCard: card('CLOVER', 3),
        players: [
          makePlayer({
            front: [card('SPADE', 1), card('HEART', 1), card('CLOVER', 1)],
            middle: [card('SPADE', 2), card('HEART', 4), card('CLOVER', 7), card('DIAMOND', 9)],
            back: [],
          }),
          makePlayer({ id: 1, isHuman: false }),
        ],
      }),
    },
    {
      row: 'back',
      state: makeState({
        currentCard: card('CLOVER', 3),
        players: [
          makePlayer({
            front: [],
            middle: [card('SPADE', 1), card('HEART', 1), card('CLOVER', 9), card('DIAMOND', 7), card('SPADE', 5)],
            back: [card('SPADE', 2), card('HEART', 4), card('CLOVER', 7), card('DIAMOND', 9)],
          }),
          makePlayer({ id: 1, isHuman: false }),
        ],
      }),
    },
  ] as const)('marks a $row placement that would foul', async ({ row, state }) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<OpenFaceChinesePage />);
    expect(await screen.findByTestId(`place-${row}`)).toHaveAttribute('data-foul-risk', 'true');
  });

  // **色は SR に届かない。**文言でも知らせる。
  it('announces the risk in a live region', async () => {
    mockExec.mockResolvedValue(aboutToFoul);
    renderWithProviders(<OpenFaceChinesePage />);
    const warning = await screen.findByTestId('ofc-foul-risk-warning');

    expect(warning).toHaveAttribute('aria-live', 'polite');
    expect(warning).toHaveTextContent('反則');
  });

  it('uses the error token for the warning and risky placement row', async () => {
    mockExec.mockResolvedValue(aboutToFoul);
    renderWithProviders(<OpenFaceChinesePage />);

    const warning = await screen.findByTestId('ofc-foul-risk-warning');
    expect(warning.className).toContain('text-ds-error-text');
    expect(warning.className).not.toContain('sr-only');

    const riskyButton = screen.getByTestId('place-front');
    expect(riskyButton).toHaveAttribute('data-foul-risk', 'true');
    expect(riskyButton.className).toContain('ring-ds-error');
  });

  it('says nothing while no placement would foul', async () => {
    mockExec.mockResolvedValue(placingState);
    renderWithProviders(<OpenFaceChinesePage />);
    await waitFor(() => expect(screen.getByTestId('place-front')).toBeInTheDocument());

    expect(screen.getByTestId('place-front')).not.toHaveAttribute('data-foul-risk');
    expect(screen.getByTestId('ofc-foul-risk-warning')).toHaveTextContent('');
  });
});

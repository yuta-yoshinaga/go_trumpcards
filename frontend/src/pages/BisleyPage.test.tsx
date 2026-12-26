import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, bisleyApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BisleyResponse, BisleyTableauCard, Card, CardDesign } from '../types/card';
import { BisleyPage } from './BisleyPage';

vi.mock('../api/gameApi', () => ({
  bisleyApi: { exec: vi.fn() },
  actionLogApi: { bisley: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

const mockExec = vi.mocked(bisleyApi.exec);

function makeTableau(cols: BisleyTableauCard[][]): BisleyTableauCard[][] {
  return Array.from({ length: 13 }, (_, i) => cols[i] ?? []);
}

const card = (design: CardDesign, value: number): Card => ({ design, value });

const playingState: BisleyResponse = {
  legalTargets: {},
  tableau: makeTableau([
    [
      { card: card('SPADE', 9), faceUp: true },
      { card: card('SPADE', 5), faceUp: true },
    ],
    [{ card: card('HEART', 6), faceUp: true }],
  ]),
  aceFoundations: [[card('SPADE', 1)], [card('CLOVER', 1)], [card('HEART', 1)], [card('DIAMOND', 1)]],
  kingFoundations: [[], [], [], []],
  foundationSize: 13,
  phase: 0,
  moveCount: 3,
  canUndo: false,
  isStalemate: false,
  message: '',
};

const gameClearState: BisleyResponse = {
  ...playingState,
  phase: 1,
  message: 'ゲームクリア！',
  messageCode: 'bisley.gameClear',
  messageParams: { moveCount: '42' },
};

const gameOverState: BisleyResponse = {
  ...playingState,
  phase: 2,
  message: 'ゲームオーバー',
  messageCode: 'bisley.gameOver',
};

describe('BisleyPage', () => {
  it('shows editable settings in CLI mode without the landscape banner', async () => {
    localStorage.clear();
    const setHintEnabled = vi.fn();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled });
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await screen.findByTestId('phase-indicator');
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    expect(screen.queryByText(/横向き/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setHintEnabled).toHaveBeenCalledWith(true);
    localStorage.removeItem('cli-mode-bisley');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() });
  });

  it('places settings details inside scrollable play area on mobile and outside on desktop', async () => {
    const original = window.innerWidth;
    mockExec.mockResolvedValue(playingState);
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
      window.dispatchEvent(new Event('resize'));
      const { container: mobileContainer, unmount } = renderWithProviders(<BisleyPage />);
      const mobileSettingsDetails = (await screen.findByText('設定')).closest('details');
      const mobileTableau = mobileContainer.querySelector('[data-tutorial="bisley-tableau"]');
      const mobilePlayArea = mobileTableau?.closest('.overflow-y-auto');
      expect(mobilePlayArea).not.toBeNull();
      expect(mobileSettingsDetails).not.toBeNull();
      expect(mobilePlayArea?.contains(mobileSettingsDetails)).toBe(true);
      expect(
        mobileTableau &&
          mobileSettingsDetails &&
          mobileTableau.compareDocumentPosition(mobileSettingsDetails) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      unmount();

      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
      window.dispatchEvent(new Event('resize'));
      const { container: desktopContainer } = renderWithProviders(<BisleyPage />);
      const desktopSettingsDetails = (await screen.findByText('設定')).closest('details');
      const desktopTableau = desktopContainer.querySelector('[data-tutorial="bisley-tableau"]');
      const desktopPlayArea = desktopTableau?.closest('.overflow-y-auto');
      expect(desktopPlayArea).not.toBeNull();
      expect(desktopSettingsDetails).not.toBeNull();
      expect(desktopPlayArea?.contains(desktopSettingsDetails)).toBe(false);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('calls reset on initial render', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(mockExec.mock.calls[0]?.[0]).toBe('reset');
  });

  it('renders heading and move count', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByText(/ビズリー/)).toBeInTheDocument());
    expect(screen.getByText(/手数: 3/)).toBeInTheDocument();
  });

  it('opens the action log during play and disables game shortcuts while it is open', async () => {
    mockExec.mockResolvedValue(playingState);
    vi.mocked(actionLogApi.bisley).mockResolvedValue({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'move', detail: '列 0 から組札へ' }],
    });
    renderWithProviders(<BisleyPage />);

    const button = await screen.findByRole('button', { name: '棋譜を見る' });
    fireEvent.click(button);
    const actionLog = await screen.findByRole('region', { name: '棋譜' });
    expect(actionLog).toHaveTextContent('move: 列 0 から組札へ');

    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'h' });
    fireEvent.keyDown(document, { key: 'z' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('renders four ascending piles and four empty descending piles', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getAllByLabelText(/昇順組札 スート計 1 \/ 13枚/).length).toBe(4));
    expect(screen.getAllByLabelText(/空の降順組札/).length).toBe(4);
  });

  it('shows foundation progress during play and includes it in accessible names', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [card('SPADE', 1), card('SPADE', 2), card('SPADE', 3)],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
      kingFoundations: [[card('SPADE', 13), card('SPADE', 12)], [], [], []],
      foundationSize: 13,
    });
    renderWithProviders(<BisleyPage />);
    const ascendingPile = await screen.findByRole('button', { name: /♠ 昇順組札 スート計 5 \/ 13枚/ });
    const descendingPile = screen.getByRole('button', { name: /♠ 降順組札 スート計 5 \/ 13枚/ });
    expect(ascendingPile).toHaveAccessibleName(/5 \/ 13枚/);
    expect(descendingPile).toHaveAccessibleName(/5 \/ 13枚/);
    expect(screen.getAllByText('スート計 5 / 13枚')).toHaveLength(1);
  });

  it('announces the next rank for both directions at different counts', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [card('SPADE', 1), card('SPADE', 2)],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
      kingFoundations: [[card('SPADE', 13), card('SPADE', 12), card('SPADE', 11)], [], [], []],
    });
    renderWithProviders(<BisleyPage />);

    const ascending = await screen.findByRole('button', { name: '♠ 昇順組札 スート計 5 / 13枚、次に置くべきカード 3' });
    const descending = screen.getByRole('button', { name: '♠ 降順組札 スート計 5 / 13枚、次に置くべきカード 10' });
    expect(ascending).toHaveAccessibleName('♠ 昇順組札 スート計 5 / 13枚、次に置くべきカード 3');
    expect(descending).toHaveAccessibleName('♠ 降順組札 スート計 5 / 13枚、次に置くべきカード 10');
    expect(ascending.getAttribute('aria-label')).not.toContain('{{');
    expect(descending.getAttribute('aria-label')).not.toContain('{{');
  });

  it('does not announce a next rank for completed foundations', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [...Array.from({ length: 13 }, (_, i) => card('SPADE', i + 1))],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
      kingFoundations: [[], [], [], []],
    });
    renderWithProviders(<BisleyPage />);

    const ascending = await screen.findByRole('button', { name: '♠ 昇順組札 スート計 13 / 13枚' });
    const descending = screen.getByRole('button', {
      name: '♠ 降順組札 スート計 13 / 13枚（このスートは反対側の組札で完成しています）',
    });
    expect(ascending).not.toHaveAccessibleName(/次/);
    expect(descending).not.toHaveAccessibleName(/次/);
    expect(ascending.getAttribute('aria-label')).not.toContain('{{');
    expect(descending.getAttribute('aria-label')).not.toContain('{{');
  });

  it('does not show next rank badges or labels when foundations meet', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [...Array.from({ length: 6 }, (_, i) => card('SPADE', i + 1))],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
      kingFoundations: [[...Array.from({ length: 7 }, (_, i) => card('SPADE', 13 - i))], [], [], []],
    });
    renderWithProviders(<BisleyPage />);

    const ascending = await screen.findByRole('button', { name: '♠ 昇順組札 スート計 13 / 13枚' });
    const descending = screen.getByRole('button', { name: '♠ 降順組札 スート計 13 / 13枚' });
    expect(ascending).not.toHaveAccessibleName(/次/);
    expect(descending).not.toHaveAccessibleName(/次/);
    expect(within(ascending.parentElement as HTMLElement).queryByText(/次:/)).not.toBeInTheDocument();
    expect(within(descending.parentElement as HTMLElement).queryByText(/次:/)).not.toBeInTheDocument();
  });

  it('labels all thirteen tableau columns with their 0-based index (matching hint text)', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByText('#0')).toBeInTheDocument());
    // Columns are numbered #0..#12 to match formatHintZone's raw fromCol/toIdx.
    for (let i = 0; i < 13; i++) {
      expect(screen.getByText(`#${i}`)).toBeInTheDocument();
    }
  });

  it('renders empty columns as non-interactive placeholders', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    // Bisley forbids moving onto an empty column, so unlike the other open
    // tableaus these must not be drop/click targets at all.
    await waitFor(() => expect(screen.getAllByLabelText(/空のタブロー列/).length).toBe(11));
    expect(screen.queryByRole('button', { name: /空のタブロー列/ })).not.toBeInTheDocument();
  });

  it('renders giveup button when playing', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ギブアップ' })).toBeInTheDocument());
  });

  it('hides giveup button when game cleared', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ギブアップ' })).not.toBeInTheDocument());
  });

  it('giveup button opens a confirm dialog and only dispatches giveup after confirm', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ギブアップ' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(gameOverState);
    fireEvent.click(screen.getByRole('button', { name: 'ギブアップ' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('giveup');
    expect(screen.getByText('投了確認')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('giveup'));
  });

  it('shows phase name in header for game over', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getAllByText(/ゲームオーバー/).length).toBeGreaterThan(0));
  });

  it('counts both foundation sets in the game-over summary', async () => {
    mockExec.mockResolvedValue(gameOverState); // 4 aces, no kings → 4/52 (8%)
    renderWithProviders(<BisleyPage />);
    const summary = await screen.findByTestId('bisley-gameover-summary');
    expect(summary).toHaveTextContent('4/52');
    expect(summary).toHaveTextContent('8%');
  });

  it('includes the descending piles in the summary count', async () => {
    mockExec.mockResolvedValue({
      ...gameOverState,
      kingFoundations: [[card('SPADE', 13), card('SPADE', 12)], [card('CLOVER', 13)], [], []],
    });
    renderWithProviders(<BisleyPage />);
    const summary = await screen.findByTestId('bisley-gameover-summary');
    expect(summary).toHaveTextContent('7/52');
  });

  it('does not show the progress summary on game clear', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getAllByText(/ゲームクリア/).length).toBeGreaterThan(0));
    expect(screen.queryByTestId('bisley-gameover-summary')).not.toBeInTheDocument();
  });

  it('disables the auto-complete button and shows a reason when only the dealt aces are up', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    const btn = await screen.findByTestId('autocomplete-button');
    expect(btn).toBeDisabled();
    expect(btn.className).not.toContain('animate-pulse');
    expect(btn).toHaveAttribute('title');
  });

  it('enables and pulses auto-complete once an ascending pile builds past its ace', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [card('SPADE', 1), card('SPADE', 2)],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
    });
    renderWithProviders(<BisleyPage />);
    const btn = await screen.findByTestId('autocomplete-button');
    expect(btn).toBeEnabled();
    expect(btn.className).toContain('animate-pulse');
  });

  it('shows and announces the ready badge beside the auto-complete button', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [card('SPADE', 1), card('SPADE', 2)],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
    });
    renderWithProviders(<BisleyPage />);
    const button = await screen.findByTestId('autocomplete-button');
    const badge = await screen.findByTestId('bisley-autocomplete-ready-badge');
    expect(button.parentElement).toContainElement(badge);
    expect(badge).toHaveAttribute('aria-live', 'polite');
    expect(badge).toHaveTextContent('オートコンプリート可能！');
  });

  it('announces auto-complete start and completion in a persistent live region', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockExec.mockResolvedValue({
      ...playingState,
      aceFoundations: [
        [card('SPADE', 1), card('SPADE', 2)],
        [card('CLOVER', 1)],
        [card('HEART', 1)],
        [card('DIAMOND', 1)],
      ],
    });
    const { unmount } = renderWithProviders(<BisleyPage />);
    try {
      await vi.waitFor(() => expect(screen.getByTestId('autocomplete-button')).toBeEnabled());
      const liveRegion = screen.getByTestId('bisley-autocomplete-live');
      expect(liveRegion).toHaveAttribute('role', 'status');
      expect(liveRegion).toHaveAttribute('aria-live', 'polite');
      expect(liveRegion).toHaveClass('sr-only');
      expect(liveRegion).toBeEmptyDOMElement();

      fireEvent.click(screen.getByTestId('autocomplete-button'));
      expect(liveRegion).toHaveTextContent('オートコンプリートを開始しました');
      act(() => {
        vi.advanceTimersByTime(3001);
      });
      expect(liveRegion).toHaveTextContent('オートコンプリートの処理が終わりました');
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });

  it('enables auto-complete as soon as a descending pile opens', async () => {
    // The King foundations start empty, so a single card there already counts as
    // progress — unlike the aces, which are seeded by the deal.
    mockExec.mockResolvedValue({
      ...playingState,
      kingFoundations: [[card('SPADE', 13)], [], [], []],
    });
    renderWithProviders(<BisleyPage />);
    const btn = await screen.findByTestId('autocomplete-button');
    expect(btn).toBeEnabled();
  });

  it('shows StalemateEscapeButton when stalemate flag is set', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      isStalemate: true,
      undoToEscape: 2,
      canUndo: true,
    });
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByTestId('stalemate-escape-button')).toBeInTheDocument());
  });

  it('selecting a tableau card marks it as selected', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    const sourceBtn = await screen.findByRole('button', { name: /^♠ 5（/ });
    fireEvent.click(sourceBtn);
    await waitFor(() => expect(sourceBtn).toHaveAttribute('aria-pressed', 'true'));
  });

  it('keeps empty foundation targets focusable and explains selection before a source is chosen', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    const btn = await screen.findByRole('button', { name: '空の降順組札 (♠) スート計 1 / 13枚、次に置くべきカード K' });
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    const hintId = btn.getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId ?? '')).toHaveTextContent('先に移動する札を選んでください');
    mockExec.mockClear();
    fireEvent.click(btn);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('move', expect.anything(), expect.anything());
  });

  it('sends the descending zone when a King foundation is chosen as target', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    const sourceBtn = await screen.findByRole('button', { name: /^♠ 5（/ });
    fireEvent.click(sourceBtn);
    await waitFor(() => expect(sourceBtn).toHaveAttribute('aria-pressed', 'true'));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '空の降順組札 (♠) スート計 1 / 13枚、次に置くべきカード K' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('move', { zone: 'tableau', col: 0 }, { zone: 'king', col: 0 }),
    );
  });

  it('names each tableau card with its position for screen readers', async () => {
    // Earlier tests in this file queue one-shot resolutions and can leave CLI
    // mode persisted in localStorage; reset both so the board actually renders.
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getAllByLabelText(/列\d+・上から\d+枚目/).length).toBeGreaterThan(0));
  });
});

// Keyboard shortcuts are bound by useActionKeyboardNav and advertised by
// ActionShortcutsPanel; assert the keys actually run their action (#4429).
describe('BisleyPage keyboard shortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() });
  });

  it.each([
    ['h', 'hint'],
    ['a', 'autocomplete'],
    ['z', 'undo'],
  ])('pressing %s dispatches %s', async (key, command) => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(playingState);
    fireEvent.keyDown(document, { key });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(command));
  });

  it('pressing g asks for give-up confirmation rather than firing it', async () => {
    mockExec.mockResolvedValue(playingState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'g' });
    expect(await screen.findByText('投了確認')).toBeInTheDocument();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('ignores shortcuts once the game has ended', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    mockExec.mockClear();
    for (const key of ['h', 'a', 'z']) {
      fireEvent.keyDown(document, { key });
    }
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });
});
describe('BisleyPage hover targets', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() });
  });

  it('hides server targets when the game is no longer playing', async () => {
    mockExec.mockResolvedValue({ ...gameOverState, legalTargets: { 'tableau-0': { tableau: [2] } } });
    renderWithProviders(<BisleyPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByText(/列目へ動かせます/)).not.toBeInTheDocument();
  });

  it('hides server targets outside play, on non-top cards, and when a source has no targets', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      tableau: makeTableau([
        [
          { card: card('SPADE', 9), faceUp: true },
          { card: card('SPADE', 5), faceUp: true },
        ],
        [{ card: card('HEART', 6), faceUp: true }],
      ]),
      legalTargets: { 'tableau-0': { tableau: [2] }, 'tableau-1': { tableau: [] } },
    });
    renderWithProviders(<BisleyPage />);
    expect(await screen.findAllByText('3 列目へ動かせます')).toHaveLength(2);
    expect(screen.getAllByText(/列目へ動かせます/)).toHaveLength(2);
    const topCard = screen.getByRole('button', { name: /♠ 5/ });
    expect(topCard).toHaveAttribute('aria-describedby');
  });

  it('renders hover targets on the top card of a tableau column', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      tableau: makeTableau([
        [{ card: card('SPADE', 5), faceUp: true }],
        [{ card: card('HEART', 1), faceUp: true }],
        [{ card: card('CLOVER', 13), faceUp: true }],
        [],
      ]),
      // Server response intentionally disagrees with the old rank-based mirror.
      legalTargets: { 'tableau-0': { tableau: [1, 2] }, 'tableau-1': { tableau: [4] }, 'tableau-2': { tableau: [8] } },
    });
    renderWithProviders(<BisleyPage />);

    // The tooltip follows the server's destinations, even when they contradict local rank rules.
    expect(await screen.findAllByText('2 / 3 列目へ動かせます')).toHaveLength(2);
    expect(await screen.findAllByText('5 列目へ動かせます')).toHaveLength(2);
    expect(await screen.findAllByText('9 列目へ動かせます')).toHaveLength(2);

    // 読み上げに届く形で紐づいていること。説明が在っても紐づいていなければ読まれない。
    const spadeFive = screen.getByRole('button', { name: /♠ 5/ });
    const describedBy = spadeFive.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe('2 / 3 列目へ動かせます');

    // 否定コントロール: Ace や King の逆方向がないこと

    // 空列には出ないこと。3列 x（sr-only + 目で見るツールチップ）= 6 で、
    // 4列目（空）は何も出さない。
    expect(screen.getAllByText(/列目へ動かせます/)).toHaveLength(6);
  });
});

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sixcardgolfApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, SixCardGolfResponse, SixCardGolfSlot } from '../types/card';
import { SixCardGolfPage } from './SixCardGolfPage';

vi.mock('../api/gameApi', () => ({
  sixcardgolfApi: { exec: vi.fn() },
  actionLogApi: { sixcardgolf: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useCardDimensions: () => ({ cardWidth: 60, isMobile: window.innerWidth < 640 }),
  useBreakpoint: () => (window.innerWidth >= 1024 ? 'largeDesktop' : window.innerWidth >= 640 ? 'desktop' : 'mobile'),
}));

const mockExec = vi.mocked(sixcardgolfApi.exec);

const card = (value: number): Card => ({ design: 'SPADE', value }) as unknown as Card;
const slot = (value: number): SixCardGolfSlot => ({ card: card(value), faceUp: true });

function makeState(overrides: Partial<SixCardGolfResponse> = {}): SixCardGolfResponse {
  const grid = [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)];
  return {
    players: [
      { id: 0, isHuman: true, grid, roundScore: 28, cumulativeScore: 28, allFaceUp: true },
      { id: 1, isHuman: false, grid: [...grid], roundScore: 10, cumulativeScore: 10, allFaceUp: true },
    ],
    phase: 3, // SCG_PHASE_ROUND_OVER
    roundNumber: 1,
    roundScoreHistory: [],
    totalRounds: 9,
    currentPlayerIdx: 0,
    discardTop: card(4),
    drawPileCount: 20,
    drawnCard: null,
    drawnFromDiscard: false,
    canFlip: false,
    finalTurnTrigger: -1,
    gameEndFlag: false,
    winnerIdx: -1,
    config: { playerCount: 2, cpuDifficulty: 1, rounds: 9 },
    message: '',
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  mockExec.mockReset();
  mockExec.mockResolvedValue(makeState());
});

afterEach(() => localStorage.removeItem('cli-mode-sixcardgolf'));

describe('SixCardGolfPage', () => {
  it('uses an opaque warning surface with on-accent text for the active player', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, currentPlayerIdx: 0 }));
    renderWithProviders(<SixCardGolfPage />);
    await screen.findByTestId('scg-seat-0');
    const activeScore = screen.getByTestId('scg-player-score-0');
    const inactiveScore = screen.getByTestId('scg-player-score-1');
    expect(activeScore).toHaveClass('bg-ds-warning', 'text-ds-text-on-accent');
    expect(activeScore).not.toHaveClass('text-white');
    expect(inactiveScore).not.toHaveClass('bg-ds-warning');
  });

  it('uses a phase label instead of repeating the setup instruction', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 0, canFlip: true, message: '最初にめくる2枚を選んでください。' }));
    renderWithProviders(<SixCardGolfPage />);

    expect(await screen.findByText('初期めくり')).toBeInTheDocument();
    expect(screen.getByText('最初にめくる2枚を選んでください。')).toBeInTheDocument();
    expect(screen.queryByText('初期カードを2枚めくってください')).not.toBeInTheDocument();
  });

  it('places the player boards before the stock area at intermediate widths', async () => {
    const previousWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
    const { container } = renderWithProviders(<SixCardGolfPage />);
    await screen.findByTestId('scg-seat-0');
    const humanSeat = container.querySelector('[data-testid="scg-seat-0"]');
    const stockArea = container.querySelector('[data-tutorial="scg-stock"]');
    expect(stockArea).not.toBeNull();
    expect(humanSeat).not.toBeNull();
    if (!stockArea || !humanSeat) throw new Error('Expected the stock area and human board to render');
    expect(humanSeat.compareDocumentPosition(stockArea) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: previousWidth });
  });

  it('places the draw area before wrapped player boards on large desktop', async () => {
    const previousWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
    mockExec.mockResolvedValue(makeState({ phase: 1, currentPlayerIdx: 0 }));
    const { container } = renderWithProviders(<SixCardGolfPage />);

    await screen.findByTestId('scg-seat-0');
    const stockArea = container.querySelector('[data-tutorial="scg-stock"]');
    const humanSeat = container.querySelector('[data-testid="scg-seat-0"]');
    expect(stockArea).not.toBeNull();
    expect(humanSeat).not.toBeNull();
    if (!stockArea || !humanSeat) throw new Error('Expected the stock area and human board to render');
    expect(stockArea).toHaveClass('justify-center');
    expect(stockArea.compareDocumentPosition(humanSeat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(humanSeat?.parentElement).toHaveClass('flex-wrap');

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: previousWidth });
    window.dispatchEvent(new Event('resize'));
  });
  it('shows every completed round score and cumulative totals after the game', async () => {
    mockExec.mockResolvedValue(
      makeState({
        gameEndFlag: true,
        roundScoreHistory: [
          [12, 8],
          [5, 9],
        ],
        players: [
          {
            id: 0,
            isHuman: true,
            grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
            roundScore: 5,
            cumulativeScore: 17,
            allFaceUp: true,
          },
          {
            id: 1,
            isHuman: false,
            grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
            roundScore: 9,
            cumulativeScore: 17,
            allFaceUp: true,
          },
        ],
      }),
    );
    renderWithProviders(<SixCardGolfPage />);
    expect(await screen.findByLabelText('ヒント')).toBeInTheDocument();
    expect(screen.queryByText('hint', { exact: true })).not.toBeInTheDocument();
    const history = await screen.findByRole('region', { name: 'ラウンド別スコア' });
    expect(within(history).getByText('12')).toBeInTheDocument();
    expect(within(history).getByText('8')).toBeInTheDocument();
    expect(within(history).getAllByText('17')).toHaveLength(2);
    expect(within(history).getByText('累計')).toBeInTheDocument();
  });
  it('shows and announces the final turn trigger and current player', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, finalTurnTrigger: 0, currentPlayerIdx: 1 }));
    renderWithProviders(<SixCardGolfPage />);

    const status = await screen.findByTestId('sixcardgolf-final-turn-status');
    expect(status).toHaveTextContent('最終ターン');
    expect(status).toHaveTextContent('あなたが全カードを公開');
    expect(status).toHaveTextContent('現在の手番: CPU1');
    expect(screen.getByTestId('sixcardgolf-final-turn-live')).toHaveTextContent('あなたが全カードを公開');
    expect(within(status).getByText('あなたが全カードを公開！最終ターンです')).toHaveAttribute('aria-hidden', 'true');
    expect(within(status).getByText('最終ターン', { selector: 'strong' })).not.toHaveAttribute('aria-hidden');
    expect(within(status).getByText('現在の手番: CPU1')).not.toHaveAttribute('aria-hidden');
    expect(
      screen.getByText('最終ターン', { selector: '[data-testid="sixcardgolf-final-turn-status"] strong' }),
    ).toBeInTheDocument();

    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      expect(status).toHaveTextContent('Final Turn');
      expect(status).toHaveTextContent('You revealed all cards! Final turn!');
      expect(status).toHaveTextContent('Current turn: CPU 1');
      expect(screen.getByTestId('sixcardgolf-final-turn-live')).toHaveTextContent(
        'You revealed all cards! Final turn!',
      );
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('identifies the discard card as a draw option only during the human draw phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1 }));
    renderWithProviders(<SixCardGolfPage />);

    const discardOption = await screen.findByTestId('scg-discard-draw-option');
    expect(within(discardOption).getAllByText('捨て札から引く', { exact: true })).toHaveLength(1);
    expect(discardOption).not.toHaveTextContent('引けません');
    expect(discardOption).toHaveClass('ring-2');
    expect(screen.getByRole('button', { name: '捨て札から引く' })).toBeInTheDocument();

    mockExec.mockResolvedValue(makeState({ phase: 3 }));
    fireEvent.click(screen.getByRole('button', { name: '捨て札から引く' }));
    await waitFor(() => expect(screen.getByTestId('scg-discard-draw-option')).toHaveTextContent('引けません'));
    expect(screen.getByTestId('scg-discard-draw-option')).not.toHaveClass('ring-2');
    expect(screen.queryByRole('button', { name: '捨て札から引く' })).not.toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<SixCardGolfPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith({ command: 'reset' }));
  });

  it('disables card slots and turn actions while an API request is pending', async () => {
    let resolveAction!: (state: SixCardGolfResponse) => void;
    mockExec
      .mockResolvedValueOnce(
        makeState({
          phase: 2,
          drawnCard: card(8),
          players: [
            {
              id: 0,
              isHuman: true,
              grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
              roundScore: 0,
              cumulativeScore: 0,
              allFaceUp: false,
            },
            {
              id: 1,
              isHuman: false,
              grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
              roundScore: 0,
              cumulativeScore: 0,
              allFaceUp: false,
            },
          ],
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveAction = resolve;
          }),
      );
    renderWithProviders(<SixCardGolfPage />);

    await screen.findByRole('button', { name: '捨てる' });
    const swapSlots = screen.getAllByRole('button', { name: /♠ 5、位置[0-5]（交換）/ });
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));

    await waitFor(() => {
      for (const button of swapSlots) expect(button).toBeDisabled();
    });
    expect(swapSlots[0]).toHaveAccessibleName('♠ 5、位置0');
    expect(screen.getByRole('button', { name: '捨てる' })).toBeDisabled();

    resolveAction(
      makeState({
        phase: 2,
        drawnCard: card(8),
        players: [
          {
            id: 0,
            isHuman: true,
            grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
            roundScore: 0,
            cumulativeScore: 0,
            allFaceUp: false,
          },
          {
            id: 1,
            isHuman: false,
            grid: [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)],
            roundScore: 0,
            cumulativeScore: 0,
            allFaceUp: false,
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('button', { name: /♠ 5、位置[0-5]（交換）/ })
          .some((button) => !button.hasAttribute('disabled')),
      ).toBe(true),
    );
  });

  it('shows per-column score badges at round over, marking matched pairs', async () => {
    renderWithProviders(<SixCardGolfPage />);
    const breakdown = await screen.findByTestId('scg-column-scores');
    expect(breakdown).toBeInTheDocument();
    // Column 0 is a 5-over-5 pair → 0pt with success highlight.
    const col0 = screen.getByTestId('scg-column-score-0');
    expect(col0.className).toContain('bg-ds-success');
    expect(col0).toHaveTextContent('0pt (ペア)');
    // Column 1 (3 over 9) is not a pair → no success highlight.
    const col1 = screen.getByTestId('scg-column-score-1');
    expect(col1.className).not.toContain('bg-ds-success');
    expect(col1).not.toHaveTextContent('ペア');
  });

  it('localizes the face-down grid slot aria-label', async () => {
    const faceDownGrid = [
      { card: null, faceUp: false } as unknown as SixCardGolfSlot,
      slot(3),
      slot(7),
      slot(5),
      slot(9),
      slot(2),
    ];
    mockExec.mockResolvedValue(
      makeState({
        phase: 1, // player turn
        players: [
          { id: 0, isHuman: true, grid: faceDownGrid, roundScore: 0, cumulativeScore: 0, allFaceUp: false },
          { id: 1, isHuman: false, grid: [...faceDownGrid], roundScore: 0, cumulativeScore: 0, allFaceUp: false },
        ],
      }),
    );
    renderWithProviders(<SixCardGolfPage />);
    // Position 0 (the repository's 0-based position convention), face down.
    await waitFor(() => expect(screen.getAllByRole('button', { name: '位置0（裏向き）' }).length).toBeGreaterThan(0));
    // A face-up slot still reads its card name.
    expect(screen.getAllByRole('button', { name: /♠ 3、位置[1-5]/ }).length).toBeGreaterThan(0);
  });

  it('includes the 0-based position and current action in operable grid slot names', async () => {
    const faceDownGrid = [
      { card: null, faceUp: false } as unknown as SixCardGolfSlot,
      slot(3),
      slot(7),
      slot(5),
      slot(9),
      slot(2),
    ];
    const players = [
      { id: 0, isHuman: true, grid: faceDownGrid, roundScore: 0, cumulativeScore: 0, allFaceUp: false },
      { id: 1, isHuman: false, grid: [...faceDownGrid], roundScore: 0, cumulativeScore: 0, allFaceUp: false },
    ];

    mockExec.mockResolvedValue(makeState({ phase: 0, players }));
    let view = renderWithProviders(<SixCardGolfPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '位置0（裏向き）（初期公開）' })).toBeInTheDocument(),
    );
    expect(screen.getAllByRole('button', { name: /♠ 3、位置1$/ })).toHaveLength(2);

    mockExec.mockResolvedValue(makeState({ phase: 2, drawnCard: card(8), players }));
    view.unmount();
    view = renderWithProviders(<SixCardGolfPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ 3、位置1（交換）' })).toBeInTheDocument());

    mockExec.mockResolvedValue(makeState({ phase: 1, canFlip: true, players }));
    view.unmount();
    renderWithProviders(<SixCardGolfPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '位置0（裏向き）（公開）' })).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: '♠ 3、位置1' })).toHaveLength(2);

    mockExec.mockResolvedValue(makeState({ phase: 3, players }));
    view.unmount();
    renderWithProviders(<SixCardGolfPage />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /♠ 3、位置1$/ })).toHaveLength(4));
  });

  it('shows the human column breakdown during active play, marking uncertain columns', async () => {
    const faceDownGrid = [
      slot(5),
      slot(3),
      slot(7),
      { card: null, faceUp: false } as unknown as SixCardGolfSlot, // column 0 bottom still hidden
      slot(9),
      slot(2),
    ];
    mockExec.mockResolvedValue(
      makeState({
        phase: 1, // player turn
        players: [
          { id: 0, isHuman: true, grid: faceDownGrid, roundScore: 0, cumulativeScore: 0, allFaceUp: false },
          { id: 1, isHuman: false, grid: [...faceDownGrid], roundScore: 0, cumulativeScore: 0, allFaceUp: false },
        ],
      }),
    );
    renderWithProviders(<SixCardGolfPage />);
    // The breakdown is now visible mid-play.
    await screen.findByTestId('scg-column-scores');
    // Column 0 has a hidden bottom card → uncertain "+?" display; column 1 is fully revealed.
    expect(screen.getByTestId('scg-column-score-0')).toHaveTextContent('+?');
    expect(screen.getByTestId('scg-column-score-1')).not.toHaveTextContent('+?');
  });

  describe('hinted slot highlight', () => {
    it('marks the slot the hint points at', async () => {
      vi.mocked(useGameHint).mockReturnValue({
        hint: { targetAction: 'swap', reason: 'hintReason.swapHigh', confidence: 'strong', targetPos: 1 },
        hintEnabled: true,
        setHintEnabled: vi.fn(),
      });
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const hinted = document.querySelectorAll('[data-hinted="true"]');
      expect(hinted).toHaveLength(1);
    });

    it('marks nothing while hints are off', async () => {
      vi.mocked(useGameHint).mockReturnValue({
        hint: { targetAction: 'swap', reason: 'hintReason.swapHigh', confidence: 'strong', targetPos: 1 },
        hintEnabled: false,
        setHintEnabled: vi.fn(),
      });
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(document.querySelectorAll('[data-hinted="true"]')).toHaveLength(0);
    });

    it('marks nothing when the hint carries no position', async () => {
      vi.mocked(useGameHint).mockReturnValue({
        hint: { targetAction: 'discard', reason: 'hintReason.discardHigh', confidence: 'strong' },
        hintEnabled: true,
        setHintEnabled: vi.fn(),
      });
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(document.querySelectorAll('[data-hinted="true"]')).toHaveLength(0);
    });
  });

  // CUI には sd/sp/sr があり 2〜4 人戦も短縮ラウンドも遊べるのに、Web には設定
  // パネルが無く常に既定 (2人・9ラウンド) で始まっていた (#5616)。
  it('keeps selected settings on CLI reset', async () => {
    localStorage.removeItem('cli-mode-sixcardgolf');
    renderWithProviders(<SixCardGolfPage />);
    fireEvent.change(await screen.findByTestId('scg-player-count'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    mockExec.mockClear();
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith({
        command: 'reset',
        config: { playerCount: 4, cpuDifficulty: 1, rounds: 9 },
      }),
    );
  });
  describe('settings', () => {
    it('starts a new game with the chosen player count', async () => {
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith({ command: 'reset' }));
      mockExec.mockClear();

      fireEvent.change(screen.getByTestId('scg-player-count'), { target: { value: '4' } });
      fireEvent.click(screen.getByTestId('scg-apply-settings'));

      await waitFor(() =>
        expect(mockExec).toHaveBeenCalledWith({
          command: 'reset',
          config: { playerCount: 4, cpuDifficulty: 1, rounds: 9 },
        }),
      );
    });

    it('starts a new game with the chosen round count', async () => {
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith({ command: 'reset' }));
      mockExec.mockClear();

      fireEvent.change(screen.getByTestId('scg-rounds'), { target: { value: '3' } });
      fireEvent.click(screen.getByTestId('scg-apply-settings'));

      await waitFor(() =>
        expect(mockExec).toHaveBeenCalledWith({
          command: 'reset',
          config: { playerCount: 2, cpuDifficulty: 1, rounds: 3 },
        }),
      );
    });

    it('starts a new game with the chosen CPU difficulty', async () => {
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith({ command: 'reset' }));
      mockExec.mockClear();

      fireEvent.change(screen.getByTestId('scg-cpu-difficulty'), { target: { value: '2' } });
      fireEvent.click(screen.getByTestId('scg-apply-settings'));

      await waitFor(() =>
        expect(mockExec).toHaveBeenCalledWith({
          command: 'reset',
          config: { playerCount: 2, cpuDifficulty: 2, rounds: 9 },
        }),
      );
    });

    // フッタの「リセット/次のゲーム」で設定が黙って既定へ戻らないこと。
    // 戻ってしまうと、このページが避けようとしている「選択が黙って消える」
    // そのものになる。
    it('keeps the chosen settings when the footer reset is used', async () => {
      // 終局状態にして確認ダイアログを挟まない経路にする。局の途中だと
      // GameResetButton は先に確認を出すので、onReset まで届かない。
      mockExec.mockResolvedValue(makeState({ gameEndFlag: true }));
      renderWithProviders(<SixCardGolfPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith({ command: 'reset' }));

      fireEvent.change(screen.getByTestId('scg-player-count'), { target: { value: '3' } });
      fireEvent.change(screen.getByTestId('scg-rounds'), { target: { value: '6' } });
      mockExec.mockClear();

      fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));

      await waitFor(() =>
        expect(mockExec).toHaveBeenCalledWith({
          command: 'reset',
          config: { playerCount: 3, cpuDifficulty: 1, rounds: 6 },
        }),
      );
    });

    it('offers every player count the domain accepts', async () => {
      renderWithProviders(<SixCardGolfPage />);
      // state が来るまではスケルトンなので、待たずに問い合わせると
      // 「選択肢が無い」ではなく「要素が無い」で落ちる。
      await waitFor(() => expect(screen.getByTestId('scg-player-count')).toBeInTheDocument());
      const opts = Array.from(screen.getByTestId('scg-player-count').querySelectorAll('option')).map((o) => o.value);
      // SixCardGolfConfig の PlayerCount は 2〜4。ここが増減したら合わせること。
      expect(opts).toEqual(['2', '3', '4']);
    });

    it('renders a grid for every seat when more than two play', async () => {
      const grid = [slot(5), slot(3), slot(7), slot(5), slot(9), slot(2)];
      mockExec.mockResolvedValue(
        makeState({
          players: [0, 1, 2, 3].map((id) => ({
            id,
            isHuman: id === 0,
            grid: [...grid],
            roundScore: 5,
            cumulativeScore: 5,
            allFaceUp: true,
          })),
          config: { playerCount: 4, cpuDifficulty: 1, rounds: 9 },
        }),
      );
      renderWithProviders(<SixCardGolfPage />);
      // 4 席ぶん描かれること。2 席で固定なら、ここで落ちる。
      // prefix は scg-seat- 。scg-player-count が同じ正規表現に引っかかると
      // 席が 1 つ多く数えられ、2 席固定でも通ってしまう。
      await waitFor(() => expect(screen.getAllByTestId(/^scg-seat-/).length).toBe(4));
    });
  });
});

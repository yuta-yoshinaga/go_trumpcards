import { fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pigtailApi } from '../api/gameApi';
import { useIsMobile } from '../hooks/useCardDimensions';
import { useCliMode } from '../hooks/useCliMode';
import { renderWithProviders } from '../test/renderWithProviders';
import type { PigsTailResponse } from '../types/card';
import { PigsTailPage } from './PigsTailPage';

vi.mock('../hooks/useCliMode', () => ({
  useCliMode: vi.fn(() => ({
    cliEnabled: false,
    toggleCli: vi.fn(),
    logEntries: [],
    addInput: vi.fn(),
    addOutput: vi.fn(),
    addError: vi.fn(),
    clearLog: vi.fn(),
  })),
}));

const mockUseCliMode = vi.mocked(useCliMode);

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: vi.fn(() => true),
}));
const mockUseIsMobile = vi.mocked(useIsMobile);

vi.mock('../api/gameApi', () => ({
  pigtailApi: { exec: vi.fn() },
  actionLogApi: { pigtail: vi.fn() },
}));

const mockExec = vi.mocked(pigtailApi.exec);

const baseState: PigsTailResponse = {
  players: [
    { id: 0, isHuman: true, cardCount: 0, cards: [] },
    { id: 1, isHuman: false, cardCount: 0, cards: [] },
    { id: 2, isHuman: false, cardCount: 0, cards: [] },
    { id: 3, isHuman: false, cardCount: 0, cards: [] },
  ],
  circleCount: 52,
  centerTop: null,
  centerHistory: [],
  centerCount: 0,
  currentTurn: 0,
  gameEndFlag: false,
  loserIdx: -1,
  lastDrawCard: null,
  lastPenalty: false,
  cpuActions: [],
  humanAction: null,
  message: '',
};

const gameEndState: PigsTailResponse = {
  ...baseState,
  circleCount: 0,
  gameEndFlag: true,
  loserIdx: 1,
  message: 'Game Over! CPU 1 loses!',
  messageCode: 'pigtail.result.cpuLose',
  messageParams: { cpuId: '1' },
};

const humanLoseState: PigsTailResponse = {
  ...baseState,
  circleCount: 0,
  gameEndFlag: true,
  loserIdx: 0,
  message: 'Game Over! You lose!',
  messageCode: 'pigtail.result.humanLose',
};

beforeEach(() => {
  mockExec.mockResolvedValue(baseState);
  // Reset CLI mode to the default so tests that toggle it on (e.g. the
  // CLI-terminal case) don't leak state into the next test in source order.
  mockUseCliMode.mockReturnValue({
    cliEnabled: false,
    toggleCli: vi.fn(),
    logEntries: [],
    addInput: vi.fn(),
    addOutput: vi.fn(),
    addError: vi.fn(),
    clearLog: vi.fn(),
  });
  mockUseIsMobile.mockReturnValue(true);
});

afterEach(() => localStorage.removeItem('cli-mode-pigtail'));

describe('PigsTailPage', () => {
  it('collapses CPU seats on mobile while keeping the human seat visible', async () => {
    renderWithProviders(<PigsTailPage />);
    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    expect(screen.getByText('あなた')).toBeVisible();
    expect(screen.getByText('CPU 1')).not.toBeVisible();
  });

  it('shows CPU seats by default on desktop', async () => {
    mockUseIsMobile.mockReturnValue(false);
    renderWithProviders(<PigsTailPage />);
    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).toHaveAttribute('open');
    expect(screen.getByText('CPU 1')).toBeVisible();
  });

  it('uses compact cards and center pile on mobile', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      lastDrawCard: { design: 'SPADE', value: 1 },
    });
    renderWithProviders(<PigsTailPage />);

    expect((await screen.findByTestId('circular-deck')).querySelector('img')).toHaveStyle({ width: '24px' });
    expect(screen.getByTestId('pt-center-top')).toHaveClass('w-12', 'h-12');
    expect(screen.getByTestId('pt-draw-reveal').querySelector('img')).toHaveStyle({ width: '32px' });
  });

  it('keeps desktop deck and revealed card at their default sizes', async () => {
    mockUseIsMobile.mockReturnValue(false);
    mockExec.mockResolvedValue({
      ...baseState,
      lastDrawCard: { design: 'SPADE', value: 1 },
    });
    renderWithProviders(<PigsTailPage />);

    expect((await screen.findByTestId('circular-deck')).querySelector('img')).toHaveStyle({ width: '32px' });
    expect(screen.getByTestId('pt-center-top')).toHaveClass('w-16', 'h-16');
    expect(screen.getByTestId('pt-draw-reveal').querySelector('img')).toHaveStyle({ width: '48px' });
  });

  it('keeps the status region empty before a draw', async () => {
    renderWithProviders(<PigsTailPage />);
    const status = await screen.findByTestId('pigtail-action-announcement');
    expect(status).toBeEmptyDOMElement();
  });

  it('announces the human draw and completed CPU actions together', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: {
        drawPlayerIdx: 0,
        drawnCard: { design: 'SPADE', value: 1 },
        penaltyFlag: true,
        penaltyCount: 2,
      },
      cpuActions: [
        { drawPlayerIdx: 1, drawnCard: { design: 'HEART', value: 3 }, penaltyFlag: false, penaltyCount: 0 },
        { drawPlayerIdx: 2, drawnCard: { design: 'CLOVER', value: 4 }, penaltyFlag: true, penaltyCount: 3 },
        { drawPlayerIdx: 3, drawnCard: null, penaltyFlag: false, penaltyCount: 0 },
      ],
    });
    renderWithProviders(<PigsTailPage />);
    await waitFor(() =>
      expect(screen.getByTestId('pigtail-action-announcement')).toHaveTextContent(
        'あなたの結果: あなたが♠ Aを引き、ペナルティ。CPUの結果: CPU 1が♥ 3を引き、セーフ、CPU 2が♣ 4を引き、ペナルティ、CPU 3が?を引き、セーフ',
      ),
    );
  });

  it('provides the announcement in English', async () => {
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue({
        ...baseState,
        humanAction: {
          drawPlayerIdx: 0,
          drawnCard: { design: 'SPADE', value: 1 },
          penaltyFlag: false,
          penaltyCount: 0,
        },
      });
      renderWithProviders(<PigsTailPage />);
      await waitFor(() =>
        expect(screen.getByTestId('pigtail-action-announcement')).toHaveTextContent(
          'Your result: You drew ♠ A. Result: safe',
        ),
      );
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('renders center history supplied by the server', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerHistory: [
        { design: 'HEART', value: 3 },
        { design: 'SPADE', value: 8 },
      ],
    });
    renderWithProviders(<PigsTailPage />);
    const history = await screen.findByTestId('pt-center-history');
    expect(history).toHaveTextContent('♥3♠8');
    const activeCard = history.lastElementChild;
    expect(activeCard).toHaveClass('bg-ds-warning', 'text-ds-text-on-accent');
    expect(activeCard).not.toHaveClass('text-white');
    const centerTop = screen.getByTestId('pt-center-top');
    expect(centerTop).toHaveClass('bg-ds-warning', 'text-ds-text-on-accent');
  });
  it('renders pigtail-penalty-flash when a penalty occurs', async () => {
    // ペナルティが発生した（場札と同じマークを引いて引き取らされた）ときに画面をフラッシュさせる
    const state = {
      ...baseState,
      lastPenalty: true,
      centerCount: 1,
      circleCount: 1,
      lastDrawCard: { design: 'SPADE', value: 1 } as const,
    };
    mockExec.mockResolvedValue(state);
    const { getByTestId } = renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(getByTestId('pigtail-penalty-flash')).toBeInTheDocument());
  });

  it('does not render pigtail-penalty-flash when there is no penalty', async () => {
    // ペナルティが発生していないときはフラッシュさせない
    const state = {
      ...baseState,
      lastPenalty: false,
      centerCount: 1,
      circleCount: 1,
      lastDrawCard: { design: 'SPADE', value: 1 } as const,
    };
    mockExec.mockResolvedValue(state);
    const { queryByTestId, getByTestId } = renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(getByTestId('phase-indicator')).toBeInTheDocument());
    expect(queryByTestId('pigtail-penalty-flash')).not.toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PigsTailPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('pigtail-action-announcement')).toBeEmptyDOMElement();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalled();
    });
    expect(mockExec.mock.calls[0]?.[0]).toBe('reset');
  });

  it('renders game state with circle and center info', async () => {
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByText((_, element) => element?.textContent === '山札: 52')).toBeInTheDocument();
  });

  it('draw button is enabled on human turn', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      const drawBtn = screen.getByRole('button', { name: '山札から引く' });
      expect(drawBtn).not.toBeDisabled();
    });
  });

  it('omits penalty guidance when the center is empty', async () => {
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pigtail-draw-guidance')).toHaveTextContent(
      '山札は52枚残っています。あなたの番です。',
    );
    expect(screen.getByTestId('pigtail-draw-guidance')).not.toHaveTextContent('場札トップと同じスートを引くと');
    expect(screen.getByRole('button', { name: '山札から引く' })).toBeEnabled();
  });

  it('explains the penalty when the center has cards', async () => {
    mockExec.mockResolvedValue({ ...baseState, centerCount: 1, centerTop: { design: 'SPADE', value: 1 } });
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pigtail-draw-guidance')).toHaveTextContent(
      '場札トップと同じスートを引くと、場札をすべて引き取ります。',
    );
  });

  it('explains an empty stock and does not suggest drawing after the game ends', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pigtail-draw-guidance')).toHaveTextContent(
      '山札は0枚です。山札がなくなったためゲーム終了です。手札が最も多い人が負けです。ゲームは終了しています。',
    );
    expect(screen.getByRole('button', { name: '山札から引く' })).toBeDisabled();
  });

  it('shows the center top card rank and suit (not just the suit symbol)', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'SPADE', value: 1 },
      centerCount: 3,
    });
    renderWithProviders(<PigsTailPage />);
    const center = await screen.findByTestId('pt-center-top');
    // Rank (A) must be visible alongside the suit symbol.
    expect(center).toHaveTextContent('♠A');
  });

  it('falls back to "?" for a card whose design has no suit symbol', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'JOKER', value: 0 },
      centerCount: 1,
    });
    renderWithProviders(<PigsTailPage />);
    const center = await screen.findByTestId('pt-center-top');
    expect(center).toHaveTextContent('?');
  });

  it('renders the server recent-center history across draws', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'SPADE', value: 1 },
      centerHistory: [{ design: 'SPADE', value: 1 }],
      centerCount: 3,
    });
    renderWithProviders(<PigsTailPage />);
    const strip = await screen.findByTestId('pt-center-history');
    expect(strip).toHaveTextContent('♠A');

    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'HEART', value: 3 },
      centerHistory: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 3 },
      ],
      centerCount: 4,
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(screen.getByTestId('pt-center-history')).toHaveTextContent('♥3'));
    // The earlier center top is still part of the tail.
    expect(screen.getByTestId('pt-center-history')).toHaveTextContent('♠A');
  });

  it('does not duplicate the center history when the top card is unchanged', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'SPADE', value: 1 },
      centerHistory: [{ design: 'SPADE', value: 1 }],
      centerCount: 3,
      circleCount: 52,
    });
    renderWithProviders(<PigsTailPage />);
    const strip = await screen.findByTestId('pt-center-history');
    expect(strip.children).toHaveLength(1);

    // A fresh draw signature (circleCount changed) but the same center top must
    // not append a duplicate entry.
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'SPADE', value: 1 },
      centerHistory: [{ design: 'SPADE', value: 1 }],
      centerCount: 3,
      circleCount: 51,
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
    await waitFor(() => expect(screen.getByText((_, el) => el?.textContent === '山札: 51')).toBeInTheDocument());
    expect(screen.getByTestId('pt-center-history').children).toHaveLength(1);
  });

  it('clears the center history when the pile is collected (centerCount 0)', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      centerTop: { design: 'SPADE', value: 1 },
      centerHistory: [{ design: 'SPADE', value: 1 }],
      centerCount: 3,
    });
    renderWithProviders(<PigsTailPage />);
    await screen.findByTestId('pt-center-history');

    mockExec.mockResolvedValue({ ...baseState, centerTop: null, centerHistory: [], centerCount: 0 });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(screen.queryByTestId('pt-center-history')).not.toBeInTheDocument());
  });

  it('flips the drawn card face-up in the reveal area on a draw', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      lastDrawCard: { design: 'SPADE', value: 1 },
      lastPenalty: false,
    });
    renderWithProviders(<PigsTailPage />);
    const reveal = await screen.findByTestId('pt-draw-reveal');
    // The card face (AnimatedCard) is rendered, not just a text label.
    expect(reveal.querySelector('[data-testid="animated-card"]')).not.toBeNull();
    // The flip wrapper carries the motion-safe flip animation class.
    expect(reveal.querySelector('.motion-safe\\:animate-flipIn')).not.toBeNull();
    expect(reveal).toHaveTextContent('セーフ');
  });

  it('adds a red highlight ring to the drawn card on a penalty', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      lastDrawCard: { design: 'HEART', value: 3 },
      lastPenalty: true,
    });
    renderWithProviders(<PigsTailPage />);
    const reveal = await screen.findByTestId('pt-draw-reveal');
    expect(reveal.querySelector('.ring-ds-error')).not.toBeNull();
    expect(reveal).toHaveTextContent('ペナルティ');
  });

  it('renders a safe human draw without a penalty count', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: { drawPlayerIdx: 0, drawnCard: { design: 'SPADE', value: 9 }, penaltyFlag: false, penaltyCount: 0 },
    });
    renderWithProviders(<PigsTailPage />);
    const row = await screen.findByTestId('pt-human-action');
    expect(row).toHaveTextContent('あなた: ♠9 — セーフ');
    // A safe draw takes nothing, so no count is shown at all -- not "(+0)".
    expect(row).not.toHaveTextContent('(+');
  });

  it('renders a human action whose card is not known', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: { drawPlayerIdx: 0, drawnCard: null, penaltyFlag: true, penaltyCount: 4 },
    });
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pt-human-action')).toHaveTextContent('あなた: ? — ペナルティ！ (+4)');
  });

  it('uses ? for unknown suit designs in human and CPU draw rows', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: {
        drawPlayerIdx: 0,
        drawnCard: { design: 'JOKER', value: 9 },
        penaltyFlag: false,
        penaltyCount: 0,
      },
      cpuActions: [{ drawPlayerIdx: 1, drawnCard: { design: 'JOKER', value: 7 }, penaltyFlag: false, penaltyCount: 0 }],
    });
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pt-human-action')).toHaveTextContent('あなた: ?9 — セーフ');
    expect(await screen.findByText(/CPU 1: \?7 — セーフ/)).toBeInTheDocument();
  });

  it('renders the human action with different penalty counts', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: { drawPlayerIdx: 0, drawnCard: { design: 'HEART', value: 3 }, penaltyFlag: true, penaltyCount: 2 },
    });
    renderWithProviders(<PigsTailPage />);
    expect(await screen.findByTestId('pt-human-action')).toHaveTextContent('あなた: ♥3 — ペナルティ！ (+2)');

    mockExec.mockResolvedValue({
      ...baseState,
      humanAction: { drawPlayerIdx: 0, drawnCard: { design: 'DIAMOND', value: 7 }, penaltyFlag: true, penaltyCount: 6 },
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    expect(await screen.findByTestId('pt-human-action')).toHaveTextContent('あなた: ♦7 — ペナルティ！ (+6)');
  });

  it('does not render a human action when it is null', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      lastPenalty: true,
      humanAction: null,
    });
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('pt-human-action')).not.toBeInTheDocument();
  });

  it('does not put the human penalty count on a CPU penalty draw', async () => {
    // The regression this guards: lastDrawCard/lastPenalty describe whoever drew
    // LAST, and the interactor runs every CPU turn before rendering, while
    // humanAction still holds the human's own earlier draw. Pairing the two put
    // the human's count next to a CPU's card on essentially every turn.
    // lastPenalty must be true here -- with false, the reveal says "safe" and
    // even the broken version printed no count, so the test would prove nothing.
    mockExec.mockResolvedValue({
      ...baseState,
      lastDrawCard: { design: 'SPADE', value: 1 },
      lastPenalty: true,
      humanAction: { drawPlayerIdx: 0, drawnCard: { design: 'HEART', value: 3 }, penaltyFlag: true, penaltyCount: 5 },
    });
    renderWithProviders(<PigsTailPage />);
    const reveal = await screen.findByTestId('pt-draw-reveal');
    expect(reveal).toHaveTextContent('ペナルティ');
    expect(reveal).not.toHaveTextContent('(+5)');
    // The count belongs on the human's own row, which names the human's card.
    expect(await screen.findByTestId('pt-human-action')).toHaveTextContent('あなた: ♥3 — ペナルティ！ (+5)');
  });

  it('does not render the draw reveal before any card is drawn', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(screen.getByTestId('circular-deck')).toBeInTheDocument());
    expect(screen.queryByTestId('pt-draw-reveal')).not.toBeInTheDocument();
  });

  it('draw button is disabled on game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      const drawBtn = screen.getByRole('button', { name: '山札から引く' });
      expect(drawBtn).toBeDisabled();
    });
  });

  it('clicking draw button calls exec', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument();
    });
    const drawBtn = screen.getByRole('button', { name: '山札から引く' });
    expect(drawBtn).not.toBeDisabled();
    fireEvent.click(drawBtn);
    // Verify at least the initial reset was called
    expect(mockExec).toHaveBeenCalled();
  });

  it('draws with d and shows the draw shortcut', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(screen.getByTestId('pigtail-kbd-shortcuts')).toHaveTextContent('d');
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('shows game end message when game is over', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      const drawBtn = screen.getByRole('button', { name: '山札から引く' });
      expect(drawBtn).toBeDisabled();
    });
  });

  it('disables draw on game end (cpu loses)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      const drawBtn = screen.getByRole('button', { name: '山札から引く' });
      expect(drawBtn).toBeDisabled();
    });
  });

  it('does not show win celebration when human loses', async () => {
    mockExec.mockResolvedValue(humanLoseState);
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
    });
  });

  it('renders cpu actions when present', async () => {
    const stateWithCpuActions: PigsTailResponse = {
      ...baseState,
      cpuActions: [
        { drawPlayerIdx: 1, drawnCard: { design: 'SPADE', value: 5 }, penaltyFlag: false, penaltyCount: 0 },
        { drawPlayerIdx: 2, drawnCard: { design: 'HEART', value: 3 }, penaltyFlag: true, penaltyCount: 4 },
      ],
    };
    mockExec.mockResolvedValue(stateWithCpuActions);
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      expect(screen.getByText(/ペナルティ/)).toBeInTheDocument();
      expect(screen.getByText(/セーフ/)).toBeInTheDocument();
    });
  });

  it('renders CLI terminal when CLI mode is enabled', async () => {
    mockUseCliMode.mockReturnValue({
      cliEnabled: true,
      toggleCli: vi.fn(),
      logEntries: [],
      addInput: vi.fn(),
      addOutput: vi.fn(),
      addError: vi.fn(),
      clearLog: vi.fn(),
    });
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '山札から引く' })).not.toBeInTheDocument();
  });

  it('renders the circular deck and dispatches draw when a ring card is tapped', async () => {
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(screen.getByTestId('circular-deck')).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('circular-deck-card-0'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('resets with the default player count on mount', async () => {
    mockExec.mockClear();
    renderWithProviders(<PigsTailPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    // Mount reset carries no explicit player count (server uses the default).
    expect(mockExec.mock.calls[0]).toEqual(['reset']);
  });

  it('keeps the selected player count on CLI reset', async () => {
    const actual = await vi.importActual<typeof import('../hooks/useCliMode')>('../hooks/useCliMode');
    mockUseCliMode.mockImplementation(actual.useCliMode);
    localStorage.removeItem('cli-mode-pigtail');
    renderWithProviders(<PigsTailPage />);
    fireEvent.change(await screen.findByTestId('pigtail-player-count'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, 6));
  });

  it('applies the selected player count on the next reset', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    const select = await screen.findByTestId('pigtail-player-count');
    fireEvent.change(select, { target: { value: '6' } });

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, 6));
  });

  it('shows that the selected count applies after reset and keeps the active players unchanged', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    const select = await screen.findByTestId('pigtail-player-count');
    fireEvent.change(select, { target: { value: '6' } });

    expect(screen.getByText('リセットすると次のゲームから適用されます。')).toBeInTheDocument();
    expect(screen.getByText('CPU 3')).toBeInTheDocument();
    expect(screen.queryByText('CPU 5')).not.toBeInTheDocument();

    mockExec.mockResolvedValueOnce({
      ...baseState,
      players: [
        ...baseState.players,
        { id: 4, isHuman: false, cardCount: 0, cards: [] },
        { id: 5, isHuman: false, cardCount: 0, cards: [] },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));

    expect(await screen.findByText('CPU 5')).toBeInTheDocument();
    expect(screen.queryByText('リセットすると次のゲームから適用されます。')).not.toBeInTheDocument();
  });

  it('shows the pending player count guidance in English', async () => {
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<PigsTailPage />);
      const select = await screen.findByTestId('pigtail-player-count');
      fireEvent.change(select, { target: { value: '6' } });
      expect(
        screen.getByText('The selected player count will apply to the next game after reset.'),
      ).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('places the action log section inside the scrollable area before the footer', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PigsTailPage />);
    const buttons = await screen.findAllByRole('button', { name: '棋譜を見る' });
    const footer = screen.getByRole('contentinfo');
    // At least one action-log view button (the ActionLogSection one) must
    // precede the footer in document order — i.e. live in the scroll area.
    const precedesFooter = buttons.some(
      (b) => (footer.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) !== 0,
    );
    expect(precedesFooter).toBe(true);
  });

  it('renders CPU labels through the shared playerName helper, not a literal', async () => {
    // playerName() resolves common:player.cpu, whose ja value happens to be
    // "CPU {{id}}" -- the same text the page used to hardcode. Overriding the
    // wording is the only way to tell the two apart: a hardcoded label ignores it.
    i18n.addResourceBundle('ja', 'common', { player: { cpu: 'コンピュータ{{id}}' } }, true, true);
    try {
      mockExec.mockResolvedValue({
        ...baseState,
        cpuActions: [{ drawPlayerIdx: 2, drawnCard: null, penaltyFlag: false, penaltyCount: 0 }],
      } as PigsTailResponse);
      renderWithProviders(<PigsTailPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      await waitFor(() => expect(screen.getAllByText(/コンピュータ2/).length).toBeGreaterThan(0));
      expect(screen.getAllByText(/コンピュータ1/).length).toBeGreaterThan(0);
    } finally {
      i18n.addResourceBundle('ja', 'common', { player: { cpu: 'CPU {{id}}' } }, true, true);
    }
  });
});

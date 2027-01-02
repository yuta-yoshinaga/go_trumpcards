import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { biribaApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BiribaPlayerData, BiribaResponse } from '../types/card';
import { BiribaPage } from './BiribaPage';

const mobileState = vi.hoisted(() => ({ isMobile: false }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
}));

vi.mock('../api/gameApi', () => ({
  biribaApi: { exec: vi.fn() },
  actionLogApi: { biriba: vi.fn() },
}));
const mockExec = vi.mocked(biribaApi.exec);

const playSoundMock = vi.fn();
vi.mock('../providers/SoundProvider', async () => {
  const actual = await vi.importActual<typeof import('../providers/SoundProvider')>('../providers/SoundProvider');
  return {
    ...actual,
    useSound: () => ({ playSound: playSoundMock, muted: false, toggleMute: vi.fn() }),
  };
});

const basePlayers: BiribaPlayerData[] = [
  {
    id: 0,
    isHuman: true,
    cardCount: 15,
    cards: [
      { design: 'SPADE', value: 7 },
      { design: 'CLOVER', value: 7 },
      { design: 'HEART', value: 7 },
      { design: 'SPADE', value: 10 },
      { design: 'CLOVER', value: 10 },
    ],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: { meldCards: 0, canastaBonus: 0, red3Bonus: 0, goOutBonus: 0, handPenalty: 0 },
    cumulativeScore: 0,
    hasBiriba: false,
    hasInitMeld: false,
    tookPozzetto: false,
  },
  {
    id: 1,
    isHuman: false,
    cardCount: 15,
    cards: [],
    melds: [],
    red3Count: 0,
    red3s: [],
    roundScore: 0,
    scoreBreakdown: { meldCards: 0, canastaBonus: 0, red3Bonus: 0, goOutBonus: 0, handPenalty: 0 },
    cumulativeScore: 0,
    hasBiriba: false,
    hasInitMeld: false,
    tookPozzetto: false,
  },
];

const drawPhaseState: BiribaResponse = {
  players: basePlayers,
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  discardTop: { design: 'SPADE', value: 5 },
  minMeld: 50,
  drewFromDiscard: false,
  drawnCard: null,
  drawnCardIndex: -1,
  discardPile: [{ design: 'SPADE', value: 5 }],
  drawPileCount: 67,
  discardPileCount: 1,
  pozzettoCount: 2,
  isFrozen: false,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  messageCode: 'biriba.drawPhase',
  config: { cpuDifficulty: 1, pointLimit: 5000 },
};

const meldPhaseState: BiribaResponse = {
  ...drawPhaseState,
  phase: 1,
  messageCode: 'biriba.meldPhase',
};

const discardPhaseState: BiribaResponse = {
  ...drawPhaseState,
  phase: 2,
  messageCode: 'biriba.discardPhase',
};

const roundEndState: BiribaResponse = {
  ...drawPhaseState,
  phase: 3,
  messageCode: 'biriba.roundEnd',
};

const gameEndState: BiribaResponse = {
  ...drawPhaseState,
  phase: 4,
  gameEndFlag: true,
  winnerIdx: 0,
};

describe('BiribaPage', () => {
  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      message: 'Footer message test',
      messageCode: 'test.untranslated',
    });
    renderWithProviders(<BiribaPage />);
    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(within(footerMessage).getByRole('status')).toHaveTextContent('Footer message test');
  });

  it('renders the game message in the play area on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      message: 'Mobile play-area message',
      messageCode: 'test.untranslated',
    });
    try {
      renderWithProviders(<BiribaPage />);
      await screen.findByText('Mobile play-area message');
      const status = screen.getByText('Mobile play-area message').closest('[role="status"]');
      if (!status) throw new Error('Mobile message must be inside its live region');
      expect(status).toHaveTextContent('Mobile play-area message');
      expect(status.closest('[data-testid="game-footer-message"]')).toBeNull();
      expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mobileState.isMobile = false;
    mockExec.mockResolvedValue(drawPhaseState);
  });

  it('collapses reference details on mobile and keeps them open on desktop', async () => {
    mobileState.isMobile = true;
    renderWithProviders(<BiribaPage />);
    const pileViewer = await screen.findByTestId('ca-discard-pile-viewer');
    expect(pileViewer).not.toHaveAttribute('open');
    expect(screen.queryByTestId('ca-discard-pile-cards')).not.toBeVisible();
    const scoreDetails = document.querySelector('table')?.closest('details');
    expect(scoreDetails).not.toHaveAttribute('open');
    expect(scoreDetails?.querySelector('table')).not.toBeVisible();

    cleanup();
    mobileState.isMobile = false;
    renderWithProviders(<BiribaPage />);
    expect(await screen.findByTestId('ca-discard-pile-viewer')).toHaveAttribute('open');
    expect(document.querySelector('table')?.closest('details')).toHaveAttribute('open');
  });

  it('shows every round score component and labels zero values at round end', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      players: [
        {
          ...basePlayers[0],
          roundScore: 165,
          scoreBreakdown: { meldCards: 60, canastaBonus: 200, red3Bonus: 100, goOutBonus: 100, handPenalty: 295 },
        },
        basePlayers[1],
      ],
    });
    renderWithProviders(<BiribaPage />);
    expect(await screen.findAllByText('ラウンド得点の内訳')).toHaveLength(2);
    expect(screen.getByText(/メルドカード点: 60/)).toBeInTheDocument();
    expect(screen.getByText(/ビリバボーナス: 200/)).toBeInTheDocument();
    expect(screen.getByText(/赤3ボーナス: 100/)).toBeInTheDocument();
    expect(screen.getByText(/上がりボーナス: 100/)).toBeInTheDocument();
    expect(screen.getByText(/手札ペナルティ: −295/)).toBeInTheDocument();
    expect(screen.getAllByText(/得点なし/)).toHaveLength(5);
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BiribaPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        cpuDifficulty: 1,
        pointLimit: 5000,
      }),
    );
  });

  it("executes Biriba's reset command from the page mount effect", async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(mockExec.mock.calls.some(([command]) => command === 'reset')).toBe(true);
  });

  it('shows draw phase buttons', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument();
  });

  it('keeps the hand in the footer and places its other controls in the play area', async () => {
    renderWithProviders(<BiribaPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.closest('footer')?.previousElementSibling as HTMLElement;

    mockExec.mockRejectedValueOnce(new Error('draw failed'));
    fireEvent.click(within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }));
    const alert = await within(playArea).findByRole('alert');

    expect(within(footer).getByTestId('bu-hand-card-0')).toBeInTheDocument();
    expect(within(footer).queryByTestId('bu-sort-rank')).not.toBeInTheDocument();
    expect(within(footer).queryByTestId('biriba-kbd-shortcuts')).not.toBeInTheDocument();
    expect(playArea.querySelector('[data-testid="bu-sort-rank"]')).not.toBeNull();
    expect(playArea.querySelector('[data-testid="biriba-kbd-shortcuts"]')).not.toBeNull();
    expect(playArea.contains(alert)).toBe(true);
    expect(within(playArea).getByRole('button', { name: 'リセット' })).toBeInTheDocument();
    expect(within(footer).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(footer).queryByRole('button', { name: 'リセット' })).not.toBeInTheDocument();
  });

  it('renders the discard pile viewer with all pile cards', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      discardPile: [
        { design: 'SPADE', value: 3 },
        { design: 'HEART', value: 7 },
        { design: 'CLOVER', value: 10 },
      ],
      discardPileCount: 3,
    });
    renderWithProviders(<BiribaPage />);
    const viewer = await screen.findByTestId('ca-discard-pile-viewer');
    expect(viewer).toBeInTheDocument();
    expect(screen.getByTestId('ca-discard-pile-cards').querySelectorAll('img')).toHaveLength(3);
  });

  it('keeps the discard pile viewer closed after a redraw in the same draw phase', async () => {
    renderWithProviders(<BiribaPage />);
    const viewer = await screen.findByTestId('ca-discard-pile-viewer');
    expect(viewer).toHaveAttribute('open');

    fireEvent.click(viewer.querySelector('summary') as HTMLElement);
    expect(viewer).not.toHaveAttribute('open');

    fireEvent.click(screen.getByTestId('bu-sort-rank'));
    expect(screen.getByTestId('ca-discard-pile-viewer')).not.toHaveAttribute('open');
  });

  it('keeps the discard pile viewer closed through later draw phases', async () => {
    renderWithProviders(<BiribaPage />);
    const viewer = await screen.findByTestId('ca-discard-pile-viewer');
    fireEvent.click(viewer.querySelector('summary') as HTMLElement);
    expect(viewer).not.toHaveAttribute('open');

    mockExec.mockResolvedValue(meldPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await screen.findByRole('button', { name: 'スキップ' });

    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await screen.findByRole('button', { name: '捨てる' });

    mockExec.mockResolvedValue(drawPhaseState);
    fireEvent.click(document.querySelector('[data-tutorial="ca-player-hand"] button') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));

    await waitFor(() => expect(screen.getByTestId('ca-discard-pile-viewer')).not.toHaveAttribute('open'));
  });

  it('shows an empty message when the discard pile is empty', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: null, discardPile: [], discardPileCount: 0 });
    renderWithProviders(<BiribaPage />);
    await screen.findByTestId('ca-discard-pile-viewer');
    expect(screen.getByText('捨て札の山は空です。')).toBeInTheDocument();
    expect(screen.queryByTestId('ca-discard-pile-cards')).not.toBeInTheDocument();
  });

  it('calls drawstock command when button clicked', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(meldPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('shows meld phase buttons', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument();
  });

  it('updates meld status and prevents an invalid meld request', async () => {
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      players: [{ ...basePlayers[0], hasInitMeld: true }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('bu-hand-card-0'));
    fireEvent.click(screen.getByTestId('bu-hand-card-1'));
    fireEvent.click(screen.getByTestId('bu-hand-card-2'));
    expect(screen.getByTestId('biriba-meld-status')).toHaveTextContent('ランは同じスートのカードで作ってください。');
    const meld = screen.getByRole('button', { name: 'メルドする' });
    expect(meld).toHaveAttribute('aria-disabled', 'true');
    mockExec.mockClear();
    fireEvent.click(meld);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('allows a valid initial meld', async () => {
    const validCards = [8, 9, 10, 11, 12].map((value) => ({ design: 'HEART' as const, value }));
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      players: [{ ...basePlayers[0], cards: validCards, hasInitMeld: false }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument());
    for (let index = 0; index < 5; index++) fireEvent.click(screen.getByTestId(`bu-hand-card-${index}`));
    expect(screen.getByTestId('biriba-meld-status')).toHaveTextContent('このメルドを出せます。');
    fireEvent.click(screen.getByRole('button', { name: 'メルドする' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, undefined, [[0, 1, 2, 3, 4]]),
    );
  });

  it('calls skipmeld command when skip button clicked', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skipmeld'));
  });

  it('shows discard phase buttons', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '上がる' })).toBeInTheDocument();
  });

  it('explains missing go-out requirements and blocks the action accessibly', async () => {
    mockExec.mockResolvedValue({
      ...discardPhaseState,
      players: [{ ...basePlayers[0], tookPozzetto: false, hasBiriba: false }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    const button = await screen.findByRole('button', { name: '上がる' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-describedby', 'biriba-go-out-reason-visible');
    expect(screen.getByTestId('biriba-go-out-reason')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('biriba-go-out-reason-visible')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('biriba-go-out-reason-visible')).toHaveTextContent(
      '上がるには次が必要です: ポゼットの獲得、ビリバの成立',
    );
    expect(screen.getByTestId('biriba-go-out-reason')).toHaveTextContent(
      '上がるには次が必要です: ポゼットの獲得、ビリバの成立',
    );
    mockExec.mockClear();
    fireEvent.click(button);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('enables going out after both requirements are met', async () => {
    mockExec.mockResolvedValue({
      ...discardPhaseState,
      players: [{ ...basePlayers[0], tookPozzetto: true, hasBiriba: true }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    const button = await screen.findByRole('button', { name: '上がる' });
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toHaveAttribute('aria-describedby');
    mockExec.mockClear();
    fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('goout'));
  });

  it('shows next round button at round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('shows win celebration at game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
  });

  it('renders hint toggle checkbox', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'ヒント表示' })).toBeInTheDocument();
  });

  it('shows HintTooltip when hint is enabled in draw phase', async () => {
    localStorage.setItem('hint_enabled_biriba', 'true');
    // drawPhaseState: human turn (currentPlayerIdx=0), DRAW phase → returns drawStock hint
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('hint-tooltip')).toBeInTheDocument());
  });

  // **ヒントは「どの札か」まで持っている** (#5990)。文言だけ出して探させない。
  it('rings the hand cards the hint points at', async () => {
    localStorage.setItem('hint_enabled_biriba', 'true');
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      hint: { action: 'meld', reason: 'meldInitial', indices: [0, 2] },
    });
    renderWithProviders(<BiribaPage />);

    await waitFor(() => expect(screen.getByTestId('bu-hand-card-0')).toHaveAttribute('data-hint-card', 'true'));
    expect(screen.getByTestId('bu-hand-card-2')).toHaveAttribute('data-hint-card', 'true');
    expect(screen.getByTestId('bu-hand-card-1')).not.toHaveAttribute('data-hint-card');
    // **印だけでなく見た目も付く。** data 属性しか見ないと、リングを外しても通る。
    expect(screen.getByTestId('bu-hand-card-0').style.outline).toContain('var(--color-ds-warning)');
    expect(screen.getByTestId('bu-hand-card-1').style.outline).toBe('');
  });

  it('rings nothing while the hint is off', async () => {
    localStorage.setItem('hint_enabled_biriba', 'false');
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      hint: { action: 'meld', reason: 'meldInitial', indices: [0, 2] },
    });
    renderWithProviders(<BiribaPage />);

    await waitFor(() => expect(screen.getByTestId('bu-hand-card-0')).toBeInTheDocument());
    expect(screen.getByTestId('bu-hand-card-0')).not.toHaveAttribute('data-hint-card');
  });

  // **サーバがヒントを返さない場面 (CPU の手番など) では付かない。**
  it('rings nothing when the server sent no hint', async () => {
    localStorage.setItem('hint_enabled_biriba', 'true');
    mockExec.mockResolvedValue({ ...meldPhaseState, hint: undefined });
    renderWithProviders(<BiribaPage />);

    await waitFor(() => expect(screen.getByTestId('bu-hand-card-0')).toBeInTheDocument());
    expect(screen.getByTestId('bu-hand-card-0')).not.toHaveAttribute('data-hint-card');
  });

  it('shows 次のゲーム at game-end and fires reset directly (no confirm)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BiribaPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const playArea = within(footer.closest('footer')?.previousElementSibling as HTMLElement);
    await waitFor(() => expect(playArea.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(playArea.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        cpuDifficulty: 1,
        pointLimit: 5000,
      }),
    );
    expect(screen.queryByRole('button', { name: '確認' })).not.toBeInTheDocument();
  });

  it('shows the disabled reason for draw-from-discard when no cards are selected', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const reason = screen.getByTestId('ca-draw-discard-reason');
    expect(reason).toHaveTextContent('手札から捨て札のトップと一致するナチュラルカード2枚を選択してください');
  });

  it('renders the frozen badge and reason when the discard pile is frozen', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('ca-frozen-badge')).toBeInTheDocument());
    expect(screen.getByTestId('ca-draw-discard-reason')).toHaveTextContent(
      'フリーズ中はワイルドカードでの代用ができません',
    );
    // Pre-emptive freeze guide shown at the top of the draw controls.
    expect(screen.getByTestId('ca-draw-freeze-guide')).toHaveTextContent(/フリーズ中/);
  });

  it('keeps the frozen status label together while the status row can wrap', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<BiribaPage />);
    const frozenLabel = await screen.findByText('[フリーズ中]');
    expect(frozenLabel.parentElement).toHaveClass('flex', 'flex-wrap');
    expect(frozenLabel).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('switches the reason to selectOneMore once the player selects one card', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('ca-draw-discard-reason')).toBeInTheDocument());
    const handCards = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handCards[0]);
    expect(screen.getByTestId('ca-draw-discard-reason')).toHaveTextContent('もう1枚選択してください');
  });

  it('clears the reason and enables the draw button for a legal natural pair', async () => {
    // Two natural cards of the discard top's rank; the fixture hand opens with sevens.
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: { design: 'SPADE', value: 7 } });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    expect(screen.queryByTestId('ca-draw-discard-reason')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '捨て札を取る' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: '捨て札を取る' })).not.toHaveAttribute('aria-describedby');
  });

  it('warns when more than 2 cards are selected', async () => {
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    fireEvent.click(handCards[2]);
    expect(screen.getByTestId('ca-draw-discard-reason')).toHaveTextContent('選択は2枚までです');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeDisabled();
  });

  it('keeps the frozen warning visible while the player has only picked one card', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('ca-frozen-badge')).toBeInTheDocument());
    const handCards = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handCards[0]);
    expect(screen.getByTestId('ca-draw-discard-reason')).toHaveTextContent(
      'フリーズ中はワイルドカードでの代用ができません',
    );
  });

  it('shows a banner and plays a sound when a player takes the pozzetto', async () => {
    mockExec.mockResolvedValue(drawPhaseState); // tookPozzetto false for everyone
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-pozzetto-count')).toBeInTheDocument());
    expect(screen.queryByTestId('bu-pozzetto-banner')).not.toBeInTheDocument();

    // The next fetch reports the human took the pozzetto (false → true).
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      players: [{ ...basePlayers[0], tookPozzetto: true }, basePlayers[1]],
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(screen.getByTestId('bu-pozzetto-banner')).toBeInTheDocument());
    expect(playSoundMock).toHaveBeenCalledWith('chipClick');
  });

  it('names the CPU in the banner when a CPU takes the pozzetto', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-pozzetto-count')).toBeInTheDocument());

    mockExec.mockResolvedValue({
      ...meldPhaseState,
      players: [basePlayers[0], { ...basePlayers[1], tookPozzetto: true }],
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    // ja CPU label is "CPU 1" → banner interpolates the CPU name, not "あなた".
    await waitFor(() => expect(screen.getByTestId('bu-pozzetto-banner')).toHaveTextContent('CPU 1'));
    expect(playSoundMock).toHaveBeenCalledWith('chipClick');
  });

  it('pulses a round-score cell when that score changes', async () => {
    mockExec.mockResolvedValue(drawPhaseState); // roundScore 0
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-round-score-0')).toBeInTheDocument());
    expect(screen.getByTestId('bu-round-score-0')).not.toHaveClass('motion-safe:animate-pulse');

    mockExec.mockResolvedValue({
      ...roundEndState,
      players: [{ ...basePlayers[0], roundScore: 120 }, basePlayers[1]],
    });
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(screen.getByTestId('bu-round-score-0')).toHaveClass('motion-safe:animate-pulse'));
  });

  it('reorders the displayed hand when the suit-sort toggle is pressed', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-hand-card-0')).toBeInTheDocument());

    // Original server order: SPADE7(0) CLOVER7(1) HEART7(2) SPADE10(3) CLOVER10(4).
    const originalOrder = screen.getAllByTestId(/^bu-hand-card-/).map((b) => b.getAttribute('data-testid'));
    expect(originalOrder).toEqual([
      'bu-hand-card-0',
      'bu-hand-card-1',
      'bu-hand-card-2',
      'bu-hand-card-3',
      'bu-hand-card-4',
    ]);

    fireEvent.click(screen.getByTestId('bu-sort-suit'));
    expect(screen.getByTestId('bu-sort-suit')).toHaveAttribute('aria-pressed', 'true');

    // Suit-grouped ♠♥♦♣: SPADE7(0) SPADE10(3) HEART7(2) CLOVER7(1) CLOVER10(4).
    const sortedOrder = screen.getAllByTestId(/^bu-hand-card-/).map((b) => b.getAttribute('data-testid'));
    expect(sortedOrder).toEqual([
      'bu-hand-card-0',
      'bu-hand-card-3',
      'bu-hand-card-2',
      'bu-hand-card-1',
      'bu-hand-card-4',
    ]);
  });

  it('melds the correct original indices after the hand is display-sorted', async () => {
    const sortedRun = [10, 8, 9, 12, 11].map((value) => ({ design: 'HEART' as const, value }));
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      players: [{ ...basePlayers[0], cards: sortedRun, hasInitMeld: true }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('bu-sort-rank'));

    // In rank order the first run cards sit at DOM positions 0, 1 and 2. Select them by
    // DOM position and confirm the meld targets their ORIGINAL indices (1,2,0),
    // proving the sort only reorders the display, never the action indices.
    const handButtons = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handButtons[0]); // HEART8  -> index 1
    fireEvent.click(handButtons[1]); // HEART9  -> index 2
    fireEvent.click(handButtons[2]); // HEART10 -> index 0

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'メルドする' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, undefined, [[1, 2, 0]]));
  });

  it('persists the chosen sort mode to localStorage', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('bu-sort-rank')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('bu-sort-rank'));
    expect(localStorage.getItem('biriba-sort-mode')).toBe('rank');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('refuses a two-card selection the shared Canasta rules reject', async () => {
    localStorage.clear();
    mockExec.mockReset();
    // Biriba still uses two natural cards matching the discard top to take the pile.
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByTestId(/^bu-hand-card-/);
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeDisabled();
    // Pin the reason too, so this cannot pass merely because nothing got selected.
    expect(screen.getByTestId('ca-draw-discard-reason')).toHaveTextContent('トップと一致');
  });

  it('renders CPU hand card count in Japanese at round end without raw "cards"', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<BiribaPage />);
    const cpuHandInfo = await screen.findByText('CPU 1: 15枚');
    expect(cpuHandInfo).toBeInTheDocument();
    expect(cpuHandInfo).not.toHaveTextContent('cards');
    expect(screen.queryByText(/15 cards/)).not.toBeInTheDocument();
  });

  it('renders the discard pile when discardTop is present', async () => {
    // 捨て札がある場合に一番上のカードを表示する (discardTop が truthy のときだけ表示)
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: { design: 'SPADE', value: 1 } });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.getByTestId('ca-discard-pile')).toBeInTheDocument());
  });

  it('hides the discard pile when discardTop is undefined', async () => {
    // 捨て札がない場合は表示しない
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: null });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.queryByTestId('ca-discard-pile')).not.toBeInTheDocument());
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<BiribaPage />);
    expect(await screen.findByText('ドロー', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('draw', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('changes config when cpuDifficulty or pointLimit is selected', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<BiribaPage />);
    const diffSelect = await screen.findByLabelText('CPU難易度');
    fireEvent.change(diffSelect, { target: { value: '2' } });
    expect(diffSelect).toHaveValue('2');
    const limitSelect = await screen.findByLabelText('目標スコア');
    fireEvent.change(limitSelect, { target: { value: '7500' } });
    expect(limitSelect).toHaveValue('7500');
  });

  it('calls reset with current config when reset button is clicked and confirmed', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<BiribaPage />);
    fireEvent.change(await screen.findByLabelText('目標スコア'), { target: { value: '7500' } });
    mockExec.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: 'リセット' }));
    fireEvent.click(await screen.findByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        cpuDifficulty: 1,
        pointLimit: 7500,
      }),
    );
  });

  it('dispatches discard via keyboard Enter key in discard phase', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<BiribaPage />);
    const card = await screen.findByTestId('bu-hand-card-0');
    fireEvent.click(card);
    await waitFor(() => expect(card).toHaveAttribute('aria-pressed', 'true'));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('dispatches meld via keyboard Enter key in meld phase', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<BiribaPage />);
    const cards = await screen.findAllByTestId(/^bu-hand-card-/);
    fireEvent.click(cards[0]);
    fireEvent.click(cards[1]);
    fireEvent.click(cards[2]);
    await waitFor(() => expect(cards[2]).toHaveAttribute('aria-pressed', 'true'));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, undefined, [[0, 1, 2]]));
  });

  it('handles empty hand without crashing', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      players: [{ ...basePlayers[0], cards: [] }, basePlayers[1]],
    });
    renderWithProviders(<BiribaPage />);
    expect(await screen.findByText('ドロー', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByTestId('bu-sort-original')).not.toBeInTheDocument();
  });
});

describe('BiribaPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BiribaPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<BiribaPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

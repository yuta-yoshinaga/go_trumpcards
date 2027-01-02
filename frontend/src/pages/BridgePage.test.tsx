import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bridgeApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BridgeResponse } from '../types/card';
import { BridgePage } from './BridgePage';

vi.mock('../api/gameApi', () => ({
  bridgeApi: { exec: vi.fn() },
  actionLogApi: { bridge: vi.fn() },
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

const mockExec = vi.mocked(bridgeApi.exec);

const bidPhaseState: BridgeResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 13,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 13 },
      ],
      team: 0,
      trickCount: 0,
    },
    { id: 1, isHuman: false, cardCount: 13, cards: [], team: 1, trickCount: 0 },
    { id: 2, isHuman: false, cardCount: 13, cards: [], team: 0, trickCount: 0 },
    { id: 3, isHuman: false, cardCount: 13, cards: [], team: 1, trickCount: 0 },
  ],
  phase: 0,
  roundNumber: 1,
  trickNumber: 0,
  currentPlayerIdx: 0,
  bidPlayerIdx: 0,
  dealerIdx: 0,
  trumpSuit: 0,
  contractLevel: 0,
  contractSuit: 0,
  doubled: 0,
  declarerIdx: -1,
  dummyIdx: -1,
  bidHistory: [],
  vulnerability: [false, false],
  currentTrick: [],
  teamScores: [0, 0],
  gamesWon: [0, 0],
  belowLine: [0, 0],
  gameEndFlag: false,
  winnerTeam: -1,
  leadPlayerIdx: -1,
  openingLeadDone: false,
  dummyHand: null,
  legalPlayIndices: [0],
  message: '',
  config: { cpuDifficulty: 1 },
};

const playPhaseState: BridgeResponse = {
  ...bidPhaseState,
  phase: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  contractLevel: 1,
  contractSuit: -1,
  declarerIdx: 0,
  dummyIdx: 2,
  openingLeadDone: true,
  dummyHand: [
    { design: 'DIAMOND', value: 10 },
    { design: 'CLOVER', value: 7 },
  ],
  legalPlayIndices: [0],
};

const cpuBidTurnState: BridgeResponse = {
  ...bidPhaseState,
  bidPlayerIdx: 1,
};

const cpuPlayTurnState: BridgeResponse = {
  ...playPhaseState,
  currentPlayerIdx: 1,
};

const trickEndState: BridgeResponse = {
  ...playPhaseState,
  phase: 2,
  leadPlayerIdx: 0,
  currentTrick: [
    { playerIdx: 0, card: { design: 'SPADE', value: 1 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
  ],
};

const roundEndState: BridgeResponse = {
  ...playPhaseState,
  phase: 3,
};

const gameEndState: BridgeResponse = {
  ...playPhaseState,
  phase: 4,
  gameEndFlag: true,
  winnerTeam: 0,
  message: 'Game end!',
};

const gameEndByFlagState: BridgeResponse = {
  ...playPhaseState,
  phase: 1,
  gameEndFlag: true,
  winnerTeam: 0,
  message: 'Game end!',
};

const bidHistoryState: BridgeResponse = {
  ...bidPhaseState,
  bidHistory: [
    { playerIdx: 0, bidType: 1, level: 1, suit: 5 },
    { playerIdx: 1, bidType: 0, level: 0, suit: 0 },
    { playerIdx: 2, bidType: 2, level: 0, suit: 0 },
  ],
};

// A full opening round plus the winning 1NT contract for auction-table tests.
const auctionTableState: BridgeResponse = {
  ...bidPhaseState,
  contractLevel: 1,
  contractSuit: 5,
  bidHistory: [
    { playerIdx: 0, bidType: 1, level: 1, suit: 5 },
    { playerIdx: 1, bidType: 0, level: 0, suit: 0 },
    { playerIdx: 2, bidType: 2, level: 0, suit: 0 },
    { playerIdx: 3, bidType: 0, level: 0, suit: 0 },
  ],
};

const vulnerableState: BridgeResponse = {
  ...bidPhaseState,
  vulnerability: [true, false],
};

const doubledContractState: BridgeResponse = {
  ...playPhaseState,
  doubled: 1,
};

const redoubledContractState: BridgeResponse = {
  ...playPhaseState,
  doubled: 2,
};

// Human (seat 0, team 0) to bid; opponent (seat 1, team 1) made the last bid,
// so Double is legal.
const doublableBidTurnState: BridgeResponse = {
  ...bidPhaseState,
  contractLevel: 1,
  contractSuit: 5,
  doubled: 0,
  bidHistory: [{ playerIdx: 1, bidType: 1, level: 1, suit: 5 }],
};

// Human (seat 0, team 0) made the last bid and the opponent doubled it, so
// Redouble is legal for the human.
const redoublableBidTurnState: BridgeResponse = {
  ...bidPhaseState,
  contractLevel: 1,
  contractSuit: 5,
  doubled: 1,
  bidHistory: [
    { playerIdx: 0, bidType: 1, level: 1, suit: 5 },
    { playerIdx: 1, bidType: 2, level: 0, suit: 0 },
  ],
};

beforeEach(() => {
  mobileState.isMobile = undefined;
  mockExec.mockResolvedValue(bidPhaseState);
});

describe('BridgePage', () => {
  it('keeps status items intact and wraps between them', async () => {
    renderWithProviders(<BridgePage />);
    const row = await screen.findByTestId('bridge-status-row');
    expect(row).toHaveClass('flex-wrap');
    expect(row.querySelectorAll('span.whitespace-nowrap').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('columnheader', { name: 'ゲーム勝利数' })).toHaveClass('whitespace-nowrap', 'text-[10px]');
    expect(screen.getByRole('columnheader', { name: 'ビロウ・ザ・ライン' })).toHaveClass(
      'whitespace-nowrap',
      'text-[10px]',
    );
  });
  it('renders the game message in the footer message slot', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, message: 'Footer message location' });
    renderWithProviders(<BridgePage />);

    const messageSlot = await screen.findByTestId('game-footer-message');
    expect(messageSlot).toHaveTextContent('Footer message location');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, message: 'Footer message location' });
    mobileState.isMobile = true;
    renderWithProviders(<BridgePage />);

    const messageText = await screen.findByText('Footer message location');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Footer message location');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('keeps bidding controls in the fixed footer actions row', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BridgePage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByTestId('br-bid-submit')).toBeInTheDocument();
  });

  it('keeps the hand in the footer and places hint support in the play area', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    const { container } = renderWithProviders(<BridgePage />);

    const footer = await screen.findByTestId('game-footer-content');
    const hintLive = container.querySelector('[data-testid="bridge-hint-live"]');
    const playArea = hintLive?.closest('.flex-1.overflow-y-auto');
    expect(footer.querySelector('[data-tutorial="br-player-hand"]')).toBeInTheDocument();
    expect(footer.querySelector('[data-testid="bridge-hint-live"]')).toBeNull();
    expect(footer.querySelector('[data-testid="bridge-kbd-shortcuts"]')).toBeNull();
    expect(playArea).toHaveAttribute('class', expect.stringContaining('flex-1 overflow-y-auto'));
    expect(playArea?.querySelector('[data-testid="bridge-hint-live"]')).toBe(hintLive);
    expect(playArea?.querySelector('[data-testid="bridge-kbd-shortcuts"]')).toBeInTheDocument();
  });

  it('marks illegal cards unavailable and ignores their clicks', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /♠ A/ })).toBeInTheDocument());
    const legalCard = screen.getByRole('button', { name: /♠ A/ });
    expect(legalCard).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(legalCard);
    expect(legalCard).toHaveAttribute('aria-pressed', 'true');
    const illegalCard = screen.getByRole('button', { name: /♥ K/ });
    expect(illegalCard).toHaveAttribute('aria-disabled', 'true');
    mockExec.mockClear();
    fireEvent.click(illegalCard);
    expect(illegalCard).toHaveAttribute('aria-pressed', 'false');
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('shows declarer team contract progress using completed tricks only', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      players: playPhaseState.players.map((player) => ({
        ...player,
        trickCount: player.team === 0 ? 1 : 0,
      })),
      currentTrick: [
        { playerIdx: 0, card: { design: 'SPADE', value: 1 } },
        { playerIdx: 1, card: { design: 'HEART', value: 5 } },
      ],
    });
    renderWithProviders(<BridgePage />);

    expect(await screen.findByText('チーム 0 の獲得トリック: 2 / 7（残り 5）')).toBeInTheDocument();
  });

  it('shows the resolved winner badge at the lead player seat', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<BridgePage />);

    const badge = await screen.findByTestId('trick-winner-badge');
    expect(badge).toHaveTextContent('勝ち');
    expect(badge).not.toHaveTextContent('trickWinnerBadge');
    expect(badge.closest('[data-trick-winner]')).toHaveAttribute('data-trick-winner', 'true');
    expect(screen.getAllByTestId('trick-winner-badge')).toHaveLength(1);
  });

  it('does not show a winner badge while the trick is in progress', async () => {
    mockExec.mockResolvedValue({ ...trickEndState, phase: 1 });
    renderWithProviders(<BridgePage />);

    await waitFor(() => expect(screen.getByTestId('trick-display-cards')).toBeInTheDocument());
    expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument();
  });

  it('does not show a winner badge at a seat other than leadPlayerIdx', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<BridgePage />);

    const trickCards = await screen.findByTestId('trick-display-cards');
    const otherSeat = Array.from(trickCards.querySelectorAll('[data-team]')).find((seat) =>
      seat.textContent?.includes('CPU 1'),
    );
    expect(otherSeat).toBeInTheDocument();
    expect(otherSeat).not.toHaveAttribute('data-trick-winner', 'true');
    expect(within(trickCards).getByTestId('trick-winner-badge')).toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BridgePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, undefined, undefined, {
        cpuDifficulty: 1,
      }),
    );
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<BridgePage />);
    expect(await screen.findByText('ビッド', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('bid', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('renders bid phase with bid controls when human turn', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '\u30d1\u30b9' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '\u30c0\u30d6\u30eb' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '\u30ea\u30c0\u30d6\u30eb' })).toBeInTheDocument();
    });
  });

  it('shows bid phase instruction when human bid turn', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText('\u30d3\u30c3\u30c9\u3057\u3066\u304f\u3060\u3055\u3044')).toBeInTheDocument();
    });
  });

  it('does not show bid controls when CPU bid turn', async () => {
    mockExec.mockResolvedValue(cpuBidTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByText('\u30c1\u30fc\u30e0\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '\u30d3\u30c3\u30c9' })).not.toBeInTheDocument();
  });

  it('calls bid command when bid button is clicked', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', undefined, 1, 1, 5));
  });

  it('calls pass command when pass button is clicked', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30d1\u30b9' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30d1\u30b9' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', undefined, 0, undefined, undefined));
  });

  it('calls double command when double button is clicked', async () => {
    mockExec.mockResolvedValue(doublableBidTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-double')).toBeEnabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30c0\u30d6\u30eb' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', undefined, 2, undefined, undefined));
  });

  it('disables Double when no opposing bid precedes it', async () => {
    // bidPhaseState has no bid yet -> Double is illegal.
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-double')).toBeInTheDocument());
    expect(screen.getByTestId('br-double')).toBeDisabled();
    expect(screen.getByTestId('br-double')).toHaveAttribute(
      'title',
      '\u76f4\u524d\u306b\u76f8\u624b\u5074\u306e\u30d3\u30c3\u30c9\u304c\u306a\u3044\u305f\u3081\u30c0\u30d6\u30eb\u3067\u304d\u307e\u305b\u3093',
    );
  });

  it('enables Double after an opposing bid', async () => {
    mockExec.mockResolvedValue(doublableBidTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-double')).toBeEnabled());
  });

  it('disables Redouble when the contract is not doubled', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-redouble')).toBeInTheDocument());
    expect(screen.getByTestId('br-redouble')).toBeDisabled();
  });

  it('enables Redouble when our bid has been doubled by the opponent', async () => {
    mockExec.mockResolvedValue(redoublableBidTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-redouble')).toBeEnabled());
  });

  it('disables the bid button when the selection is at or below the current contract', async () => {
    // Contract already 1NT (level 1, suit 5); default selectors are level 1 / NT (suit 5),
    // which is not higher, so the bid button is disabled.
    mockExec.mockResolvedValue(doublableBidTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('br-bid-submit')).toBeDisabled());
  });

  it('renders play phase with human cards', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByAltText('\u2660 A')).toBeInTheDocument();
      expect(screen.getByAltText('\u2665 K')).toBeInTheDocument();
    });
  });

  it('does not restrict hand cards during bidding or a CPU play turn', async () => {
    const { unmount } = renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());
    expect(screen.getByAltText('\u2660 A').closest('button')).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByAltText('\u2665 K').closest('button')).not.toHaveAttribute('aria-disabled', 'true');

    unmount();
    mockExec.mockResolvedValue(cpuPlayTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());
    expect(screen.getByAltText('\u2660 A').closest('button')).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByAltText('\u2665 K').closest('button')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('renders the human hand via MobileHandGrid on a narrow mobile viewport', async () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BridgePage />);
      // MobileHandGrid lays the hand out in fanned rows instead of a scrolling strip.
      await waitFor(() => expect(screen.getAllByTestId('hand-row').length).toBeGreaterThan(0));
      expect(screen.getByAltText('\u2660 A')).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: original });
    }
  });

  it('only selects legal cards when tapping the mobile hand', async () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BridgePage />);
      await waitFor(() => expect(screen.getByTestId('hand-row')).toBeInTheDocument());

      const legalCard = screen.getByRole('button', { name: /♠ A/ });
      const illegalCard = screen.getByRole('button', { name: /♥ K/ });
      fireEvent.click(legalCard);
      expect(legalCard).toHaveAttribute('aria-pressed', 'true');
      expect(illegalCard).toHaveAttribute('aria-disabled', 'true');

      fireEvent.click(illegalCard);
      expect(illegalCard).toHaveAttribute('aria-pressed', 'false');
      expect(legalCard).toHaveAttribute('aria-pressed', 'true');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: original });
    }
  });

  it('play button disabled when not 1 card selected', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u51fa\u3059' })).toBeDisabled());
  });

  it('play button enabled when 1 card selected', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '\u51fa\u3059' })).not.toBeDisabled();
  });

  it('does not show play button when not human turn', async () => {
    mockExec.mockResolvedValue(cpuPlayTurnState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByText('\u30c1\u30fc\u30e0\u30b9\u30b3\u30a2')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '\u51fa\u3059' })).not.toBeInTheDocument();
  });

  it('shows next trick button on trick end', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<BridgePage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30c8\u30ea\u30c3\u30af' })).toBeInTheDocument(),
    );
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<BridgePage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '\u6b21\u306e\u30e9\u30a6\u30f3\u30c9' })).toBeInTheDocument(),
    );
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-4 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('\u68cb\u8b5c\u3092\u898b\u308b')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByText('\u30c1\u30fc\u30e0\u30b9\u30b3\u30a2')).toBeInTheDocument());

    fireEvent.click(screen.getByText('\u8a2d\u5b9a'));
    const selects = screen.getAllByRole('combobox');
    const difficultySelect = selects.find((s) => s.getAttribute('id') === 'cpuDifficulty') ?? selects[0];
    fireEvent.change(difficultySelect, { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, undefined, undefined, {
        cpuDifficulty: 2,
      }),
    );
  });

  it('card selection toggle via aria-pressed', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('card buttons have aria-label with card name', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-label', '\u2660 A');

    const cardBtn2 = screen.getByAltText('\u2665 K').closest('button') as HTMLButtonElement;
    expect(cardBtn2).toHaveAttribute('aria-label', '\u2665 K');
  });

  it('reset button calls apiExec', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '\u30ea\u30bb\u30c3\u30c8' }));
    fireEvent.click(screen.getByRole('button', { name: '\u78ba\u8a8d' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, undefined, undefined, {
        cpuDifficulty: 1,
      }),
    );
  });

  it('shows dummy hand when opening lead done', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText('\u30c0\u30df\u30fc\u306e\u624b\u672d')).toBeInTheDocument();
    });
  });

  it('lets a human declarer select and play a card from dummy', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, currentPlayerIdx: 2 });
    renderWithProviders(<BridgePage />);

    const dummyCard = await screen.findByRole('button', { name: '♦ 10' });
    fireEvent.click(dummyCard);
    expect(dummyCard).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('uses dummy hand indices for keyboard card selection and confirmation', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, currentPlayerIdx: 2 });
    renderWithProviders(<BridgePage />);

    await screen.findByRole('button', { name: '♦ 10' });
    fireEvent.keyDown(document, { key: '1' });
    expect(screen.getByRole('button', { name: '♦ 10' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'Enter' });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('does not expose human card controls on dummy turn when CPU is declarer', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      players: playPhaseState.players.map((player) => ({ ...player, isHuman: player.id === 1 })),
      declarerIdx: 0,
      dummyIdx: 2,
      currentPlayerIdx: 2,
    });
    renderWithProviders(<BridgePage />);

    await waitFor(() => expect(screen.getByTestId('bridge-dummy-area')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '♦ 10' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  // オープニングリード完了後に公開されたダミーの手札がある場合のみダミー領域を表示する。
  it('renders bridge-dummy-area when opening lead is done and dummy hand exists', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-dummy-area')).toBeInTheDocument());
  });

  it('does not render bridge-dummy-area when opening lead is not done', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('bridge-dummy-area')).not.toBeInTheDocument();
  });

  it('shows bid history when bids exist', async () => {
    mockExec.mockResolvedValue(bidHistoryState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText('\u30d3\u30c3\u30c9\u5c65\u6b74')).toBeInTheDocument();
    });
  });

  it('renders the bid history as a 4-column auction table with column headers', async () => {
    mockExec.mockResolvedValue(auctionTableState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-auction-table')).toBeInTheDocument());
    const table = within(screen.getByTestId('bridge-auction-table'));
    // One column per seat, opener (human seat 0) first.
    expect(table.getAllByRole('columnheader')).toHaveLength(4);
    // Single opening round -> one body row.
    expect(table.getAllByRole('row')).toHaveLength(2); // header row + 1 auction round
  });

  it('places each bid in its seat cell of the auction table', async () => {
    mockExec.mockResolvedValue(auctionTableState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-auction-table')).toBeInTheDocument());
    const table = within(screen.getByTestId('bridge-auction-table'));
    const cells = table.getAllByRole('cell');
    expect(cells).toHaveLength(4);
    expect(cells[0]).toHaveTextContent('1NT');
    expect(cells[1]).toHaveTextContent('\u30d1\u30b9'); // Pass
    expect(cells[2]).toHaveTextContent('\u30c0\u30d6\u30eb'); // Double
    expect(cells[3]).toHaveTextContent('\u30d1\u30b9'); // seat 3 Pass
  });

  it('labels a redouble in its seat cell of the auction table', async () => {
    mockExec.mockResolvedValue({
      ...auctionTableState,
      bidHistory: [
        { playerIdx: 0, bidType: 1, level: 1, suit: 5 },
        { playerIdx: 1, bidType: 2, level: 0, suit: 0 },
        { playerIdx: 2, bidType: 3, level: 0, suit: 0 },
        { playerIdx: 3, bidType: 0, level: 0, suit: 0 },
      ],
    });
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-auction-table')).toBeInTheDocument());
    const cells = within(screen.getByTestId('bridge-auction-table')).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('\u30c0\u30d6\u30eb'); // Double
    expect(cells[2]).toHaveTextContent('\u30ea\u30c0\u30d6\u30eb'); // Redouble
  });

  it('highlights the winning contract cell', async () => {
    mockExec.mockResolvedValue(auctionTableState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-auction-table')).toBeInTheDocument());
    const winning = screen.getByTestId('bridge-auction-table').querySelectorAll('[data-winning-contract="true"]');
    expect(winning).toHaveLength(1);
    expect(winning[0]).toHaveTextContent('1NT');
  });

  it('hides the auction table when there are no bids', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '\u30d3\u30c3\u30c9' })).toBeInTheDocument());
    expect(screen.queryByTestId('bridge-auction-table')).not.toBeInTheDocument();
  });

  it('shows vulnerability info', async () => {
    mockExec.mockResolvedValue(vulnerableState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      const allText = document.body.textContent ?? '';
      expect(allText).toContain('\u30d0\u30eb');
      expect(allText).toContain('\u30ce\u30f3\u30d0\u30eb');
    });
  });

  it('shows doubled contract display', async () => {
    mockExec.mockResolvedValue(doubledContractState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText(/\u30c0\u30d6\u30eb/)).toBeInTheDocument();
    });
  });

  it('shows redoubled contract display', async () => {
    mockExec.mockResolvedValue(redoubledContractState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      expect(screen.getByText(/\u30ea\u30c0\u30d6\u30eb/)).toBeInTheDocument();
    });
  });

  it('shows declarer and dummy info when set', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => {
      const allText = document.body.textContent ?? '';
      expect(allText).toContain('\u30c7\u30a3\u30af\u30ec\u30a2\u30e9\u30fc');
      expect(allText).toContain('\u30c0\u30df\u30fc');
    });
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('starts tutorial when tutorial button is clicked', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });

  it('tutorial can be skipped', async () => {
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders CPU info as collapsible details on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      const { container } = renderWithProviders(<BridgePage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const allDetails = container.querySelectorAll('details');
      const cpuDetails = Array.from(allDetails).find((d) =>
        d.querySelector('summary')?.textContent?.includes('CPU対戦相手'),
      );
      expect(cpuDetails).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('renders score table as collapsible details on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(playPhaseState);
      const { container } = renderWithProviders(<BridgePage />);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
      const scoreDetails = container.querySelector('details[data-tutorial="br-team-scores"]');
      expect(scoreDetails).toBeInTheDocument();
      const summary = scoreDetails?.querySelector('summary');
      expect(summary).toHaveTextContent('チームスコア');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（codecov が #4596 で同じ 3 ファイルを未到達と報告した）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.removeItem('hint_enabled_bridge');
    mockExec.mockResolvedValue({ ...playPhaseState, hint: { cardIndex: 0, reason: 'follow_suit' } });
    renderWithProviders(<BridgePage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('shows the auction hint when the toggle is already on', async () => {
    localStorage.setItem('hint_enabled_bridge', 'true');
    mockExec.mockResolvedValue({
      ...bidPhaseState,
      hint: { bidType: 0, bidLevel: 3, bidSuit: 2, reason: 'strategic_bid' },
    });
    renderWithProviders(<BridgePage />);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
    localStorage.removeItem('hint_enabled_bridge');
  });

  it('names the final contract cell for a screen reader', async () => {
    mockExec.mockResolvedValue(auctionTableState);
    renderWithProviders(<BridgePage />);
    await waitFor(() => expect(screen.getByTestId('bridge-auction-table')).toBeInTheDocument());
    const table = within(screen.getByTestId('bridge-auction-table'));

    // The highlight is background colour and bold weight only, so reading the
    // table cell by cell gave no way to tell which bid became the contract.
    const winning = table.getAllByRole('cell').filter((c) => c.hasAttribute('data-winning-contract'));
    expect(winning).toHaveLength(1);
    expect(winning[0].getAttribute('aria-label') ?? '').toContain('最終コントラクト');
    // The bid itself must survive into the label, not be replaced by it.
    expect(winning[0].getAttribute('aria-label') ?? '').toContain('1NT');

    // Losing bids keep their plain reading; a label on every cell would be noise.
    const others = table.getAllByRole('cell').filter((c) => !c.hasAttribute('data-winning-contract'));
    expect(others.length).toBeGreaterThan(0);
    for (const cell of others) {
      expect(cell).not.toHaveAttribute('aria-label');
    }
  });

  // このページのヒントは `hintAvailable` を使わないので、読み上げガードが
  // 一度も見ておらず aria-live が無いまま出荷されていた (#6663)。領域は
  // **常設**で、分岐ごとにその分岐だけが出す語を見る。
  describe('BridgePage hint live region', () => {
    it('is mounted and empty before any hint arrives', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BridgePage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const region = screen.getByTestId('bridge-hint-live');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toBeEmptyDOMElement();
    });

    it('names the card to play', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BridgePage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 1, reason: 'follow_suit' },
      } as unknown as BridgeResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('bridge-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨カード'));
      expect(region).toHaveTextContent('[1]');
      expect(region).not.toHaveTextContent('{{');
    });

    it('gives the reason alone when no card is named', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BridgePage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({ ...playPhaseState, hint: { reason: 'follow_suit' } } as unknown as BridgeResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('bridge-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('('));
      expect(region).not.toHaveTextContent('推奨カード');
      expect(region).not.toHaveTextContent('{{');
    });
  });
});

describe('BridgePage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BridgePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<BridgePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<BridgePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

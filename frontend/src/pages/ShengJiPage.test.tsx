import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shengjiApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, ShengJiPlayer, ShengJiResponse } from '../types/card';
import { ShengJiPhase } from '../types/phases';
import { ShengJiPage } from './ShengJiPage';

vi.mock('../api/gameApi', () => ({
  shengjiApi: { exec: vi.fn() },
  actionLogApi: { shengji: vi.fn() },
}));

const mockExec = vi.mocked(shengjiApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<ShengJiPlayer>): ShengJiPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 25,
    cards: isHuman
      ? [
          card('SPADE', 2),
          card('HEART', 5),
          card('CLOVER', 13),
          card('DIAMOND', 9),
          card('SPADE', 7),
          card('HEART', 3),
          card('CLOVER', 4),
          card('DIAMOND', 6),
          card('SPADE', 10),
        ]
      : [],
    isDeclarer: id % 2 === 0,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function makeState(overrides?: Partial<ShengJiResponse>): ShengJiResponse {
  return {
    config: {},
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: ShengJiPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    level: 5,
    teamLevels: [5, 2],
    declarerTeam: 0,
    trumpSuit: 1,
    declaration: null,
    declarableSuits: {},
    kittySize: 8,
    kitty: [],
    trick: [],
    trickLeader: 0,
    leadCombo: null,
    teamPoints: [0, 35],
    trickCount: 4,
    lastTrickWinner: 2,
    currentTrickWinner: -1,
    lastResult: null,
    minLevel: 2,
    maxLevel: 14,
    kittySizeMax: 8,
    totalPoints: 200,
    defenderTarget: 80,
    advanceStep: 40,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    ...overrides,
  };
}

describe('ShengJiPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('stacks mobile hand rows', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      renderWithProviders(<ShengJiPage />);
      const hand = await screen.findByTestId('game-footer-content');
      await waitFor(() => expect(hand.querySelectorAll('[data-testid="hand-row"]').length).toBeGreaterThanOrEqual(2));
      const rows = hand.querySelectorAll<HTMLElement>('[data-testid="hand-row"]');
      for (const row of Array.from(rows).slice(1)) expect(row.style.marginTop).toMatch(/^-/);
      const tutorialHand = hand.querySelector('[data-tutorial="shengji-hand"]');
      expect(tutorialHand).not.toBeNull();
      expect(tutorialHand).toHaveTextContent('あなたの手札');
      expect(tutorialHand?.querySelector('[data-testid="hand-row"]')).not.toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('renders desktop hand cards through PlayerHandSection', async () => {
    renderWithProviders(<ShengJiPage />);
    const cardButton = await screen.findByTestId('hand-card-0');
    expect(cardButton).toHaveAttribute('data-hand-card-index', '0');
  });

  it('toggles mobile card selection and ignores taps when cards cannot be selected', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      renderWithProviders(<ShengJiPage />);
      const selectable = await screen.findByRole('button', { name: '♠ 2' });
      fireEvent.click(selectable);
      expect(selectable).toHaveAttribute('aria-pressed', 'true');
      cleanup();

      mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
      renderWithProviders(<ShengJiPage />);
      const unavailable = await screen.findByRole('button', { name: '♠ 2' });
      fireEvent.click(unavailable);
      expect(unavailable).toHaveAttribute('aria-pressed', 'false');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('marks mobile hand cards aria-disabled when they cannot be selected', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
      renderWithProviders(<ShengJiPage />);
      const unavailable = await screen.findByRole('button', { name: '♠ 2' });
      expect(unavailable).toHaveAttribute('aria-disabled', 'true');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('resets on mount', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('renders without a human player and shows no hand cards', async () => {
    mockExec.mockResolvedValue(
      makeState({ players: makeState().players.map((player) => ({ ...player, isHuman: false })) }),
    );

    renderWithProviders(<ShengJiPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    await waitFor(() => expect(screen.getByTestId('shengji-info')).toBeInTheDocument());
    expect(screen.queryByTestId('hand-card-0')).toBeNull();
  });

  it('marks and announces the provisional trick winner', async () => {
    mockExec.mockResolvedValue(
      makeState({
        trick: [{ seat: 1, cards: [card('SPADE', 10)] }],
        currentTrickWinner: 1,
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-trick')).toHaveTextContent('暫定勝者'));
    expect(screen.getByTestId('shengji-trick-status')).toHaveTextContent('暫定勝者は席1です');
  });

  // **切札は切札スートだけではない。**これが読めないと序列が分からない。
  it('says the trump group is more than the trump suit', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-trump-note')).toBeInTheDocument());
    const note = screen.getByTestId('shengji-trump-note');
    expect(note).toHaveTextContent('切札は切札スートだけではありません');
    expect(note).toHaveTextContent('全スートの5（レベル札）とジョーカー4枚も切札');
  });

  // **点を集めるのは守備側。**
  it('says the defenders collect the points, and shows their total', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-points-note')).toBeInTheDocument());
    const note = screen.getByTestId('shengji-points-note');
    expect(note).toHaveTextContent('点を集めるのは守備側（チーム1）');
    expect(note).toHaveTextContent('現在 35 点');
    expect(note).toHaveTextContent('80 点で宣言側が交代');
  });

  it('labels the face levels with letters', async () => {
    mockExec.mockResolvedValue(makeState({ level: 14, teamLevels: [14, 11] }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-info')).toHaveTextContent('この局のレベル: A'));
    expect(screen.getByTestId('shengji-info')).toHaveTextContent('チーム1: J');
  });

  it('shows which side each seat is on', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getAllByTestId('shengji-player')).toHaveLength(4));
    const players = screen.getAllByTestId('shengji-player');
    expect(players[0]).toHaveTextContent('宣言側');
    expect(players[1]).toHaveTextContent('守備側');
    expect(players[2]).toHaveTextContent('宣言側');
  });

  it('keeps controls in footer actions and moves errors and reset controls to the play area', async () => {
    mockExec.mockResolvedValue(makeState({ phase: ShengJiPhase.DECLARE, declarableSuits: { '3': 2 } }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-declare-3')).toBeInTheDocument());

    const footerContent = within(screen.getByTestId('game-footer-content'));
    const footerActions = within(screen.getByTestId('game-footer-actions'));
    const playArea = screen.getByTestId('game-footer-content').closest('footer')?.previousElementSibling;
    expect(footerActions.getByTestId('shengji-declare-3')).toBeInTheDocument();
    expect(playArea).toHaveAttribute('class', expect.stringContaining('flex-1 overflow-y-auto'));

    mockExec.mockRejectedValueOnce(new Error('declare failed'));
    fireEvent.click(screen.getByTestId('shengji-declare-3'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

    const playAreaContent = within(playArea as HTMLElement);
    expect(playAreaContent.getByRole('alert')).toBeInTheDocument();
    expect(playArea?.querySelector('[data-tutorial="shengji-reset-button"]')).toBeInTheDocument();
    expect(footerContent.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('game-footer-content').querySelector('[data-tutorial="shengji-reset-button"]'),
    ).toBeNull();
  });

  describe('declaring', () => {
    const declareState = (overrides?: Partial<ShengJiResponse>) =>
      makeState({ phase: ShengJiPhase.DECLARE, declarableSuits: { '3': 2, '2': 1 }, ...overrides });

    it('offers only the suits you can declare', async () => {
      mockExec.mockResolvedValue(declareState());
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('shengji-declare-3')).toBeInTheDocument());
      expect(screen.getByTestId('shengji-declare-2')).toBeInTheDocument();
      expect(screen.queryByTestId('shengji-declare-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('shengji-declare-3')).toHaveTextContent('♥');
    });

    it('declares the chosen suit', async () => {
      mockExec.mockResolvedValue(declareState());
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('shengji-declare-3')).toBeInTheDocument());
      fireEvent.click(screen.getByTestId('shengji-declare-3'));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('declare', { suit: 3 }));
    });

    // **0 はパス。**宣言できる札が無くても手番は進められなければならない。
    it('can always pass, even holding nothing to declare', async () => {
      mockExec.mockResolvedValue(declareState({ declarableSuits: {} }));
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('shengji-pass')).toBeInTheDocument());
      fireEvent.click(screen.getByTestId('shengji-pass'));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('declare', { suit: 0 }));
    });

    it('explains that only a stronger showing overrides', async () => {
      mockExec.mockResolvedValue(declareState());
      renderWithProviders(<ShengJiPage />);
      await waitFor(() =>
        expect(screen.getByTestId('shengji-declare-rules')).toHaveTextContent('強い宣言だけが上書き'),
      );
      const footerActions = screen.getByTestId('game-footer-actions');
      const playArea = footerActions.closest('footer')?.previousElementSibling;
      expect(within(footerActions).queryByTestId('shengji-declare-rules')).not.toBeInTheDocument();
      expect(within(playArea as HTMLElement).getByTestId('shengji-declare-rules')).toBeInTheDocument();
    });
  });

  describe('the kitty', () => {
    const kittyState = () => makeState({ phase: ShengJiPhase.KITTY });

    // **底牌はちょうど 8 枚。**
    it('buries only once exactly eight are picked', async () => {
      mockExec.mockResolvedValue(kittyState());
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      const bury = screen.getByRole('button', { name: /底牌に埋める/ });
      expect(bury).toBeDisabled();
      for (let i = 0; i < 7; i++) {
        fireEvent.click(screen.getByTestId(`hand-card-${i}`));
      }
      expect(screen.getByRole('button', { name: /底牌に埋める/ })).toBeDisabled();

      fireEvent.click(screen.getByTestId('hand-card-7'));
      fireEvent.click(screen.getByRole('button', { name: /底牌に埋める/ }));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bury', { cardIndexes: [0, 1, 2, 3, 4, 5, 6, 7] }));
    });

    it('warns against burying points and trumps', async () => {
      mockExec.mockResolvedValue(kittyState());
      renderWithProviders(<ShengJiPage />);
      await waitFor(() =>
        expect(screen.getByTestId('shengji-kitty-rules')).toHaveTextContent('得点札と切札は埋めないでください'),
      );
      const footerActions = screen.getByTestId('game-footer-actions');
      const playArea = footerActions.closest('footer')?.previousElementSibling;
      expect(within(footerActions).queryByTestId('shengji-kitty-rules')).not.toBeInTheDocument();
      expect(within(playArea as HTMLElement).getByTestId('shengji-kitty-rules')).toBeInTheDocument();
    });
  });

  it('plays the selected cards', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('SPADE', 7), card('SPADE', 7), card('HEART', 7)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    expect(within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '出す' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-1'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndexes: [0, 1] }));
  });

  it('announces hand card selection and deselection while keeping its card name', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    const cardButton = screen.getByTestId('hand-card-0');
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');
    expect(cardButton).toHaveAccessibleName('♠ 2');

    fireEvent.click(cardButton);
    expect(cardButton).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardButton);
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('previews a valid pair and warns for an invalid selection', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('SPADE', 7), card('SPADE', 7), card('HEART', 7)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-1'));
    expect(screen.getByTestId('shengji-combo-preview')).toHaveTextContent('選択中の役: 対子 (2)');
    expect(screen.getByRole('button', { name: '出す' })).toBeEnabled();
    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-2'));
    expect(screen.getByTestId('shengji-combo-invalid')).toHaveTextContent('成立する役ではありません');
    expect(screen.getByRole('button', { name: '出す' })).toBeEnabled();
  });

  it('allows a legal off-suit follow even when it is not a previewable combo', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('HEART', 7), card('SPADE', 9)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
        trick: [{ seat: 1, cards: [card('HEART', 7), card('HEART', 7)] }],
        leadCombo: { kind: 2, rank: 7, size: 2, trump: false, suit: 3 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-1'));

    expect(screen.getByTestId('shengji-combo-invalid')).toHaveTextContent('成立する役ではありません');
    expect(screen.getByRole('button', { name: '出す' })).toBeEnabled();
  });

  it('blocks an off-suit-only play when the led suit is held', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('HEART', 7), card('SPADE', 9)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
        trick: [{ seat: 1, cards: [card('HEART', 8)] }],
        leadCombo: { kind: 1, rank: 8, size: 1, trump: false, suit: 3 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('hand-card-1'));

    const play = screen.getByRole('button', { name: '出す' });
    expect(play).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('shengji-follow-suit-warning')).toHaveTextContent('♥');
    fireEvent.click(play);
    await flushPendingDispatch();
    expect(mockExec).toHaveBeenCalledTimes(1);
    expect(mockExec).toHaveBeenCalledWith('reset');
  });

  it('allows an off-suit play when no led-suit card is held', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0, true, { cards: [card('SPADE', 9)] }), seat(1, false), seat(2, false), seat(3, false)],
        trick: [{ seat: 1, cards: [card('HEART', 8)] }],
        leadCombo: { kind: 1, rank: 8, size: 1, trump: false, suit: 3 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    expect(screen.getByRole('contentinfo').className).toContain('max-h-[60vh]');
    const play = screen.getByRole('button', { name: '出す' });
    expect(play).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByTestId('hand-card-0'));
    expect(play).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(play);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndexes: [0] }));
  });

  it('treats the trump group as the led suit', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('JOKER', 1), card('HEART', 7), card('SPADE', 9)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
        trick: [{ seat: 1, cards: [card('JOKER', 2)] }],
        leadCombo: { kind: 1, rank: 500, size: 1, trump: true, suit: 0 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('hand-card-1'));

    expect(screen.getByRole('button', { name: '出す' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('shengji-follow-suit-warning')).toHaveTextContent('切札');
  });

  it('treats an ace as a level trump when the level is ace', async () => {
    mockExec.mockResolvedValue(
      makeState({
        level: 14,
        players: [
          seat(0, true, { cards: [card('HEART', 7), card('HEART', 1), card('SPADE', 9)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
        trick: [{ seat: 1, cards: [card('JOKER', 2)] }],
        leadCombo: { kind: 1, rank: 500, size: 1, trump: true, suit: 0 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('hand-card-0'));

    expect(screen.getByRole('button', { name: '出す' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('treats a card of the current level as a trump', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true, { cards: [card('HEART', 5), card('HEART', 7), card('SPADE', 9)] }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
        trick: [{ seat: 1, cards: [card('JOKER', 2)] }],
        leadCombo: { kind: 1, rank: 500, size: 1, trump: true, suit: 0 },
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('hand-card-1'));

    expect(screen.getByRole('button', { name: '出す' })).toHaveAttribute('aria-disabled', 'true');
  });

  // **選び直せる。**一度選んだ札を外せないと手が組めない。
  it('deselects a card that is clicked twice', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-1'));
    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndexes: [1] }));
  });

  it('cannot play with nothing selected', async () => {
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeDisabled());
  });

  it('announces the lead, every played card, and the empty trick in a persistent live region', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0, true, { cards: [card('HEART', 7)] }), seat(1, false), seat(2, false), seat(3, false)],
      }),
    );
    renderWithProviders(<ShengJiPage />);
    const status = screen.getByTestId('shengji-trick-status');
    expect(status).not.toBeNull();
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveClass('sr-only');
    await waitFor(() =>
      expect(screen.getByTestId('shengji-trick-status')).toHaveTextContent('場: まだ誰も出していません'),
    );
    const loadedStatus = screen.getByTestId('shengji-trick-status');

    mockExec.mockResolvedValue(
      makeState({
        trick: [
          { seat: 1, cards: [card('HEART', 7), card('HEART', 7)] },
          { seat: 2, cards: [card('SPADE', 9)] },
        ],
        leadCombo: { kind: 2, rank: 7, size: 2, trump: false, suit: 3 },
      }),
    );
    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(loadedStatus).toHaveTextContent('席1: ♥ 7、♥ 7'));
    expect(loadedStatus).toHaveTextContent('席2: ♠ 9');
    expect(loadedStatus).toHaveTextContent('対子');
  });

  it('announces plays without a leading separator when the lead combo is missing', async () => {
    mockExec.mockResolvedValue(makeState({ trick: [{ seat: 1, cards: [card('HEART', 7)] }], leadCombo: null }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('shengji-trick-status')).toHaveTextContent('席1: ♥ 7'));
    expect(screen.getByTestId('shengji-trick-status').textContent).toMatch(/^席1:/);
  });

  it('keeps the live region DOM node when state arrives after loading', async () => {
    let resolveState!: (state: ShengJiResponse) => void;
    mockExec.mockReturnValue(
      new Promise((resolve) => {
        resolveState = resolve;
      }),
    );
    renderWithProviders(<ShengJiPage />);
    const before = screen.getByTestId('shengji-trick-status');

    resolveState(makeState());
    await waitFor(() => expect(screen.getByTestId('shengji-info')).toBeInTheDocument());
    expect(screen.getByTestId('shengji-trick-status')).toBe(before);
  });

  describe('hand end', () => {
    it('tells a held hand from a taken one', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: ShengJiPhase.HAND_END,
          lastResult: {
            declarerTeam: 0,
            defenderPoints: 35,
            kittyPoints: 0,
            kittyMultiplier: 0,
            declarerHeld: true,
            advance: 2,
            advancingTeam: 0,
          },
        }),
      );
      renderWithProviders(<ShengJiPage />);
      await waitFor(() =>
        expect(screen.getByTestId('shengji-hand-result')).toHaveTextContent('宣言側が守りきりました'),
      );
      // **底牌の倍率は最終トリックを取った側にしか掛からない。**
      expect(screen.queryByTestId('shengji-kitty-line')).not.toBeInTheDocument();
    });

    it('shows the kitty multiplier when it applied', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: ShengJiPhase.HAND_END,
          lastResult: {
            declarerTeam: 0,
            defenderPoints: 120,
            kittyPoints: 40,
            kittyMultiplier: 4,
            declarerHeld: false,
            advance: 1,
            advancingTeam: 1,
          },
        }),
      );
      renderWithProviders(<ShengJiPage />);
      await waitFor(() =>
        expect(screen.getByTestId('shengji-hand-result')).toHaveTextContent('守備側が 120 点を集めました'),
      );
      expect(screen.getByTestId('shengji-kitty-line')).toHaveTextContent('倍率 x4');
    });

    it('reveals kitty cards when available at hand end', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: ShengJiPhase.HAND_END,
          lastResult: {
            declarerTeam: 0,
            defenderPoints: 35,
            kittyPoints: 0,
            kittyMultiplier: 0,
            declarerHeld: true,
            advance: 2,
            advancingTeam: 0,
          },
          kitty: [
            card('SPADE', 2),
            card('HEART', 5),
            card('CLOVER', 13),
            card('DIAMOND', 9),
            card('SPADE', 7),
            card('HEART', 3),
            card('CLOVER', 4),
            card('DIAMOND', 6),
          ],
        }),
      );
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('shengji-kitty-cards')).toBeInTheDocument());
      const panel = screen.getByTestId('shengji-kitty-cards');
      expect(panel).toHaveTextContent('底牌の中身');
      // **集計値ではなく実物の8枚が出ること。**
      expect(panel.querySelectorAll('img')).toHaveLength(8);
    });

    it('does not reveal kitty cards when kitty is empty', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: ShengJiPhase.HAND_END,
          lastResult: {
            declarerTeam: 0,
            defenderPoints: 35,
            kittyPoints: 0,
            kittyMultiplier: 0,
            declarerHeld: true,
            advance: 2,
            advancingTeam: 0,
          },
          kitty: [],
        }),
      );
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByTestId('shengji-hand-result')).toBeInTheDocument());
      expect(screen.queryByTestId('shengji-kitty-cards')).not.toBeInTheDocument();
    });

    it('deals the next hand', async () => {
      mockExec.mockResolvedValue(makeState({ phase: ShengJiPhase.HAND_END }));
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
    });

    it('offers no play controls once the hand is settled', async () => {
      mockExec.mockResolvedValue(makeState({ phase: ShengJiPhase.HAND_END }));
      renderWithProviders(<ShengJiPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());
      expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    });
  });

  // **勝敗はチームで決まる。**人間は席 0 = チーム 0。
  it('announces the result by team', async () => {
    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: ShengJiPhase.GAME_END, winnerTeam: 0 }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByText('あなたのチームの勝利です！')).toBeInTheDocument());

    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: ShengJiPhase.GAME_END, winnerTeam: 1 }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByText('相手チームの勝利です。')).toBeInTheDocument());
  });

  it('cannot select cards when it is not your turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        currentPlayerIdx: 1,
        players: [
          seat(0, true, { isCurrentTurn: false }),
          seat(1, false, { isCurrentTurn: true }),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toHaveAttribute('aria-disabled', 'true'));
  });
});

// **ヒントは前から算出されていたのに、ページが一度も読んでいなかった (#4774)。**
// getShengJiHint も hintFactories への登録もあるのに、画面にトグルもツール
// チップも無かった。check-hint-coverage はファクトリの有無しか見ないので
// CI をすり抜けていた。
describe('ShengJiPage hint', () => {
  it('shows the hint once the toggle is enabled', async () => {
    mockExec.mockResolvedValue(makeState({ phase: ShengJiPhase.DECLARE, declarableSuits: { '3': 2 } }));
    renderWithProviders(<ShengJiPage />);
    await waitFor(() => expect(screen.getByLabelText('ヒント表示')).toBeInTheDocument());

    // トグルを入れるまでは出さない。
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('ヒント表示'));
    expect(screen.getByTestId('hint-tooltip')).toBeInTheDocument();
  });
});

describe('ShengJiPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-shengji', 'true');
    localStorage.removeItem('hint_enabled_shengji');
    const view = renderWithProviders(<ShengJiPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-shengji');
      localStorage.removeItem('hint_enabled_shengji');
    }
  });
});

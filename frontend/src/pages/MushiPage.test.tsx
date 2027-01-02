import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mushiApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { MushiCard, MushiPlayer, MushiResponse } from '../types/card';
import { cardAlt } from '../utils/cardAlt';
import { MushiPage } from './MushiPage';

const mobileState = vi.hoisted(() => ({ isMobile: true, largeDesktop: false }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useIsMobile: () => mobileState.isMobile,
    useBreakpoint: () => (mobileState.largeDesktop ? 'largeDesktop' : mobileState.isMobile ? 'mobile' : 'desktop'),
    useDenseLargeDesktopCardSize: () => ({ width: 80, height: 120 }),
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileState.isMobile }),
  };
});

vi.mock('../api/gameApi', () => ({
  mushiApi: { exec: vi.fn() },
  actionLogApi: { mushi: vi.fn() },
}));

const mockExec = vi.mocked(mushiApi.exec);

const card = (month: number, index: number, category = 0, isWild = false): MushiCard => ({
  // `design`/`value` are the wire's generic card fields; hanafuda identity
  // travels in `month`/`index`, which is what the UI reads.
  design: 'SPADE',
  value: index,
  month,
  index,
  category,
  points: [1, 5, 10, 20][category] ?? 1,
  isWild,
});

function human(overrides?: Partial<MushiPlayer>): MushiPlayer {
  return {
    id: 0,
    isHuman: true,
    cardCount: 2,
    cards: [card(1, 1, 3), card(11, 4, 0, true)],
    captured: [card(3, 2, 1)],
    capturedPoints: 5,
    score: 0,
    roundResult: 0,
    hidden: false,
    ...overrides,
  };
}

function cpu(overrides?: Partial<MushiPlayer>): MushiPlayer {
  // A hidden seat arrives with a count and NO hand cards -- but its CAPTURED
  // cards are still present, because those are public.
  return {
    id: 1,
    isHuman: false,
    cardCount: 2,
    cards: [],
    captured: [card(12, 1, 3)],
    capturedPoints: 20,
    score: 0,
    roundResult: 0,
    hidden: true,
    ...overrides,
  };
}

function makeState(overrides?: Partial<MushiResponse>): MushiResponse {
  return {
    players: [human(), cpu()],
    field: [card(5, 3), card(9, 2, 1)],
    phase: 0,
    currentPlayerIdx: 0,
    dealerIdx: 0,
    roundNumber: 1,
    targetRounds: 12,
    stockCount: 16,
    selectableIndices: [],
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

describe('MushiPage', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    mobileState.largeDesktop = false;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders the playable hand inside the game footer content', async () => {
    renderWithProviders(<MushiPage />);
    const footer = within(await screen.findByTestId('game-footer-content'));
    expect(footer.getByText('あなたの手札')).toBeInTheDocument();
    expect(footer.getAllByRole('button')).toHaveLength(2);
  });

  it('resets on mount', async () => {
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('places the board and hand in a large-desktop grid without a sticky hand, leaving mobile layout unchanged', async () => {
    mobileState.largeDesktop = true;
    const { unmount } = renderWithProviders(<MushiPage />);
    await waitFor(() => expect(document.querySelector('[data-tutorial="mushi-hand"] button')).not.toBeNull());
    const hand = document.querySelector('[data-tutorial="mushi-hand"]');
    expect(hand).not.toHaveClass('lg:sticky');
    expect(hand).not.toHaveClass('col-span-2', 'row-start-4');
    expect(document.querySelector('.grid-cols-2')).toHaveClass('grid-rows-[auto_auto_auto_auto_auto]');
    expect(document.querySelector('[data-tutorial="mushi-field"]')).toHaveClass('col-start-1', 'row-start-3');
    expect(document.querySelector('[data-tutorial="mushi-captured"]')).toHaveClass(
      'col-start-2',
      'row-start-1',
      'row-span-3',
    );
    expect(
      document.querySelector('[data-tutorial="mushi-field"]')?.parentElement?.querySelector('.row-start-4'),
    ).toBeInTheDocument();

    unmount();
    mobileState.largeDesktop = false;
    mobileState.isMobile = true;
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(document.querySelector('[data-tutorial="mushi-hand"]')).toBeInTheDocument());
    expect(document.querySelector('.grid-cols-2')).not.toBeInTheDocument();
    expect(document.querySelector('[data-tutorial="mushi-hand"]')).not.toHaveClass('lg:sticky');
    unmount();
  });

  it('shows the initial load error and lets the player retry into the game', async () => {
    let finishRetry: (state: MushiResponse) => void = () => {};
    mockExec.mockRejectedValueOnce(new Error('network unavailable')).mockImplementationOnce(
      () =>
        new Promise<MushiResponse>((resolve) => {
          finishRetry = resolve;
        }),
    );
    const { container } = renderWithProviders(<MushiPage />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('通信エラーが発生しました');
    expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument();
    expect(container.querySelector('[data-skeleton-section]')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    await waitFor(() => expect(container.querySelector('[data-skeleton-section]')).toBeInTheDocument());
    await waitFor(() => expect(mockExec).toHaveBeenCalledTimes(2));
    finishRetry(makeState());
    expect(await screen.findByText('あなたの取り札 (5 pt)')).toBeInTheDocument();
  });

  it('shows both seats captures but never the opponent hand', async () => {
    renderWithProviders(<MushiPage />);
    await screen.findByText('あなたの取り札 (5 pt)');

    // Captures are public for both sides -- the game is unplayable without them.
    expect(screen.getByText('あなたの取り札 (5 pt)')).toBeInTheDocument();
    expect(screen.getByText('CPU の取り札 (20 pt)')).toBeInTheDocument();
    // The opponent's HAND is drawn from its count, not its (absent) cards.
    expect(screen.getByText('CPU の手札 2 枚')).toBeInTheDocument();
    const hand = screen.getByRole('img', { name: 'CPU の手札 2 枚（裏向き）' });
    expect(hand.querySelectorAll('img')).toHaveLength(2);
    expect(within(hand).queryByRole('img', { name: cardAlt(card(1, 1, 3)) })).not.toBeInTheDocument();
  });

  it('reveals the opponent hand after the game ends', async () => {
    const revealed = [card(1, 1, 3), card(11, 4, 0, true)];
    mockExec.mockResolvedValue(
      makeState({
        phase: 4,
        gameEndFlag: true,
        players: [human(), cpu({ cards: revealed, hidden: false })],
      }),
    );
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const hand = screen.getByRole('group', { name: 'CPU の手札 2 枚（表向き）' });
    expect(hand.querySelectorAll('img[alt]')).toHaveLength(2);
    expect(hand.querySelector('img[alt="カードの裏面"]')).not.toBeInTheDocument();
    expect(hand.querySelectorAll(`img[alt="${cardAlt(revealed[0])}"]`)).toHaveLength(1);
    expect(within(hand).getByRole('img', { name: cardAlt(revealed[0]) })).toBeInTheDocument();
  });

  it('groups captured cards by month and shows each non-empty month count', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [human({ captured: [card(3, 1, 1), card(3, 2, 0), card(8, 4, 2)] }), cpu({ captured: [] })],
      }),
    );
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByText('3月 (2枚)')).toBeInTheDocument();
    expect(screen.getByText('8月 (1枚)')).toBeInTheDocument();
    expect(screen.queryByText('1月 (0枚)')).not.toBeInTheDocument();
    expect(screen.getAllByText('短冊')).toHaveLength(2);
    expect(screen.getByText('種')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('removes hand cards from the tab order outside a playable human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    expect(handButtons).toHaveLength(2);
    for (const button of handButtons) expect(button).toBeDisabled();
  });

  it('disables the hand while a field card is being chosen, then re-enables it', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, pendingCard: card(1, 1), selectableIndices: [0] }));
    const { unmount } = renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    for (const button of handButtons) expect(button).toBeDisabled();
    const fieldButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'select');
    expect(fieldButtons).toHaveLength(2);
    for (const button of fieldButtons) expect(button).not.toBeDisabled();
    expect(fieldButtons[0]).toHaveAttribute('aria-disabled', 'false');
    expect(fieldButtons[1]).toHaveAttribute('aria-disabled', 'true');
    expect(fieldButtons[0]).toHaveAccessibleName('♠ 3 1 カス');
    expect(fieldButtons[1]).toHaveAccessibleName('♠ 2 5 短冊');
    expect(fieldButtons[0]).toHaveAccessibleDescription('この場札は選択できます');
    expect(fieldButtons[1]).toHaveAccessibleDescription('この場札は選択できません');

    unmount();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<MushiPage />);
    await waitFor(() =>
      expect(screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play')[0]).toBeEnabled(),
    );
    const restingFieldButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'select');
    for (const button of restingFieldButtons) expect(button).not.toHaveAttribute('aria-describedby');
    expect(document.querySelector('[id^="mushi-field-choice-"]')).not.toBeInTheDocument();
  });

  it('plays a hand card', async () => {
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    fireEvent.click(handButtons[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('only allows the field cards the server marked selectable', async () => {
    // The wild's "not another willow" rule lives on the server; the page must
    // not accept a click on a card the server did not offer.
    mockExec.mockResolvedValue(makeState({ phase: 2, pendingCard: card(11, 4, 0, true), selectableIndices: [1] }));
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const fieldButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'select');
    mockExec.mockClear();

    fireEvent.click(fieldButtons[0]);
    // Without the flush this assertion cannot fail: nothing has had a chance
    // to dispatch yet, so "not called" is true for any implementation.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(fieldButtons[1]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('select', undefined, 1));
  });

  it('offers the next round only once the round has settled', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '次のラウンド' })).not.toBeInTheDocument();

    mockExec.mockResolvedValue(makeState({ phase: 3, players: [human({ roundResult: -12 }), cpu()] }));
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    expect(screen.getByText('このラウンド: -12')).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports the outcome once the game ends', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 0, messageCode: 'mushi.win' }));
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(screen.getByText('あなたの勝ちです')).toBeInTheDocument());
  });

  it('states the wild exception outside the tutorial', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<MushiPage />);
    const rule = await screen.findByTestId('mushi-wild-rule');
    expect(rule.textContent).toMatch(/柳/);
  });
});

// ワイルド（柳の雷札）は ★ という記号だけで示されていた。記号は読み上げても
// 「星」としか言われず、ワイルドだとは伝わらない (#6365)。
describe('MushiPage wild marker', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('says "wild" instead of leaving a bare star', async () => {
    // 既定のフィクスチャは人間の手札に雷札を1枚持っている。
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<MushiPage />);

    // ★ は語として読み上げられる。
    expect(await screen.findByLabelText('ワイルド')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('{{');
  });

  // 否定コントロール: 盤面に雷札が1枚も無ければ ★ も読み上げも出ない。
  // 既定のフィクスチャは手札に持っているので、盤ごと組み直す必要がある。
  it('does not mark an ordinary card as wild', async () => {
    const base = makeState();
    mockExec.mockResolvedValue({
      ...base,
      field: [card(5, 3), card(9, 2, 1)],
      players: base.players.map((p) => ({
        ...p,
        cards: (p.cards ?? []).map((c) => ({ ...c, isWild: false })),
        captured: (p.captured ?? []).map((c) => ({ ...c, isWild: false })),
      })),
    });
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByLabelText('ワイルド')).not.toBeInTheDocument();
    // body 全体の ★ は見ない。ルール説明 (wildRule) が本文に ★ を含んでいるので、
    // それまで落とすと「説明文があるだけ」で赤くなる。
  });
});

describe('MushiPage card points', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders points for cards scoring > 0', async () => {
    const state = makeState({
      players: [human({ cards: [], captured: [] }), cpu({ cards: [], captured: [] })],
      field: [
        { ...card(1, 1, 3), points: 20 },
        { ...card(2, 1, 2), points: 10 },
        { ...card(1, 3, 0), points: 0 },
      ],
    });
    mockExec.mockResolvedValue(state);
    const { container } = renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const pointsNodes = Array.from(container.querySelectorAll('div.text-ds-warning.text-\\[10px\\]')).map(
      (el) => el.textContent,
    );

    expect(pointsNodes).toHaveLength(2);
    expect(pointsNodes).toContain('20');
    expect(pointsNodes).toContain('10');
    expect(pointsNodes).not.toContain('0');
  });

  it('renders no points when all cards score 0', async () => {
    const state = makeState({
      players: [human({ cards: [], captured: [] }), cpu({ cards: [], captured: [] })],
      field: [
        { ...card(1, 3, 0), points: 0 },
        { ...card(1, 4, 0), points: 0 },
      ],
    });
    mockExec.mockResolvedValue(state);
    const { container } = renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const pointsNodes = Array.from(container.querySelectorAll('div.text-ds-warning.text-\\[10px\\]')).map(
      (el) => el.textContent,
    );

    expect(pointsNodes).toHaveLength(0);
  });
});

describe('MushiPage opponent card backs by viewport', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    mobileState.largeDesktop = false;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders a fan with each opponent hand count on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<MushiPage />);
    const fans = await screen.findAllByTestId('card-back-fan');
    expect(fans).toHaveLength(1);
    for (const fan of fans) expect(fan.querySelectorAll('img')).toHaveLength(2);
  });

  it('keeps the full-size individual backs on mobile', async () => {
    renderWithProviders(<MushiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('card-back-fan')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('カード裏面')).toHaveLength(2);
  });
});

describe('Mushi win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<MushiPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<MushiPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not show for a draw', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: -1 }));
    renderWithProviders(<MushiPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

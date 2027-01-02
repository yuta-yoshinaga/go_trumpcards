import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, chinesetenApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, ChineseTenCard, ChineseTenPlayer, ChineseTenResponse } from '../types/card';
import { ChineseTenPage } from './ChineseTenPage';

const mobileState = vi.hoisted(() => ({ isMobile: true }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
  useWindowWidth: () => (mobileState.isMobile ? 375 : 1280),
}));

vi.mock('../api/gameApi', () => ({
  chinesetenApi: { exec: vi.fn() },
  actionLogApi: { chineseten: vi.fn() },
}));

const mockExec = vi.mocked(chinesetenApi.exec);

const card = (design: CardDesign, value: number, points = 0): ChineseTenCard => ({
  design,
  value,
  points,
  isRed: design === 'HEART' || design === 'DIAMOND',
});

function human(overrides?: Partial<ChineseTenPlayer>): ChineseTenPlayer {
  return {
    id: 0,
    isHuman: true,
    cardCount: 3,
    cards: [card('SPADE', 1), card('HEART', 9, 10), card('CLOVER', 13)],
    captured: [card('HEART', 5, 5)],
    score: 5,
    hidden: false,
    ...overrides,
  };
}

function cpu(overrides?: Partial<ChineseTenPlayer>): ChineseTenPlayer {
  // A hidden seat arrives with a count and NO hand cards -- but its CAPTURES
  // are still present, because those are public.
  return {
    id: 1,
    isHuman: false,
    cardCount: 3,
    cards: [],
    captured: [card('DIAMOND', 1, 20)],
    score: 20,
    hidden: true,
    ...overrides,
  };
}

function makeState(overrides?: Partial<ChineseTenResponse>): ChineseTenResponse {
  return {
    players: [human(), cpu()],
    layout: [card('SPADE', 9), card('DIAMOND', 9, 10), card('CLOVER', 4)],
    phase: 0,
    currentPlayerIdx: 0,
    stockCount: 24,
    selectableIndices: [],
    tieScore: 105,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

describe('ChineseTenPage', () => {
  it('keeps the footer hand free of play-area sticky positioning', async () => {
    renderWithProviders(<ChineseTenPage />);
    const hand = await screen.findByText('あなたの手札');
    expect(hand.closest('[data-tutorial="ct-hand"]')).toHaveClass('text-center');
    expect(hand.closest('[data-tutorial="ct-hand"]')).not.toHaveClass('lg:sticky', 'lg:bottom-0', 'lg:z-10');
  });

  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders the playable hand inside the game footer content', async () => {
    renderWithProviders(<ChineseTenPage />);
    const footer = within(await screen.findByTestId('game-footer-content'));
    expect(footer.getByText('あなたの手札')).toBeInTheDocument();
    expect(footer.getByRole('button', { name: /♠ A/ })).toHaveAttribute('data-hint-action', 'play');
  });

  it('resets on mount', async () => {
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps capture rules available in a collapsed details section', async () => {
    // A-9 and 10-K capture differently, and that is what a player gets wrong.
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const details = screen.getByTestId('ct-rules');
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText(/A〜9は合計10で取る/)).not.toBeVisible();
    fireEvent.click(within(details).getByText('ルール'));
    expect(screen.getByText(/A〜9は合計10で取る/)).toBeVisible();
  });

  it('collapses CPU cards on mobile and opens them on desktop', async () => {
    const { unmount } = renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cpu = screen.getByTestId('cpu-accordion');
    expect(cpu).not.toHaveAttribute('open');
    expect(screen.getByRole('img', { name: 'CPU の手札 3 枚（裏向き）', hidden: true })).not.toBeVisible();

    unmount();
    mobileState.isMobile = false;
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByTestId('cpu-accordion')).toHaveAttribute('open');
    expect(screen.getByRole('img', { name: 'CPU の手札 3 枚（裏向き）' })).toBeVisible();
  });

  it('overlaps the desktop CPU and player hands into single rows', async () => {
    mobileState.isMobile = false;
    mockExec.mockResolvedValue(
      makeState({
        players: [human({ cards: Array.from({ length: 8 }, (_, i) => card('SPADE', i + 1)) }), cpu({ cardCount: 12 })],
      }),
    );
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const hiddenHand = screen.getByRole('img', { name: 'CPU の手札 12 枚（裏向き）' });
    expect(hiddenHand.children).toHaveLength(12);
    expect(hiddenHand.firstElementChild?.querySelector('img')).toHaveStyle({ width: '36px' });
    expect(hiddenHand.children[1]).toHaveClass('-ml-3');

    const playCards = screen.getAllByRole('button').filter((button) => button.dataset.hintAction === 'play');
    expect(playCards).toHaveLength(8);
    expect(playCards[1]).toHaveStyle({ marginLeft: '-58px' });
  });

  it('opens the action log during active play', async () => {
    vi.mocked(actionLogApi.chineseten).mockResolvedValue({
      entries: [
        {
          turnNumber: 1,
          playerIdx: 0,
          actionType: 'place',
          detail: 'テスト用の棋譜行 ♥ 9',
          detailCode: 'test.log.stub',
          detailParams: { value: '♥ 9' },
          cards: [],
        },
      ],
    });
    renderWithProviders(<ChineseTenPage />);

    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    const panel = await screen.findByRole('region', { name: '棋譜' });
    expect(within(panel).getByText(/テスト用の棋譜行 ♥ 9/)).toBeInTheDocument();
  });

  it('does not dispatch keyboard actions while the action log is open', async () => {
    vi.mocked(actionLogApi.chineseten).mockResolvedValue({ entries: [] });
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    mockExec.mockClear();

    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    await screen.findByRole('region', { name: '棋譜' });
    fireEvent.keyDown(document, { key: '1' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('play', 0);

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('reveals the opponent hand after the game ends', async () => {
    const opponentHand = [card('HEART', 7), card('SPADE', 12)];
    mockExec.mockResolvedValueOnce(
      makeState({
        phase: 2,
        gameEndFlag: true,
        players: [human(), cpu({ cards: opponentHand, hidden: false })],
      }),
    );
    renderWithProviders(<ChineseTenPage />);
    const revealedHand = await screen.findByRole('group', { name: 'CPU の手札（公開）' });
    expect(within(revealedHand).getByRole('img', { name: '♥ 7' })).toBeInTheDocument();
    expect(within(revealedHand).getByRole('img', { name: '♠ Q' })).toBeInTheDocument();
  });

  it('shows both seats captures but never the opponent hand', async () => {
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByText('あなたの取り札 (5)')).toBeInTheDocument();
    expect(screen.getByText('CPU の取り札 (20)')).toBeInTheDocument();
    expect(screen.getByText('CPU の手札 3 枚')).toBeInTheDocument();
    expect(document.querySelectorAll('img[src="/images/z01.png"]')).toHaveLength(3);
    const hiddenHand = screen.getByRole('img', { name: 'CPU の手札 3 枚（裏向き）' });
    expect(within(hiddenHand).queryByRole('img', { name: '♥ 7' })).not.toBeInTheDocument();
  });

  it('shows each layout card position from zero and includes it in the accessible name', async () => {
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));

    const firstLayoutCard = screen.getByAltText('♠ 9').closest('button');
    const secondLayoutCard = screen.getByAltText('♦ 9').closest('button');
    expect(firstLayoutCard).toHaveTextContent('位置 0');
    expect(secondLayoutCard).toHaveTextContent('位置 1');
    expect(firstLayoutCard).toHaveAttribute('aria-label', expect.stringContaining('位置 0'));
    expect(secondLayoutCard).toHaveAttribute('aria-label', expect.stringContaining('位置 1'));
    expect(firstLayoutCard).toHaveAttribute('aria-label', expect.stringContaining('先に手札を1枚出してください'));
    expect(firstLayoutCard).toHaveAttribute('aria-disabled', 'true');
  });

  it('selects the layout index shown on the card', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getByAltText('♦ 9')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♦ 9').closest('button') as HTMLButtonElement);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('select', undefined, 1));
  });

  it('plays a hand card', async () => {
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    fireEvent.click(handButtons[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('plays the zero based hand card bound to its number key and advertises it', async () => {
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    mockExec.mockClear();

    const summary = screen.getByTestId('chineseten-kbd-shortcuts').querySelector('summary');
    expect(summary).not.toBeNull();
    fireEvent.click(summary as HTMLElement);
    expect(screen.getByTestId('chineseten-kbd-shortcuts')).toHaveTextContent('1');
    fireEvent.keyDown(document, { key: '2' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('selects an offered layout card with its number key and ignores CPU turns', async () => {
    mockExec.mockResolvedValueOnce(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    mockExec.mockClear();
    mockExec.mockResolvedValueOnce(makeState({ currentPlayerIdx: 1 }));

    fireEvent.keyDown(document, { key: '2' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('select', undefined, 1));
    mockExec.mockClear();
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    fireEvent.keyDown(document, { key: '1' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('does not advertise shortcuts for layout cards after the first ten', async () => {
    const layout = Array.from({ length: 11 }, (_, i) => card('SPADE', i + 1));
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        pendingCard: card('HEART', 1),
        layout,
        selectableIndices: Array.from({ length: layout.length }, (_, i) => i),
      }),
    );
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const panel = screen.getByTestId('chineseten-kbd-shortcuts');
    fireEvent.click(panel.querySelector('summary') as HTMLElement);

    expect(Array.from(panel.querySelectorAll('kbd'), (key) => key.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '0',
    ]);
    expect(panel).not.toHaveTextContent('11');
  });

  it('only allows the layout cards the server marked selectable', async () => {
    // Both capture rules live on the server; the page must not accept a click
    // on a card it did not offer.
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const layoutButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'select');
    mockExec.mockClear();

    fireEvent.click(layoutButtons[0]);
    // Without the flush this cannot fail: nothing has had a chance to dispatch.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(layoutButtons[1]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('select', undefined, 1));
  });

  it('names a selectable layout card, its zero-based position, and the take action', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const layoutButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'select');
    expect(layoutButtons[1]).toHaveAttribute('aria-label', expect.stringContaining('位置 1'));
    expect(layoutButtons[1]).toHaveAttribute('aria-label', expect.stringContaining('この札を取る'));
    expect(layoutButtons[1]).toHaveAttribute('aria-label', expect.stringMatching(/[♠♥♦♣]/));
    expect(layoutButtons[1]).toHaveAttribute('aria-disabled', 'false');
  });

  it('reports each outcome', async () => {
    for (const [winner, text] of [
      [0, 'あなたの勝ちです'],
      [1, 'あなたの負けです'],
      [-1, '引き分けです'],
    ] as const) {
      const code = winner === 0 ? 'chineseten.win' : winner === 1 ? 'chineseten.lose' : 'chineseten.draw';
      mockExec.mockResolvedValue(makeState({ phase: 2, gameEndFlag: true, winnerIdx: winner, messageCode: code }));
      renderWithProviders(<ChineseTenPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  it('rings the table card the hint says to take, once the hint is requested', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_chineseten', 'true');
    mockExec.mockReset();
    mockExec.mockResolvedValue(
      makeState({
        hint: { cardIndex: 0, layoutIndex: 1, reason: 'chineseten.hint.select' },
        messageCode: 'chineseten.hintRequested',
      }),
    );
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(document.querySelectorAll('[data-hinted-layout]')).toHaveLength(1));
  });

  it('rings nothing until the hint is requested', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_chineseten', 'true');
    mockExec.mockReset();
    // Every response carries state.hint since #4483 (#4605).
    mockExec.mockResolvedValue(
      makeState({
        hint: { cardIndex: 0, layoutIndex: 1, reason: 'chineseten.hint.select' },
        messageCode: 'chineseten.playing',
      }),
    );
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(document.querySelectorAll('[data-hinted-layout]')).toHaveLength(0);
  });
});

// #5571: 手札も場札も aria-disabled だけで、なぜ押せないかは支援技術に
// 一切伝わっていなかった。姉妹ゲームの Toepen は理由を title/aria-label で
// 伝えている。
describe('ChineseTenPage blocked reasons', () => {
  const handButtons = () => screen.getAllByTestId('animated-card').map((c) => c.closest('button'));

  it('says a table card is waiting for a card to be led', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 0 }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));
    const blocked = handButtons().filter((b) => b?.getAttribute('title') === '先に手札を1枚出してください');
    expect(blocked.length).toBeGreaterThan(0);
  });

  // **選択中の手札は「相手の番」ではない。**手番ではあるので、そう言うと嘘になる。
  it('says a hand card is waiting for the selection, not for the turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));
    const titles = handButtons().map((b) => b?.getAttribute('title'));
    expect(titles).toContain('先に取る札を選んでください');
    expect(titles).not.toContain('相手の番です');
  });

  // 取れる札には理由を付けない。付けると「取れない」と読める。
  it('leaves a takeable card unannotated', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: card('SPADE', 1), selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));
    const takeable = handButtons().filter((b) => b?.getAttribute('aria-disabled') === 'false');
    expect(takeable.length).toBeGreaterThan(0);
    for (const b of takeable) {
      expect(b?.getAttribute('title')).toBeNull();
    }
  });

  // 理由は読み上げにも乗ること。title だけではスクリーンリーダーに届かない
  // 実装があるので、aria-label に札の名前と併記する。
  it('carries the reason in the accessible name too', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 0 }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));
    const labelled = handButtons().filter((b) =>
      b?.getAttribute('aria-label')?.includes('先に手札を1枚出してください'),
    );
    expect(labelled.length).toBeGreaterThan(0);
    // 札の名前が消えていないこと。理由だけになると、どの札の話か分からない。
    expect(labelled[0]?.getAttribute('aria-label')).toMatch(/[♠♥♦♣]/);
  });
});

// #6367: どの札を出したから選択待ちなのかが画面に出ない問題を修正
describe('ChineseTenPage pendingCard display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders pendingCard as an AnimatedCard and labels it during SELECT phase', async () => {
    const pc = card('CLOVER', 2);
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: pc, selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));

    // The heading text
    expect(screen.getByText('出した札:')).toBeInTheDocument();

    // The card itself - find by alt text of the image, which is the accessible name from cardAlt
    const pcAlt = '♣ 2';
    const pcImg = screen.getByAltText(pcAlt);
    expect(pcImg).toBeInTheDocument();

    // choosePrompt should still be shown
    expect(screen.getByText('取る札を選んでください')).toBeInTheDocument();
  });

  it('labels a stock-flipped pendingCard as flipped', async () => {
    const pc = card('CLOVER', 2);
    mockExec.mockResolvedValue(makeState({ phase: 1, pendingCard: pc, pendingFlip: true, selectableIndices: [1] }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));

    expect(screen.getByText('めくった札:')).toBeInTheDocument();
    expect(screen.queryByText('出した札:')).not.toBeInTheDocument();
  });

  it.each([undefined, false])('keeps the hand-card label when pendingFlip is %s', async (pendingFlip) => {
    mockExec.mockResolvedValue(
      makeState({ phase: 1, pendingCard: card('CLOVER', 2), pendingFlip, selectableIndices: [1] }),
    );
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));

    expect(screen.getByText('出した札:')).toBeInTheDocument();
    expect(screen.queryByText('めくった札:')).not.toBeInTheDocument();
  });

  it('does not render pendingCard area when not in SELECT phase (negative control)', async () => {
    // phase 0 (PLAY) - shouldn't render pending line even if state has pendingCard
    mockExec.mockResolvedValue(makeState({ phase: 0, pendingCard: card('SPADE', 1) }));
    renderWithProviders(<ChineseTenPage />);
    await waitFor(() => expect(screen.getAllByTestId('animated-card').length).toBeGreaterThan(0));

    expect(screen.queryByText('出した札:')).not.toBeInTheDocument();

    // layout heading should be shown
    expect(screen.getByText('場')).toBeInTheDocument();
  });
});

describe('ChineseTen win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<ChineseTenPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<ChineseTenPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not show for a draw', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, gameEndFlag: true, winnerIdx: -1 }));
    renderWithProviders(<ChineseTenPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

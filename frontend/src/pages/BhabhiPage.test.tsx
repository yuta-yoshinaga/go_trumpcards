import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bhabhiApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BhabhiResponse, Card } from '../types/card';
import { BhabhiPage } from './BhabhiPage';

vi.mock('../api/gameApi', () => ({
  bhabhiApi: { exec: vi.fn() },
  actionLogApi: { bhabhi: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

const mockExec = vi.mocked(bhabhiApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

const seat = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  isHuman: id === 0,
  cardCount: 3,
  cards: id === 0 ? [card('HEART', 10), card('SPADE', 9), card('CLOVER', 1)] : [],
  rank: -1,
  pickups: 0,
  ...over,
});

function makeState(overrides: Partial<BhabhiResponse> = {}): BhabhiResponse {
  return {
    players: [seat(0), seat(1), seat(2), seat(3)],
    phase: 0,
    trickNumber: 0,
    leadSuit: 0,
    pile: [],
    lastPickupIdx: -1,
    lastPickupSize: 0,
    lastFinishedIdx: -1,
    lastFinishedRank: 0,
    currentPlayerIdx: 0,
    leadPlayerIdx: 0,
    validPlays: [0, 1, 2],
    aliveCount: 4,
    gameEndFlag: false,
    bhabhiIdx: -1,
    stalemate: false,
    stalemateTricks: 300,
    config: { playerCnt: 4 },
    message: '',
    ...overrides,
  } as unknown as BhabhiResponse;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue(makeState());
});

describe('BhabhiPage', () => {
  it('shows the lead guidance exactly once', async () => {
    mockExec.mockResolvedValue(makeState({ message: '場は空です。好きな札でリードできます。' }));
    renderWithProviders(<BhabhiPage />);

    expect(await screen.findAllByText('場は空です。好きな札でリードできます。')).toHaveLength(1);
  });

  it('includes the card and player in pile card accessible names in Japanese and English', async () => {
    const previousLanguage = i18n.language;
    const pile = [{ playerIdx: 1, card: card('HEART', 5) }];
    mockExec.mockResolvedValue(makeState({ pile, leadSuit: 3 } as unknown as Partial<BhabhiResponse>));

    try {
      await i18n.changeLanguage('ja');
      const { unmount } = renderWithProviders(<BhabhiPage />);
      expect(await screen.findByRole('img', { name: 'CPU 1が出した♥ 5' })).toBeInTheDocument();
      unmount();

      await i18n.changeLanguage('en');
      renderWithProviders(<BhabhiPage />);
      expect(await screen.findByRole('img', { name: '♥ 5 played by CPU 1' })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('keeps the selected player count on CLI reset', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<BhabhiPage />);
      const select = await screen.findByTestId('bh-player-cnt');
      mockExec.mockResolvedValue(makeState({ config: { playerCnt: 6 } }));
      fireEvent.change(select, { target: { value: '6' } });
      await waitFor(() => expect(select).toHaveValue('6'));
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { playerCnt: 6 }));
    } finally {
      localStorage.clear();
    }
  });

  it('resets on mount', async () => {
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // **勝者ではなく敗者を決めるゲーム。** 目的が読めないと何をすべきか分からない。
  it('leads with the goal of not being the Bhabhi', async () => {
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-goal')).toHaveTextContent(/Bhabhi/);
  });

  // **場札の枚数が罰の大きさそのもの。** 未リードと確定の両側を踏む。
  it('shows the pile size once somebody has led', async () => {
    const { unmount } = renderWithProviders(<BhabhiPage />);
    const emptyPile = await screen.findByTestId('bh-pile');
    expect(emptyPile).toBeEmptyDOMElement();
    expect(emptyPile).not.toHaveClass('mb-3');
    unmount();

    mockExec.mockResolvedValue(
      makeState({
        leadSuit: 3,
        pile: [
          { playerIdx: 1, card: card('HEART', 5) },
          { playerIdx: 2, card: card('HEART', 9) },
        ],
      } as Partial<BhabhiResponse>),
    );
    renderWithProviders(<BhabhiPage />);
    const pile = await screen.findByTestId('bh-pile');
    expect(pile).toHaveClass('mb-3');
    expect(pile).toHaveTextContent('♥');
    expect(pile).toHaveTextContent('2');
  });

  it('announces a changed pile count after a play in Japanese and English', async () => {
    const initial = makeState({
      leadSuit: 3,
      pile: [{ playerIdx: 1, card: card('HEART', 5) }],
    } as Partial<BhabhiResponse>);
    const updated = makeState({
      leadSuit: 3,
      pile: [
        { playerIdx: 1, card: card('HEART', 5) },
        { playerIdx: 0, card: card('HEART', 10) },
      ],
    } as Partial<BhabhiResponse>);
    mockExec.mockResolvedValueOnce({ ...initial });
    const { unmount } = renderWithProviders(<BhabhiPage />);
    const live = await screen.findByTestId('bh-pile-change-live');
    expect(live).toBeEmptyDOMElement();
    mockExec.mockResolvedValueOnce(updated);
    fireEvent.click(screen.getAllByRole('button', { name: /出せる札/ })[0]);
    await waitFor(() => expect(live).toHaveTextContent('場札は2枚です。'));
    unmount();

    await i18n.changeLanguage('en');
    mockExec.mockResolvedValueOnce(initial);
    const english = renderWithProviders(<BhabhiPage />);
    const englishLive = await screen.findByTestId('bh-pile-change-live');
    expect(englishLive).toBeEmptyDOMElement();
    mockExec.mockResolvedValueOnce(updated);
    fireEvent.click(screen.getAllByRole('button', { name: /Playable/ })[0]);
    await waitFor(() => expect(englishLive).toHaveTextContent('There are 2 cards on the table.'));
    english.unmount();
    await i18n.changeLanguage('ja');
  });

  it('does not announce a reset or a play that leaves the pile count unchanged', async () => {
    const initial = makeState({
      leadSuit: 3,
      pile: [{ playerIdx: 1, card: card('HEART', 5) }],
    } as Partial<BhabhiResponse>);
    mockExec.mockResolvedValueOnce(initial);
    renderWithProviders(<BhabhiPage />);
    const live = await screen.findByTestId('bh-pile-change-live');
    expect(live).toBeEmptyDOMElement();

    const increasedPile = makeState({
      leadSuit: 3,
      pile: [
        { playerIdx: 1, card: card('HEART', 5) },
        { playerIdx: 0, card: card('HEART', 10) },
      ],
    } as Partial<BhabhiResponse>);
    mockExec.mockResolvedValueOnce(increasedPile);
    fireEvent.click(screen.getAllByRole('button', { name: /出せる札/ })[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
    expect(await screen.findByTestId('bh-pile')).toHaveTextContent('2');
    await waitFor(() => expect(live).toHaveTextContent('場札は2枚です。'));

    const resetState = makeState({
      leadSuit: 0,
      pile: [],
    });
    mockExec.mockResolvedValueOnce(resetState);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(await screen.findByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { playerCnt: 4 }));
    expect(await screen.findByTestId('bh-pile')).toBeEmptyDOMElement();
    expect(live).toHaveTextContent('場札は2枚です。');

    mockExec.mockClear();
    mockExec.mockResolvedValueOnce({ ...resetState });
    fireEvent.click(screen.getAllByRole('button', { name: /出せる札/ })[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
    expect(await screen.findByTestId('bh-pile')).toBeEmptyDOMElement();
    await waitFor(() => expect(live).toBeEmptyDOMElement());
  });

  it('shows how many players are still in', async () => {
    mockExec.mockResolvedValue(makeState({ aliveCount: 2 }));
    renderWithProviders(<BhabhiPage />);
    const alive = await screen.findByTestId('bh-alive');
    expect(alive).toHaveTextContent('2');
    expect(alive).toHaveTextContent('4');
  });

  // **順位は上がった順であって強さではない。** 残っている席と区別が付くこと。
  it('distinguishes seats that are out from seats still holding cards', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0), seat(1, { rank: 1, cardCount: 0 }), seat(2, { pickups: 2 }), seat(3)],
      } as Partial<BhabhiResponse>),
    );
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-seat-1')).toHaveTextContent(/上がり/);
    expect(screen.getByTestId('bh-seat-0')).not.toHaveTextContent(/上がり/);
    expect(screen.getByTestId('bh-seat-0')).toHaveTextContent('3');
    expect(screen.getByTestId('bh-seat-2')).toHaveTextContent('2');
  });

  it('plays the clicked card by its hand index', async () => {
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const cards = await screen.findAllByRole('button', { name: /出せる札/ });
    mockExec.mockClear();
    fireEvent.click(cards[2]);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 2));
  });

  it('announces legal status and prevents playing an illegal card', async () => {
    mockExec.mockResolvedValue(makeState({ validPlays: [0] }));
    renderWithProviders(<BhabhiPage />);
    const playable = await screen.findByRole('button', { name: /出せる札/ });
    const unplayable = screen.getAllByRole('button', { name: /出せない札/ })[0];
    expect(playable).not.toHaveAttribute('aria-disabled');
    expect(unplayable).toHaveAttribute('aria-disabled', 'true');
    expect(document.getElementById(unplayable.getAttribute('aria-describedby') ?? '')).toHaveTextContent(
      'この札は現在出せません',
    );
    mockExec.mockClear();
    fireEvent.click(unplayable);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('play', expect.anything());
  });

  // **直前の引き取りは盤面に痕跡が残らない。**
  it('reports the last pickup while the game runs', async () => {
    mockExec.mockResolvedValue(makeState({ lastPickupIdx: 2, lastPickupSize: 5 }));
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-last-pickup')).toHaveTextContent('5');
    await waitFor(() =>
      expect(
        screen.getAllByRole('status').some((node) => node.textContent === '直前に CPU2 が 5 枚引き取りました。'),
      ).toBe(true),
    );
  });

  // **自分が引き取ったときは席名でなく「あなた」と読み上げる。** CPU 側だけ試験すると
  // 席 0 の分岐を一度も通らない。
  it('names the human when the human is the one who picked up', async () => {
    mockExec.mockResolvedValue(makeState({ lastPickupIdx: 0, lastPickupSize: 3 }));
    renderWithProviders(<BhabhiPage />);
    await waitFor(() =>
      expect(
        screen.getAllByRole('status').some((node) => node.textContent === '直前に あなた が 3 枚引き取りました。'),
      ).toBe(true),
    );
  });

  it('announces and shows the player who just finished', async () => {
    mockExec.mockResolvedValue(makeState({ lastFinishedIdx: 2, lastFinishedRank: 1 }));
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-last-finished')).toHaveTextContent('直前に CPU2 が 1番目に上がりました。');
    expect(
      screen.getAllByRole('status').some((node) => node.textContent === '直前に CPU2 が 1番目に上がりました。'),
    ).toBe(true);
  });

  it('keeps the finish announcement empty when nobody has finished', async () => {
    renderWithProviders(<BhabhiPage />);
    await flushPendingDispatch();
    expect(screen.queryByTestId('bh-last-finished')).not.toBeInTheDocument();
    expect(screen.getAllByRole('status').some((node) => node.textContent)).toBe(false);
  });

  it('drops the pickup line once the game is over', async () => {
    mockExec.mockResolvedValue(
      makeState({ lastPickupIdx: 2, lastPickupSize: 5, gameEndFlag: true, phase: 1, bhabhiIdx: 1 }),
    );
    renderWithProviders(<BhabhiPage />);
    await screen.findByTestId('bh-result');
    expect(screen.queryByTestId('bh-last-pickup')).not.toBeInTheDocument();
  });

  // **次のハンドへ進むボタンは無い。** 配り切りの 1 ゲームで終わる。
  it('offers no next-hand button', async () => {
    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: 1, bhabhiIdx: 1 }));
    renderWithProviders(<BhabhiPage />);
    await screen.findByTestId('bh-result');
    expect(screen.queryByRole('button', { name: /次の/ })).not.toBeInTheDocument();
    // 負のコントロール: リセットは出ている
    expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument();
  });

  // 終わり方は 3 通りあり、それぞれ別の文言になる。
  it('names who the Bhabhi is', async () => {
    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: 1, bhabhiIdx: 0 }));
    const { unmount } = renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-result')).toHaveTextContent(/あなたが Bhabhi/);
    unmount();

    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: 1, bhabhiIdx: 2 }));
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByTestId('bh-result')).toHaveTextContent(/CPU2 が Bhabhi/);
  });

  // **膠着で終わったことは盤面から読めない。**
  it('says so when the game was cut short as deadlocked', async () => {
    mockExec.mockResolvedValue(
      makeState({ gameEndFlag: true, phase: 1, bhabhiIdx: 1, stalemate: true, trickNumber: 300 }),
    );
    renderWithProviders(<BhabhiPage />);
    const result = await screen.findByTestId('bh-result');
    expect(result).toHaveTextContent(/膠着/);
    expect(result).toHaveTextContent('300');
  });

  it('gives up when the give-up button is pressed', async () => {
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '投了' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('giveup'));
  });

  // **人数はゲームの形そのものを変える。** 3〜7 人を選べる。
  it('deals a fresh game when the table size changes', async () => {
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const select = await screen.findByTestId('bh-player-cnt');
    mockExec.mockClear();
    fireEvent.change(select, { target: { value: '6' } });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { playerCnt: 6 }));
  });

  // **人数変更はリセットと同じ結果。**対局中に誤って触ると、確認なしで
  // 進行中のゲームが消えていた（リセットボタンは必ず確認を経由する）。
  it('asks for confirmation before changing the table size mid-game', async () => {
    mockExec.mockResolvedValue(makeState({ trickNumber: 3 }));
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const select = await screen.findByTestId('bh-player-cnt');
    mockExec.mockClear();
    fireEvent.change(select, { target: { value: '6' } });

    // ダイアログが出るだけで、まだ配り直していない。
    expect(await screen.findByRole('button', { name: '確認' })).toBeInTheDocument();
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { playerCnt: 6 }));
  });

  it('keeps the game when the size-change confirmation is cancelled', async () => {
    mockExec.mockResolvedValue(makeState({ trickNumber: 3 }));
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const select = await screen.findByTestId('bh-player-cnt');
    mockExec.mockClear();
    fireEvent.change(select, { target: { value: '6' } });
    fireEvent.click(await screen.findByRole('button', { name: 'キャンセル' }));

    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  // 終局後はもう壊すものが無いので訊かない。
  it('changes the table size without asking once the game has ended', async () => {
    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: 1, bhabhiIdx: 1, trickNumber: 9 }));
    renderWithProviders(<BhabhiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));

    const select = await screen.findByTestId('bh-player-cnt');
    mockExec.mockClear();
    fireEvent.change(select, { target: { value: '5' } });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { playerCnt: 5 }));
  });

  it('renders every seat the server sent', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [seat(0), seat(1), seat(2), seat(3), seat(4), seat(5), seat(6)],
        config: { playerCnt: 7 },
        aliveCount: 7,
      } as Partial<BhabhiResponse>),
    );
    renderWithProviders(<BhabhiPage />);
    for (const id of [0, 1, 2, 3, 4, 5, 6]) {
      expect(await screen.findByTestId(`bh-seat-${id.toString()}`)).toBeInTheDocument();
    }
  });

  it('disables the hand while it is a CPU turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<BhabhiPage />);
    const cards = await screen.findAllByRole('button', { name: /♠|♥|♦|♣/ });
    expect(cards[0]).toBeDisabled();
    expect(cards[0]).toHaveAccessibleName(/を出す$/);
  });

  it('shows the hint when one is enabled', async () => {
    vi.mocked(useGameHint).mockReturnValue({
      hint: { targetAction: 'card-0', reason: 'hint.bhabhiDumpHigh', confidence: 'strong' },
      hintEnabled: true,
      setHintEnabled: vi.fn(),
    });
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByText(/高い札を落としましょう/)).toBeInTheDocument();
  });
});

// **場札は席数に縛られない** (#5756)。フォローできない人が出るまで精算
// されないので何十枚にもなり、1 行のままだとページ本体が横スクロールする。
describe('BhabhiPage long pile layout', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('wraps a pile that would not fit on one row', async () => {
    const pile = Array.from({ length: 24 }, (_, i) => ({
      playerIdx: i % 4,
      card: { design: 'SPADE', value: (i % 13) + 1 },
    }));
    mockExec.mockResolvedValue(makeState({ pile } as unknown as Partial<BhabhiResponse>));
    renderWithProviders(<BhabhiPage />);

    const row = await screen.findByTestId('trick-display-cards');
    expect(row.className).toContain('flex-wrap');
    expect(screen.getAllByTestId('animated-card')).toHaveLength(24);
  });

  it('keeps repeated cards associated with the player who played them', async () => {
    const firstPile = [
      { playerIdx: 1, card: card('SPADE', 1) },
      { playerIdx: 1, card: card('HEART', 2) },
    ];
    mockExec.mockResolvedValue(makeState({ pile: firstPile } as unknown as Partial<BhabhiResponse>));
    renderWithProviders(<BhabhiPage />);
    expect(await screen.findByRole('img', { name: 'CPU 1が出した♠ A' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'CPU 1が出した♥ 2' })).toBeInTheDocument();
  });
});

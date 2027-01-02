import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zwickerApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, ZwickerCard, ZwickerPlayer, ZwickerResponse } from '../types/card';
import { ZwickerPhase } from '../types/phases';
import { ZwickerPage } from './ZwickerPage';

vi.mock('../api/gameApi', () => ({
  zwickerApi: { exec: vi.fn() },
  actionLogApi: { zwicker: vi.fn() },
}));

const mockExec = vi.mocked(zwickerApi.exec);

const card = (design: CardDesign, value: number, values: number[]): ZwickerCard => ({ design, value, values });

function seat(id: number, isHuman: boolean, overrides?: Partial<ZwickerPlayer>): ZwickerPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 3,
    // ♠K は 4/14 の 2 択、♣7 は 7 のみ、大ジョーカーは 25 固定。
    cards: isHuman ? [card('SPADE', 13, [4, 14]), card('CLOVER', 7, [7]), card('JOKER', 3, [25])] : [],
    capturedCount: 6,
    zwicks: 1,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<ZwickerResponse>): ZwickerResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: ZwickerPhase.PLAY,
    currentPlayerIdx: 0,
    stockCount: 20,
    tableCards: [card('HEART', 4, [4]), card('DIAMOND', 3, [3])],
    builds: [
      {
        owner: 1,
        value: 9,
        cards: [
          { design: 'SPADE', value: 5 },
          { design: 'HEART', value: 4 },
        ],
      },
    ],
    teamScores: [12, 8],
    targetScore: 61,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    ...overrides,
  };
}

/** Click the hand card at the given index. */
function pickHand(i: number) {
  const hand = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
  fireEvent.click(hand[i]);
}

describe('ZwickerPage', () => {
  it('celebrates when the human team wins the game', async () => {
    mockExec.mockResolvedValue(makeState({ phase: ZwickerPhase.GAME_END, gameEndFlag: true, winnerTeam: 0 }));
    renderWithProviders(<ZwickerPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU team wins the game', async () => {
    mockExec.mockResolvedValue(makeState({ phase: ZwickerPhase.GAME_END, gameEndFlag: true, winnerTeam: 1 }));
    renderWithProviders(<ZwickerPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders the hand and capture controls in the game footer', async () => {
    renderWithProviders(<ZwickerPage />);
    const footer = within(await screen.findByTestId('game-footer-content'));
    expect(footer.getByText(/あなたの手札/)).toBeInTheDocument();
    expect(footer.getAllByRole('button').filter((button) => button.dataset.hintAction === 'discard')).toHaveLength(3);
    const actions = within(screen.getByTestId('game-footer-actions'));
    expect(actions.getByRole('button', { name: '取る' })).toBeInTheDocument();
    expect(actions.getByRole('button', { name: 'ビルド' })).toBeInTheDocument();
    expect(actions.getByRole('button', { name: '置く' })).toBeInTheDocument();
  });

  it('renders the value picker in the game footer actions', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(0);
    const actions = within(screen.getByTestId('game-footer-actions'));
    expect(actions.getByTestId('zwicker-value-picker')).toBeInTheDocument();
  });

  it('keeps the selected difficulty on CLI reset', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<ZwickerPage />);
      const select = await screen.findByLabelText('CPU難易度');
      mockExec.mockResolvedValue(makeState({ config: { cpuDifficulty: 2, targetScore: 61 } }));
      fireEvent.change(select, { target: { value: '2' } });
      await waitFor(() => expect(select).toHaveValue('2'));
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2 } }));
    } finally {
      localStorage.clear();
    }
  });

  it('resets on mount', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows both rules permanently and the running score', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByText(/A=1\/11/)).toBeInTheDocument();
    expect(screen.getByText(/場を空にするとZwickで1点/)).toBeInTheDocument();
    expect(screen.getByText(/味方12 相手8/)).toBeInTheDocument();
  });

  it('names hand, table, and build cards with their card identity and value', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: '♠ K（値4、14）' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '♥ 4（値4）' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /♠ 5.*♥ 4.*宣言9/ })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: '♠ K（値4、14）' }));
    expect(screen.getByRole('button', { name: '♠ K（値4、14）' })).toHaveAttribute('aria-pressed', 'true');
  });

  // **A と絵札は 2 択を持つ**ので、札を選んだだけでは取れない。
  it('asks which value a court card is used as before it will capture', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(0); // ♠K
    fireEvent.click(screen.getAllByTestId('zwicker-table-card')[0]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    const options = screen.getAllByTestId('zwicker-value-option');
    expect(options).toHaveLength(2);
    fireEvent.click(options[0]); // 4 として使う
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('take', {
        cardIndex: 0,
        playedValue: 4,
        tableIndices: [0],
        buildIndices: [],
      }),
    );
  });

  // 値が 1 つしかない札で選ばせるのは無駄な一手。
  it('does not ask for a value when the card has only one', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(1); // ♣7
    expect(screen.queryByTestId('zwicker-value-picker')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByTestId('zwicker-table-card')[0]);
    fireEvent.click(screen.getAllByTestId('zwicker-table-card')[1]);
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('take', {
        cardIndex: 1,
        playedValue: 7,
        tableIndices: [0, 1],
        buildIndices: [],
      }),
    );
  });

  it('keeps table and build selections in their own lists', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(1); // ♣7
    fireEvent.click(screen.getAllByTestId('zwicker-build')[0]);
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('take', {
        cardIndex: 1,
        playedValue: 7,
        tableIndices: [],
        buildIndices: [0],
      }),
    );
  });

  it('shows selected capture targets and lets each target be deselected there', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByTestId('zwicker-capture-selection')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByTestId('zwicker-table-card')[0]);
    fireEvent.click(screen.getAllByTestId('zwicker-build')[0]);

    const selection = screen.getByTestId('zwicker-capture-selection');
    expect(selection).toHaveTextContent('場札 0');
    expect(selection).toHaveTextContent('ビルド 0');
    fireEvent.click(screen.getByRole('button', { name: '場札 0 を選択解除' }));
    expect(selection).not.toHaveTextContent('場札 0');
    expect(selection).toHaveTextContent('ビルド 0');
    fireEvent.click(screen.getByRole('button', { name: 'ビルド 0 を選択解除' }));
    expect(screen.queryByTestId('zwicker-capture-selection')).not.toBeInTheDocument();
  });

  it('will not capture nothing', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(1);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '取る' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('builds from a declared value', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    pickHand(1);
    fireEvent.click(screen.getAllByTestId('zwicker-table-card')[0]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ビルド' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('宣言値'), { target: { value: '11' } });
    fireEvent.click(screen.getByRole('button', { name: 'ビルド' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('build', { cardIndex: 1, tableIndices: [0], declaredValue: 11 }),
    );
  });

  it('trails the selected card', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '置く' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    pickHand(2);
    fireEvent.click(screen.getByRole('button', { name: '置く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('trail', { cardIndex: 2 }));
  });

  it('shows the build with its declared value', async () => {
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(screen.getAllByTestId('zwicker-build')[0]).toHaveTextContent('9'));
  });

  it('advances to the next deal', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: ZwickerPhase.ROUND_END,
        lastRound: { cardPoints: [17, 10], cards: [30, 25], majorityTeam: 0, zwicks: [1, 0], total: [21, 10] },
      }),
    );
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(screen.getByTestId('zwicker-round-result')).toHaveTextContent('21'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のディールへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it("shows both teams' deal scoring breakdown", async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: ZwickerPhase.ROUND_END,
        lastRound: { cardPoints: [17, 10], cards: [30, 25], majorityTeam: 0, zwicks: [1, 0], total: [21, 10] },
      }),
    );
    renderWithProviders(<ZwickerPage />);
    const result = await screen.findByTestId('zwicker-round-result');
    expect(result).toHaveTextContent('味方:');
    expect(result).toHaveTextContent('カード得点 17');
    expect(result).toHaveTextContent('獲得枚数 30');
    expect(result).toHaveTextContent('Zwick 1回');
    expect(result).toHaveTextContent('合計 21');
    expect(result).toHaveTextContent('相手:');
    expect(result).toHaveTextContent('カード得点 10');
    expect(result).toHaveTextContent('獲得枚数 25');
    expect(result).toHaveTextContent('Zwick 0回');
    expect(result).toHaveTextContent('合計 10');
  });

  // 同数で 3 点が宙に浮いたことを黙って通すと、合計が合わないように見える。
  it('says when the card counts were level', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: ZwickerPhase.ROUND_END,
        lastRound: { cardPoints: [10, 10], cards: [27, 27], majorityTeam: -1, zwicks: [0, 0], total: [10, 10] },
      }),
    );
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(screen.getByTestId('zwicker-round-result')).toHaveTextContent('同数'));
  });

  it('reports each outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'zwicker.win', '勝ちました'],
      [1, 'zwicker.lose', '負けました'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: ZwickerPhase.GAME_END, gameEndFlag: true, winnerTeam: winner, messageCode: code }),
      );
      renderWithProviders(<ZwickerPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  it('highlights the table cards the hint says to take with the named card', async () => {
    localStorage.clear();
    // The lift/ring assist follows the hint setting, which defaults to off.
    localStorage.setItem('hint_enabled_zwicker', 'true');
    mockExec.mockReset();
    mockExec.mockResolvedValue(
      makeState({
        hint: { take: true, cardIndex: 0, value: 7, tableIndices: [1], reason: 'zwicker.hint.take' },
        messageCode: 'zwicker.hintRequested',
      }),
    );
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(screen.getAllByTestId('zwicker-table-card').length).toBeGreaterThan(1));
    // Naming the hand card alone left the multi-card capture unexplained.
    const tableCards = screen.getAllByTestId('zwicker-table-card');
    expect(tableCards[1]).toHaveAttribute('data-hinted-table');
    expect(tableCards[0]).not.toHaveAttribute('data-hinted-table');
  });

  it('highlights nothing until the hint is actually requested', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_zwicker', 'true');
    mockExec.mockReset();
    // Every response has carried state.hint since #4483, so an ungated read
    // lights the board up for a player who never pressed the button (#4605).
    mockExec.mockResolvedValue(
      makeState({
        hint: { take: true, cardIndex: 0, value: 7, tableIndices: [1], reason: 'zwicker.hint.take' },
        messageCode: 'zwicker.playing',
      }),
    );
    renderWithProviders(<ZwickerPage />);
    await waitFor(() => expect(screen.getAllByTestId('zwicker-table-card').length).toBeGreaterThan(1));
    expect(document.querySelectorAll('[data-hinted-table]')).toHaveLength(0);
  });

  // #5721: ビルドの「所有者」は作った席を記録するだけで、宣言値ちょうどの札を
  // 出せば誰でも取れる。この一文が無いと、育てている間に取られて手番を失う。
  it('says a build is not owner-only', async () => {
    renderWithProviders(<ZwickerPage />);

    const rule = await screen.findByTestId('zwicker-rule-line');

    expect(rule).toHaveTextContent('誰でも取れます');
  });
  // **CPU の手番は無言で進む。**手番が自分に回ってきたこと自体がスクリーンリーダー
  // 利用者に伝わらなかった (#6518)。Zheng / NainJaune と同じ liveMsg の形。
  it('announces the turn arriving, and only on the change', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<ZwickerPage />);

    // 領域は最初から DOM にあり、空のまま待っている。
    const live = await screen.findByTestId('zwicker-turn-announce');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveTextContent('');

    // CPU の手番から自分の手番へ切り替わったところで読み上げる (リセット経由で再取得)。
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 0 }));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByTestId('zwicker-turn-announce')).toHaveTextContent('あなたの手番です'));
  });

  it('announces the human turn on the initial state', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 0 }));
    renderWithProviders(<ZwickerPage />);
    const live = await screen.findByTestId('zwicker-turn-announce');
    await waitFor(() => expect(live).toHaveTextContent('あなたの手番です'));
  });

  it('stays silent when the initial state is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<ZwickerPage />);
    const live = await screen.findByTestId('zwicker-turn-announce');
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(live).toHaveTextContent('');
  });

  it('announces the deal totals and breakdown once when ROUND_END begins', async () => {
    renderWithProviders(<ZwickerPage />);
    const live = await screen.findByTestId('zwicker-round-announce');
    expect(live.textContent).toBe('');

    mockExec.mockResolvedValueOnce(
      makeState({
        phase: ZwickerPhase.ROUND_END,
        lastRound: { cardPoints: [17, 10], cards: [30, 25], majorityTeam: 0, zwicks: [1, 0], total: [21, 10] },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => {
      expect(live.textContent).toContain('このディール: 味方21点 相手10点');
      expect(live.textContent).toContain('カード得点 17');
      expect(live.textContent).toContain('カード得点 10');
    });

    // Leaving ROUND_END clears the region, so ordinary turns do not re-read the breakdown
    // and the next deal's result is announced even if its text is identical.
    mockExec.mockResolvedValueOnce(makeState());
    fireEvent.click(screen.getByRole('button', { name: '次のディールへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
    await waitFor(() => expect(live).toBeEmptyDOMElement());
  });
});

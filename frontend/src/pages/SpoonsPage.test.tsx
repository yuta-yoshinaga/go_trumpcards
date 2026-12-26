import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { spoonsApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { SpoonsPlayer, SpoonsResponse } from '../types/card';
import { SpoonsPage } from './SpoonsPage';

vi.mock('../api/gameApi', () => ({
  spoonsApi: { exec: vi.fn() },
  actionLogApi: { spoons: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };
/**
 * Counts calls for one sound name. The central taps (useGameApi / GamePageShell)
 * play through this same mocked context, so aggregate assertions on
 * mockPlaySound would also count deal/card sounds this page does not own.
 */
const soundCalls = (name: string) => mockPlaySound.mock.calls.filter((c) => c[0] === name).length;

vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const mockExec = vi.mocked(spoonsApi.exec);

function makePlayer(overrides: Partial<SpoonsPlayer> = {}): SpoonsPlayer {
  return {
    name: 'CPU',
    isHuman: false,
    handSize: 4,
    hand: [],
    letters: 0,
    eliminated: false,
    hasSpoon: false,
    ...overrides,
  };
}

function makeState(overrides: Partial<SpoonsResponse> = {}): SpoonsResponse {
  return {
    phase: 0,
    gameEndFlag: false,
    winnerIdx: -1,
    currentPlayerIdx: 0,
    feederIdx: 0,
    isHumanTurn: true,
    spoonsRemaining: 3,
    grabWindowOpen: false,
    firstGrabberIdx: -1,
    roundLoserIdx: -1,
    roundNumber: 1,
    drawPileSize: 36,
    cpuDifficulty: 1,
    message: '',
    players: [
      makePlayer({
        name: 'You',
        isHuman: true,
        hand: [
          { design: 'SPADE', value: 1 },
          { design: 'HEART', value: 2 },
          { design: 'CLOVER', value: 3 },
          { design: 'DIAMOND', value: 4 },
        ],
      }),
      makePlayer(),
      makePlayer(),
      makePlayer(),
    ],
    ...overrides,
  };
}

const passState = makeState();
const grabState = makeState({ phase: 1, grabWindowOpen: true });
const roundEndState = makeState({ phase: 2, roundLoserIdx: 1, isHumanTurn: false });
const gameEndState = makeState({ phase: 3, gameEndFlag: true, winnerIdx: 0, isHumanTurn: false });

beforeEach(() => {
  mockExec.mockReset();
  mockPlaySound.mockReset();
  mockExec.mockResolvedValue(passState);
});

describe('SpoonsPage', () => {
  it('announces grab window transitions once and matches whether grabbing is available', async () => {
    mockExec.mockResolvedValueOnce(passState).mockResolvedValueOnce(grabState).mockResolvedValueOnce(passState);
    renderWithProviders(<SpoonsPage />);

    const live = await screen.findByTestId('spoons-grab-window-live');
    expect(live).toBeEmptyDOMElement();
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');

    fireEvent.click(await screen.findByRole('button', { name: '♠ A を渡す' }));
    await waitFor(() => expect(live).toHaveTextContent('スプーンを取れます。'));
    expect(screen.getByTestId('spoons-grab-button')).toBeEnabled();
    // Grabbing closes the window, so this response announces that grabbing is unavailable.
    fireEvent.click(screen.getByTestId('spoons-grab-button'));
    await waitFor(() => expect(live).toHaveTextContent('スプーンを取れません。'));
    expect(screen.queryByTestId('spoons-grab-button')).not.toBeInTheDocument();
  });

  it('announces only once when consecutive responses keep the grab window open', async () => {
    mockExec.mockResolvedValueOnce(passState).mockResolvedValueOnce(grabState).mockResolvedValueOnce(grabState);
    renderWithProviders(<SpoonsPage />);

    const live = await screen.findByTestId('spoons-grab-window-live');
    fireEvent.click(await screen.findByRole('button', { name: '♠ A を渡す' }));
    await waitFor(() => expect(live).toHaveTextContent('スプーンを取れます。'));
    expect(soundCalls('turnTick')).toBe(1);

    fireEvent.click(await screen.findByTestId('spoons-grab-button'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('grab'));
    expect(live).toHaveTextContent('スプーンを取れます。');
    expect(soundCalls('turnTick')).toBe(1);
    expect(live.textContent?.match(/スプーンを取れます。/g)).toHaveLength(1);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<SpoonsPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows round and draw pile info', async () => {
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/ラウンド 1/)).toBeInTheDocument());
    expect(screen.getByText(/山札: 36/)).toBeInTheDocument();
  });

  it('renders one spoon icon per remaining spoon with an accessible count label', async () => {
    renderWithProviders(<SpoonsPage />);
    // 3 spoons remaining → 3 available icons, none grabbed yet.
    await waitFor(() => expect(screen.getAllByTestId('spoons-icon-available')).toHaveLength(3));
    expect(screen.queryAllByTestId('spoons-icon-grabbed')).toHaveLength(0);
    // Screen readers still get the number via the row's aria-label.
    expect(screen.getByTestId('spoons-icon-row')).toHaveAttribute('aria-label', '残りスプーン: 3');
  });

  it('tutorial explains elimination and the last-player win condition', async () => {
    renderWithProviders(<SpoonsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'チュートリアル' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'ラウンド数・残りスプーン数・山札の枚数がここに表示されます。',
    );
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('各プレイヤーの文字');
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      '文字が6つ揃うと脱落します。最後まで残ったプレイヤーが勝者です。',
    );
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('あなたの4枚の手札');
  });

  it('shows grabbed spoons grayed out with the grabber name', async () => {
    // One CPU grabbed a spoon: 2 remaining + 1 grabbed = 3 spoons in play.
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        grabWindowOpen: true,
        spoonsRemaining: 2,
        firstGrabberIdx: 1,
        players: [
          makePlayer({ name: 'You', isHuman: true }),
          makePlayer({ hasSpoon: true }),
          makePlayer(),
          makePlayer(),
        ],
      }),
    );
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getAllByTestId('spoons-icon-available')).toHaveLength(2));
    const grabbed = screen.getAllByTestId('spoons-icon-grabbed');
    expect(grabbed).toHaveLength(1);
    expect(grabbed[0]).toHaveTextContent('CPU 1 が取得');
  });

  it('shows the first four-of-a-kind player during the grab window and in round results', async () => {
    mockExec.mockResolvedValueOnce(
      makeState({
        phase: 1,
        grabWindowOpen: true,
        firstGrabberIdx: 1,
        players: [
          makePlayer({ name: 'You', isHuman: true }),
          makePlayer({ name: 'Fast CPU' }),
          makePlayer(),
          makePlayer(),
        ],
      }),
    );
    renderWithProviders(<SpoonsPage />);
    const live = await screen.findByTestId('spoons-first-grabber-live');
    expect(live).toHaveTextContent('最初に4枚揃えたのはCPU 1です。');
    expect(live).not.toHaveClass('sr-only');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');

    mockExec.mockResolvedValueOnce(
      makeState({
        phase: 2,
        firstGrabberIdx: 2,
        isHumanTurn: false,
        players: [
          makePlayer({ name: 'You', isHuman: true }),
          makePlayer({ name: 'Fast CPU' }),
          makePlayer({ name: 'Other CPU' }),
          makePlayer(),
        ],
      }),
    );
    fireEvent.click(await screen.findByTestId('spoons-grab-button'));
    await waitFor(() => expect(live).toHaveTextContent('最初に4枚揃えたのはCPU 2です。'));
  });

  it('keeps the first grabber region empty when no player has completed four of a kind', async () => {
    mockExec.mockResolvedValue(makeState({ firstGrabberIdx: -1 }));
    renderWithProviders(<SpoonsPage />);
    const live = await screen.findByTestId('spoons-first-grabber-live');
    expect(live).toBeEmptyDOMElement();
    expect(live).toBeInTheDocument();
    expect(live).toHaveClass('sr-only');
  });

  it('renders the human hand as pass buttons naming each card', async () => {
    renderWithProviders(<SpoonsPage />);
    // Each pass button names the card it would hand over (e.g. ♠A → "♠ A を渡す").
    await waitFor(() => expect(screen.getAllByRole('button', { name: /を渡す$/ }).length).toBe(4));
    expect(screen.getByRole('button', { name: '♠ A を渡す' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♣ 3 を渡す' })).toBeInTheDocument();
  });

  it('dispatches pass with the clicked card index', async () => {
    renderWithProviders(<SpoonsPage />);
    const clover = await screen.findByRole('button', { name: '♣ 3 を渡す' }); // hand index 2
    mockExec.mockClear();
    fireEvent.click(clover);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass', { cardIndex: 2 }));
  });

  it('announces the passed and received cards after a changed hand response', async () => {
    const updatedState = makeState({
      players: [
        makePlayer({
          name: 'You',
          isHuman: true,
          hand: [
            { design: 'HEART', value: 2 },
            { design: 'CLOVER', value: 3 },
            { design: 'DIAMOND', value: 4 },
            { design: 'SPADE', value: 5 },
          ],
        }),
        makePlayer(),
        makePlayer(),
        makePlayer(),
      ],
    });
    mockExec.mockResolvedValueOnce(passState).mockResolvedValueOnce(updatedState);
    renderWithProviders(<SpoonsPage />);

    const live = await screen.findByTestId('spoons-pass-live');
    fireEvent.click(await screen.findByRole('button', { name: '♠ A を渡す' }));

    await waitFor(() => expect(live).toHaveTextContent('♠ Aを渡し、♠ 5を受け取りました。'));
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
  });

  it('does not announce a pass result when the response hand is unchanged', async () => {
    mockExec.mockResolvedValueOnce(passState).mockResolvedValueOnce(passState);
    renderWithProviders(<SpoonsPage />);

    const live = await screen.findByTestId('spoons-pass-live');
    fireEvent.click(await screen.findByRole('button', { name: '♠ A を渡す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass', { cardIndex: 0 }));
    expect(live).toBeEmptyDOMElement();
  });

  it('color-codes same-rank hand cards into groups and leaves singletons neutral', async () => {
    // Hand: 7♠ 7♥ 3♣ K♦ — the two 7s share a group color; 3 and K are neutral.
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({
            name: 'You',
            isHuman: true,
            hand: [
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
              { design: 'CLOVER', value: 3 },
              { design: 'DIAMOND', value: 13 },
            ],
          }),
          makePlayer(),
          makePlayer(),
          makePlayer(),
        ],
      }),
    );
    renderWithProviders(<SpoonsPage />);
    const c0 = await screen.findByTestId('spoons-pass-0');
    const c1 = screen.getByTestId('spoons-pass-1');
    const c2 = screen.getByTestId('spoons-pass-2');
    const c3 = screen.getByTestId('spoons-pass-3');
    // The pair shares a non-"none" group color.
    expect(c0).toHaveAttribute('data-rank-group', c1.getAttribute('data-rank-group') ?? '');
    expect(c0.getAttribute('data-rank-group')).not.toBe('none');
    // Singletons carry no group color and are not reach.
    expect(c2).toHaveAttribute('data-rank-group', 'none');
    expect(c3).toHaveAttribute('data-rank-group', 'none');
    expect(c0).toHaveAttribute('data-rank-reach', 'false');
  });

  it('flags a three-of-a-kind hand as a reach', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({
            name: 'You',
            isHuman: true,
            hand: [
              { design: 'SPADE', value: 8 },
              { design: 'HEART', value: 8 },
              { design: 'CLOVER', value: 8 },
              { design: 'DIAMOND', value: 2 },
            ],
          }),
          makePlayer(),
          makePlayer(),
          makePlayer(),
        ],
      }),
    );
    renderWithProviders(<SpoonsPage />);
    const c0 = await screen.findByTestId('spoons-pass-0');
    expect(c0).toHaveAttribute('data-rank-reach', 'true');
    expect(c0.getAttribute('data-rank-group')).not.toBe('none');
    expect(screen.getByTestId('spoons-pass-3')).toHaveAttribute('data-rank-reach', 'false');
  });

  it('does not render pass buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1, isHumanTurn: false }));
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /を渡す$/ })).not.toBeInTheDocument();
  });

  it('announces the grab window opening via role=alert', async () => {
    mockExec.mockResolvedValue(grabState);
    renderWithProviders(<SpoonsPage />);
    const notice = await screen.findByTestId('spoons-grab-notice');
    expect(notice).toHaveAttribute('role', 'alert');
  });

  it('shows the grab button when the grab window is open and dispatches grab', async () => {
    mockExec.mockResolvedValue(grabState);
    renderWithProviders(<SpoonsPage />);
    const btn = await screen.findByRole('button', { name: 'スプーンを取る！' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('grab'));
  });

  it('pulses the grab button while the window is open', async () => {
    mockExec.mockResolvedValue(grabState);
    renderWithProviders(<SpoonsPage />);
    const btn = await screen.findByTestId('spoons-grab-button');
    expect(btn.className).toContain('motion-safe:animate-pulse');
  });

  it('chimes once when the grab window opens (false→true)', async () => {
    // Mount in the pass phase (window closed) → no chime yet.
    renderWithProviders(<SpoonsPage />);
    const buttons = await screen.findAllByRole('button', { name: /を渡す$/ });
    expect(soundCalls('turnTick')).toBe(0);
    // Passing a card opens the grab window in the response → chime fires once.
    mockExec.mockResolvedValueOnce(grabState);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('turnTick', { pitchVariation: 0.1 }));
    expect(soundCalls('turnTick')).toBe(1);
  });

  it('hides the grab button when the grab window is closed', async () => {
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'スプーンを取る！' })).not.toBeInTheDocument();
  });

  it('does not re-chime while the grab window stays open across updates', async () => {
    renderWithProviders(<SpoonsPage />);
    const buttons = await screen.findAllByRole('button', { name: /を渡す$/ });
    mockExec.mockResolvedValueOnce(grabState);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(soundCalls('turnTick')).toBe(1));
    // A later update that keeps the window open must not chime again.
    mockExec.mockResolvedValueOnce(makeState({ phase: 1, grabWindowOpen: true, drawPileSize: 35 }));
    fireEvent.click(screen.getByRole('button', { name: 'スプーンを取る！' }));
    await waitFor(() => expect(screen.getByText(/山札: 35/)).toBeInTheDocument());
    expect(soundCalls('turnTick')).toBe(1);
  });

  it('shows the next round button at round end and dispatches next', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<SpoonsPage />);
    const btn = await screen.findByRole('button', { name: '次のラウンドへ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('announces the round loser in a persistent live region', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<SpoonsPage />);
    const live = await screen.findByTestId('spoons-round-loser-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveClass('sr-only');
    await waitFor(() => expect(live).toHaveTextContent('CPU 1 がスプーンを取れず、文字を1つ獲得しました。'));
    expect(screen.getByText(/ラウンド結果/)).toBeInTheDocument();
  });

  it('shows the win message on game end when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText('あなたの勝利です！')).toBeInTheDocument());
  });

  it('renders player letters and eliminated badge', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({ name: 'You', isHuman: true, hand: [{ design: 'SPADE', value: 1 }] }),
          makePlayer({ eliminated: true, letters: 6 }),
          makePlayer({ hasSpoon: true }),
          makePlayer(),
        ],
      }),
    );
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/脱落/)).toBeInTheDocument());
    expect(screen.getByText(/スプーン獲得/)).toBeInTheDocument();
  });

  it('changes CPU difficulty via the settings panel and resets', async () => {
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    mockExec.mockClear();
    const select = screen.getByLabelText('CPU難易度');
    fireEvent.change(select, { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2 } }));
  });

  it('preserves settings across CLI resets and returns them to the GUI', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<SpoonsPage />);
      fireEvent.change(await screen.findByLabelText('CPU難易度'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2 } }));
      fireEvent.change(input, { target: { value: 'sd 0' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0 } }));
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0 } }));
      fireEvent.click(screen.getByRole('button', { name: /GUI/i }));
      expect(await screen.findByLabelText('CPU難易度')).toHaveValue('0');
    } finally {
      localStorage.clear();
    }
  });

  it('toggles the CLI terminal', async () => {
    renderWithProviders(<SpoonsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    const toggle = screen.getByRole('button', { name: /CLI/i });
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(passState);
    renderWithProviders(<SpoonsPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  // **速さが勝敗を決めるのに、取るにはマウスが要った** (#6465)。grabWindow の
  // 一瞬でボタンに手を運ぶしかなく、キーボードだけの人が最も不利になる。
  describe('keyboard shortcuts', () => {
    it('grabs a spoon with g while the window is open', async () => {
      mockExec.mockResolvedValue(grabState);
      renderWithProviders(<SpoonsPage />);

      const button = await screen.findByTestId('spoons-grab-button');
      expect(button).toHaveAttribute('aria-keyshortcuts', 'g');

      mockExec.mockClear();
      fireEvent.keyDown(document, { key: 'g' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('grab'));
    });

    // 窓が閉じている間に効いてしまうと、開く前に押しっぱなしにするのが最適手に
    // なってしまう ── 反射勝負そのものが壊れる。
    it('ignores g while the grab window is shut', async () => {
      mockExec.mockResolvedValue(passState);
      renderWithProviders(<SpoonsPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      mockExec.mockClear();
      fireEvent.keyDown(document, { key: 'g' });
      await waitFor(() => expect(screen.getByTestId('spoons-pass-0')).toBeInTheDocument());
      expect(mockExec).not.toHaveBeenCalled();
    });

    it('passes the nth card with its number key', async () => {
      mockExec.mockResolvedValue(passState);
      renderWithProviders(<SpoonsPage />);

      const second = await screen.findByTestId('spoons-pass-1');
      expect(second).toHaveAttribute('aria-keyshortcuts', '2');

      mockExec.mockClear();
      fireEvent.keyDown(document, { key: '2' });
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass', { cardIndex: 1 }));
    });

    // 手札は 4 枚。5 を割り当てると存在しない札を渡そうとする。
    it('binds only as many number keys as there are cards', async () => {
      mockExec.mockResolvedValue(passState);
      renderWithProviders(<SpoonsPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      mockExec.mockClear();
      fireEvent.keyDown(document, { key: '5' });
      await waitFor(() => expect(screen.getByTestId('spoons-pass-0')).toBeInTheDocument());
      expect(mockExec).not.toHaveBeenCalled();
    });

    // 窓が開いている間はパスできない (canPass が false)。キーだけがその規則を
    // 迂回すると、マウスでは不可能な手がキーボードでだけ通る。
    it('ignores the number keys while the grab window is open', async () => {
      mockExec.mockResolvedValue(grabState);
      renderWithProviders(<SpoonsPage />);
      await screen.findByTestId('spoons-grab-button');

      mockExec.mockClear();
      fireEvent.keyDown(document, { key: '1' });
      await waitFor(() => expect(screen.getByTestId('spoons-grab-button')).toBeInTheDocument());
      expect(mockExec).not.toHaveBeenCalled();
    });
  });
});

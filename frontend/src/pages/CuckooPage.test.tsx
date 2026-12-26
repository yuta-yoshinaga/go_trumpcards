import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, cuckooApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CuckooPlayer, CuckooResponse } from '../types/card';
import { CuckooPage } from './CuckooPage';

vi.mock('../api/gameApi', () => ({
  cuckooApi: { exec: vi.fn() },
  actionLogApi: { cuckoo: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };
/** 中央のタップ (useGameApi / GamePageShell) も同じ mock を通るので、名前で絞る。 */
const soundCalls = (name: string) => mockPlaySound.mock.calls.filter((c) => c[0] === name).length;

vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const mockExec = vi.mocked(cuckooApi.exec);

function makePlayer(overrides: Partial<CuckooPlayer> = {}): CuckooPlayer {
  return {
    id: 1,
    isHuman: false,
    card: null,
    lives: 3,
    isEliminated: false,
    kingRevealed: false,
    isCurrentTurn: false,
    ...overrides,
  };
}

function makeState(overrides: Partial<CuckooResponse> = {}): CuckooResponse {
  return {
    players: [
      makePlayer({ id: 0, isHuman: true, card: { design: 'SPADE', value: 5 }, isCurrentTurn: true }),
      makePlayer({ id: 1 }),
      makePlayer({ id: 2 }),
      makePlayer({ id: 3 }),
    ],
    phase: 0,
    roundNumber: 1,
    currentPlayerIdx: 0,
    dealerIdx: 3,
    stockCount: 47,
    gameEndFlag: false,
    winnerIdx: -1,
    pendingSwapFrom: -1,
    pendingSwapTo: -1,
    roundLowest: -1,
    roundLosers: [],
    swapTargetIdx: 1,
    config: { cpuDifficulty: 1, initialLives: 3 },
    message: '',
    ...overrides,
  };
}

/** Players for a refuse-phase state where the human holds a card of `humanValue`. */
function refusePlayers(humanValue: number): CuckooPlayer[] {
  return [
    makePlayer({ id: 0, isHuman: true, card: { design: 'SPADE', value: humanValue }, isCurrentTurn: false }),
    makePlayer({ id: 1 }),
    makePlayer({ id: 2 }),
    makePlayer({ id: 3, isCurrentTurn: true }),
  ];
}

const turnState = makeState();
// Human is targeted for a swap and holds a King (value 13) → may refuse.
const refuseState = makeState({
  phase: 1,
  currentPlayerIdx: 0,
  pendingSwapFrom: 3,
  pendingSwapTo: 0,
  players: refusePlayers(13),
});
// Human is targeted for a swap but holds a non-King (value 5) → cannot refuse.
const refuseNoKingState = makeState({
  phase: 1,
  currentPlayerIdx: 0,
  pendingSwapFrom: 3,
  pendingSwapTo: 0,
  players: refusePlayers(5),
});
const roundEndState = makeState({ phase: 2, currentPlayerIdx: 0, roundLowest: 5, roundLosers: [0] });
const gameEndState = makeState({
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  players: [
    makePlayer({ id: 0, isHuman: true, lives: 2, card: { design: 'SPADE', value: 5 } }),
    makePlayer({ id: 1, lives: 0, isEliminated: true }),
    makePlayer({ id: 2, lives: 0, isEliminated: true }),
    makePlayer({ id: 3, lives: 0, isEliminated: true }),
  ],
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(turnState);
  vi.mocked(actionLogApi.cuckoo).mockReset();
});

describe('CuckooPage', () => {
  it('shows the turn instruction only in the game message box', async () => {
    const instruction = 'あなたの番です — キープするか隣と交換してください。';
    mockExec.mockResolvedValue(makeState({ message: instruction }));
    renderWithProviders(<CuckooPage />);

    expect(await screen.findByText(instruction)).toBeInTheDocument();
    expect(screen.getAllByText(instruction)).toHaveLength(1);
  });

  it('shows the swap initiator in Japanese and English refusal notices', async () => {
    mockExec.mockResolvedValue(refuseState);
    renderWithProviders(<CuckooPage />);

    expect(
      await screen.findByText('CPU 3 があなたと交換しようとしています。キングを持っているので、公開して拒否できます。'),
    ).toBeInTheDocument();

    await i18n.changeLanguage('en');
    expect(
      screen.getByText('CPU 3 is trying to swap with you. You hold a King, so you can reveal it and refuse.'),
    ).toBeInTheDocument();
    await i18n.changeLanguage('ja');
  });

  it('keeps the existing refusal notice when the swap initiator is invalid', async () => {
    mockExec.mockResolvedValue(makeState({ ...refuseState, pendingSwapFrom: -1 }));
    renderWithProviders(<CuckooPage />);

    expect(
      await screen.findByText('誰かがあなたと交換しようとしています。キングを持っているので、公開して拒否できます。'),
    ).toBeInTheDocument();
  });

  it('keeps the existing no-King refusal notice when the swap initiator is invalid', async () => {
    mockExec.mockResolvedValue(makeState({ ...refuseNoKingState, pendingSwapFrom: -1 }));
    renderWithProviders(<CuckooPage />);

    expect(
      await screen.findByText(
        '誰かがあなたと交換しようとしています。キングを持っていないため拒否できません。受け入れてください。',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ['turn', turnState],
    ['refuse', refuseState],
  ] as const)('opens and closes the current-round action log during the %s phase', async (_phase, phaseState) => {
    mockExec.mockResolvedValue(phaseState);
    vi.mocked(actionLogApi.cuckoo).mockResolvedValue({ entries: [] });
    renderWithProviders(<CuckooPage />);

    const openButton = await screen.findByRole('button', { name: '棋譜を見る' });
    fireEvent.click(openButton);
    await waitFor(() => expect(actionLogApi.cuckoo).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜はありません。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(await screen.findByRole('button', { name: '棋譜を見る' })).toBeInTheDocument();
  });

  it('disables the keep keyboard shortcut while the action log is open and restores it when closed', async () => {
    vi.mocked(actionLogApi.cuckoo).mockResolvedValue({ entries: [] });
    renderWithProviders(<CuckooPage />);

    await screen.findByText(/ラウンド 1/);
    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    await screen.findByText('棋譜はありません。');
    mockExec.mockClear();

    fireEvent.keyDown(document, { key: 'k' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('keep');

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await screen.findByRole('button', { name: '棋譜を見る' });
    fireEvent.keyDown(document, { key: 'k' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('keep'));
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<CuckooPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows round, dealer and stock', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/ラウンド 1/)).toBeInTheDocument());
    expect(screen.getByText(/山札: 47枚/)).toBeInTheDocument();
  });

  it('explains the dealer keeps their hand when the stock is empty', async () => {
    mockExec.mockResolvedValue(makeState({ stockCount: 0, dealerIdx: 0 }));
    renderWithProviders(<CuckooPage />);
    expect(
      await screen.findByText('山札が空の場合、親が山札と交換しようとしても手札を保持します。'),
    ).toBeInTheDocument();
  });

  it('does not explain empty-stock behavior while cards remain', async () => {
    renderWithProviders(<CuckooPage />);
    await screen.findByText(/山札: 47枚/);
    expect(
      screen.queryByText('山札が空の場合、親が山札と交換しようとしても手札を保持します。'),
    ).not.toBeInTheDocument();
  });

  it('renders the players list with lives, exposing the remaining count to screen readers', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    // Each life row's aria-label includes the remaining count (e.g. "ライフ 3"), not just "ライフ".
    const lives = screen.getAllByLabelText('ライフ 3');
    expect(lives.length).toBe(4);
    expect(screen.queryByLabelText('ライフ')).not.toBeInTheDocument();
  });

  it('labels an eliminated player with the out label instead of a life count', async () => {
    mockExec.mockResolvedValue(gameEndState); // seats 1-3 eliminated (lives 0)
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    expect(screen.getAllByLabelText('脱落').length).toBe(3);
  });

  it('announces round losers via a polite live region', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CuckooPage />);
    const losers = await screen.findByTestId('cuckoo-losers');
    expect(losers).toHaveAttribute('role', 'status');
    expect(losers).toHaveAttribute('aria-live', 'polite');
  });

  it('shows each round loser with their current lives', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        roundLowest: 5,
        roundLosers: [0, 2],
        players: [
          makePlayer({ id: 0, isHuman: true, lives: 2 }),
          makePlayer({ id: 1, lives: 3 }),
          makePlayer({ id: 2, lives: 1 }),
          makePlayer({ id: 3, lives: 3 }),
        ],
      }),
    );
    renderWithProviders(<CuckooPage />);
    const result = await screen.findByTestId('cuckoo-losers');
    const loserRows = Array.from(result.querySelectorAll(':scope > div')).slice(2);
    expect(loserRows[0]).toHaveTextContent('あなた が最も低いカードでライフを失いました。現在のライフ 2');
    expect(loserRows[1]).toHaveTextContent('CPU 2 が最も低いカードでライフを失いました。現在のライフ 1');
  });

  it('shows the round lowest value at round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CuckooPage />);
    const lowest = await screen.findByTestId('cuckoo-round-lowest');
    expect(lowest).toHaveTextContent('最低値: 5');
  });

  it('hides the round lowest value when undecided', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    expect(screen.queryByTestId('cuckoo-round-lowest')).not.toBeInTheDocument();
  });

  it('dispatches keep on the human turn', async () => {
    renderWithProviders(<CuckooPage />);
    const btn = await screen.findByRole('button', { name: 'キープ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('keep'));
  });

  it('dispatches swap on the human turn', async () => {
    renderWithProviders(<CuckooPage />);
    const btn = await screen.findByRole('button', { name: '交換' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('swap'));
  });

  it('shows the stock-swap label when the human is the dealer', async () => {
    mockExec.mockResolvedValue(makeState({ dealerIdx: 0 }));
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札と交換' })).toBeInTheDocument());
  });

  it('dispatches refuse via the King-holder label when the human is the swap target', async () => {
    mockExec.mockResolvedValue(refuseState);
    renderWithProviders(<CuckooPage />);
    const btn = await screen.findByRole('button', { name: /キングを公開して拒否/ });
    expect(btn).toBeEnabled();
    expect(btn).not.toHaveAttribute('aria-disabled');
    expect(btn).not.toHaveAttribute('aria-describedby');
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('refuse'));
  });

  it('keeps the no-King refuse button focusable and describes why it cannot be used', async () => {
    mockExec.mockResolvedValue(refuseNoKingState);
    renderWithProviders(<CuckooPage />);
    const btn = await screen.findByTestId('cuckoo-refuse-button');
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('title', '拒否できるのはキングを持っているときだけです。');
    const describedBy = btn.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const reason = document.getElementById(describedBy ?? '');
    expect(reason).toBeInTheDocument();
    expect(reason).toHaveTextContent('拒否できるのはキングを持っているときだけです。');
    mockExec.mockClear();
    fireEvent.click(btn);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('refuse');
    // The accept button remains available.
    expect(screen.getByRole('button', { name: '受け入れる' })).toBeEnabled();
  });

  it('shows a King-aware refuse notice for each branch', async () => {
    mockExec.mockResolvedValue(refuseState);
    const { unmount } = renderWithProviders(<CuckooPage />);
    expect(await screen.findByTestId('cuckoo-refuse-notice')).toHaveTextContent('公開して拒否できます');
    unmount();
    mockExec.mockResolvedValue(refuseNoKingState);
    renderWithProviders(<CuckooPage />);
    expect(await screen.findByTestId('cuckoo-refuse-notice')).toHaveTextContent(
      'キングを持っていないため拒否できません',
    );
  });

  it('dispatches accept when the human is the swap target', async () => {
    mockExec.mockResolvedValue(refuseState);
    renderWithProviders(<CuckooPage />);
    const btn = await screen.findByRole('button', { name: '受け入れる' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
  });

  it('supports k/s keyboard shortcuts on the human turn', async () => {
    renderWithProviders(<CuckooPage />);
    await screen.findByRole('button', { name: 'キープ' });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'k' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('keep'));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 's' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('swap'));
  });

  it('supports r/a keyboard shortcuts only when targeted for a swap', async () => {
    mockExec.mockResolvedValue(refuseState);
    renderWithProviders(<CuckooPage />);
    await screen.findByRole('button', { name: '受け入れる' });
    mockExec.mockClear();
    // keep/swap keys are inactive in the refuse phase.
    fireEvent.keyDown(document, { key: 'k' });
    fireEvent.keyDown(document, { key: 'a' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
    expect(mockExec).not.toHaveBeenCalledWith('keep');
  });

  it('shows keyboard hints on the action buttons', async () => {
    renderWithProviders(<CuckooPage />);
    const keep = await screen.findByRole('button', { name: 'キープ' });
    expect(keep.querySelector('kbd')).toHaveTextContent('K');
  });

  it('shows the round-loser reveal and dispatches nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/今ラウンドの敗者/)).toBeInTheDocument());
    const btn = screen.getByRole('button', { name: '次のラウンドへ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows the win message when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText('あなたの勝利です！')).toBeInTheDocument());
  });

  it('changes CPU difficulty via the settings panel and resets', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    mockExec.mockClear();
    const select = screen.getByLabelText('CPU難易度');
    fireEvent.change(select, { target: { value: '2' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2, initialLives: 3 } }),
    );
  });

  it('changes initial lives while preserving CPU difficulty', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, initialLives: 3 } }),
    );
    mockExec.mockClear();
    fireEvent.change(screen.getByLabelText('初期ライフ'), { target: { value: '10' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2, initialLives: 10 } }),
    );
  });

  // #5671: 脱落者はターン順から飛ばされるので、「隣」が席順の隣とは限らない。
  // King 保持者は交換を拒否できるので、押す前に相手が分かるかが意思決定に効く。
  it('names who the swap would hit', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<CuckooPage />);

    const preview = await screen.findByTestId('cuckoo-swap-target');
    expect(preview).toHaveTextContent('CPU 1');
  });

  // **相手を決める規則はサーバが持つ** (#6852)。以前はここで席順を辿り直して
  // いたが、同じ規則の実装が 2 つあると片方だけ直る。脱落者を飛ばすこと自体は
  // `TestCuckoo_GetSwapTargetIdxSkipsEliminatedSeats` が見る。ここで見るのは
  // 「サーバが指した席を名指しする」こと ── 席順の隣を出す実装なら落ちる。
  it('names the seat the server points at, not the one beside you', async () => {
    mockExec.mockResolvedValue(
      makeState({
        swapTargetIdx: 2,
        players: [
          makePlayer({ id: 0, isHuman: true, card: { design: 'SPADE', value: 5 }, isCurrentTurn: true }),
          makePlayer({ id: 1, isEliminated: true }),
          makePlayer({ id: 2 }),
          makePlayer({ id: 3 }),
        ],
      }),
    );
    renderWithProviders(<CuckooPage />);

    const line = await screen.findByTestId('cuckoo-swap-target');
    expect(line).toHaveTextContent('CPU 2');
    expect(line).not.toHaveTextContent('CPU 1');
  });

  // ディーラーは山札と交換するので、相手の名前ではなく専用の文言。
  it('says the dealer trades with the stock', async () => {
    mockExec.mockResolvedValue(makeState({ dealerIdx: 0 }));
    renderWithProviders(<CuckooPage />);

    const preview = await screen.findByTestId('cuckoo-swap-target');
    expect(preview).toHaveTextContent('山札');
    expect(preview).not.toHaveTextContent('CPU 1');
  });

  // **他に生き残りがいなければスワップは保持と同義** (domain の attemptSwap)。
  // 相手がいないので名前も出さない。
  // -1 = 相手なし。存在しない席を名指ししない。
  it('says nothing when no one is left to swap with', async () => {
    mockExec.mockResolvedValue(
      makeState({
        swapTargetIdx: -1,
        players: [
          makePlayer({ id: 0, isHuman: true, card: { design: 'SPADE', value: 5 }, isCurrentTurn: true }),
          makePlayer({ id: 1, isEliminated: true }),
          makePlayer({ id: 2, isEliminated: true }),
          makePlayer({ id: 3, isEliminated: true }),
        ],
      }),
    );
    renderWithProviders(<CuckooPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('cuckoo-swap-target')).not.toBeInTheDocument();
  });

  it('says nothing when it is not your turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1 }));
    renderWithProviders(<CuckooPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('cuckoo-swap-target')).not.toBeInTheDocument();
  });

  it('preserves settings across CLI resets and returns them to the GUI', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<CuckooPage />);
      fireEvent.change(await screen.findByLabelText('CPU難易度'), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText('初期ライフ'), { target: { value: '10' } });
      fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
      const input = await screen.findByRole('textbox');
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, initialLives: 10 } }),
      );
      fireEvent.change(input, { target: { value: 'sd 0' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0, initialLives: 10 } }),
      );
      mockExec.mockClear();
      fireEvent.change(input, { target: { value: 'reset' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
      await waitFor(() =>
        expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 0, initialLives: 10 } }),
      );
      fireEvent.click(screen.getByRole('button', { name: /GUI/i }));
      expect(await screen.findByLabelText('CPU難易度')).toHaveValue('0');
      expect(screen.getByLabelText('初期ライフ')).toHaveValue('10');
    } finally {
      localStorage.clear();
    }
  });

  it('toggles the CLI terminal', async () => {
    renderWithProviders(<CuckooPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    const toggle = screen.getByRole('button', { name: /CLI/i });
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（codecov が #4596 で同じ 3 ファイルを未到達と報告した）。
  it('turns the frontend hint on from the settings panel', async () => {
    // **CLI モードは localStorage に残る。**このファイルの前のテストが立てた
    // ままだと設定パネルごと描画されず、「チェックボックスが無い」で落ちる。
    localStorage.clear();
    mockExec.mockResolvedValue(turnState);
    renderWithProviders(<CuckooPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('shows the refuse hint when the toggle is already on', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_cuckoo', 'true');
    mockExec.mockResolvedValue(refuseState);
    renderWithProviders(<CuckooPage />);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
    localStorage.removeItem('hint_enabled_cuckoo');
  });

  // **山場が全部無音だった。**CPU の手番が自動で進むテンポの速いゲームなので、
  // バッジだけだとライフ喪失やキング公開を見落とす (#4891)。
  describe('sound cues', () => {
    beforeEach(() => {
      mockPlaySound.mockClear();
    });

    it('thuds when the human loses a life', async () => {
      mockExec.mockResolvedValue(makeState({ players: [makePlayer({ id: 0, isHuman: true, lives: 3 })] }));
      renderWithProviders(<CuckooPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      // 初回描画だけでは鳴らない (前回値が無いので減ったと判定しない)。
      expect(soundCalls('lossThud')).toBe(0);

      // **手を打って次の応答を受けると減る。**リセットは確認ダイアログ越しなので
      // 直接は再取得されない。
      mockExec.mockResolvedValue(makeState({ players: [makePlayer({ id: 0, isHuman: true, lives: 2 })] }));
      fireEvent.click(screen.getAllByRole('button', { name: /キープ|交換/ })[0]);
      await waitFor(() => expect(soundCalls('lossThud')).toBe(1));
    });

    it('flips when a king is newly revealed', async () => {
      mockExec.mockResolvedValue(makeState({ players: [makePlayer({ id: 0, isHuman: true })] }));
      renderWithProviders(<CuckooPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(soundCalls('cardFlip')).toBe(0);

      mockExec.mockResolvedValue(makeState({ players: [makePlayer({ id: 0, isHuman: true, kingRevealed: true })] }));
      fireEvent.click(screen.getAllByRole('button', { name: /キープ|交換/ })[0]);
      await waitFor(() => expect(soundCalls('cardFlip')).toBe(1));
    });

    // **勝敗の音は GamePageShell が持つ設計。**ページで鳴らすと二重になるので、
    // lossShow を渡して shell に任せる（勝ちの fanfare は元から shell が鳴らす）。
    it('lets the shell thud when the human loses the game', async () => {
      mockExec.mockResolvedValue(makeState({ gameEndFlag: true, winnerIdx: 1 }));
      renderWithProviders(<CuckooPage />);
      await waitFor(() => expect(soundCalls('lossThud')).toBe(1));
      expect(soundCalls('winFanfare')).toBe(0);
    });

    it('does not thud when the human wins', async () => {
      mockExec.mockResolvedValue(makeState({ gameEndFlag: true, winnerIdx: 0 }));
      renderWithProviders(<CuckooPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(soundCalls('lossThud')).toBe(0);
    });
  });
});

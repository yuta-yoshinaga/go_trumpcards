import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, aluetteApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeAluetteState } from '../test/stateFactories';
import { AluettePage } from './AluettePage';

vi.mock('../api/gameApi', () => ({
  aluetteApi: { exec: vi.fn() },
  actionLogApi: { aluette: vi.fn() },
}));

const mockExec = vi.mocked(aluetteApi.exec);
const mockActionLog = vi.mocked(actionLogApi.aluette);
const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };

vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const playState = makeAluetteState();
const cpuTurnState = makeAluetteState({ isHumanTurn: false, currentPlayerIdx: 1, playableIndices: [] });
const trickEndState = makeAluetteState({ phase: 1, isHumanTurn: false, playableIndices: [] });
const roundEndState = makeAluetteState({
  phase: 2,
  isHumanTurn: false,
  playableIndices: [],
  roundTricks: [3, 1, 0, 1],
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(playState);
  mockActionLog.mockReset();
  mockPlaySound.mockClear();
});

afterEach(() => {
  localStorage.removeItem('cli-mode-aluette');
  cleanup();
});

describe('AluettePage', () => {
  it('keeps CLI reset settings in the panel only after an accepted reset', async () => {
    localStorage.setItem('cli-mode-aluette', 'true');
    renderWithProviders(<AluettePage />);
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'sd 2' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: { cpuDifficulty: 2, targetPoints: 5 },
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByRole('combobox', { name: 'CPU難易度' })).toHaveValue('2');
    fireEvent.click(await screen.findByRole('button', { name: 'CLIモードに切り替え' }));
    const cliPrompt = await screen.findByRole('textbox', { name: /入力|command/i });
    mockExec.mockClear();
    fireEvent.change(cliPrompt, { target: { value: 'reset' } });
    fireEvent.keyDown(cliPrompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, targetPoints: 5 } }),
    );
  });

  it('does not apply a CLI reset setting when the API request fails', async () => {
    localStorage.setItem('cli-mode-aluette', 'true');
    renderWithProviders(<AluettePage />);
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    mockExec.mockRejectedValueOnce(new Error('offline'));
    fireEvent.change(prompt, { target: { value: 'sd 2' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('通信エラーが発生しました。もう一度お試しください。');
    expect(await screen.findByRole('combobox', { name: 'CPU難易度' })).toHaveValue('1');
  });

  it('shows the action log in CLI mode without sending log to the game formatter', async () => {
    localStorage.setItem('cli-mode-aluette', 'true');
    mockActionLog.mockResolvedValueOnce({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'play', detail: '札を出しました' }],
    });
    renderWithProviders(<AluettePage />);
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'log' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    expect(await screen.findAllByText(/T1 \[Player 0\] play: 札を出しました/)).toHaveLength(2);
    expect(mockActionLog).toHaveBeenCalledOnce();
    expect(mockExec).not.toHaveBeenCalledWith('log');
  });

  it.each([
    { winnerTeam: 0, sound: 'winFanfare', description: 'human team wins' },
    { winnerTeam: 1, sound: 'lossThud', description: 'human team loses' },
    { winnerTeam: -1, sound: null, description: 'game ends in a draw' },
  ])('plays only the matching end sound when $description', async ({ winnerTeam, sound }) => {
    mockExec.mockResolvedValue(makeAluetteState({ phase: 3, gameEndFlag: true, isHumanTurn: false, winnerTeam }));

    renderWithProviders(<AluettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', expect.anything()));
    if (sound) {
      await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith(sound));
    }
    expect(mockPlaySound.mock.calls.filter(([name]) => name === 'winFanfare')).toHaveLength(
      sound === 'winFanfare' ? 1 : 0,
    );
    expect(mockPlaySound.mock.calls.filter(([name]) => name === 'lossThud')).toHaveLength(sound === 'lossThud' ? 1 : 0);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<AluettePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with the default config', async () => {
    renderWithProviders(<AluettePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 1, targetPoints: 5 } }),
    );
  });

  // **序列表は常時表示。**強さは値ではなく札ごとに決まるので、6 枚を覚えるまでは
  // 手札を強さ順に並べることすらできない。
  it('always shows the luette table, strongest first', async () => {
    renderWithProviders(<AluettePage />);
    const legend = await screen.findByTestId('aluette-luettes');
    const items = Array.from(legend.querySelectorAll('ol li'));
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent('1位 ムッシュー（♦3）');
    expect(items[5]).toHaveTextContent('6位 プチ・ヌフ（♦9）');
    expect(legend).toHaveTextContent('この6枚は札ごとに特別な強さを持ち、通常の札より常に強い札です。');
  });

  // 序列表はサーバーが送る。空で来ても落ちてはならない。
  it('survives a response with no luette table', async () => {
    mockExec.mockResolvedValue(makeAluetteState({ luettes: [] }));
    renderWithProviders(<AluettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByTestId('aluette-luettes')).toBeInTheDocument();
  });

  // **手札のリュエットは名指しする。**カード画像だけでは ♦3 が最強札とは読めない。
  it('names the luettes the human is holding', async () => {
    renderWithProviders(<AluettePage />);
    const held = await screen.findByTestId('aluette-hand-luettes');
    expect(held).toHaveTextContent('[0] ムッシュー');
    expect(held).toHaveTextContent('[2] グラン・ヌフ');
    // 同じ 3 でも剣の3 はリュエットではない。値だけで名前を付けてはならない。
    expect(held).not.toHaveTextContent('[1]');
  });

  it('includes a held luette name in that card button accessible name', async () => {
    renderWithProviders(<AluettePage />);
    expect(await screen.findByRole('button', { name: /♦ 3.*ムッシュー/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♠ 3' })).toBeInTheDocument();
  });

  it('says so when the hand holds no luette', async () => {
    mockExec.mockResolvedValue(
      makeAluetteState({
        players: [
          {
            ...playState.players[0],
            cards: [
              { design: 'SPADE', value: 3 },
              { design: 'CLOVER', value: 2 },
            ],
            cardCount: 2,
          },
          ...playState.players.slice(1),
        ],
      }),
    );
    renderWithProviders(<AluettePage />);
    expect(await screen.findByText('手札にリュエットはありません')).toBeInTheDocument();
  });

  // 個人戦ではなくチーム戦。対面がパートナーであることが画面に出ていないと、
  // 味方のトリックを奪う手が「正しく」見えてしまう。
  it('shows team scores rather than per-player scores', async () => {
    mockExec.mockResolvedValue(makeAluetteState({ teamScores: [3, 1] }));
    renderWithProviders(<AluettePage />);
    const scores = await screen.findByTestId('aluette-team-scores');
    expect(scores).toHaveTextContent('3');
    expect(scores).toHaveTextContent('1');
  });

  it('plays the selected card', async () => {
    renderWithProviders(<AluettePage />);
    const playButton = await screen.findByRole('button', { name: '出す' });
    expect(playButton).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /♦ 3.*ムッシュー/ }));
    mockExec.mockClear();
    mockExec.mockResolvedValue(playState);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 0 }));
  });

  it('hides the play control when it is not the human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<AluettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('advances to the next trick', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<AluettePage />);
    const button = await screen.findByRole('button', { name: '次のトリック' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(trickEndState);
    fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('announces the previous trick winner in a persistent polite live region', async () => {
    mockExec.mockResolvedValue(playState);
    const playing = renderWithProviders(<AluettePage />);
    const idle = await screen.findByTestId('aluette-trick-winner-live');
    expect(idle).toHaveAttribute('aria-live', 'polite');
    expect(idle).toHaveAttribute('role', 'status');
    expect(idle).toHaveTextContent('');
    playing.unmount();

    mockExec.mockResolvedValue(makeAluetteState({ phase: 1, lastTrickWinner: 2, isHumanTurn: false }));
    renderWithProviders(<AluettePage />);
    expect(await screen.findByTestId('aluette-trick-winner-live')).toHaveTextContent('CPU 2がトリックを取りました');
  });

  // #5714: メーヌの勝敗は**チーム合計が3以上か**で決まる (4-1 でも 3-2 でも 1 点)。
  // 個人トリック数の羅列だけでは、自分で足し算しないと結果が分からなかった。
  it('sums each team and names the mene winner', async () => {
    mockExec.mockResolvedValue(roundEndState); // 3-1-0-1 → チーム0 が 3、チーム1 が 2
    renderWithProviders(<AluettePage />);

    const tally = await screen.findByTestId('aluette-team-tally');

    // **数字だけの Contains では素通りする**: 文言自体に「4-1 でも 3-2 でも」と
    // 3 も 2 も含まれるため、チーム名とセットで照合する。
    expect(tally).toHaveTextContent('チーム0 3');
    expect(tally).toHaveTextContent('チーム1 2');
    expect(tally).toHaveTextContent('チーム0：メーヌ獲得まで残り0トリック');
    expect(tally).toHaveTextContent('チーム1：メーヌ獲得まで残り1トリック');
    expect(screen.getByTestId('aluette-meine-winner')).toHaveTextContent('チーム0');
  });

  it('advances to the next mene and shows the trick tally', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<AluettePage />);
    const button = await screen.findByRole('button', { name: '次のメーヌ' });
    expect(screen.getByText('メーヌ結果')).toBeInTheDocument();
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  // **捨て札も入札もこのゲームには無い。**タロー系から写した痕跡が残っていないこと。
  it('has neither bidding nor a discard control', async () => {
    renderWithProviders(<AluettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'パス' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '捨てる' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-0')).not.toBeInTheDocument();
  });

  it('shows the shared ErrorAlert with a retry button when a play fails', async () => {
    renderWithProviders(<AluettePage />);
    await screen.findByRole('button', { name: '出す' });
    fireEvent.click(screen.getByRole('button', { name: /♦ 3.*ムッシュー/ }));

    mockExec.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playState);
    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 0 }));
  });

  // **押していない人にヒントを見せない。**#4483 以降 `Output()` が毎回
  // ヒントを載せるので、`state.hint` だけを見て描画すると常時表示になる (#4605)。
  it('renders no hint banner when the hint was not requested', async () => {
    mockExec.mockResolvedValue({ ...playState, hint: { cardIndices: [0], reason: 'play_luette' } });
    renderWithProviders(<AluettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByText(/\(\[0\]\)/)).not.toBeInTheDocument();
  });

  // **押したときは出る。**押していない側だけを見ていると、`isRequestedHint` を
  // 定数 false にしても通ってしまう。真の分岐も踏んでおく。
  it('renders the hint banner once the hint was requested', async () => {
    mockExec.mockResolvedValue({
      ...playState,
      hint: { cardIndices: [0], reason: 'play_luette' },
      messageCode: 'aluette.hintRequested',
    });
    renderWithProviders(<AluettePage />);
    expect(await screen.findByText(/\(\[0\]\)/)).toBeInTheDocument();
  });
  // **メーヌが決着した瞬間こそ読み上げが要る。**同じファイルの aluette-hint-live は
  // #5955 の教訓どおり常設のライブ領域なのに、同格の精算結果には同じ扱いが
  // 無かった (#6511)。
  it('announces the mene settlement when it lands', async () => {
    // 決着前から領域は DOM にあり、空のまま待っている ── 領域ごと現れる
    // live region は読み上げられない。
    mockExec.mockResolvedValue(playState);
    const playing = renderWithProviders(<AluettePage />);
    const idle = await screen.findByTestId('aluette-result-live');
    expect(idle).toHaveAttribute('aria-live', 'polite');
    expect(idle).toHaveAttribute('role', 'status');
    expect(idle).toHaveTextContent('');
    playing.unmount();

    // 決着すると、読み上げられるのはその領域の**中**に入った集計と勝者。
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<AluettePage />);
    const live = await screen.findByTestId('aluette-result-live');
    await waitFor(() => expect(live).toHaveTextContent('チーム0 3'));
    expect(live).toHaveTextContent('チーム1 2');
    expect(live).toContainElement(screen.getByTestId('aluette-meine-winner'));
  });

  // 席の数だけトリック数が返ってこない応答でも、行が消えたり NaN になったりしない。
  it('falls back to zero for a seat with no trick count', async () => {
    mockExec.mockResolvedValue({ ...roundEndState, roundTricks: [3] });
    renderWithProviders(<AluettePage />);
    const live = await screen.findByTestId('aluette-result-live');
    await waitFor(() => expect(live).toHaveTextContent('メーヌ結果'));
    expect(live.textContent).not.toContain('NaN');
    expect(live.textContent).not.toContain('undefined');
  });

  // 決着はメーヌの終わりだけでなく試合の終わりでも起きる ── どちらでも読み上げる。
  it('announces the settlement at the end of the match too', async () => {
    mockExec.mockResolvedValue({ ...roundEndState, phase: 3, gameEndFlag: true });
    renderWithProviders(<AluettePage />);
    const live = await screen.findByTestId('aluette-result-live');
    await waitFor(() => expect(live).toHaveTextContent('チーム0 3'));
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<AluettePage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sevenTwentySevenApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, SevenTwentySevenResponse } from '../types/card';
import { SevenTwentySevenPhase } from '../types/phases';
import { SevenTwentySevenPage } from './SevenTwentySevenPage';

vi.mock('../api/gameApi', async () => {
  const actual = await vi.importActual<typeof import('../api/gameApi')>('../api/gameApi');
  return { ...actual, sevenTwentySevenApi: { exec: vi.fn() } };
});

const mockExec = vi.mocked(sevenTwentySevenApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as Card;

const player = (
  id: number,
  overrides: Partial<SevenTwentySevenResponse['players'][number]> = {},
): SevenTwentySevenResponse['players'][number] => ({
  id,
  isHuman: id === 0,
  chips: 200,
  netChange: 0,
  standing: false,
  out: false,
  roundBet: 10,
  cardCount: 2,
  cards: id === 0 ? [card('SPADE', 4), card('HEART', 13)] : [],
  lowScore: id === 0 ? '4.5' : '',
  highScore: id === 0 ? '4.5' : '',
  wonLow: false,
  wonHigh: false,
  ...overrides,
});

const baseState: SevenTwentySevenResponse = {
  players: [player(0), player(1), player(2), player(3)],
  phase: SevenTwentySevenPhase.DRAW,
  roundNumber: 1,
  drawRound: 1,
  pot: 40,
  carryPot: 0,
  carryCount: 0,
  ante: 10,
  chips: 200,
  lowWinner: -1,
  highWinner: -1,
  matchWinnerIdx: -1,
  result: 0,
  gameEndFlag: false,
  config: { playerCount: 4, ante: 10, startingChips: 200, targetRounds: 10 },
  message: '',
} as SevenTwentySevenResponse;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.removeItem('cli-mode-seventwentyseven');
  mockExec.mockResolvedValue(baseState);
});

afterEach(() => localStorage.removeItem('cli-mode-seventwentyseven'));

describe('SevenTwentySevenPage', () => {
  it('preserves GUI and CLI settings across CLI reset', async () => {
    renderWithProviders(<SevenTwentySevenPage />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'プレイヤー数' }), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'st 20' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', {
        playerCount: 5,
        ante: 10,
        startingChips: 200,
        targetRounds: 20,
      }),
    );
    mockExec.mockClear();
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', {
        playerCount: 5,
        ante: 10,
        startingChips: 200,
        targetRounds: 20,
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByRole('combobox', { name: 'ラウンド数' })).toHaveValue('20');
  });

  it('explains that changed settings start a new game on reset', async () => {
    renderWithProviders(<SevenTwentySevenPage />);

    expect(
      await screen.findByText(
        '設定変更は次のリセットから適用されます。リセットすると、変更した設定で新しい対局が始まります。',
      ),
    ).toBeInTheDocument();
  });

  it("shows every seat's server provided round chip change in the result", async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      players: [player(0, { netChange: 30 }), player(1, { netChange: -10 }), player(2, { netChange: 0 }), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-player-0')).toHaveTextContent('+30 チップ'));
    expect(screen.getByTestId('s27-player-1')).toHaveTextContent('-10 チップ');
    expect(screen.getByTestId('s27-player-2')).toHaveTextContent('±0 チップ');
  });
  it('explains that an exhausted deck ended the draw and shows the next-round action', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      players: [
        player(0, { cardCount: 20 }),
        player(1, { cardCount: 12 }),
        player(2, { cardCount: 10 }),
        player(3, { cardCount: 10 }),
      ],
    });
    renderWithProviders(<SevenTwentySevenPage />);

    expect(await screen.findByTestId('s27-deck-empty')).toHaveTextContent('このラウンドで山札がすべて配られました。');
    expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument();
  });

  it('keeps the normal draw controls without an exhausted-deck notice', async () => {
    renderWithProviders(<SevenTwentySevenPage />);

    expect(await screen.findByRole('button', { name: 'カードを引く' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '止まる' })).toBeInTheDocument();
    expect(screen.queryByTestId('s27-deck-empty')).not.toBeInTheDocument();
  });

  it('keeps the result status region mounted in CLI mode', async () => {
    localStorage.setItem('cli-mode-seventwentyseven', 'true');
    mockExec.mockResolvedValue({ ...baseState, phase: SevenTwentySevenPhase.RESULT, lowWinner: 0, highWinner: 2 });
    renderWithProviders(<SevenTwentySevenPage />);
    expect(await screen.findByTestId('s27-result-announcement')).toHaveTextContent('7側: あなた');
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    localStorage.removeItem('cli-mode-seventwentyseven');
  });

  // **2 つの目標を常に書く。** 7 と 27 のどちらに寄せるかがこのゲームそのもの。
  it('always states both targets and the unusual card values', async () => {
    renderWithProviders(<SevenTwentySevenPage />);
    const note = await screen.findByTestId('s27-targets-note');
    expect(note).toHaveTextContent('7');
    expect(note).toHaveTextContent('27');
    expect(note).toHaveTextContent('0.5');
  });

  // **両側の得点を出す。** 片方だけでは、いま何を狙えるのかが読めない。
  it('shows the low and high totals for the human', async () => {
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-your-score')).toHaveTextContent('4.5 / 4.5'));
  });

  // 超過した側はサーバが "-" を返す。数字を出すと勝負が残っているように読める。
  it('renders a busted side as a dash', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [player(0, { lowScore: '-', highScore: '19' }), player(1), player(2), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-your-score')).toHaveTextContent('- / 19'));
  });

  it('takes a card and stands pat', async () => {
    renderWithProviders(<SevenTwentySevenPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'カードを引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('card'));

    fireEvent.click(screen.getByRole('button', { name: '止まる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('stand'));
  });

  // **止まったら打つ手は無い。** サーバがラウンドを回し切るので、
  // ボタンを残すと押せるのに何も起きない。
  it('hides the actions once the human has stood pat', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      players: [player(0, { standing: true }), player(1), player(2), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-targets-note')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'カードを引く' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '止まる' })).not.toBeInTheDocument();
  });

  // **両側の勝者を名指しする。** どちらを取ったのかが分からないと、
  // なぜ半分なのかが読めない。
  it('names both side winners at the result', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      lowWinner: 0,
      highWinner: 2,
      players: [
        player(0, { wonLow: true, lowScore: '6', highScore: '6' }),
        player(1),
        player(2, { wonHigh: true, lowScore: '-', highScore: '27', cards: [card('SPADE', 10)] }),
        player(3),
      ],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-low-result')).toHaveTextContent('6'));
    expect(screen.getByTestId('s27-high-result')).toHaveTextContent('27');
    expect(screen.getByTestId('s27-result-announcement')).toHaveTextContent('7側: あなた（6）、27側: CPU 2（27）');
    expect(screen.queryByTestId('s27-scoop-result')).not.toBeInTheDocument();
  });

  it('announces an empty low side when only the high side has a winner', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      lowWinner: -1,
      highWinner: 1,
      players: [player(0), player(1, { highScore: '27' }), player(2), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    expect(await screen.findByTestId('s27-result-announcement')).toHaveTextContent(
      '7側: 生存者なし（27側が総取り）、27側: CPU 1（27）',
    );
  });

  it('announces an empty high side when only the low side has a winner', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      lowWinner: 1,
      highWinner: -1,
      players: [player(0), player(1, { lowScore: '7' }), player(2), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    expect(await screen.findByTestId('s27-result-announcement')).toHaveTextContent(
      '7側: CPU 1（7）、27側: 生存者なし（7側が総取り）',
    );
  });

  // 総取りは専用の表示。半分ずつの表記だと誤解する。
  it('announces a scoop', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      // **決着後の pot はサーバが 0 にする。** 40 のままの fixture は嘘で、
      // 「0 を総取り」バグを隠していた。
      pot: 0,
      lowWinner: 0,
      highWinner: 0,
      players: [player(0, { wonLow: true, wonHigh: true }), player(1), player(2), player(3)],
    });
    renderWithProviders(<SevenTwentySevenPage />);
    const banner = await screen.findByTestId('s27-scoop-result');
    expect(screen.queryByTestId('s27-low-result')).not.toBeInTheDocument();
    expect(screen.getByTestId('s27-result-announcement')).toHaveTextContent('あなた が両側を制して総取りしました');

    // **金額を書かない。** ドメインは結果フェーズへ移る前に pot を 0 にするので、
    // `{{pot}}` を入れると必ず「0 を総取り」になる。プレースホルダが残るのも不可。
    expect(banner).not.toHaveTextContent('0');
    expect(banner.textContent ?? '').not.toMatch(/\{\{/);
  });

  // 両側とも全滅したら持ち越しと言う。何も描かないとチップが動かない理由が消える。
  it('says the pot carries over when everyone busts', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: SevenTwentySevenPhase.RESULT,
      lowWinner: -1,
      highWinner: -1,
      carryPot: 40,
      carryCount: 1,
    });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(screen.getByTestId('s27-carry-result')).toBeInTheDocument());
    expect(screen.getByTestId('s27-result-announcement')).toHaveTextContent(
      '全員が両側とも超えました。ポット 40 は次のラウンドへ持ち越し（1 回目）',
    );
  });

  it('advances to the next round', async () => {
    mockExec.mockResolvedValue({ ...baseState, phase: SevenTwentySevenPhase.RESULT, lowWinner: 0 });
    renderWithProviders(<SevenTwentySevenPage />);
    fireEvent.click(await screen.findByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });
});

// **1 ラウンドで「引く/止まる」を何度も選ぶ (#6604)。** 何巡目かが出ないと、
// もう 1 枚引くかの判断材料が画面に無い。CLI モードのフォーマッタは
// `draw: N` として最初から出しており、GUI だけ落ちていた。
describe('SevenTwentySevenPage draw round', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows which draw round is in progress', async () => {
    mockExec.mockResolvedValue({ ...baseState, drawRound: 3 });
    renderWithProviders(<SevenTwentySevenPage />);
    const badge = await screen.findByTestId('stx-draw-round');
    // **サーバの値がそのまま出ること。** 定数を返す実装を落とすため 1 以外で見る。
    expect(badge).toHaveTextContent('3');
    expect(badge.textContent).not.toContain('{{');
  });

  it('hides it once the round is decided', async () => {
    // 決着後に残ると、もう関係の無い巡目を指し続ける。
    mockExec.mockResolvedValue({ ...baseState, phase: SevenTwentySevenPhase.RESULT, drawRound: 3 });
    renderWithProviders(<SevenTwentySevenPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('stx-draw-round')).not.toBeInTheDocument();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fourteenoutApi } from '../api/gameApi';
import { useGameHint } from '../hooks/useGameHint';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, FourteenOutBoardCell, FourteenOutResponse } from '../types/card';
import { FourteenOutPage } from './FourteenOutPage';

vi.mock('../api/gameApi', () => ({
  fourteenoutApi: { exec: vi.fn() },
  actionLogApi: { fourteenout: vi.fn() },
}));

vi.mock('../hooks/useGameHint', () => ({
  useGameHint: vi.fn(() => ({ hint: null, hintEnabled: false, setHintEnabled: vi.fn() })),
}));

const mockExec = vi.mocked(fourteenoutApi.exec);

const card = (design: CardDesign, value: number): Card => ({ design, value });

/** 12 列の盤を作る。指定した列だけ中身を持つ。 */
function columns(...cols: Array<Array<[CardDesign, number]>>): FourteenOutBoardCell[][] {
  return Array.from({ length: 12 }, (_, i) => (cols[i] ?? []).map(([d, v]) => ({ card: card(d, v) })));
}

// 列0 の末尾 ♠9 と 列1 の末尾 ♥5 で 14。列2 の ♣4 はどちらとも組めない。
const playingState: FourteenOutResponse = {
  columns: columns([['SPADE', 9]], [['HEART', 5]], [['CLOVER', 4]]),
  phase: 0,
  removedCount: 0,
  removablePairs: 1,
  legalTargets: { 'tableau-0': { tableau: [1], foundation: [] }, 'tableau-1': { tableau: [0], foundation: [] } },
  canUndo: false,
  isStalemate: false,
  message: '',
  messageCode: 'fourteenout.playing',
};

const gameClearState: FourteenOutResponse = {
  ...playingState,
  phase: 1,
  removedCount: 52,
  messageCode: 'fourteenout.gameClear',
  messageParams: { removedCount: '52' },
};

const gameOverState: FourteenOutResponse = {
  ...playingState,
  phase: 2,
  messageCode: 'fourteenout.gameOver',
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockExec.mockResolvedValue(playingState);
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.removeItem('cli-mode-fourteenout');
});

describe('FourteenOutPage', () => {
  it('shows editable settings in CLI mode', async () => {
    const setHintEnabled = vi.fn();
    vi.mocked(useGameHint).mockReturnValue({ hint: null, hintEnabled: false, setHintEnabled });
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setHintEnabled).toHaveBeenCalledWith(true);
    localStorage.removeItem('cli-mode-fourteenout');
  });

  it('switches to the CLI terminal', async () => {
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    expect(screen.queryByTestId('mc-board')).not.toBeInTheDocument();
  });

  it('executes a CLI pair with the same column arguments as the board buttons', async () => {
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(input, { target: { value: 'p 0 1' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 1));
  });

  it('does not execute an invalid CLI pair that is not a legal target', async () => {
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(input, { target: { value: 'p 0 2' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.getAllByText('The selected cards do not make 14').length).toBeGreaterThan(0));
    expect(mockExec).not.toHaveBeenCalledWith('remove', 0, 2);
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows the removed count in the header', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByText(/0\/52/)).toBeInTheDocument());
  });

  it('opens the action log during play', async () => {
    const { actionLogApi } = await import('../api/gameApi');
    vi.mocked(actionLogApi.fourteenout).mockResolvedValue({ entries: [] });
    renderWithProviders(<FourteenOutPage />);

    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    expect(await screen.findByRole('region', { name: '棋譜' })).toBeInTheDocument();
  });

  // **12 列。**クローン元は 5x5 の 25 マス。
  it('renders twelve columns', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-col-0')).toBeInTheDocument());
    for (let i = 0; i < 12; i++) {
      expect(screen.getByTestId(`mc-col-${i}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId('mc-col-12')).not.toBeInTheDocument();
  });

  it('disables a cleared column', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-col-0')).toBeEnabled());
    // 列3 以降は空。
    expect(screen.getByTestId('mc-col-3')).toBeDisabled();
  });

  it('selects a column, then deselects it on a second click', async () => {
    renderWithProviders(<FourteenOutPage />);
    const col0 = await screen.findByTestId('mc-col-0');

    fireEvent.click(col0);
    await waitFor(() => expect(col0).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(col0);
    await waitFor(() => expect(col0).toHaveAttribute('aria-pressed', 'false'));
  });

  // **暗くするのと同じ条件を読み上げにも載せる (#6594)。**
  // 晴眼者は opacity で「組めない列」が一目で分かるのに、読み上げでは列番号と
  // 札名しか伝わらず、押してサーバに拒否されるまで気付けなかった。
  //
  // 既定の盤は ♠9 / ♥5 / ♣4。♠9 を選ぶと 9+5=14 で列 1 が相方、列 2 は 9+4=13 で組めない。
  it('says whether a column makes 14 with the selected card', async () => {
    renderWithProviders(<FourteenOutPage />);
    const col0 = await screen.findByTestId('mc-col-0');

    // **選ぶ前はどちらの文言も出ない** (負のコントロール)。
    expect(screen.getByTestId('mc-col-1').getAttribute('aria-label')).not.toContain('14');
    expect(screen.getByTestId('mc-col-2').getAttribute('aria-label')).not.toContain('14');

    fireEvent.click(col0);
    await waitFor(() => expect(col0).toHaveAttribute('aria-pressed', 'true'));

    const partner = screen.getByTestId('mc-col-1').getAttribute('aria-label') ?? '';
    const other = screen.getByTestId('mc-col-2').getAttribute('aria-label') ?? '';
    expect(partner).toContain('合計14になります');
    expect(other).toContain('合計14になりません');
    // プレースホルダが未解決のまま出ていないこと。
    expect(partner).not.toContain('{{');
    expect(other).not.toContain('{{');
  });

  it('treats a missing source target key as having no partners', async () => {
    mockExec.mockResolvedValue({ ...playingState, legalTargets: {} });
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));
    await waitFor(() => expect(screen.getByTestId('mc-col-1')).toHaveAttribute('data-dimmed', 'true'));
    expect(screen.getByTestId('mc-col-1')).not.toHaveAttribute('data-pair-match');
  });

  it('follows server partner targets when they disagree with the exposed card values', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      removablePairs: 7,
      legalTargets: { 'tableau-0': { tableau: [2], foundation: [] } },
    });
    renderWithProviders(<FourteenOutPage />);
    const col0 = await screen.findByTestId('mc-col-0');
    fireEvent.click(col0);
    await waitFor(() => expect(screen.getByTestId('mc-col-2')).toHaveAttribute('data-pair-match', 'true'));
    expect(screen.getByTestId('mc-col-1')).toHaveAttribute('data-dimmed', 'true');
    expect(screen.getByTestId('mc-removable-count').textContent).toContain('7');
  });

  // **サーバに渡すのは列番号 2 つ。**クローン元は (行,列) x2 を渡す。
  it('sends the two column numbers on the second click', async () => {
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));

    mockExec.mockClear();
    fireEvent.click(screen.getByTestId('mc-col-1'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('remove', 0, 1));
  });

  // **合計 14 になる列だけを立てる。**クローン元は「隣接かつ同ランク」で立てる。
  it('rings the column that completes the pair and dims the rest', async () => {
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));

    await waitFor(() => expect(screen.getByTestId('mc-col-1')).toHaveAttribute('data-pair-match', 'true'));
    // ♣4 は ♠9 と 13 にしかならない。
    expect(screen.getByTestId('mc-col-2')).not.toHaveAttribute('data-pair-match');
    expect(screen.getByTestId('mc-col-2')).toHaveAttribute('data-dimmed', 'true');
  });

  it('shows the removable-pair counter from the current board', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-removable-count')).toBeInTheDocument());
    expect(screen.getByTestId('mc-removable-count').textContent).toContain('1');
  });

  // **0 は敗北の合図。**クローン元では補充を促す合図だった。
  it('warns when no pair remains', async () => {
    mockExec.mockResolvedValue({
      ...playingState,
      columns: columns([['SPADE', 2]], [['HEART', 3]]),
      removablePairs: 0,
      legalTargets: {},
    });
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() =>
      expect(screen.getByTestId('mc-removable-count')).toHaveAttribute('data-removable-zero', 'true'),
    );
  });

  it('does not warn while a pair is available', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-removable-count')).toBeInTheDocument());
    expect(screen.getByTestId('mc-removable-count')).not.toHaveAttribute('data-removable-zero');
  });

  // **補充ボタンは存在しない。**押せても盤が変わらない無言の no-op になる。
  it('offers no deal button', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-col-0')).toBeInTheDocument());
    expect(screen.queryByTestId('mc-deal-button')).not.toBeInTheDocument();
  });

  it('rings the hint-suggested columns', async () => {
    vi.mocked(useGameHint).mockReturnValue({
      hint: { targetAction: 'remove-0-1', reason: 'hint.removePair', confidence: 'strong' },
      hintEnabled: true,
      setHintEnabled: vi.fn(),
    } as unknown as ReturnType<typeof useGameHint>);
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-col-0').className).toContain('ring-ds-warning'));
    expect(screen.getByTestId('mc-col-1').className).toContain('ring-ds-warning');
    expect(screen.getByTestId('mc-col-2').className).not.toContain('ring-ds-warning');
  });

  it('undo is disabled when canUndo is false, live when true', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /元に戻す/ })).toBeDisabled());

    mockExec.mockResolvedValue({ ...playingState, canUndo: true });
    fireEvent.click(screen.getByTestId('mc-col-0'));
    fireEvent.click(screen.getByTestId('mc-col-1'));
    await waitFor(() => expect(screen.getByRole('button', { name: /元に戻す/ })).toBeEnabled());
  });

  it('shows game clear', async () => {
    mockExec.mockResolvedValue(gameClearState);
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByText(/52\/52/)).toBeInTheDocument());
  });

  it('shows game over', async () => {
    mockExec.mockResolvedValue(gameOverState);
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.queryByTestId('mc-deal-button')).not.toBeInTheDocument());
    expect(screen.getByTestId('mc-col-0')).toBeDisabled();
  });

  it('shows an error alert when the API fails on mount', async () => {
    mockExec.mockRejectedValue(new Error('network error'));
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  // 有効なペアを取り除いた直後は成功トーストを表示する。
  it('shows pair-removed toast when a valid pair is removed', async () => {
    mockExec.mockResolvedValueOnce(playingState).mockResolvedValue({ ...playingState, removedCount: 2 });
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));
    fireEvent.click(screen.getByTestId('mc-col-1'));
    await waitFor(() => expect(screen.getByTestId('mc-pair-toast')).toBeInTheDocument());
  });

  it('does not show pair-removed toast when the server rejects the pair', async () => {
    mockExec.mockResolvedValue({ ...playingState, message: 'rejected', messageCode: '' });
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));
    fireEvent.click(screen.getByTestId('mc-col-1'));
    await waitFor(() => expect(screen.getByText('rejected')).toBeInTheDocument());
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
  });

  it('does not show pair-removed toast when removal fails over the network', async () => {
    renderWithProviders(<FourteenOutPage />);
    fireEvent.click(await screen.findByTestId('mc-col-0'));
    mockExec.mockRejectedValueOnce(new Error('network error'));
    fireEvent.click(screen.getByTestId('mc-col-1'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
  });

  it('explains and briefly marks columns when the selected pair does not make 14', async () => {
    renderWithProviders(<FourteenOutPage />);
    const first = await screen.findByTestId('mc-col-0');
    const second = screen.getByTestId('mc-col-2');

    fireEvent.click(first);
    fireEvent.click(second);

    expect(await screen.findByTestId('mc-invalid-pair')).toHaveTextContent('列0と列2の選んだ2枚の合計が14になりません');
    expect(first).toHaveAttribute('data-invalid-pair', 'true');
    expect(second).toHaveAttribute('data-invalid-pair', 'true');
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('mc-invalid-pair')).not.toBeInTheDocument(), { timeout: 2500 });
  });

  it('clears the invalid-pair notice when a valid pair is removed', async () => {
    mockExec.mockResolvedValueOnce(playingState).mockResolvedValueOnce({ ...playingState, removedCount: 2 });
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');
    vi.useFakeTimers();

    act(() => fireEvent.click(screen.getByTestId('mc-col-0')));
    expect(screen.getByTestId('mc-col-0')).toHaveAttribute('aria-pressed', 'true');
    act(() => fireEvent.click(screen.getByTestId('mc-col-2')));
    expect(screen.getByTestId('mc-invalid-pair')).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });

    act(() => fireEvent.click(screen.getByTestId('mc-col-0')));
    expect(screen.getByTestId('mc-col-0')).toHaveAttribute('aria-pressed', 'true');
    act(() => fireEvent.click(screen.getByTestId('mc-col-1')));

    expect(screen.queryByTestId('mc-invalid-pair')).not.toBeInTheDocument();
    expect(screen.getByTestId('mc-pair-toast')).toBeInTheDocument();
  });

  it('clears the pair-removed toast when an invalid pair is selected', async () => {
    mockExec.mockResolvedValueOnce(playingState).mockResolvedValue({ ...playingState, removedCount: 2 });
    renderWithProviders(<FourteenOutPage />);
    await screen.findByTestId('mc-col-0');

    act(() => fireEvent.click(screen.getByTestId('mc-col-0')));
    act(() => fireEvent.click(screen.getByTestId('mc-col-1')));
    expect(await screen.findByTestId('mc-pair-toast')).toBeInTheDocument();
    expect(screen.getByTestId('mc-pair-toast')).toBeInTheDocument();

    act(() => fireEvent.click(screen.getByTestId('mc-col-0')));
    act(() => fireEvent.click(screen.getByTestId('mc-col-2')));

    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
    expect(screen.getByTestId('mc-invalid-pair')).toBeInTheDocument();
  });

  // ペアを取り除く前は成功トーストを表示しない。
  it('hides pair-removed toast before removing a pair', async () => {
    renderWithProviders(<FourteenOutPage />);
    await waitFor(() => expect(screen.getByTestId('mc-col-0')).toBeInTheDocument());
    expect(screen.queryByTestId('mc-pair-toast')).not.toBeInTheDocument();
  });
});

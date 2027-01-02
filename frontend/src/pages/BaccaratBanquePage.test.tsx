import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baccaratbanqueApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeBaccaratBanqueState } from '../test/stateFactories';
import { BaccaratBanquePage } from './BaccaratBanquePage';

const breakpointState = vi.hoisted(() => ({ value: 'desktop' as 'mobile' | 'desktop' | 'largeDesktop' }));
vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useBreakpoint: () => breakpointState.value,
}));

vi.mock('../api/gameApi', () => ({
  baccaratbanqueApi: { exec: vi.fn() },
  actionLogApi: { baccaratbanque: vi.fn() },
}));

const mockExec = vi.mocked(baccaratbanqueApi.exec);

const bankerState = makeBaccaratBanqueState();
const resultState = makeBaccaratBanqueState({
  phase: 'result',
  isHumanTurn: false,
  lastResult: {
    bankerTotal: 6,
    sides: [
      { seatIdx: 1, outcome: 'bankerWin', bet: 40, delta: 40 },
      { seatIdx: 2, outcome: 'punterWin', bet: 75, delta: -75 },
    ],
    bankerDelta: 0,
    bankerNatural: false,
  },
});

beforeEach(() => {
  breakpointState.value = 'desktop';
  mockExec.mockReset();
  mockExec.mockResolvedValue(bankerState);
});

afterEach(() => localStorage.removeItem('cli-mode-baccaratbanque'));

describe('BaccaratBanquePage', () => {
  it('sends the GUI reset tuple from CLI and retains its settings', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    fireEvent.change(await screen.findByTestId('baccaratbanque-cpuDifficulty'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('baccaratbanque-startChips'), { target: { value: '5000' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { cpuDifficulty: 2, startChips: 5000, betAmount: 50 }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByTestId('baccaratbanque-cpuDifficulty')).toHaveValue('2');
  });

  it('shows editable settings in CLI mode', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    await screen.findByTestId('banque-hand-banker');
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    fireEvent.click(screen.getByText('設定'));
    const setting = screen.getByTestId('baccaratbanque-cpuDifficulty');
    fireEvent.change(setting, { target: { value: '2' } });
    expect(setting).toHaveValue('2');
  });

  it('sends selected difficulty and starting chips when resetting', async () => {
    mockExec.mockResolvedValue(makeBaccaratBanqueState({ gameEndFlag: true, phase: 'gameEnd' }));
    renderWithProviders(<BaccaratBanquePage />);
    fireEvent.change(await screen.findByTestId('baccaratbanque-cpuDifficulty'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('baccaratbanque-startChips'), { target: { value: '5000' } });
    fireEvent.change(screen.getByTestId('baccaratbanque-betAmount'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { cpuDifficulty: 2, startChips: 5000, betAmount: 100 }),
    );
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows all three seats face up with their totals', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-hand-banker')).toBeInTheDocument();
    // **バカラは全部表向き。** 3 席とも札が描かれていること。
    expect(screen.getByTestId('banque-hand-banker').children).toHaveLength(2);
    expect(screen.getByTestId('banque-hand-right').children).toHaveLength(3);
    expect(screen.getByTestId('banque-hand-left').children).toHaveLength(2);
    expect(screen.getByTestId('banque-total-banker')).toHaveTextContent('6');
    expect(screen.getByTestId('banque-total-left')).toHaveTextContent('7');
  });

  it('places the banker beside the punter seats only on large desktop', async () => {
    breakpointState.value = 'largeDesktop';
    const { unmount } = renderWithProviders(<BaccaratBanquePage />);
    const desktopSeats = await screen.findByTestId('banque-desktop-seats');
    expect(desktopSeats.firstElementChild).toHaveAttribute('data-testid', 'banque-seat-banker');
    expect(desktopSeats.querySelector('[data-testid="banque-hand-banker"]')).toBeInTheDocument();
    unmount();

    breakpointState.value = 'desktop';
    renderWithProviders(<BaccaratBanquePage />);
    await screen.findByTestId('banque-seat-banker');
    expect(screen.queryByTestId('banque-desktop-seats')).not.toBeInTheDocument();
  });

  // **負けても席が動かないのがこの形式の要。** 残高からは読めないので盤に書く。
  it('says how long the bank has been held, and that a loss does not end it', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    const line = await screen.findByTestId('banque-coup-line');
    expect(line).toHaveTextContent('2');
    expect(line).toHaveTextContent('負けても続きます');
  });

  it('shows the shoe so the player can see the bank running out', async () => {
    mockExec.mockResolvedValue(makeBaccaratBanqueState({ shoeRemaining: 12 }));
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-shoe-line')).toHaveTextContent('12');
  });

  it('shows remaining baccarat points and draw chances from the response', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    const analysis = await screen.findByTestId('banque-shoe-analysis');
    expect(analysis).toHaveTextContent('ランクA〜Kの残り枚数: 40、12、12');
    expect(analysis).toHaveTextContent('右: 68%、左: 31%');
    expect(analysis).toHaveTextContent('引き分ける確率 — 右: 0%、左: 0%');
    expect(analysis).toHaveTextContent('下回る確率 — 右: 32%、左: 69%');
  });

  it('marks a natural, and only on a two-card 8 or 9', async () => {
    mockExec.mockResolvedValue(
      makeBaccaratBanqueState({
        // 左は 2 枚で 8 = ナチュラル。右は **3 枚で 8** ── 同じ合計でも印は付かない。
        players: bankerState.players.map((p) => (p.role === 'banker' ? p : { ...p, total: 8 })),
      }),
    );
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-natural-left')).toBeInTheDocument();
    // 負のコントロール: 3 枚で 8 に届いた右には印を付けない。
    expect(screen.queryByTestId('banque-natural-right')).not.toBeInTheDocument();
  });

  // **引くと止まるは別のボタンで、別のコマンドとして届く。**
  it('offers both decisions and sends each as its own command', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    fireEvent.click(await screen.findByRole('button', { name: '引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
    expect(mockExec).not.toHaveBeenCalledWith('stand');

    mockExec.mockClear();
    mockExec.mockResolvedValue(bankerState);
    renderWithProviders(<BaccaratBanquePage />);
    const stands = await screen.findAllByRole('button', { name: '引かない' });
    fireEvent.click(stands[stands.length - 1]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('stand'));
    expect(mockExec).not.toHaveBeenCalledWith('draw');
  });

  // **固定表が無いことを毎回言う。** バカラで表を覚えている人ほど手が止まる。
  it('says the choice is free on any total', async () => {
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-free-notice')).toHaveTextContent('固定表はありません');
  });

  it('hides the draw buttons once the coup is settled', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BaccaratBanquePage />);
    await screen.findByTestId('banque-result');
    expect(screen.queryByRole('button', { name: '引く' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('banque-free-notice')).not.toBeInTheDocument();
  });

  // 自分（人間）の手番でなく、まだ決着（結果画面やゲーム終了）もしていないときは相手を待つ案内を出す
  it('shows a wait notice when it is the CPU’s turn', async () => {
    mockExec.mockResolvedValue(makeBaccaratBanqueState({ phase: 'decide', isHumanTurn: false }));
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-wait-notice')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '引く' })).not.toBeInTheDocument();
  });

  // **左右は 1 行ずつ。** 差額だけだと、片方に払いもう片方から取ったクーが読めない。
  it('reports each tableau separately and then the bank net', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-side-1')).toHaveTextContent('バンカーの勝ち');
    expect(screen.getByTestId('banque-side-1')).toHaveTextContent('賭け金: 40');
    expect(screen.getByTestId('banque-side-1')).toHaveTextContent('増減: 40');
    expect(screen.getByTestId('banque-side-2')).toHaveTextContent('子の勝ち');
    expect(screen.getByTestId('banque-side-2')).toHaveTextContent('賭け金: 75');
    expect(screen.getByTestId('banque-side-2')).toHaveTextContent('増減: -75');
    expect(screen.getByTestId('banque-net')).toHaveTextContent('0');
  });

  it('falls back to the right tableau name when a settled seat is missing from players', async () => {
    mockExec.mockResolvedValue({
      ...resultState,
      lastResult: {
        bankerTotal: 6,
        sides: [{ seatIdx: 9, outcome: 'bankerWin', bet: 40, delta: 40 }],
        bankerDelta: 40,
        bankerNatural: false,
      },
    });
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('banque-side-9')).toHaveTextContent('右のタブロー');
  });

  it('offers the next coup and retiring once settled, and sends each', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BaccaratBanquePage />);
    fireEvent.click(await screen.findByRole('button', { name: '次のクー' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextcoup'));

    mockExec.mockClear();
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BaccaratBanquePage />);
    const retires = await screen.findAllByRole('button', { name: 'バンクを降りる' });
    fireEvent.click(retires[retires.length - 1]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('retire'));
  });

  it('stops offering the next coup once the bank has ended', async () => {
    mockExec.mockResolvedValue(
      makeBaccaratBanqueState({ phase: 'gameEnd', gameEndFlag: true, retired: true, isHumanTurn: false }),
    );
    renderWithProviders(<BaccaratBanquePage />);
    await screen.findByTestId('banque-coup-line');
    expect(screen.queryByRole('button', { name: '次のクー' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'バンクを降りる' })).not.toBeInTheDocument();
  });

  // **★ だけでは何のことか分からない (#6632)。** CUI は同じ条件を
  // 「　★ナチュラル」と語で出しているのに、Web は星 1 文字で読み上げ名も「★」
  // だけだった。
  describe('natural mark', () => {
    const naturalState = (total: number, cards: number) =>
      makeBaccaratBanqueState({
        players: [
          {
            id: 0,
            isHuman: true,
            role: 'banker',
            cards: Array.from({ length: cards }, (_, i) => ({ design: 'SPADE' as const, value: i + 4 })),
            total,
            chips: 1000,
            bet: 0,
            drawn: false,
          },
        ],
      });

    it('explains the star in words', async () => {
      mockExec.mockResolvedValue(naturalState(9, 2));
      renderWithProviders(<BaccaratBanquePage />);
      const mark = await screen.findByTestId('banque-natural-banker');
      // 見た目の星は残す。
      expect(mark.textContent).toContain('★');
      // 語も読み上げに載る。CUI の naturalMark と同じ「ナチュラル」。
      expect(mark.textContent).toContain('ナチュラル');
      expect(mark).toHaveAttribute('title', expect.stringContaining('ナチュラル'));
    });

    // **2枚で8未満なら付かない。** 常に付ける実装だとここで落ちる。
    it('does not mark a two-card hand below eight', async () => {
      mockExec.mockResolvedValue(naturalState(7, 2));
      renderWithProviders(<BaccaratBanquePage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(screen.queryByTestId('banque-natural-banker')).not.toBeInTheDocument();
    });

    // **3枚ならナチュラルではない** (BaccaratBanqueIsNatural は len==2 を要求する)。
    it('does not mark a three-card total of eight', async () => {
      mockExec.mockResolvedValue(naturalState(8, 3));
      renderWithProviders(<BaccaratBanquePage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(screen.queryByTestId('banque-natural-banker')).not.toBeInTheDocument();
    });
  });
});

describe('BaccaratBanque win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue(makeBaccaratBanqueState({ phase: 'gameEnd', gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<BaccaratBanquePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeBaccaratBanqueState({ phase: 'gameEnd', gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<BaccaratBanquePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

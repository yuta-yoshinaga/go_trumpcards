import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bouillotteApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeBouillotteState } from '../test/stateFactories';
import { BouillottePage } from './BouillottePage';

vi.mock('../api/gameApi', () => ({
  bouillotteApi: { exec: vi.fn() },
  actionLogApi: { bouillotte: vi.fn() },
}));

const mockExec = vi.mocked(bouillotteApi.exec);
afterEach(() => localStorage.removeItem('cli-mode-bouillotte'));

const bettingState = makeBouillotteState({ phase: 0, isHumanTurn: true, canRaise: true });
const cpuTurnState = makeBouillotteState({ phase: 0, isHumanTurn: false, canRaise: false });
const resultState = makeBouillotteState({
  phase: 1,
  isHumanTurn: false,
  winnerIdx: 0,
  result: 1,
  players: [
    {
      id: 0,
      isHuman: true,
      chips: 230,
      roundBet: 40,
      roundPayout: 100,
      netChange: 60,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 13 },
        { design: 'SPADE', value: 12 },
        { design: 'HEART', value: 5 },
      ],
      handName: 'highcard',
      isWinner: true,
    },
    {
      id: 1,
      isHuman: false,
      chips: 170,
      roundBet: 40,
      roundPayout: 0,
      netChange: -40,
      folded: false,
      out: false,
      cardCount: 3,
      cards: [
        { design: 'HEART', value: 4 },
        { design: 'CLOVER', value: 3 },
        { design: 'DIAMOND', value: 2 },
      ],
      handName: 'highcard',
      isWinner: false,
    },
    {
      id: 2,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: true,
      out: false,
      cardCount: 3,
      cards: [],
      isWinner: false,
    },
    {
      id: 3,
      isHuman: false,
      chips: 190,
      roundBet: 10,
      roundPayout: 0,
      netChange: -10,
      folded: true,
      out: false,
      cardCount: 3,
      cards: [],
      isWinner: false,
    },
  ],
});
const gameEndState = makeBouillotteState({
  phase: 1,
  isHumanTurn: false,
  gameEndFlag: true,
  matchWinnerIdx: 0,
  winnerIdx: 0,
  result: 1,
  message: 'ゲーム終了！ あなたの勝利です！',
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(bettingState);
});

describe('BouillottePage', () => {
  it('sends the configured GUI reset arguments from CLI', async () => {
    renderWithProviders(<BouillottePage />);
    await screen.findByRole('button', { name: /CLI/i });
    fireEvent.change(document.getElementById('playerCount') as HTMLSelectElement, { target: { value: '3' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    const prompt = await screen.findByRole('textbox');
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 3,
        ante: 10,
        startingChips: 200,
        targetRounds: 10,
      }),
    );
  });
  it('merges a CLI setting change with the other config and reflects it in the panel', async () => {
    renderWithProviders(<BouillottePage />);
    await screen.findByRole('button', { name: /CLI/i });
    mockExec.mockClear();
    mockExec.mockResolvedValueOnce(bettingState);
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    const prompt = await screen.findByRole('textbox');
    fireEvent.change(prompt, { target: { value: 'sp 3' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 3,
        ante: 10,
        startingChips: 200,
        targetRounds: 10,
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: /GUI/i }));
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();
  });
  it('shows the human turn instruction once', async () => {
    mockExec.mockResolvedValue(
      makeBouillotteState({ message: 'あなたの番です — コール・レイズ（ヴィ）・フォールドを選んでください。' }),
    );
    renderWithProviders(<BouillottePage />);
    expect(
      await screen.findAllByText('あなたの番です — コール・レイズ（ヴィ）・フォールドを選んでください。'),
    ).toHaveLength(1);
  });

  it('keeps the player hand name on one line', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getAllByText(/ハイカード/, { selector: 'span' }).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/ハイカード/, { selector: 'span' })[0].className).toContain('whitespace-nowrap');
  });

  it('shows the configured target rounds', async () => {
    for (const { targetRounds, text } of [
      { targetRounds: 4, text: 'ラウンド 1 / 4' },
      { targetRounds: 12, text: 'ラウンド 1 / 12' },
    ]) {
      mockExec.mockResolvedValueOnce(
        makeBouillotteState({ config: { ...makeBouillotteState().config, targetRounds } }),
      );
      const { unmount } = renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());
      unmount();
    }
  });

  it('shows the human round bet, payout, and net result', async () => {
    mockExec.mockResolvedValueOnce(resultState);
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByTestId('bouillotte-human-round-result')).toBeInTheDocument());
    expect(screen.getByText('あなたの賭け: 40 · 払戻: 100 · 差引: +60')).toBeInTheDocument();
  });

  it('explains that a folded human receives no payout', async () => {
    mockExec.mockResolvedValueOnce(
      makeBouillotteState({
        phase: 1,
        winnerIdx: 1,
        players: makeBouillotteState().players.map((p) =>
          p.isHuman
            ? { ...p, roundBet: 10, roundPayout: 0, netChange: -10, folded: true }
            : { ...p, roundBet: 10, isWinner: p.id === 1 },
        ),
      }),
    );
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByText('あなたの賭け: 10 · 払戻: 0 · 差引: -10')).toBeInTheDocument());
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BouillottePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with the default config', async () => {
    renderWithProviders(<BouillottePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 4,
        ante: 10,
        startingChips: 200,
        targetRounds: 10,
      }),
    );
  });

  it('shows the betting action buttons on the human betting turn', async () => {
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /レイズ／ヴィ/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド（降りる）' })).toBeInTheDocument();
  });

  it('dispatches bet call when the Call button is clicked', async () => {
    renderWithProviders(<BouillottePage />);
    const btn = await screen.findByRole('button', { name: /^コール(?:\s|$)/ });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'call'));
  });

  it('dispatches bet raise when the Raise button is clicked', async () => {
    renderWithProviders(<BouillottePage />);
    const btn = await screen.findByRole('button', { name: /レイズ／ヴィ/ });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'raise'));
  });

  it('dispatches bet fold when the Fold button is clicked', async () => {
    renderWithProviders(<BouillottePage />);
    const btn = await screen.findByRole('button', { name: 'フォールド（降りる）' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'fold'));
  });

  it('hides action buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /リセット|ゲームをリセット/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^コール(?:\s|$)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'フォールド（降りる）' })).not.toBeInTheDocument();
  });

  it('hides the raise button when raising is not allowed', async () => {
    mockExec.mockResolvedValue(makeBouillotteState({ phase: 0, isHumanTurn: true, canRaise: false }));
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /レイズ／ヴィ/ })).not.toBeInTheDocument();
  });

  it('shows the next-round button at the result phase and dispatches nextround', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BouillottePage />);
    const btn = await screen.findByRole('button', { name: '次のラウンド' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('hides betting buttons on the result phase', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^コール(?:\s|$)/ })).not.toBeInTheDocument();
  });

  it('renders the game-end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BouillottePage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！ あなたの勝利です！')).toBeInTheDocument());
  });

  // **サーバー由来の retourneMatch でリングが付く (#6494)。**
  // クライアント側の analyzeRetourneMatch を消したので、state.retourneMatch を
  // 直接読むことでリングが付くことを確認する。
  describe('retourneMatch ring and note (server-driven)', () => {
    it('highlights hand cards listed in state.retourneMatch.matchingIndices', async () => {
      // デフォルト: retourneMatch.matchingIndices = [0] → 手札 0 のみリング
      renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
      expect(screen.getByTestId('hand-card-0').className).toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-1').className).not.toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-2').className).not.toContain('ring-ds-accent');
      // ルトゥルヌ自体も一致あるときリング。
      expect(screen.getByTestId('retourne-card').className).toContain('ring-ds-accent');
      // 1 枚だけ一致: noteKey = "" → ノートなし。
      expect(screen.queryByTestId('retourne-note')).not.toBeInTheDocument();
    });

    it('shows the brelan favori note when server sends noteKey "favori"', async () => {
      // サーバーが matchingIndices=[0,1], noteKey="favori" を返す場合。
      const favoriState = makeBouillotteState({
        phase: 0,
        isHumanTurn: true,
        retourne: { design: 'DIAMOND', value: 12 },
        players: [
          {
            id: 0,
            isHuman: true,
            chips: 190,
            roundBet: 10,
            roundPayout: 0,
            netChange: -10,
            folded: false,
            out: false,
            cardCount: 3,
            cards: [
              { design: 'SPADE', value: 12 },
              { design: 'HEART', value: 12 },
              { design: 'CLOVER', value: 8 },
            ],
            handName: 'brelan',
            isWinner: false,
          },
          ...bettingState.players.slice(1),
        ],
        retourneMatch: { matchingIndices: [0, 1], noteKey: 'favori' },
      });
      mockExec.mockResolvedValue(favoriState);
      renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByTestId('retourne-note')).toBeInTheDocument());
      expect(screen.getByTestId('retourne-note').textContent).toContain('ブルラン・ファヴォリ');
      expect(screen.getByTestId('hand-card-0').className).toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-1').className).toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-2').className).not.toContain('ring-ds-accent');
    });

    it('shows the carre note when server sends noteKey "carre"', async () => {
      const carreState = makeBouillotteState({
        retourneMatch: { matchingIndices: [0, 1, 2], noteKey: 'carre' },
      });
      mockExec.mockResolvedValue(carreState);
      renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByTestId('retourne-note')).toBeInTheDocument());
      expect(screen.getByTestId('retourne-note').textContent).toContain('カレ');
      expect(screen.getByTestId('hand-card-0').className).toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-1').className).toContain('ring-ds-accent');
      expect(screen.getByTestId('hand-card-2').className).toContain('ring-ds-accent');
    });

    it('does not highlight any card when server sends empty matchingIndices', async () => {
      const noMatchState = makeBouillotteState({
        retourneMatch: { matchingIndices: [], noteKey: '' },
      });
      mockExec.mockResolvedValue(noMatchState);
      renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
      expect(screen.getByTestId('hand-card-0').className).not.toContain('ring-ds-accent');
      expect(screen.getByTestId('retourne-card').className).not.toContain('ring-ds-accent');
      expect(screen.queryByTestId('retourne-note')).not.toBeInTheDocument();
    });

    it('shows no note when server sends noteKey ""', async () => {
      // noteKey が空文字の場合ノートは出ない。
      const oneMatchState = makeBouillotteState({
        retourneMatch: { matchingIndices: [0], noteKey: '' },
      });
      mockExec.mockResolvedValue(oneMatchState);
      renderWithProviders(<BouillottePage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());
      expect(screen.queryByTestId('retourne-note')).not.toBeInTheDocument();
    });
  });

  it('shows the pot odds and call amount when chips are owed to call', async () => {
    // pot 40, currentBet 20, human roundBet 10 -> call 10 into pot 40:
    // odds 10 / (40 + 10) = 20%, ratio 40:10 -> 4:1.
    const oddsState = makeBouillotteState({
      phase: 0,
      isHumanTurn: true,
      canRaise: true,
      pot: 40,
      currentBet: 20,
    });
    mockExec.mockResolvedValue(oddsState);
    renderWithProviders(<BouillottePage />);
    const odds = await screen.findByTestId('bouillotte-pot-odds');
    expect(odds.textContent).toContain('20%');
    expect(odds.textContent).toContain('4:1');
    // The Call button spells out the required amount.
    expect(screen.getByRole('button', { name: 'コール（10）' })).toBeInTheDocument();
  });

  it('shows the free-check state when nothing is owed to call', async () => {
    // Default betting state: currentBet 10 equals the human's roundBet 10 -> call 0.
    renderWithProviders(<BouillottePage />);
    const odds = await screen.findByTestId('bouillotte-pot-odds');
    expect(odds.textContent).toContain('コール不要');
    // With nothing owed the Call button shows the plain label (no amount).
    expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument();
  });

  // **レイズが消えた理由を書く。**回数上限とチップ不足を区別できないと、
  // 突然選択肢を奪われたように見える (#4924)。
  describe('raise cap readout', () => {
    it('announces raise availability changes through a persistent live region', async () => {
      mockExec.mockResolvedValue(
        makeBouillotteState({ phase: 0, isHumanTurn: true, canRaise: false, raiseCount: 3, maxRaises: 3 }),
      );
      renderWithProviders(<BouillottePage />);
      const announcement = await screen.findByTestId('bouillotte-raise-announcement');
      expect(announcement).toHaveAttribute('aria-live', 'polite');
      expect(announcement).toHaveTextContent('レイズ上限（3回）に達しました');
    });

    it('keeps the live region mounted when it is not the human betting turn', async () => {
      mockExec.mockResolvedValue(cpuTurnState);
      renderWithProviders(<BouillottePage />);
      expect(await screen.findByTestId('bouillotte-raise-announcement')).toBeInTheDocument();
    });

    it('shows the current count against the cap while raising is still open', async () => {
      mockExec.mockResolvedValue(
        makeBouillotteState({ phase: 0, isHumanTurn: true, canRaise: true, raiseCount: 1, maxRaises: 3 }),
      );
      renderWithProviders(<BouillottePage />);
      const readout = await screen.findByTestId('bouillotte-raise-count');
      expect(readout).toHaveTextContent('レイズ 1/3回');
      expect(readout).not.toHaveTextContent('上限');
    });

    // **枚数不足も理由として区別する。**上限に達していないのに押せないとき、
    // 「レイズ 1/3回」とだけ出すと「まだできる」と読めてしまう（レビュー指摘）。
    it('says the chips are short when the cap is not the reason', async () => {
      mockExec.mockResolvedValue(
        makeBouillotteState({
          phase: 0,
          isHumanTurn: true,
          canRaise: false,
          raiseCount: 1,
          maxRaises: 3,
          currentBet: 10,
          ante: 5,
          players: [
            { ...makeBouillotteState().players[0], isHuman: true, chips: 3, roundBet: 0 },
            ...makeBouillotteState().players.slice(1),
          ],
        }),
      );
      renderWithProviders(<BouillottePage />);
      const readout = await screen.findByTestId('bouillotte-raise-count');
      expect(readout).toHaveTextContent('チップが足りません');
      expect(readout).not.toHaveTextContent('レイズ 1/3回');
    });

    it('says the cap was reached rather than silently dropping the button', async () => {
      mockExec.mockResolvedValue(
        makeBouillotteState({ phase: 0, isHumanTurn: true, canRaise: false, raiseCount: 3, maxRaises: 3 }),
      );
      renderWithProviders(<BouillottePage />);
      const readout = await screen.findByTestId('bouillotte-raise-count');
      expect(readout).toHaveTextContent('レイズ上限（3回）に達しました');
      // ボタン自体は消えたままでよい。理由が読めることが要点。
      expect(screen.queryByRole('button', { name: /レイズ/ })).not.toBeInTheDocument();
    });
  });

  it('renders the game message in the footer message region', async () => {
    mockExec.mockResolvedValue(makeBouillotteState({ message: 'footer placement check' }));
    renderWithProviders(<BouillottePage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage).toHaveTextContent('footer placement check');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeBouillotteState({ message: 'mobile placement check' }));
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<BouillottePage />);
      const message = await screen.findByText('mobile placement check');
      expect(message.closest('[data-testid="game-footer-message"]')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<BouillottePage />);
    expect(await screen.findByText('ベッティング', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('betting', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('applies changed settings when reset is triggered', async () => {
    renderWithProviders(<BouillottePage />);
    expect(await screen.findByText('ベッティング', { selector: 'strong' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('プレイヤー人数'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('アンティ'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('初期チップ'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('ラウンド数'), { target: { value: '20' } });

    mockExec.mockClear();
    const resetBtn = screen.getByRole('button', { name: /リセット|ゲームをリセット/ });
    fireEvent.click(resetBtn);

    const confirmBtn = await screen.findByRole('button', { name: '確認' });
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        playerCount: 3,
        ante: 20,
        startingChips: 500,
        targetRounds: 20,
      }),
    );
  });

  it('renders handLabel placeholder when human player has no cards', async () => {
    mockExec.mockResolvedValue(
      makeBouillotteState({
        players: makeBouillotteState().players.map((p) => (p.isHuman ? { ...p, cards: [] } : p)),
      }),
    );
    renderWithProviders(<BouillottePage />);
    expect(await screen.findByText('ベッティング', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('あなたの手札')).toBeInTheDocument();
    expect(screen.queryByTestId('hand-card-0')).not.toBeInTheDocument();
  });

  it('renders human cards without a hand name when handName is empty', async () => {
    mockExec.mockResolvedValue(
      makeBouillotteState({
        players: makeBouillotteState().players.map((p) => (p.isHuman ? { ...p, handName: '' } : p)),
      }),
    );
    renderWithProviders(<BouillottePage />);
    expect(await screen.findByText('ベッティング', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByTestId('hand-card-0')).toBeInTheDocument();
    // The label stands alone: no " — <hand name>" suffix when the server sends no hand name.
    expect(
      screen.getAllByText((_, el) => el?.textContent === 'あなたの手札' && el.tagName === 'DIV').length,
    ).toBeGreaterThan(0);
  });

  it('handles cpu match victory at game end', async () => {
    mockExec.mockResolvedValue(
      makeBouillotteState({
        phase: 1,
        gameEndFlag: true,
        matchWinnerIdx: 1,
        winnerIdx: 1,
        result: -1,
        message: 'CPU 1 がマッチに勝利しました！',
      }),
    );
    renderWithProviders(<BouillottePage />);
    expect(await screen.findByText('結果', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('CPU 1 がマッチに勝利しました！')).toBeInTheDocument();
    // A CPU win is not celebrated: wait past the celebration's 400ms delay before checking.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

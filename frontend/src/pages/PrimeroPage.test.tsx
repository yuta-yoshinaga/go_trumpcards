import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primeroApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makePrimeroState } from '../test/stateFactories';
import { PrimeroPage } from './PrimeroPage';

vi.mock('../api/gameApi', () => ({
  primeroApi: { exec: vi.fn() },
  actionLogApi: { primero: vi.fn() },
}));

const mockExec = vi.mocked(primeroApi.exec);
afterEach(() => localStorage.removeItem('cli-mode-primero'));

const bettingState = makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: true });
const cpuTurnState = makePrimeroState({ phase: 0, isHumanTurn: false, canRaise: false });
const resultState = makePrimeroState({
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
      roundPayout: 137,
      netChange: 97,
      folded: false,
      out: false,
      cardCount: 4,
      cards: [
        { design: 'SPADE', value: 13 },
        { design: 'HEART', value: 12 },
        { design: 'CLOVER', value: 7 },
        { design: 'DIAMOND', value: 5 },
      ],
      handName: 'primero',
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
      cardCount: 4,
      cards: [
        { design: 'HEART', value: 4 },
        { design: 'HEART', value: 3 },
        { design: 'CLOVER', value: 2 },
        { design: 'DIAMOND', value: 6 },
      ],
      handName: 'numerus',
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
      cardCount: 4,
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
      cardCount: 4,
      cards: [],
      isWinner: false,
    },
  ],
});
const gameEndState = makePrimeroState({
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

describe('PrimeroPage', () => {
  it('sends the configured GUI reset arguments from CLI', async () => {
    renderWithProviders(<PrimeroPage />);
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
    renderWithProviders(<PrimeroPage />);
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
      makePrimeroState({ message: 'あなたの番です — コール・レイズ（ヴィ）・フォールドを選んでください。' }),
    );
    renderWithProviders(<PrimeroPage />);
    expect(
      await screen.findAllByText('あなたの番です — コール・レイズ（ヴィ）・フォールドを選んでください。'),
    ).toHaveLength(1);
  });

  it('keeps the participating status on one line', async () => {
    renderWithProviders(<PrimeroPage />);
    const statuses = await screen.findAllByText('参加中');
    expect(statuses[0].className).toContain('whitespace-nowrap');
  });

  it('shows the configured target rounds', async () => {
    for (const { targetRounds, text } of [
      { targetRounds: 4, text: 'ラウンド 1 / 4' },
      { targetRounds: 12, text: 'ラウンド 1 / 12' },
    ]) {
      mockExec.mockResolvedValueOnce(makePrimeroState({ config: { ...makePrimeroState().config, targetRounds } }));
      const { unmount } = renderWithProviders(<PrimeroPage />);
      await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());
      unmount();
    }
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PrimeroPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with the default config', async () => {
    renderWithProviders(<PrimeroPage />);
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
    renderWithProviders(<PrimeroPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'レイズ（ヴィ）' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'フォールド（降りる）' })).toBeInTheDocument();
  });

  it('shows the human bet and non-negative amount needed to call in the betting controls', async () => {
    mockExec.mockResolvedValue(
      makePrimeroState({
        phase: 0,
        isHumanTurn: true,
        currentBet: 25,
        players: [
          { ...makePrimeroState().players[0], isHuman: true, roundBet: 10 },
          ...makePrimeroState().players.slice(1),
        ],
      }),
    );
    renderWithProviders(<PrimeroPage />);
    const controls = await screen.findByTestId('primero-betting-controls');
    expect(controls).toHaveTextContent('自分の賭け額: 10');
    expect(controls).toHaveTextContent('コール必要額: 15');
  });

  it('shows the amount needed to raise separately from the amount needed to call', async () => {
    mockExec.mockResolvedValue(
      makePrimeroState({
        phase: 0,
        isHumanTurn: true,
        currentBet: 25,
        players: [
          { ...makePrimeroState().players[0], isHuman: true, roundBet: 10 },
          ...makePrimeroState().players.slice(1),
        ],
      }),
    );
    renderWithProviders(<PrimeroPage />);
    const controls = await screen.findByTestId('primero-betting-controls');
    expect(controls).toHaveTextContent('コール必要額: 15');
    expect(controls).toHaveTextContent('レイズ必要額: 25');
  });

  it('shows the raise amount in English', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<PrimeroPage />);
      const controls = await screen.findByTestId('primero-betting-controls');
      expect(controls).toHaveTextContent('Amount to call: 0');
      expect(controls).toHaveTextContent('Amount to raise: 10');
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('shows zero as the amount needed to call when already matched or ahead', async () => {
    mockExec.mockResolvedValue(
      makePrimeroState({
        phase: 0,
        isHumanTurn: true,
        currentBet: 10,
        players: [
          { ...makePrimeroState().players[0], isHuman: true, roundBet: 12 },
          ...makePrimeroState().players.slice(1),
        ],
      }),
    );
    renderWithProviders(<PrimeroPage />);
    const controls = await screen.findByTestId('primero-betting-controls');
    expect(controls).toHaveTextContent('自分の賭け額: 12');
    expect(controls).toHaveTextContent('コール必要額: 0');
  });

  it('dispatches bet call when the Call button is clicked', async () => {
    renderWithProviders(<PrimeroPage />);
    const btn = await screen.findByRole('button', { name: /^コール(?:\s|$)/ });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'call'));
  });

  it('dispatches bet raise when the Raise button is clicked', async () => {
    renderWithProviders(<PrimeroPage />);
    const btn = await screen.findByRole('button', { name: 'レイズ（ヴィ）' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'raise'));
  });

  it('dispatches bet fold when the Fold button is clicked', async () => {
    renderWithProviders(<PrimeroPage />);
    const btn = await screen.findByRole('button', { name: 'フォールド（降りる）' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', 'fold'));
  });

  it('hides action buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PrimeroPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /リセット|ゲームをリセット/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^コール(?:\s|$)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'フォールド（降りる）' })).not.toBeInTheDocument();
  });

  it('hides the raise button when raising is not allowed', async () => {
    mockExec.mockResolvedValue(makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: false }));
    renderWithProviders(<PrimeroPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^コール(?:\s|$)/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'レイズ（ヴィ）' })).not.toBeInTheDocument();
    expect(screen.getByTestId('primero-player-1')).not.toHaveTextContent('払戻額:');
    expect(screen.getByTestId('primero-player-1')).not.toHaveTextContent('差引:');
  });

  it('shows the next-round button at the result phase and dispatches nextround', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    const btn = await screen.findByRole('button', { name: '次のラウンド' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('hides betting buttons on the result phase', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^コール(?:\s|$)/ })).not.toBeInTheDocument();
  });

  it('shows the human round bet, actual payout, and net result', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    const result = await screen.findByTestId('primero-player-0');
    expect(result).toHaveTextContent('賭け: 40');
    expect(result).toHaveTextContent('払戻額: 137');
    expect(result).toHaveTextContent('差引: +97');
  });

  it('shows payout and net change for every player only during results', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    const cpuWinner = await screen.findByTestId('primero-player-1');
    expect(cpuWinner).toHaveTextContent('払戻額: 0');
    expect(cpuWinner).toHaveTextContent('差引: -40');
    expect(screen.getByTestId('primero-player-0')).toHaveTextContent('払戻額: 137');
    expect(screen.getByTestId('primero-player-2')).toHaveTextContent('差引: -10');
  });

  it('shows no payout and a loss equal to the bet for a folded human', async () => {
    mockExec.mockResolvedValue(
      makePrimeroState({
        phase: 1,
        winnerIdx: 1,
        players: [
          {
            ...makePrimeroState().players[0],
            isHuman: true,
            roundBet: 25,
            roundPayout: 0,
            netChange: -25,
            folded: true,
          },
          { ...makePrimeroState().players[1], isWinner: true, roundBet: 25, roundPayout: 100, netChange: 75 },
          ...makePrimeroState().players.slice(2),
        ],
      }),
    );
    renderWithProviders(<PrimeroPage />);
    const result = await screen.findByTestId('primero-player-0');
    expect(result).toHaveTextContent('賭け: 25');
    expect(result).toHaveTextContent('払戻額: 0');
    expect(result).toHaveTextContent('差引: -25');
  });

  it('shows the settlement labels in English', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue(resultState);
      renderWithProviders(<PrimeroPage />);
      const result = await screen.findByTestId('primero-player-0');
      expect(result).toHaveTextContent('Bet: 40');
      expect(result).toHaveTextContent('Payout: 137');
      expect(result).toHaveTextContent('Net: +97');
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('renders the game-end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PrimeroPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！ あなたの勝利です！')).toBeInTheDocument());
  });

  it('marks player states with a colour-independent icon and a status aria-label', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    const winner = await screen.findByTestId('primero-player-0');
    // Winner: crown glyph + status in the row aria-label.
    expect(winner).toHaveTextContent('👑');
    expect(winner).toHaveAttribute('aria-label', expect.stringContaining('勝者'));
    // Folded player: × glyph + status.
    const folded = screen.getByTestId('primero-player-2');
    expect(folded).toHaveTextContent('×');
    expect(folded).toHaveAttribute('aria-label', expect.stringContaining('降りた'));
  });

  it('renders the hand-ranking legend with all four categories in strength order', async () => {
    mockExec.mockResolvedValue(bettingState);
    renderWithProviders(<PrimeroPage />);
    const legend = await screen.findByTestId('primero-hand-legend');
    expect(legend).toHaveTextContent('役の一覧（強い順）');
    // All four Primero hand categories, strongest first.
    expect(screen.getByTestId('primero-hand-legend-row-fluxus')).toBeInTheDocument();
    expect(screen.getByTestId('primero-hand-legend-row-supremus')).toBeInTheDocument();
    expect(screen.getByTestId('primero-hand-legend-row-primero')).toBeInTheDocument();
    expect(screen.getByTestId('primero-hand-legend-row-numerus')).toBeInTheDocument();
  });

  it('highlights the human current hand inside the legend', async () => {
    mockExec.mockResolvedValue(resultState);
    renderWithProviders(<PrimeroPage />);
    // The human hand in resultState is "primero".
    const currentRow = await screen.findByTestId('primero-hand-legend-row-primero');
    expect(currentRow).toHaveAttribute('aria-current', 'true');
    expect(currentRow).toHaveTextContent('現在の役');
    // A non-matching row is not marked current.
    expect(screen.getByTestId('primero-hand-legend-row-fluxus')).not.toHaveAttribute('aria-current');
  });

  // **レイズが消えた理由を書く。**回数上限とチップ不足を区別できないと、
  // 突然選択肢を奪われたように見える (#4925)。
  describe('raise cap readout', () => {
    it('shows the current count against the cap while raising is still open', async () => {
      mockExec.mockResolvedValue(
        makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: true, raiseCount: 1, maxRaises: 3 }),
      );
      renderWithProviders(<PrimeroPage />);
      const readout = await screen.findByTestId('primero-raise-count');
      expect(readout).toHaveTextContent('レイズ 1/3回');
      expect(readout).not.toHaveTextContent('上限');
    });

    // **枚数不足も理由として区別する。**上限に達していないのに押せないとき、
    // 「レイズ 1/3回」とだけ出すと「まだできる」と読めてしまう（レビュー指摘）。
    it('says the chips are short when the cap is not the reason', async () => {
      mockExec.mockResolvedValue(
        makePrimeroState({
          phase: 0,
          isHumanTurn: true,
          canRaise: false,
          raiseCount: 1,
          maxRaises: 3,
          currentBet: 10,
          ante: 5,
          players: [
            { ...makePrimeroState().players[0], isHuman: true, chips: 3, roundBet: 0 },
            ...makePrimeroState().players.slice(1),
          ],
        }),
      );
      renderWithProviders(<PrimeroPage />);
      const readout = await screen.findByTestId('primero-raise-count');
      expect(readout).toHaveTextContent('チップが足りません');
      expect(readout).not.toHaveTextContent('レイズ 1/3回');
    });

    it('says the cap was reached rather than silently dropping the button', async () => {
      mockExec.mockResolvedValue(
        makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: false, raiseCount: 3, maxRaises: 3 }),
      );
      renderWithProviders(<PrimeroPage />);
      const readout = await screen.findByTestId('primero-raise-count');
      expect(readout).toHaveTextContent('レイズ上限（3回）に達しました');
      // ボタン自体は消えたままでよい。理由が読めることが要点。
      expect(screen.queryByRole('button', { name: /レイズ/ })).not.toBeInTheDocument();
    });
  });

  // **選択肢が消えた理由は、消えた瞬間に伝わらないと意味がない。**文言自体は
  // #4925 で入っているので、ここで見るのは「その文言が読み上げ対象の中にある」
  // ことだけ (#6495)。
  it('announces the reason the raise button went away', async () => {
    const cases: Array<[string, ReturnType<typeof makePrimeroState>]> = [
      ['レイズ 1/3回', makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: true, raiseCount: 1, maxRaises: 3 })],
      [
        'レイズ上限（3回）に達しました',
        makePrimeroState({ phase: 0, isHumanTurn: true, canRaise: false, raiseCount: 3, maxRaises: 3 }),
      ],
      [
        'チップが足りません',
        makePrimeroState({
          phase: 0,
          isHumanTurn: true,
          canRaise: false,
          raiseCount: 1,
          maxRaises: 3,
          currentBet: 10,
          ante: 5,
          players: [
            { ...makePrimeroState().players[0], isHuman: true, chips: 3, roundBet: 0 },
            ...makePrimeroState().players.slice(1),
          ],
        }),
      ],
    ];

    for (const [text, state] of cases) {
      mockExec.mockResolvedValue(state);
      const { container, unmount } = renderWithProviders(<PrimeroPage />);
      await screen.findByRole('button', { name: /^コール(?:\s|$)/ });
      // 読み上げ対象そのものを掴む ── 別の live region に同じ文字列があっても
      // 通ってしまう「どれかに入っている」式の表明にはしない。
      const live = container.querySelector('[data-testid="primero-raise-count"][aria-live="polite"]');
      expect(live).not.toBeNull();
      expect(live).toHaveAttribute('role', 'status');
      expect(live).toHaveTextContent(text);
      unmount();
    }
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<PrimeroPage />);
    expect(await screen.findByText('ベッティング', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('betting', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

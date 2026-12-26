import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { preferenceApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makePreferenceState } from '../test/stateFactories';
import { PreferenceContract } from '../types/phases';
import { PreferencePage } from './PreferencePage';

vi.mock('../api/gameApi', () => ({
  preferenceApi: { exec: vi.fn() },
  actionLogApi: { preference: vi.fn() },
}));

const mockExec = vi.mocked(preferenceApi.exec);

// Default fixture: a human bid turn (bid phase).
const bidPhaseState = makePreferenceState();
// A human play turn with the human as declarer (so the play control is shown).
const playPhaseState = makePreferenceState({
  phase: 1,
  declarerIdx: 0,
  contract: 1,
  trumpSuit: 3,
  isHumanBidTurn: false,
  isHumanTurn: true,
  playableIndices: [0, 1, 2],
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 10,
      cards: [
        { design: 'HEART', value: 12 },
        { design: 'HEART', value: 13 },
        { design: 'SPADE', value: 1 },
      ],
      trickCount: 0,
      score: 0,
      isDeclarer: true,
    },
    { id: 1, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isDeclarer: false },
    { id: 2, isHuman: false, cardCount: 10, cards: [], trickCount: 0, score: 0, isDeclarer: false },
  ],
});
const cpuTurnState = makePreferenceState({
  phase: 1,
  declarerIdx: 1,
  isHumanBidTurn: false,
  isHumanTurn: false,
  currentPlayerIdx: 1,
});
const trickEndState = makePreferenceState({
  phase: 2,
  isHumanBidTurn: false,
  leadPlayerIdx: 2,
  currentTrick: [
    { playerIdx: 0, card: { design: 'HEART', value: 9 } },
    { playerIdx: 1, card: { design: 'HEART', value: 10 } },
    { playerIdx: 2, card: { design: 'HEART', value: 1 } },
  ],
});
const roundEndState = makePreferenceState({
  phase: 3,
  isHumanBidTurn: false,
  roundTricks: [6, 2, 2],
  scoreBreakdown: [
    { declarerContract: 120, defendingContract: 0 },
    { declarerContract: 0, defendingContract: -40 },
    { declarerContract: 0, defendingContract: -40 },
  ],
});
const gameEndState = makePreferenceState({
  phase: 4,
  isHumanBidTurn: false,
  gameEndFlag: true,
  winnerPlayer: 0,
  message: 'ゲーム終了！ あなたの勝ち！',
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(bidPhaseState);
});

afterEach(() => localStorage.removeItem('cli-mode-preference'));

describe('PreferencePage', () => {
  it('preserves GUI and CLI settings across CLI reset', async () => {
    renderWithProviders(<PreferencePage />);
    fireEvent.change(await screen.findByRole('combobox', { name: '目標ポイント' }), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'sd 2' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, targetPoints: 40 } }),
    );
    mockExec.mockClear();
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, targetPoints: 40 } }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByRole('combobox', { name: 'CPU難易度' })).toHaveValue('2');
  });

  it('keeps each status item unbroken in the wrapping status row', async () => {
    renderWithProviders(<PreferencePage />);
    const row = await screen.findByText(/ラウンド/).then((el) => el.closest('[data-tutorial="preference-info"]'));
    expect(row).toHaveClass('flex', 'flex-wrap');
    expect(row?.querySelectorAll('span.whitespace-nowrap')).toHaveLength(4);
  });

  it('shows per-round scores and cumulative totals by player', async () => {
    mockExec.mockResolvedValue(
      makePreferenceState({
        scoreHistory: [
          { roundNumber: 1, roundScores: [6, 0, 0], cumulativeScores: [6, 0, 0] },
          { roundNumber: 2, roundScores: [0, 7, 7], cumulativeScores: [6, 7, 7] },
        ],
      }),
    );
    renderWithProviders(<PreferencePage />);
    expect(await screen.findByRole('region', { name: '得点履歴' })).toBeInTheDocument();
    expect(screen.getByText('6（累計 6）')).toBeInTheDocument();
    expect(screen.getAllByText('7（累計 7）')).toHaveLength(2);
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PreferencePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with the default config', async () => {
    renderWithProviders(<PreferencePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: { cpuDifficulty: 1, targetPoints: 30 },
      }),
    );
  });

  it('shows bid buttons on a human bid turn', async () => {
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByTestId('bid-0')).toBeInTheDocument());
    expect(screen.getByTestId('bid-1')).toBeInTheDocument();
    expect(screen.getByTestId('bid-2')).toBeInTheDocument();
    expect(screen.getByTestId('bid-3')).toBeInTheDocument();
    expect(screen.getByTestId('bid-4')).toBeInTheDocument();
  });

  it('dispatches a bid when a bid button is clicked', async () => {
    renderWithProviders(<PreferencePage />);
    const bidSix = await screen.findByTestId('bid-1');
    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(bidSix);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', { bid: 1 }));
  });

  it('disables bids that do not beat the current highest bid', async () => {
    mockExec.mockResolvedValue(makePreferenceState({ bids: [2, 0, 0] }));
    renderWithProviders(<PreferencePage />);
    // Highest bid is 2 (Misère): Six (1) and Misère (2) are disabled; Seven (3), Eight (4), Pass (0) enabled.
    await waitFor(() => expect(screen.getByTestId('bid-1')).toBeDisabled());
    expect(screen.getByTestId('bid-2')).toBeDisabled();
    expect(screen.getByTestId('bid-3')).toBeEnabled();
    expect(screen.getByTestId('bid-4')).toBeEnabled();
    expect(screen.getByTestId('bid-0')).toBeEnabled();
  });

  it('shows the current highest bid (none when no one has bid)', async () => {
    renderWithProviders(<PreferencePage />);
    const banner = await screen.findByTestId('preference-highest-bid');
    expect(banner).toHaveTextContent('なし');
  });

  it('shows each player as unbid, passed, or holding their bid only during bidding', async () => {
    mockExec.mockResolvedValue(
      makePreferenceState({
        bids: [0, 0, 3],
        bidDone: [false, true, true],
      }),
    );
    const { unmount } = renderWithProviders(<PreferencePage />);
    expect(await screen.findByTestId('preference-player-bid-0')).toHaveTextContent('未入札');
    expect(screen.getByTestId('preference-player-bid-1')).toHaveTextContent('パス');
    expect(screen.getByTestId('preference-player-bid-2')).toHaveTextContent('セブン');

    unmount();
    mockExec.mockResolvedValue(makePreferenceState({ phase: 1, bidDone: [true, true, true], bids: [0, 0, 3] }));
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.queryByTestId('preference-player-bid-0')).not.toBeInTheDocument());
  });

  it('names the current highest bid once someone has bid', async () => {
    mockExec.mockResolvedValue(makePreferenceState({ bids: [2, 0, 0] }));
    renderWithProviders(<PreferencePage />);
    const banner = await screen.findByTestId('preference-highest-bid');
    expect(banner).toHaveTextContent('ミゼール');
  });

  it('explains via tooltip and aria-label why a too-low bid is disabled', async () => {
    mockExec.mockResolvedValue(makePreferenceState({ bids: [2, 0, 0] }));
    renderWithProviders(<PreferencePage />);
    const six = await screen.findByTestId('bid-1');
    expect(six.closest('span')).toHaveAttribute('title', '現在の最高入札を上回る必要があります');
    // The button name itself carries the reason for SR users.
    expect(six).toHaveAttribute('aria-label', 'シックス — 現在の最高入札を上回る必要があります');
  });

  it('marks the Misère bid as a special contract with a described risk', async () => {
    renderWithProviders(<PreferencePage />);
    const misere = await screen.findByTestId('bid-2');
    expect(misere).toHaveTextContent('特殊');
    // The risk explanation is available to screen readers via aria-describedby.
    expect(misere).toHaveAttribute('aria-describedby', 'preference-misere-desc');
    expect(document.getElementById('preference-misere-desc')).toHaveTextContent(/ミゼール/);
  });

  it('renders the play phase with the human cards and the declarer badge', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => {
      expect(screen.getByAltText('♥ Q')).toBeInTheDocument();
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
    });
    expect(screen.getByText('宣言者')).toBeInTheDocument();
  });

  it('does not show the play button or bid buttons on a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-0')).not.toBeInTheDocument();
  });

  it('renders trick end with the next trick button', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
    expect(screen.getByTestId('trick-winner-badge')).toHaveTextContent('勝者');
    expect(screen.getByTestId('trick-display-cards').querySelector('[data-trick-winner="true"]')).toBeInTheDocument();
    expect(screen.getByTestId('trick-lead-suit')).toHaveTextContent('リードスート: ハート');
  });

  it('shows the lead suit in English and hides it when the trick is empty', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue(trickEndState);
      const { unmount } = renderWithProviders(<PreferencePage />);
      expect(await screen.findByTestId('trick-lead-suit')).toHaveTextContent('Led suit: Heart');

      unmount();
      mockExec.mockResolvedValue(makePreferenceState());
      renderWithProviders(<PreferencePage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(screen.queryByTestId('trick-lead-suit')).not.toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('does not show a winner during ordinary play', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByAltText('♥ Q')).toBeInTheDocument());
    expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument();
  });

  it('renders round end with the next round button and the round result', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    expect(screen.getByText('ラウンド結果')).toBeInTheDocument();
    expect(screen.getByTestId('preference-score-breakdown-0')).toHaveTextContent('宣言者契約: 120');
    expect(screen.getByTestId('preference-score-breakdown-1')).toHaveTextContent('防御側契約: −40');
    expect(screen.getByTestId('preference-score-breakdown-2')).toHaveTextContent('防御側契約: −40');
  });

  it('does not show score breakdown during play', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByTestId('preference-contract-progress')).toBeInTheDocument());
    expect(screen.queryByTestId('preference-score-breakdown-0')).not.toBeInTheDocument();
  });

  it('renders the game end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！ あなたの勝ち！')).toBeInTheDocument());
  });

  // A play-phase state where CPU 1 is the declarer with the given contract and trick progress.
  const declarerProgressState = (contract: number, tricksWon: number, cardsLeft: number) =>
    makePreferenceState({
      phase: 1,
      declarerIdx: 1,
      contract,
      trumpSuit: 3,
      isHumanBidTurn: false,
      isHumanTurn: false,
      currentPlayerIdx: 0,
      players: [
        { id: 0, isHuman: true, cardCount: cardsLeft, cards: [], trickCount: 0, score: 0, isDeclarer: false },
        {
          id: 1,
          isHuman: false,
          cardCount: cardsLeft,
          cards: [],
          trickCount: tricksWon,
          score: 0,
          isDeclarer: true,
        },
        { id: 2, isHuman: false, cardCount: cardsLeft, cards: [], trickCount: 0, score: 0, isDeclarer: false },
      ],
    });

  it('shows in-progress contract progress with the target', async () => {
    // Six (needs 6), 4 won with 3 tricks left → reachable, still in progress.
    mockExec.mockResolvedValue(declarerProgressState(1, 4, 3));
    renderWithProviders(<PreferencePage />);
    const readout = await screen.findByTestId('preference-contract-progress');
    expect(readout).toHaveTextContent('4 / 6');
    expect(readout).toHaveClass('text-ds-warning');
    expect(readout).not.toHaveTextContent('達成');
    expect(readout).not.toHaveTextContent('失敗確定');
  });

  it('shows the contract as made once the target is reached', async () => {
    // Six (needs 6), 6 won with 0 left → made.
    mockExec.mockResolvedValue(declarerProgressState(1, 6, 0));
    renderWithProviders(<PreferencePage />);
    const readout = await screen.findByTestId('preference-contract-progress');
    expect(readout).toHaveTextContent('6 / 6');
    expect(readout).toHaveTextContent('達成');
    expect(readout).toHaveClass('text-ds-success');
  });

  it('shows failure once the target becomes unreachable', async () => {
    // Eight (needs 8), 2 won with 3 left → 2+3 < 8, failure certain.
    mockExec.mockResolvedValue(declarerProgressState(4, 2, 3));
    renderWithProviders(<PreferencePage />);
    const readout = await screen.findByTestId('preference-contract-progress');
    expect(readout).toHaveTextContent('2 / 8');
    expect(readout).toHaveTextContent('失敗確定');
    expect(readout).toHaveClass('text-ds-error-text');
  });

  it('flags Misère failure the instant the declarer wins a trick', async () => {
    // Misère (target 0), 1 trick won → immediate failure.
    mockExec.mockResolvedValue(declarerProgressState(2, 1, 5));
    renderWithProviders(<PreferencePage />);
    const readout = await screen.findByTestId('preference-contract-progress');
    expect(readout).toHaveTextContent('ミゼール');
    expect(readout).toHaveTextContent('失敗確定');
    expect(readout).toHaveClass('text-ds-error-text');
  });

  it('does not show contract progress before a declarer is decided', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('preference-contract-progress')).not.toBeInTheDocument();
  });

  // **押していない人にヒントを見せない。**#4483 以降 `Output()` が毎回
  // ヒントを載せるので、`state.hint` だけを見て描画すると常時表示になる (#4605)。
  // #5652: 切り札はプレイヤーが選ぶのではなく、契約が決まった瞬間に宣言者の最長
  // スートへ自動設定される (Preference.go の resolveBidding)。切り札選択ボタンを
  // 持つ Knockout Whist と並べると、初見では「いつ選んだのか」が分からない。
  it('explains that the trump suit was chosen automatically', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<PreferencePage />);

    expect(await screen.findByTestId('preference-trump-note')).toHaveTextContent('最長スート');
  });

  // **ミゼールには切り札が無い** (domain は trumpSuit=0 にする)。自動決定の説明を
  // 出すと、ありもしない切り札があるように読める。
  it('says nothing about trump selection for a misere contract', async () => {
    mockExec.mockResolvedValue(
      makePreferenceState({ ...playPhaseState, contract: PreferenceContract.MISERE, trumpSuit: 0 }),
    );
    renderWithProviders(<PreferencePage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('preference-trump-note')).not.toBeInTheDocument();
  });

  it('says nothing before a contract is settled', async () => {
    mockExec.mockResolvedValue(
      makePreferenceState({ ...playPhaseState, declarerIdx: -1, contract: PreferenceContract.PASS }),
    );
    renderWithProviders(<PreferencePage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('preference-trump-note')).not.toBeInTheDocument();
  });

  it('renders no hint banner when the hint was not requested', async () => {
    mockExec.mockResolvedValue({ ...bidPhaseState, hint: { cardIndices: [0], reason: 'x' } });
    renderWithProviders(<PreferencePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    // バナーは推奨札の位置を `([0])` の形で含む。トグルのラベル (「ヒント表示」)
    // と紛れないよう、そこで判定する。
    expect(screen.queryByText(/\(\[0\]\)/)).not.toBeInTheDocument();
  });

  // **押したときは出る。**押していない側だけを見ていると、`isRequestedHint` を
  // 定数 false にしても通ってしまう。真の分岐も踏んでおく。
  it('renders the hint banner once the hint was requested', async () => {
    mockExec.mockResolvedValue({
      ...bidPhaseState,
      hint: { cardIndices: [0], reason: 'x' },
      messageCode: 'preference.hintRequested',
    });
    renderWithProviders(<PreferencePage />);
    expect(await screen.findByText(/\(\[0\]\)/)).toBeInTheDocument();
  });

  it('names who holds the highest bid', async () => {
    localStorage.clear();
    mockExec.mockReset();
    // With no bid yet the line says so, without empty brackets.
    mockExec.mockResolvedValue(bidPhaseState);
    const { unmount } = renderWithProviders(<PreferencePage />);
    const empty = await screen.findByTestId('preference-highest-bid');
    expect(empty.textContent).not.toMatch(/[（(]\s*[）)]/);
    unmount();

    // Once someone has bid, the contract alone does not say who to outbid.
    mockExec.mockResolvedValue(makePreferenceState({ bids: [0, 2, 0] }));
    renderWithProviders(<PreferencePage />);
    // Assert the actual name, not merely "something in brackets": dropping the
    // interpolation leaves the literal {{player}}, which a loose pattern accepts.
    await waitFor(() => expect(screen.getByTestId('preference-highest-bid').textContent).toContain('CPU 1'));
  });
});

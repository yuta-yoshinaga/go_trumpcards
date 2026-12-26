import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trucoApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, TrucoResponse } from '../types/card';
import { cardAlt } from '../utils/cardAlt';
import { TrucoPage } from './TrucoPage';

vi.mock('../api/gameApi', () => ({
  trucoApi: { exec: vi.fn() },
  actionLogApi: { truco: vi.fn() },
}));

const mockExec = vi.mocked(trucoApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<TrucoResponse> = {}): TrucoResponse {
  return {
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 3,
        cards: [card('SPADE', 1), card('HEART', 5), card('DIAMOND', 11)],
        trickCount: 0,
      },
      { id: 1, isHuman: false, cardCount: 3, cards: [], trickCount: 0 },
    ],
    phase: 0,
    handNumber: 1,
    trickNumber: 1,
    currentPlayerIdx: 0,
    responderIdx: -1,
    currentTrick: [],
    trickResults: [],
    leadPlayerIdx: 0,
    manoIdx: 1,
    dealerIdx: 0,
    handStake: 1,
    acceptedLevel: 0,
    pendingLevel: 0,
    trucoCallerIdx: -1,
    canDeclareTruco: true,
    matchTarget: 15,
    matchPoints: [0, 0],
    handWinnerIdx: -1,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    config: { matchTarget: 15 },
    ...overrides,
  };
}

beforeEach(() => {
  mockExec.mockResolvedValue(makeState());
});

afterEach(() => localStorage.removeItem('cli-mode-truco'));

describe('TrucoPage', () => {
  it('CLI reset keeps the selected match target', async () => {
    localStorage.removeItem('cli-mode-truco');
    renderWithProviders(<TrucoPage />);
    fireEvent.change(await screen.findByLabelText('マッチ目標点'), { target: { value: '24' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { matchTarget: 24 }));
  });
  it('shows the terminal when CLI mode is enabled', async () => {
    localStorage.removeItem('cli-mode-truco');
    renderWithProviders(<TrucoPage />);
    await screen.findByTestId('truco-primary-actions');
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    expect(screen.queryByTestId('truco-primary-actions')).not.toBeInTheDocument();
    localStorage.removeItem('cli-mode-truco');
  });

  it('renders the Truco declaration in the primary action row', async () => {
    renderWithProviders(<TrucoPage />);
    expect(await screen.findByTestId('truco-primary-actions')).toContainElement(
      screen.getByRole('button', { name: 'Truco を宣言' }),
    );
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<TrucoPage />);
    expect(await screen.findByTestId('truco-hint-toggle')).toHaveTextContent('ヒント');
    expect(screen.queryByText('hint', { exact: true })).not.toBeInTheDocument();
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
  });

  it('plays a card with number keys and declares truco with t during the play turn', async () => {
    mockExec.mockResolvedValue(makeState()); // PLAY phase, human turn, canDeclareTruco
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
    fireEvent.keyDown(document, { key: 't' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('truco'));
  });

  it('accepts and declines with a/d during the respond phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, responderIdx: 0, trucoCallerIdx: 1 }));
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'a' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
    fireEvent.keyDown(document, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('decline'));
  });

  it('ignores play/respond shortcuts outside their phases', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true })); // GAME_END
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    fireEvent.keyDown(document, { key: 'a' });
    fireEvent.keyDown(document, { key: 't' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('play', 0);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('accept');
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('truco');
  });

  it('renders match score and stake header', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByText(/マッチ得点/)).toBeInTheDocument());
    expect(screen.getByTestId('truco-header')).toHaveTextContent(/目標/);
    expect(screen.getByTestId('truco-mano')).toHaveClass('whitespace-nowrap');
    expect(screen.getByTestId('truco-stake')).toBeInTheDocument();
  });

  it('moves the mano badge when the mano seat changes', async () => {
    mockExec.mockResolvedValue(makeState({ manoIdx: 0 }));
    const { unmount } = renderWithProviders(<TrucoPage />);
    const mano = await screen.findByTestId('truco-mano');
    expect(mano).toHaveTextContent('先手: あなた');
    unmount();

    mockExec.mockResolvedValue(makeState({ manoIdx: 1 }));
    renderWithProviders(<TrucoPage />);
    expect(await screen.findByTestId('truco-mano')).toHaveTextContent('先手: CPU');
  });

  it('shows the dealer badge independently from mano', async () => {
    mockExec.mockResolvedValue(makeState({ manoIdx: 1, dealerIdx: 0 }));
    const { unmount } = renderWithProviders(<TrucoPage />);
    expect(await screen.findByTestId('truco-mano')).toHaveTextContent('先手: CPU');
    expect(screen.getByTestId('truco-dealer')).toHaveTextContent('ディーラー: あなた');
    unmount();

    mockExec.mockResolvedValue(makeState({ manoIdx: 0, dealerIdx: 1 }));
    renderWithProviders(<TrucoPage />);
    expect(await screen.findByTestId('truco-mano')).toHaveTextContent('先手: あなた');
    expect(screen.getByTestId('truco-dealer')).toHaveTextContent('ディーラー: CPU');
  });

  it('shows baza winners and distinguishes parda in the trick history', async () => {
    mockExec.mockResolvedValue(makeState({ trickResults: [0, -1, 1] }));
    renderWithProviders(<TrucoPage />);
    const history = await screen.findByTestId('truco-trick-history');
    expect(history).toHaveTextContent('1バサ: あなたの勝ち');
    expect(history).toHaveTextContent('2バサ: パルダ（引き分け）');
    expect(history).toHaveTextContent('3バサ: CPUの勝ち');
    expect(history.querySelectorAll('[data-testid="truco-trick-history-row"]')).toHaveLength(3);
  });

  it('hides the trick history before any baza is complete', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByTestId('truco-header')).toBeInTheDocument());
    expect(screen.queryByTestId('truco-trick-history')).not.toBeInTheDocument();
  });

  it('announces each card in the current baza through a permanent polite live region', async () => {
    renderWithProviders(<TrucoPage />);
    const live = await screen.findByTestId('truco-trick-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toBeEmptyDOMElement();

    mockExec.mockResolvedValueOnce(makeState({ currentTrick: [{ playerIdx: 0, card: card('SPADE', 1) }] }));
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(live).toHaveTextContent('あなた:'));
    expect(live).toHaveTextContent(`あなた: ${cardAlt(card('SPADE', 1))}`);

    mockExec.mockResolvedValueOnce(
      makeState({
        currentTrick: [
          { playerIdx: 0, card: card('SPADE', 1) },
          { playerIdx: 1, card: card('HEART', 5) },
        ],
      }),
    );
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(live).toHaveTextContent('CPU:'));
    expect(live.textContent).toBe(`あなた: ${cardAlt(card('SPADE', 1))}、CPU: ${cardAlt(card('HEART', 5))}`);
  });

  it('announces only the completed baza result in a permanent status region', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, trickResults: [0] }));
    renderWithProviders(<TrucoPage />);
    const live = await screen.findByTestId('truco-trick-result-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveClass('sr-only');
    expect(live).toHaveTextContent('1バサ: あなたの勝ち');
  });

  it('announces a completed parda', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, trickResults: [-1] }));
    renderWithProviders(<TrucoPage />);
    const live = await screen.findByTestId('truco-trick-result-live');
    expect(live).toHaveTextContent('1バサ: パルダ（引き分け）');
  });

  it('keeps the result status region empty during play', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 0, trickResults: [0] }));
    renderWithProviders(<TrucoPage />);
    const live = await screen.findByTestId('truco-trick-result-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toBeEmptyDOMElement();
  });

  it('exposes the tutorial target elements for the guided tour', async () => {
    // A card on the table so the trick area (conditionally rendered) is present.
    mockExec.mockResolvedValue(makeState({ currentTrick: [{ playerIdx: 1, card: card('CLOVER', 4) }] }));
    const { container } = renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByText(/マッチ得点/)).toBeInTheDocument());
    for (const target of ['truco-score', 'truco-rankref', 'truco-trick', 'truco-hand', 'truco-call']) {
      expect(container.querySelector(`[data-tutorial="${target}"]`)).not.toBeNull();
    }
  });

  it('renders the collapsible card-strength reference panel', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByTestId('truco-rank-ref')).toBeInTheDocument());
    // Panel content mirrors the Go domain strength order (matadores first).
    expect(screen.getByText('カードの強さ（強い順）')).toBeInTheDocument();
    expect(screen.getByText('マタドール（特殊札・最強）')).toBeInTheDocument();
    expect(screen.getByText('1♠ ＞ 1♣ ＞ 7♠ ＞ 7♦')).toBeInTheDocument();
    expect(screen.getByText('3 ＞ 2 ＞ 1 ＞ K ＞ Q ＞ J ＞ 7 ＞ 6 ＞ 5 ＞ 4')).toBeInTheDocument();
  });

  it('shows human hand as 3 play buttons', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ A を出す' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '♥ 5 を出す' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ J を出す' })).toBeInTheDocument();
  });

  it('fires play with the selected card index when a card is clicked', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♥ 5 を出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '♥ 5 を出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('shows the Truco button on the human turn and dispatches truco', async () => {
    renderWithProviders(<TrucoPage />);
    const btn = await screen.findByRole('button', { name: 'Truco を宣言' });

    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('truco'));
  });

  it('shows accept/decline buttons in respond phase and dispatches accept', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, responderIdx: 0, trucoCallerIdx: 1, pendingLevel: 2 }));
    renderWithProviders(<TrucoPage />);
    expect(await screen.findByText('CPU が Retruco を宣言しました。応答してください。')).toBeInTheDocument();
    const acceptBtn = await screen.findByRole('button', { name: '受諾 (Quiero)' });
    expect(screen.getByRole('button', { name: '拒否 (No Quiero)' })).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(acceptBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
  });

  it('shows Next button at baza end and dispatches next', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2 }));
    renderWithProviders(<TrucoPage />);
    const next = await screen.findByRole('button', { name: '次へ' });

    mockExec.mockClear();
    fireEvent.click(next);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('shows youWin banner when winnerIdx is 0', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 0, matchPoints: [15, 8] }));
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByText(/あなたの勝ち！.*15.*8/)).toBeInTheDocument());
  });

  it('shows cpuWin banner when winnerIdx is 1', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 1, matchPoints: [8, 15] }));
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByText(/CPUの勝ち.*8.*15/)).toBeInTheDocument());
  });

  it('disables play buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1, canDeclareTruco: false }));
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ A を出す' })).toBeDisabled());
  });

  it('shows confirm dialog on reset click and runs reset on accept', async () => {
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
  });

  it('hides the hint tooltip by default and reveals a reasoned recommendation when the toggle is enabled', async () => {
    localStorage.removeItem('hint_enabled_truco');
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(screen.getByTestId('truco-hint-toggle')).toBeInTheDocument());
    expect(screen.queryByTestId('hint-tooltip')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox'));
    // Default hand leads with 1♠ (top matador) and canDeclareTruco → declare-Truco advice.
    await waitFor(() =>
      expect(screen.getByTestId('hint-tooltip')).toHaveTextContent('強い手です。Truco を宣言しましょう'),
    );
  });

  it('shows the follow-to-win hint when a stronger card can beat the lead', async () => {
    localStorage.setItem('hint_enabled_truco', 'true');
    mockExec.mockResolvedValue(
      makeState({
        currentTrick: [{ playerIdx: 1, card: card('DIAMOND', 5) }],
        canDeclareTruco: false,
        players: [
          { id: 0, isHuman: true, cardCount: 2, cards: [card('HEART', 4), card('HEART', 3)], trickCount: 0 },
          { id: 1, isHuman: false, cardCount: 2, cards: [], trickCount: 0 },
        ],
      }),
    );
    renderWithProviders(<TrucoPage />);
    await waitFor(() =>
      expect(screen.getByTestId('hint-tooltip')).toHaveTextContent('強い札を出してこのバサを取りましょう'),
    );
    localStorage.removeItem('hint_enabled_truco');
  });

  it('sends the chosen match target on reset', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<TrucoPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));

    fireEvent.change(screen.getByLabelText('マッチ目標点'), { target: { value: '24' } });
    mockExec.mockClear();
    mockExec.mockResolvedValue(makeState());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 24 }));
  });

  it('explains that a changed match target applies on reset, then clears the notice after reset', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockImplementation(async (_action, _payload, options) =>
      makeState({ matchTarget: options?.matchTarget ?? 15 }),
    );
    renderWithProviders(<TrucoPage />);
    await screen.findByTestId('truco-header');
    fireEvent.click(screen.getByText('設定'));
    const target = screen.getByLabelText('マッチ目標点');
    expect(screen.queryByText('マッチ目標点の変更は次のリセットから適用されます。')).not.toBeInTheDocument();
    fireEvent.change(target, { target: { value: '24' } });
    expect(await screen.findByText('マッチ目標点の変更は次のリセットから適用されます。')).toBeInTheDocument();
    expect(screen.getByTestId('truco-header')).toHaveTextContent('目標: 15');

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(screen.getByTestId('truco-header')).toHaveTextContent('目標: 24'));
    expect(screen.queryByText('マッチ目標点の変更は次のリセットから適用されます。')).not.toBeInTheDocument();
  });
});

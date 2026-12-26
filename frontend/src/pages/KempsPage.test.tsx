import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kempsApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { KempsPlayer, KempsResponse } from '../types/card';
import { KempsPage } from './KempsPage';

vi.mock('../api/gameApi', () => ({
  kempsApi: { exec: vi.fn() },
  actionLogApi: { kemps: vi.fn() },
}));

const mockExec = vi.mocked(kempsApi.exec);

function makePlayer(overrides: Partial<KempsPlayer> = {}): KempsPlayer {
  return {
    name: 'CPU',
    isHuman: false,
    team: 1,
    handSize: 4,
    hand: [],
    hasFourOfAKind: false,
    ...overrides,
  };
}

function makeState(overrides: Partial<KempsResponse> = {}): KempsResponse {
  return {
    phase: 0,
    gameEndFlag: false,
    winnerTeam: -1,
    currentPlayerIdx: 0,
    isHumanTurn: true,
    teamScores: [0, 0],
    field: [
      { design: 'SPADE', value: 5 },
      { design: 'HEART', value: 6 },
      { design: 'CLOVER', value: 7 },
      { design: 'DIAMOND', value: 8 },
    ],
    signalType: 0,
    partnerSignaling: false,
    opponentSignaling: false,
    fourHolderIdx: -1,
    roundResult: 0,
    roundWinnerTeam: -1,
    roundNumber: 1,
    cpuDifficulty: 1,
    targetScore: 5,
    message: '',
    players: [
      makePlayer({
        name: 'You',
        isHuman: true,
        team: 0,
        hand: [
          { design: 'SPADE', value: 1 },
          { design: 'HEART', value: 2 },
          { design: 'CLOVER', value: 3 },
          { design: 'DIAMOND', value: 4 },
        ],
      }),
      makePlayer({ team: 1 }),
      makePlayer({ team: 0 }),
      makePlayer({ team: 1 }),
    ],
    ...overrides,
  };
}

const exchangeState = makeState();
// Field shares rank 2 with the human's ♥2 hand card at indices 0 and 2 (#3554).
const rankMatchState = makeState({
  field: [
    { design: 'SPADE', value: 2 },
    { design: 'HEART', value: 6 },
    { design: 'CLOVER', value: 2 },
    { design: 'DIAMOND', value: 8 },
  ],
});
const declareState = makeState({ phase: 1, isHumanTurn: false, fourHolderIdx: 2 });
const roundEndState = makeState({ phase: 2, isHumanTurn: false, roundResult: 1, roundWinnerTeam: 0 });
const gameEndState = makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0, isHumanTurn: false, teamScores: [5, 2] });

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(exchangeState);
});

describe('KempsPage', () => {
  it('shows the action log button during the exchange phase', async () => {
    renderWithProviders(<KempsPage />);
    expect(await screen.findByRole('button', { name: '棋譜を見る' })).toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<KempsPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows round, team scores and target', async () => {
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(screen.getByText(/ラウンド 1/)).toBeInTheDocument());
    expect(screen.getByText(/目標: 5点/)).toBeInTheDocument();
  });

  it('selecting a hand card then a field card dispatches swap', async () => {
    renderWithProviders(<KempsPage />);
    // Hand[1] is ♥2, field[2] is ♣7 — buttons are now named by their card.
    const heart2 = await screen.findByRole('button', { name: '♥ 2 を選択' });
    expect(heart2).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(heart2);
    expect(screen.getByRole('button', { name: '♥ 2 を選択' })).toHaveAttribute('aria-pressed', 'true');
    const clover7 = await screen.findByRole('button', { name: '♣ 7 と交換' });
    // The swap-pending state is described for SR.
    expect(clover7).toHaveAttribute('aria-describedby', 'kemps-swap-pending');
    mockExec.mockClear();
    fireEvent.click(clover7);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('swap', { handIndex: 1, fieldIndex: 2 }));
  });

  it('announces the accepted swap with the new hand and field cards', async () => {
    const swappedState = makeState({
      field: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 6 },
        { design: 'HEART', value: 2 },
        { design: 'DIAMOND', value: 8 },
      ],
      players: [
        makePlayer({
          name: 'You',
          isHuman: true,
          team: 0,
          hand: [
            { design: 'SPADE', value: 1 },
            { design: 'CLOVER', value: 3 },
            { design: 'DIAMOND', value: 4 },
            { design: 'CLOVER', value: 7 },
          ],
        }),
        makePlayer({ team: 1 }),
        makePlayer({ team: 0 }),
        makePlayer({ team: 1 }),
      ],
    });
    mockExec.mockResolvedValueOnce(exchangeState).mockResolvedValue(swappedState);
    renderWithProviders(<KempsPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♥ 2 を選択' }));
    fireEvent.click(await screen.findByRole('button', { name: '♣ 7 と交換' }));

    expect(await screen.findByTestId('kemps-swap-announcement')).toHaveTextContent('交換しました');
    expect(screen.getByTestId('kemps-swap-announcement')).toHaveTextContent('♣ 7');
    expect(screen.getByTestId('kemps-swap-announcement')).toHaveTextContent('♥ 2');
  });

  it('does not announce a rejected swap as successful', async () => {
    mockExec.mockResolvedValue(makeState({ message: '手札を選択してください', messageCode: '' }));
    renderWithProviders(<KempsPage />);
    fireEvent.click(await screen.findByRole('button', { name: '♥ 2 を選択' }));
    fireEvent.click(await screen.findByRole('button', { name: '♣ 7 と交換' }));

    expect(await screen.findByTestId('kemps-swap-announcement')).toBeEmptyDOMElement();
  });

  it('highlights same-rank field cards when a hand card is selected and clears on deselect', async () => {
    mockExec.mockResolvedValue(rankMatchState);
    renderWithProviders(<KempsPage />);
    // Select ♥2 — field indices 0 and 2 (both rank 2) should be marked as matches.
    const heart2 = await screen.findByRole('button', { name: '♥ 2 を選択' });
    fireEvent.click(heart2);
    expect(screen.getByTestId('kemps-field-0')).toHaveAttribute('data-rank-match', 'true');
    expect(screen.getByTestId('kemps-field-2')).toHaveAttribute('data-rank-match', 'true');
    // The non-matching field cards are not highlighted.
    expect(screen.getByTestId('kemps-field-1')).toHaveAttribute('data-rank-match', 'false');
    expect(screen.getByTestId('kemps-field-3')).toHaveAttribute('data-rank-match', 'false');
    // Deselecting the hand card removes the field swap buttons (and their highlight).
    fireEvent.click(screen.getByRole('button', { name: '♥ 2 を選択' }));
    expect(screen.queryByTestId('kemps-field-0')).not.toBeInTheDocument();
  });

  it('does not highlight field cards when no hand rank matches the selection', async () => {
    // Default field [♠5 ♥6 ♣7 ♦8] shares no rank with the ♠1 hand card.
    renderWithProviders(<KempsPage />);
    const spadeAce = await screen.findByRole('button', { name: '♠ A を選択' });
    fireEvent.click(spadeAce);
    for (const i of [0, 1, 2, 3]) {
      expect(screen.getByTestId(`kemps-field-${i}`)).toHaveAttribute('data-rank-match', 'false');
    }
  });

  it('does not show field swap buttons until a hand card is selected', async () => {
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /と交換$/ })).not.toBeInTheDocument();
  });

  it('dispatches pass on the exchange turn', async () => {
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByRole('button', { name: 'パス（交換しない）' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('dispatches signal when a signal option is clicked', async () => {
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByRole('button', { name: '瞬き' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('signal', { signalType: 1 }));
  });

  // **外したときの代償が宣言の瞬間に見えなかった** (#6466)。ボタンには相手の
  // 名前しか出ておらず、`penalizeRound` が課す -1 点はどこにも書かれていない。
  it('spells out what a missed Counter-Kemps costs, and ties it to each button', async () => {
    mockExec.mockResolvedValue(declareState);
    renderWithProviders(<KempsPage />);

    const note = await screen.findByTestId('kemps-counter-risk');
    expect(note).toHaveTextContent('-1 点');
    expect(note.textContent).not.toContain('{{');

    // 注記が置いてあるだけでは足りない ── フォーカスした人に届く形で
    // 各カウンターボタンに結ばれていること。
    const counters = screen.getAllByRole('button', { name: /カウンター・ケムプス/ });
    expect(counters.length).toBeGreaterThan(0);
    for (const btn of counters) {
      expect(btn).toHaveAttribute('aria-describedby', note.id);
    }
  });

  // 宣言ウィンドウの外では出さない ── 押せない操作のリスクを常時読み上げない。
  it('does not show the counter risk outside the declare window', async () => {
    mockExec.mockResolvedValue(exchangeState);
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByTestId('kemps-counter-risk')).not.toBeInTheDocument();
  });

  it('shows the Kemps button in the declare window and dispatches kemps', async () => {
    mockExec.mockResolvedValue(declareState);
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByRole('button', { name: 'ケムプス！' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('kemps'));
  });

  it('emphasizes the Kemps button and announces readiness when the human holds four of a kind', async () => {
    // Human holds four of a kind and the declare window is open.
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        isHumanTurn: false,
        fourHolderIdx: 0,
        players: [
          makePlayer({
            name: 'You',
            isHuman: true,
            team: 0,
            hasFourOfAKind: true,
            hand: [
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
              { design: 'CLOVER', value: 7 },
              { design: 'DIAMOND', value: 7 },
            ],
          }),
          makePlayer({ team: 1 }),
          makePlayer({ team: 0 }),
          makePlayer({ team: 1 }),
        ],
      }),
    );
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByTestId('kemps-declare-button');
    expect(btn).toHaveAttribute('data-emphasized', 'true');
    expect(btn.className).toContain('ring-ds-success');
    expect(btn.className).toContain('animate-pulse');
    // The readiness is announced in a live region.
    const ready = screen.getByTestId('kemps-four-ready');
    expect(ready).toHaveAttribute('role', 'status');
    expect(ready).toHaveAttribute('aria-live', 'polite');
  });

  it('does not emphasize the Kemps button when the human lacks four of a kind', async () => {
    // declareState keeps the human without four of a kind (partner holds it).
    mockExec.mockResolvedValue(declareState);
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByTestId('kemps-declare-button');
    expect(btn).toHaveAttribute('data-emphasized', 'false');
    expect(btn.className).not.toContain('ring-ds-success');
    expect(screen.queryByTestId('kemps-four-ready')).not.toBeInTheDocument();
  });

  it('announces four-of-a-kind readiness during the exchange phase', async () => {
    // Emphasis notice appears even before the declare window opens.
    mockExec.mockResolvedValue(
      makeState({
        players: [
          makePlayer({
            name: 'You',
            isHuman: true,
            team: 0,
            hasFourOfAKind: true,
            hand: [
              { design: 'SPADE', value: 9 },
              { design: 'HEART', value: 9 },
              { design: 'CLOVER', value: 9 },
              { design: 'DIAMOND', value: 9 },
            ],
          }),
          makePlayer({ team: 1 }),
          makePlayer({ team: 0 }),
          makePlayer({ team: 1 }),
        ],
      }),
    );
    renderWithProviders(<KempsPage />);
    expect(await screen.findByTestId('kemps-four-ready')).toBeInTheDocument();
  });

  it('dispatches counter against an opponent seat', async () => {
    mockExec.mockResolvedValue(declareState);
    renderWithProviders(<KempsPage />);
    const btns = await screen.findAllByRole('button', { name: /カウンター・ケムプス/ });
    mockExec.mockClear();
    fireEvent.click(btns[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('counter', { targetSeat: 1 }));
  });

  it('shows the partner signaling cue in the declare window as a live region', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, isHumanTurn: false, partnerSignaling: true, fourHolderIdx: 2 }));
    renderWithProviders(<KempsPage />);
    const cue = await screen.findByTestId('kemps-partner-signaling');
    expect(cue).toHaveAttribute('role', 'status');
    expect(cue).toHaveAttribute('aria-live', 'polite');
    expect(cue).toHaveTextContent(/パートナーが合図/);
  });

  it('does not call the human four of a kind a partner signal', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        isHumanTurn: false,
        partnerSignaling: true,
        fourHolderIdx: 0,
        players: [
          makePlayer({ isHuman: true, team: 0, hasFourOfAKind: true }),
          makePlayer({ team: 1 }),
          makePlayer({ team: 0 }),
          makePlayer({ team: 1 }),
        ],
      }),
    );
    renderWithProviders(<KempsPage />);
    expect(await screen.findByTestId('kemps-four-ready')).toBeInTheDocument();
    expect(screen.queryByTestId('kemps-partner-signaling')).not.toBeInTheDocument();
  });

  it('shows the opponent signaling cue in the declare window as a live region', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, isHumanTurn: false, opponentSignaling: true, fourHolderIdx: 1 }));
    renderWithProviders(<KempsPage />);
    const cue = await screen.findByTestId('kemps-opponent-signaling');
    expect(cue).toHaveAttribute('role', 'status');
    expect(cue).toHaveTextContent(/合図しているかもしれません/);
  });

  it('announces the chosen secret signal in a live region', async () => {
    mockExec.mockResolvedValue(makeState({ signalType: 1 })); // blink
    renderWithProviders(<KempsPage />);
    const sent = await screen.findByTestId('kemps-signal-sent');
    expect(sent).toHaveAttribute('role', 'status');
    expect(sent).toHaveTextContent('シグナル設定: 瞬き');
  });

  it('shows the next round button at round end and dispatches next', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<KempsPage />);
    const btn = await screen.findByRole('button', { name: '次のラウンドへ' });
    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('shows the round winner and result without replacing the final game result', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<KempsPage />);
    expect(await screen.findByTestId('kemps-round-result')).toHaveTextContent('チームAのラウンド勝利：ケムプス成功');
    expect(screen.getByRole('button', { name: '次のラウンドへ' })).toBeInTheDocument();
  });

  it('shows the round result without a winner when the round has no winner', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, isHumanTurn: false, roundResult: 3, roundWinnerTeam: -1 }));
    renderWithProviders(<KempsPage />);
    const result = await screen.findByTestId('kemps-round-result');
    expect(result).toHaveTextContent('ラウンド結果：カウンター・ケムプス失敗');
    expect(result).not.toHaveTextContent('チーム');
  });

  it('shows the winning team B at round end', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2, isHumanTurn: false, roundResult: 3, roundWinnerTeam: 1 }));
    renderWithProviders(<KempsPage />);
    expect(await screen.findByTestId('kemps-round-result')).toHaveTextContent(
      'チームBのラウンド勝利：カウンター・ケムプス失敗',
    );
  });

  it('shows the win message when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(screen.getByText('あなたのチームの勝利です！')).toBeInTheDocument());
    expect(screen.queryByTestId('kemps-round-result')).not.toBeInTheDocument();
  });

  it('changes CPU difficulty via the settings panel and resets', async () => {
    renderWithProviders(<KempsPage />);
    await waitFor(() => expect(screen.getByText(/プレイヤー/)).toBeInTheDocument());
    mockExec.mockClear();
    const select = screen.getByLabelText('CPU難易度');
    fireEvent.change(select, { target: { value: '2' } });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 2 } }));
  });

  it('preserves settings across CLI resets and returns them to the GUI', async () => {
    localStorage.clear();
    try {
      renderWithProviders(<KempsPage />);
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
    renderWithProviders(<KempsPage />);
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
    mockExec.mockResolvedValue(exchangeState);
    renderWithProviders(<KempsPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('shows the declare-phase hint when the toggle is already on', async () => {
    localStorage.clear();
    localStorage.setItem('hint_enabled_kemps', 'true');
    mockExec.mockResolvedValue({ ...declareState, partnerSignaling: true });
    renderWithProviders(<KempsPage />);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
    localStorage.clear();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tressetteApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeTressetteState } from '../test/stateFactories';
import { TressettePage } from './TressettePage';

const mobileFlag = { value: false };

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileFlag.value }),
  };
});

vi.mock('../api/gameApi', () => ({
  tressetteApi: { exec: vi.fn() },
  actionLogApi: { tressette: vi.fn() },
}));

const mockExec = vi.mocked(tressetteApi.exec);

const playPhaseState = makeTressetteState();
const trickEndState = makeTressetteState({
  phase: 1,
  lastTrickWinner: 0,
  currentTrickThirds: 2,
  lastTrick: [
    { playerIdx: 0, card: { design: 'SPADE', value: 3 } },
    { playerIdx: 1, card: { design: 'SPADE', value: 1 } },
  ],
  currentTrick: [
    { playerIdx: 0, card: { design: 'SPADE', value: 3 } },
    { playerIdx: 1, card: { design: 'SPADE', value: 1 } },
  ],
});
const roundEndState = makeTressetteState({ phase: 2 });
const gameEndState = makeTressetteState({
  phase: 3,
  gameEndFlag: true,
  winnerTeam: 0,
  message: 'ゲーム終了！ チームAの勝ち！',
});
const cpuTurnState = makeTressetteState({ currentPlayerIdx: 1 });

beforeEach(() => {
  mobileFlag.value = false;
  mockExec.mockResolvedValue(playPhaseState);
});

describe('TressettePage', () => {
  it('shows the changing card points in the current trick and labels an empty trick as zero', async () => {
    mockExec.mockResolvedValue(
      makeTressetteState({
        currentTrick: [
          { playerIdx: 0, card: { design: 'SPADE', value: 1 } },
          { playerIdx: 1, card: { design: 'HEART', value: 3 } },
        ],
        currentTrickThirds: 4,
      }),
    );
    const { unmount } = renderWithProviders(<TressettePage />);
    expect(await screen.findByTestId('tr-current-trick-points')).toHaveTextContent('このトリックのカード得点: 4/3点');

    unmount();
    mockExec.mockResolvedValue(makeTressetteState());
    renderWithProviders(<TressettePage />);
    expect(await screen.findByTestId('tr-current-trick-points')).toHaveTextContent('このトリックのカード得点: 0点');
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<TressettePage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with config', async () => {
    renderWithProviders(<TressettePage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        targetPoints: 21,
      }),
    );
  });

  // **目標点を確認するのに設定パネルを開き直す必要があった (#6429)。**
  // 読むのは `state.config` ── 設定パネルの値はリセットするまで卓に効かない。
  it('shows the target score on the board and follows the served config', async () => {
    renderWithProviders(<TressettePage />);
    const target = await screen.findByTestId('tr-target');
    expect(target).toHaveTextContent('目標: 21点');

    // 卓が別の目標点で返ってきたら追従すること (定数の書き写しではない)。
    mockExec.mockResolvedValue(makeTressetteState({ config: { cpuDifficulty: 1, targetPoints: 31 } }));
    fireEvent.click(screen.getByAltText('♠ 3'));
    fireEvent.click(await screen.findByRole('button', { name: '出す' }));
    await waitFor(() => expect(screen.getByTestId('tr-target')).toHaveTextContent('目標: 31点'));
    expect(screen.getByTestId('tr-target').textContent).not.toContain('{{');
  });

  it('shows positive points remaining beside each team score', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ teamScores: [8, 22] }));
    renderWithProviders(<TressettePage />);

    expect(await screen.findByText('（残り13点）')).toBeInTheDocument();
    expect(screen.getByText('チームA').closest('tr')).toHaveTextContent('8');
    expect(screen.getByText('チームB').closest('tr')).toHaveTextContent('22');
    expect(screen.getByText('チームA').closest('tr')).toHaveTextContent('残り13点');
    expect(screen.getByText('チームB').closest('tr')).not.toHaveTextContent('残り');
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<TressettePage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '♠ 3 (カード自体は1/3点)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '♦ K (カード自体は1/3点)' })).toBeInTheDocument();
    });
  });

  it('announces one point for an ace and zero points for other cards', async () => {
    mockExec.mockResolvedValue(
      makeTressetteState({
        players: [
          {
            ...playPhaseState.players[0],
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'HEART', value: 7 },
            ],
          },
          ...playPhaseState.players.slice(1),
        ],
        handCardThirds: [3, 0],
      }),
    );
    renderWithProviders(<TressettePage />);

    expect(await screen.findByRole('button', { name: '♠ A (カード自体は1点)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ 7 (カード自体は0点)' })).toBeInTheDocument();
  });

  it('selecting a card then playing dispatches play', async () => {
    renderWithProviders(<TressettePage />);
    const card = await screen.findByAltText('♠ 3');
    fireEvent.click(card);
    const playBtn = await screen.findByRole('button', { name: '出す' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(playBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('renders trick end with next trick button', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<TressettePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
    expect(screen.getByTestId('tr-trick-result')).toHaveTextContent('あなたがトリックに勝ち、チームAが2/3点を獲得');
    expect(screen.getByTestId('tr-trick-result-live')).toHaveTextContent(
      'あなたがトリックに勝ち、チームAが2/3点を獲得',
    );
  });

  it.each([
    [3, '1'],
    [4, '1+1/3'],
  ])('announces %i thirds as %s points', async (thirds, points) => {
    mockExec.mockResolvedValue(
      makeTressetteState({
        phase: 1,
        lastTrickWinner: 0,
        currentTrickThirds: thirds,
        lastTrick: [{ playerIdx: 0, card: { design: 'SPADE', value: 3 } }],
      }),
    );
    renderWithProviders(<TressettePage />);
    expect(await screen.findByTestId('tr-trick-result')).toHaveTextContent(
      `あなたがトリックに勝ち、チームAが${points}点を獲得`,
    );
  });

  it('does not announce a trick result without winner data or outside trick end', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ phase: 1, lastTrickWinner: -1, lastTrick: [] }));
    const { unmount } = renderWithProviders(<TressettePage />);
    await screen.findByTestId('tr-trick-result-live');
    expect(screen.queryByTestId('tr-trick-result')).not.toBeInTheDocument();
    expect(screen.getByTestId('tr-trick-result-live')).toBeEmptyDOMElement();

    unmount();
    mockExec.mockResolvedValue(
      makeTressetteState({
        phase: 0,
        lastTrickWinner: 0,
        lastTrick: [{ playerIdx: 0, card: { design: 'SPADE', value: 3 } }],
      }),
    );
    renderWithProviders(<TressettePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('tr-trick-result')).not.toBeInTheDocument();
    expect(screen.getByTestId('tr-trick-result-live')).toBeEmptyDOMElement();
  });

  it('renders round end with next round button', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<TressettePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('renders game end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<TressettePage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！ チームAの勝ち！')).toBeInTheDocument());
  });

  it('does not show play button on CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<TressettePage />);
    await waitFor(() => expect(screen.getByAltText('♠ 3')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it.each([false, true])('labels partner and opponent CPUs on %s layout', async (isMobile) => {
    mobileFlag.value = isMobile;
    const state = makeTressetteState({
      players: makeTressetteState().players.map((player) => ({
        ...player,
        teamId: player.isHuman ? 1 : player.id === 1 ? 0 : player.id === 2 ? 1 : 0,
      })),
    });
    mockExec.mockResolvedValue(state);

    renderWithProviders(<TressettePage />);

    const partnerRole = await screen.findByTestId('tr-player-role-2');
    expect(partnerRole).toHaveTextContent('味方');
    expect(screen.getByTestId('tr-player-role-1')).toHaveTextContent('相手');
    // Negative control: the opponent team must not be labelled as the partner.
    expect(screen.getByTestId('tr-player-role-1')).not.toHaveTextContent('味方');
    expect(screen.getByTestId('tr-player-role-3')).toHaveTextContent('相手');
  });

  it('renders a three-dot thirds indicator with the filled count and remaining tooltip', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ teamRoundThirds: [2, 0] }));
    renderWithProviders(<TressettePage />);

    const team0 = await screen.findByTestId('tr-thirds-0');
    // 3 dots rendered; 2 filled (bg-ds-accent), 1 empty (border).
    const dots0 = team0.querySelectorAll('span[aria-hidden="true"]');
    expect(dots0).toHaveLength(3);
    expect(team0.querySelectorAll('.bg-ds-accent')).toHaveLength(2);
    // Tooltip shows the remaining thirds (3 - 2 = 1) and sr-only text the filled count.
    expect(team0).toHaveAttribute('title', 'ラウンド得点まであと1サーズ');
    expect(team0).toHaveTextContent('2/3');

    // Team 1 has 0 thirds → no filled dots.
    const team1 = screen.getByTestId('tr-thirds-1');
    expect(team1.querySelectorAll('.bg-ds-accent')).toHaveLength(0);
  });

  it('announces thirds gained from tricks, including one and one third points', async () => {
    mockExec.mockImplementation(async (action) =>
      action === 'play' ? makeTressetteState({ teamRoundThirds: [4, 0] }) : makeTressetteState(),
    );
    renderWithProviders(<TressettePage />);
    const live = await screen.findByTestId('tr-score-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toBeEmptyDOMElement();
    fireEvent.click(await screen.findByAltText('♠ 3'));
    fireEvent.click(await screen.findByRole('button', { name: '出す' }));
    await waitFor(() => expect(live).toHaveTextContent('チームAに1+1/3点加点。合計0点、今ラウンド1/3点'));
    expect(screen.getByTestId('tr-thirds-0')).toHaveTextContent('3/3');

    fireEvent.click(screen.getByAltText('♦ K'));
    expect(live).toHaveTextContent('チームAに1+1/3点加点。合計0点、今ラウンド1/3点');
  });

  it('announces thirds gained by team B', async () => {
    mockExec.mockImplementation(async (action) =>
      action === 'play' ? makeTressetteState({ teamRoundThirds: [0, 2] }) : makeTressetteState(),
    );
    renderWithProviders(<TressettePage />);

    fireEvent.click(await screen.findByAltText('♠ 3'));
    fireEvent.click(await screen.findByRole('button', { name: '出す' }));

    await waitFor(() =>
      expect(screen.getByTestId('tr-score-live')).toHaveTextContent('チームBに2/3点加点。合計0点、今ラウンド2/3点'),
    );
  });

  it('does not announce round settlement as newly gained points', async () => {
    mockExec.mockImplementation(async (action) => {
      return action === 'play'
        ? makeTressetteState({ teamScores: [1, 0], teamRoundThirds: [0, 0], roundNumber: 2 })
        : makeTressetteState({ teamRoundThirds: [2, 0] });
    });
    renderWithProviders(<TressettePage />);
    const live = await screen.findByTestId('tr-score-live');
    expect(live).toBeEmptyDOMElement();
    fireEvent.click(await screen.findByAltText('♠ 3'));
    fireEvent.click(await screen.findByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
    await waitFor(() => expect(screen.getByTestId('tr-thirds-0')).toHaveTextContent('0/3'));
    expect(live).not.toHaveTextContent('チームAに1点加点');
    expect(live).toBeEmptyDOMElement();
  });

  it('keeps the score table visible', async () => {
    mockExec.mockResolvedValue(makeTressetteState());
    renderWithProviders(<TressettePage />);
    const live = await screen.findByTestId('tr-score-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
  });

  it('shows the empty previous-trick message at the start of a round', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ lastTrick: [], lastTrickWinner: -1 }));
    renderWithProviders(<TressettePage />);

    const viewer = await screen.findByTestId('tr-previous-trick');
    expect(viewer).toHaveTextContent('前のトリック');
    expect(viewer).toHaveTextContent('このラウンドにはまだ前のトリックがありません');
  });

  it('renders the previous trick cards and winner once a trick has resolved', async () => {
    mockExec.mockResolvedValue(
      makeTressetteState({
        trickNumber: 2,
        lastTrick: [
          { playerIdx: 1, card: { design: 'SPADE', value: 3 } },
          { playerIdx: 2, card: { design: 'SPADE', value: 1 } },
          { playerIdx: 3, card: { design: 'SPADE', value: 5 } },
          { playerIdx: 0, card: { design: 'SPADE', value: 7 } },
        ],
        lastTrickWinner: 2,
      }),
    );
    renderWithProviders(<TressettePage />);

    const viewer = await screen.findByTestId('tr-previous-trick');
    // Winner label is rendered from the previousTrickWinner i18n key.
    expect(viewer).toHaveTextContent('が獲得');
    // The winning card carries the WIN badge.
    expect(viewer.querySelector('[data-testid="trick-winner-badge"]')).not.toBeNull();
  });

  it('renders a collapsible card-point legend with the scoring values', async () => {
    mockExec.mockResolvedValue(makeTressetteState());
    renderWithProviders(<TressettePage />);

    const legend = await screen.findByTestId('tr-point-legend');
    // Summary is always present; the point values render inside the details.
    expect(legend).toHaveTextContent('点数の凡例');
    expect(legend).toHaveTextContent('1点');
    expect(legend).toHaveTextContent('1/3点');
    expect(legend).toHaveTextContent('+1/3点');
    expect(legend).toHaveTextContent('0点');
  });

  // **合法手はサーバーが計算済みなのに画面が使っていなかった (#4718)。**
  // マストフォローに反する札もクリックできてしまい、エラーが返って初めて分かる。
  // Tute/Sueca と同じ validIndices 配線に揃える。
  it('dims the cards that must-follow forbids on the human turn', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ playableIndices: [1] }));
    renderWithProviders(<TressettePage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    // 手札は SPADE 3 (index 0) と DIAMOND 13 (index 1)。合法なのは index 1 だけ。
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute('aria-disabled', 'true');
    expect(cards[1]).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('leaves every card enabled when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeTressetteState({ currentPlayerIdx: 1, playableIndices: [] }));
    renderWithProviders(<TressettePage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).not.toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<TressettePage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('TressettePage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<TressettePage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<TressettePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<TressettePage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

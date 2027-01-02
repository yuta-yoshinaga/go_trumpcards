import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handandfootApi } from '../api/gameApi';
import * as cardDimensions from '../hooks/useCardDimensions';
import { renderWithProviders } from '../test/renderWithProviders';
import type { HandAndFootPlayerData, HandAndFootResponse, HandAndFootTeamData } from '../types/card';
import { HandAndFootPhase } from '../types/phases';
import { HandAndFootPage } from './HandAndFootPage';

vi.mock('../api/gameApi', () => ({
  handandfootApi: { exec: vi.fn() },
  actionLogApi: { handandfoot: vi.fn() },
}));
const mockExec = vi.mocked(handandfootApi.exec);

const basePlayers: HandAndFootPlayerData[] = [
  {
    id: 0,
    team: 0,
    isHuman: true,
    cardCount: 15,
    cards: [
      { design: 'SPADE', value: 7 },
      { design: 'CLOVER', value: 7 },
      { design: 'HEART', value: 7 },
      { design: 'SPADE', value: 10 },
      { design: 'CLOVER', value: 10 },
    ],
    footCount: 11,
    inFoot: false,
    roundScore: 0,
    cumulativeScore: 0,
  },
  {
    id: 1,
    team: 1,
    isHuman: false,
    cardCount: 15,
    cards: [],
    footCount: 11,
    inFoot: false,
    roundScore: 0,
    cumulativeScore: 0,
  },
];

const baseTeams: HandAndFootTeamData[] = [
  { team: 0, melds: [], red3Count: 0, red3s: [] },
  { team: 1, melds: [], red3Count: 0, red3s: [] },
];

const drawPhaseState: HandAndFootResponse = {
  minMeld: 50,
  players: basePlayers,
  teams: baseTeams,
  scoreBreakdown: [],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  discardTop: { design: 'SPADE', value: 5 },
  drawPileCount: 67,
  discardPileCount: 1,
  isFrozen: false,
  gameEndFlag: false,
  winnerTeam: -1,
  message: '',
  messageCode: 'handandfoot.drawPhase',
  config: { cpuDifficulty: 1, pointLimit: 5000 },
};

const meldPhaseState: HandAndFootResponse = {
  ...drawPhaseState,
  phase: 1,
  messageCode: 'handandfoot.meldPhase',
};

const discardPhaseState: HandAndFootResponse = {
  ...drawPhaseState,
  phase: 2,
  messageCode: 'handandfoot.discardPhase',
};

// A discard-phase state where the human has met every go-out requirement:
// entered their foot and their team holds both a natural and a mixed canasta.
const goOutReadyState: HandAndFootResponse = {
  ...discardPhaseState,
  players: [{ ...basePlayers[0], inFoot: true }, basePlayers[1]],
  teams: [
    {
      team: 0,
      melds: [
        { cards: [], isNatural: true, isCanasta: true, rank: 7 },
        { cards: [], isNatural: false, isCanasta: true, rank: 10 },
      ],
      red3Count: 0,
      red3s: [],
    },
    { team: 1, melds: [], red3Count: 0, red3s: [] },
  ],
};

// Human is in their foot and has a natural canasta but no mixed canasta yet.
const goOutNeedBlackState: HandAndFootResponse = {
  ...discardPhaseState,
  players: [{ ...basePlayers[0], inFoot: true }, basePlayers[1]],
  teams: [
    {
      team: 0,
      melds: [{ cards: [], isNatural: true, isCanasta: true, rank: 7 }],
      red3Count: 0,
      red3s: [],
    },
    { team: 1, melds: [], red3Count: 0, red3s: [] },
  ],
};

const roundEndState: HandAndFootResponse = {
  ...drawPhaseState,
  phase: 3,
  scoreBreakdown: [
    {
      team: 0,
      meldCards: 125,
      redCanasta: 500,
      blackCanasta: 300,
      redThrees: 200,
      goingOut: 100,
      handPenalty: 45,
      footPenalty: 12,
    },
    {
      team: 1,
      meldCards: 0,
      redCanasta: 0,
      blackCanasta: 0,
      redThrees: 0,
      goingOut: 0,
      handPenalty: 0,
      footPenalty: 0,
    },
  ],
  messageCode: 'handandfoot.roundEnd',
};

const gameEndState: HandAndFootResponse = {
  ...drawPhaseState,
  phase: 4,
  gameEndFlag: true,
  winnerTeam: 0,
};

describe('HandAndFootPage', () => {
  it('keeps the frozen status label together while the status row can wrap', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<HandAndFootPage />);

    const frozenLabel = await screen.findByText('[フリーズ中]');
    expect(frozenLabel.parentElement).toHaveClass('flex', 'flex-wrap');
    expect(frozenLabel).toHaveClass('whitespace-nowrap');
  });

  it('places meld blocks in a wrapping row only at large desktop widths', async () => {
    const originalWidth = window.innerWidth;
    try {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
      window.dispatchEvent(new Event('resize'));
      mockExec.mockResolvedValue({
        ...drawPhaseState,
        teams: [
          {
            ...baseTeams[0],
            melds: [
              {
                cards: [
                  { design: 'SPADE', value: 7 },
                  { design: 'CLOVER', value: 7 },
                ],
                isNatural: true,
                isCanasta: false,
                rank: 7,
              },
            ],
          },
          baseTeams[1],
        ],
      });
      const { unmount } = renderWithProviders(<HandAndFootPage />);
      const meld = await screen.findByTestId('hf-discard-pile');
      expect(meld.parentElement).toHaveClass('flex', 'flex-wrap');
      const meldFan = screen.getByTestId('hf-meld-fan-0-0');
      expect(meldFan).toBeInTheDocument();
      expect(within(meldFan).getAllByTestId('animated-card')).toHaveLength(2);
      unmount();

      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 800 });
      window.dispatchEvent(new Event('resize'));
      renderWithProviders(<HandAndFootPage />);
      expect((await screen.findByTestId('hf-discard-pile')).parentElement).not.toHaveClass('flex-wrap');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('uses a non-wrapping red threes row only at large desktop widths', async () => {
    const originalWidth = window.innerWidth;
    const stateWithRedThrees: HandAndFootResponse = {
      ...drawPhaseState,
      teams: [{ ...baseTeams[0], red3s: [{ design: 'HEART', value: 3 }] }, baseTeams[1]],
    };

    try {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
      window.dispatchEvent(new Event('resize'));
      mockExec.mockResolvedValue(stateWithRedThrees);
      const { unmount } = renderWithProviders(<HandAndFootPage />);
      const redThreesLabel = await screen.findByText('赤3');
      expect(redThreesLabel.parentElement).toHaveClass('flex', 'flex-nowrap', 'gap-1', 'mt-1');
      unmount();

      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 800 });
      window.dispatchEvent(new Event('resize'));
      mockExec.mockResolvedValue(stateWithRedThrees);
      renderWithProviders(<HandAndFootPage />);
      expect((await screen.findByText('赤3')).parentElement).toHaveClass('flex', 'flex-wrap', 'gap-1', 'mt-1');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('renders desktop hand cards through PlayerHandSection', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);
    const footer = await screen.findByTestId('game-footer-content');
    const hand = footer.querySelector('[data-tutorial="hf-player-hand"]');
    expect(hand?.querySelector('[data-hand-card-index="0"]')).toBeInTheDocument();
  });

  it('allows the taller mobile footer', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);
    expect((await screen.findByTestId('game-footer-content')).closest('footer')?.className).toContain('max-h-[60vh]');
  });
  it('keeps the hand and live draw guidance in the footer and utility panels in the play area', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);

    const footerContent = await screen.findByTestId('game-footer-content');
    const playArea = footerContent.closest('footer')?.previousElementSibling;
    expect(playArea).toBeInstanceOf(HTMLElement);
    expect(footerContent.querySelector('[data-tutorial="hf-player-hand"]')).toBeInTheDocument();
    expect(within(footerContent).getByTestId('hf-draw-discard-reason')).toHaveAttribute('aria-live', 'polite');
    expect(within(playArea as HTMLElement).queryByTestId('hf-draw-discard-reason')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByRole('button', { name: 'リセット' })).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('hand-and-foot-kbd-shortcuts')).toBeInTheDocument();
    mockExec.mockRejectedValueOnce(new Error('request failed'));
    fireEvent.click(within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }));
    expect(await within(playArea as HTMLElement).findByRole('alert')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '山札から引く' }),
    ).toBeInTheDocument();
  });

  it('uses player names as row headers and keeps the score column headers', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);

    const table = await screen.findByRole('table');
    expect(within(table).getByRole('rowheader', { name: 'あなた' })).toHaveAttribute('scope', 'row');
    expect(within(table).getByRole('rowheader', { name: 'CPU 1' })).toHaveAttribute('scope', 'row');
    for (const heading of ['プレイヤー', 'チーム', 'フット', 'ラウンド', '累積']) {
      expect(within(table).getByRole('columnheader', { name: heading })).toBeInTheDocument();
    }
  });

  it('shows the server score breakdown at round end and formats penalties as negative values', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-score-breakdown')).toBeInTheDocument());
    const breakdown = screen.getByTestId('hf-score-breakdown');
    for (const label of [
      'メルドのカード',
      '赤カナスタ',
      '黒カナスタ',
      '赤3',
      '上がりボーナス',
      '手札ペナルティ',
      'フットペナルティ',
    ]) {
      expect(breakdown).toHaveTextContent(label);
    }
    for (const value of ['125', '500', '300', '200', '100', '−45', '−12']) {
      expect(breakdown).toHaveTextContent(value);
    }
  });

  it('does not show score breakdown while the round is in progress', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, scoreBreakdown: roundEndState.scoreBreakdown });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByText('山札から引く')).toBeInTheDocument());
    expect(screen.queryByTestId('hf-score-breakdown')).not.toBeInTheDocument();
  });

  it('keeps the score table collapsed on mobile while retaining its data', async () => {
    vi.spyOn(cardDimensions, 'useIsMobile').mockReturnValue(true);
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);

    const scoreDetails = await screen.findByText('スコア表').then((summary) => summary.closest('details'));
    expect(scoreDetails).not.toHaveAttribute('open');
    expect(within(scoreDetails as HTMLElement).getByRole('table')).not.toBeVisible();
    expect(within(scoreDetails as HTMLElement).getByRole('rowheader', { name: 'あなた' })).not.toBeVisible();
  });

  it('uses stacked mobile hand rows and lets cards toggle outside the human turn', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    vi.spyOn(cardDimensions, 'useIsMobile').mockReturnValue(true);
    const cards = Array.from({ length: 15 }, (_, i) => ({ design: 'SPADE' as const, value: (i % 13) + 1 }));
    try {
      mockExec.mockResolvedValue({
        ...drawPhaseState,
        players: [{ ...basePlayers[0], cards, cardCount: cards.length }, basePlayers[1]],
      });
      const { unmount } = renderWithProviders(<HandAndFootPage />);
      await waitFor(() => expect(document.querySelector('[data-testid="hand-row"]')).not.toBeNull());
      const hand = document.querySelector<HTMLElement>('[data-tutorial="hf-player-hand"]');
      expect(hand).toHaveAttribute('data-tutorial', 'hf-player-hand');
      const rows = hand?.querySelectorAll<HTMLElement>('[data-testid="hand-row"]');
      expect(rows?.length).toBeGreaterThanOrEqual(2);
      for (const row of Array.from(rows ?? []).slice(1)) expect(row.style.marginTop).toMatch(/^-/);

      const cardsInHand = hand?.querySelectorAll('button') ?? [];
      fireEvent.click(cardsInHand[0]);
      expect(cardsInHand[0]).toHaveAttribute('aria-pressed', 'true');
      unmount();

      mockExec.mockResolvedValue({
        ...drawPhaseState,
        phase: HandAndFootPhase.ROUND_END,
        players: [{ ...basePlayers[0], cards, cardCount: cards.length }, basePlayers[1]],
      });
      renderWithProviders(<HandAndFootPage />);
      await waitFor(() => expect(document.querySelector('[data-testid="hand-row"]')).not.toBeNull());
      const nonTurnHand = document.querySelector<HTMLElement>('[data-tutorial="hf-player-hand"]');
      const nonTurnCard = nonTurnHand?.querySelector('button');
      expect(nonTurnCard).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(nonTurnCard as HTMLElement);
      expect(nonTurnCard).toHaveAttribute('aria-pressed', 'true');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('opens the score table on desktop', async () => {
    vi.spyOn(cardDimensions, 'useIsMobile').mockReturnValue(false);
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);

    const scoreDetails = await screen.findByText('スコア表').then((summary) => summary.closest('details'));
    expect(scoreDetails).toHaveAttribute('open');
    expect(within(scoreDetails as HTMLElement).getByRole('table')).toBeVisible();
  });

  it('uses the CPU accordion for revealed CPU hands and keeps it closed on mobile', async () => {
    vi.spyOn(cardDimensions, 'useIsMobile').mockReturnValue(true);
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<HandAndFootPage />);

    const accordion = await screen.findByTestId('cpu-accordion');
    expect(accordion).not.toHaveAttribute('open');
    expect(within(accordion).getByText(/CPU 1:/)).not.toBeVisible();
  });

  // 最初の手札が配られるまでは捨て札の山がないので表示しない
  it('hides discard pile when there is no discard top', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, discardTop: null });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.queryByTestId('hf-discard-pile')).not.toBeInTheDocument());
  });

  it('shows discard pile when discard top exists', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-discard-pile')).toBeInTheDocument());
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(drawPhaseState);
  });

  // **既に上がっているチームには最低点が無い。** ここまで無効化すると、
  // 開いた後のメルドが打てなくなる (PR のレビュー指摘)。
  it('keeps the meld button live for a team that has already opened', async () => {
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      teams: [
        { ...meldPhaseState.teams[0], melds: [{ rank: 5, cards: [], isCanasta: false, isNatural: true }] },
        meldPhaseState.teams[1],
      ],
    });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());

    // 10+10+5 = 25。初回最低点 (50) には届かないが、開いているので関係ない。
    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♠ 7' }));

    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('選択合計: 25'));
    expect(screen.getByRole('button', { name: 'メルドする' })).toBeEnabled();
  });

  it('shows meld phase buttons', async () => {
    mockExec.mockResolvedValue({ ...meldPhaseState, minMeld: 90 });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'メルドする' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument();
  });

  it('shows the initial-meld minimum and updates the running total as cards are selected', async () => {
    // Team 0 has no melds and cumulative score 0 -> initial-meld minimum is 50.
    mockExec.mockResolvedValue({ ...meldPhaseState, minMeld: 90 });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());
    const readout = screen.getByTestId('hf-meld-points');
    // Nothing selected: total 0, below the 50 minimum -> warning styling.
    expect(readout).toHaveTextContent('初回メルド最低点: 90 / 選択合計: 0');
    expect(readout.className).toContain('text-ds-warning');

    // Select the two 10s (10 points each) -> running total 20.
    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 10' }));
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('選択合計: 20'));
    expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('初回メルド最低点: 90 / 選択合計: 20');
  });

  it('announces meld points in a live region without duplicating the meld button description', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());

    const announcement = screen.getByTestId('hf-meld-points-announcement');
    expect(announcement).toHaveAttribute('aria-live', 'polite');
    expect(announcement).toHaveTextContent('初回メルド最低点: 50 / 選択合計: 0');
    expect(screen.getByRole('button', { name: 'メルドする' })).not.toHaveAttribute(
      'aria-describedby',
      'hf-meld-points',
    );

    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    await waitFor(() => expect(announcement).toHaveTextContent('初回メルド最低点: 50 / 選択合計: 10'));
  });

  // #5663: 初回メルドの最低点に満たない選択でもボタンが押せてしまい、サーバーの
  // バリデーションで弾かれて初めて気づいた。警告テキストは既に出ていたのに、
  // ボタンの無効化条件がそれを見ていなかった。
  it('blocks the meld button while the selection is under the initial minimum', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());

    // 3枚選んでも 10+10+5 = 25 で、最低点 50 に届かない。
    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♠ 7' }));

    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('選択合計: 25'));
    expect(screen.getByRole('button', { name: 'メルドする' })).toBeDisabled();
  });

  it('allows the meld once the selection reaches the minimum', async () => {
    // 累計マイナス -> 最低点 15。7 が3枚でちょうど 15 なので**境界そのもの**。
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      minMeld: 15,
      players: [{ ...basePlayers[0], cumulativeScore: -10 }, basePlayers[1]],
    });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '♠ 7' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 7' }));
    fireEvent.click(screen.getByRole('button', { name: '♥ 7' }));

    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('選択合計: 15'));
    expect(screen.getByRole('button', { name: 'メルドする' })).toBeEnabled();
  });

  // 3枚未満の既存の無効化条件はそのまま。
  it('still blocks a meld of fewer than three cards', async () => {
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      minMeld: 15,
      players: [{ ...basePlayers[0], cumulativeScore: -10 }, basePlayers[1]],
    });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());

    // 2枚で 20 点。最低点 15 は超えているのに、枚数が足りないので押せない。
    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 10' }));

    expect(screen.getByRole('button', { name: 'メルドする' })).toBeDisabled();
  });

  it('highlights the readout in success when the selection meets the minimum', async () => {
    // Negative cumulative score -> minimum 15; selecting the two 10s totals 20.
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      minMeld: 15,
      players: [{ ...basePlayers[0], cumulativeScore: -10 }, basePlayers[1]],
    });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());
    // Nothing selected yet: 0 < 15 -> warning.
    expect(screen.getByTestId('hf-meld-points').className).toContain('text-ds-warning');
    fireEvent.click(screen.getByRole('button', { name: '♠ 10' }));
    fireEvent.click(screen.getByRole('button', { name: '♣ 10' }));
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toHaveTextContent('選択合計: 20'));
    expect(screen.getByTestId('hf-meld-points').className).toContain('text-ds-success');
  });

  it('shows only the selected total once the team has already opened', async () => {
    mockExec.mockResolvedValue({
      ...meldPhaseState,
      teams: [
        { team: 0, melds: [{ cards: [], isNatural: true, isCanasta: false, rank: 7 }], red3Count: 0, red3s: [] },
        { team: 1, melds: [], red3Count: 0, red3s: [] },
      ],
    });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-meld-points')).toBeInTheDocument());
    const readout = screen.getByTestId('hf-meld-points');
    expect(readout).toHaveTextContent('選択合計: 0');
    expect(readout).not.toHaveTextContent('初回メルド最低点');
    expect(readout.className).toContain('text-ds-text-muted');
  });

  it('calls skipmeld command when skip button clicked', async () => {
    mockExec.mockResolvedValue(meldPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'スキップ' })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(discardPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('skipmeld'));
  });

  it('shows discard phase buttons', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨てる' })).toBeInTheDocument());
    expect(
      within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '捨てる' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '上がる' })).toBeInTheDocument();
  });

  it('disables go out and explains the unmet requirement when the player is not in their foot', async () => {
    mockExec.mockResolvedValue(discardPhaseState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '上がる' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '上がる' })).toBeDisabled();
    expect(screen.getByTestId('hf-go-out-guidance')).toHaveTextContent('まだフットに入っていないため上がれません');
  });

  it('shows the missing canasta reason when the player is in foot but lacks a mixed canasta', async () => {
    mockExec.mockResolvedValue(goOutNeedBlackState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-go-out-guidance')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '上がる' })).toBeDisabled();
    expect(screen.getByTestId('hf-go-out-guidance')).toHaveTextContent('黒（ミックス）カナスタが不足しています');
  });

  it('enables go out and confirms readiness once every requirement is met', async () => {
    mockExec.mockResolvedValue(goOutReadyState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-go-out-guidance')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '上がる' })).not.toBeDisabled();
    expect(screen.getByTestId('hf-go-out-guidance')).toHaveTextContent('上がれます');
  });

  it('calls goout command when go out is clicked while ready', async () => {
    mockExec.mockResolvedValue(goOutReadyState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '上がる' })).not.toBeDisabled());
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(screen.getByRole('button', { name: '上がる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('goout'));
  });

  it('shows next round button at round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('shows win celebration at game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
  });

  it('shows 次のゲーム at game-end and fires reset directly (no confirm)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, {
        cpuDifficulty: 1,
        pointLimit: 5000,
      }),
    );
    expect(screen.queryByRole('button', { name: '確認' })).not.toBeInTheDocument();
  });

  it('shows the disabled reason for draw-from-discard when no cards are selected', async () => {
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const reason = screen.getByTestId('hf-draw-discard-reason');
    expect(reason).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute('aria-describedby', reason.id);
    expect(reason).toHaveTextContent('手札からトップカードと同ランクの2枚を選択してください');
  });

  it('renders the frozen badge and reason when the discard pile is frozen', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByTestId('hf-frozen-badge')).toBeInTheDocument());
    expect(screen.getByTestId('hf-discard-pile')).toHaveClass(
      'bg-ds-surface',
      'border-ds-border-subtle',
      'ring-2',
      'ring-ds-info',
    );
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent(
      'フリーズ中はワイルドカードでの代用ができません',
    );
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveAttribute('role', 'status');
  });

  it('switches the reason to selectOneMore once the player selects one card', async () => {
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() =>
      expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent(
        '手札からトップカードと同ランクの2枚を選択してください',
      ),
    );
    const handCards = screen.getAllByRole('button', { pressed: false }).filter((b) => b.hasAttribute('aria-pressed'));
    fireEvent.click(handCards[0]);
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent('もう1枚選択してください');
  });

  it('clears the reason and enables the draw button when exactly 2 cards are selected', async () => {
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByRole('button', { pressed: false }).filter((b) => b.hasAttribute('aria-pressed'));
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent('2枚選択済みです。捨て札を取れます');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute(
      'aria-describedby',
      screen.getByTestId('hf-draw-discard-reason').id,
    );
  });

  it('announces frozen pile availability when two cards are selected', async () => {
    mockExec.mockResolvedValue({ ...drawPhaseState, isFrozen: true });
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByRole('button', { pressed: false }).filter((b) => b.hasAttribute('aria-pressed'));
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent(
      '2枚選択済みです。フリーズ中の捨て札を取れます',
    );
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute(
      'aria-describedby',
      'hf-draw-discard-reason',
    );
  });

  it('warns when more than 2 cards are selected', async () => {
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    const handCards = screen.getAllByRole('button', { pressed: false }).filter((b) => b.hasAttribute('aria-pressed'));
    fireEvent.click(handCards[0]);
    fireEvent.click(handCards[1]);
    fireEvent.click(handCards[2]);
    expect(screen.getByTestId('hf-draw-discard-reason')).toHaveTextContent('選択は2枚までです');
    expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeDisabled();
  });

  it('includes the four core rules in the tutorial', async () => {
    renderWithProviders(<HandAndFootPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    const next = () => fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    next();
    next();
    next();
    next();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      '凍結中の捨て札を取るには、同ランクのナチュラルカードを2枚使います。',
    );
  });

  afterEach(() => {
    localStorage.clear();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the settings panel', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('renders CPU hand card count in Japanese at round end without raw "cards"', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<HandAndFootPage />);
    const cpuHandInfo = await screen.findByText('CPU 1: 15枚');
    expect(cpuHandInfo).toBeInTheDocument();
    expect(cpuHandInfo).not.toHaveTextContent('cards');
    expect(screen.queryByText(/15 cards/)).not.toBeInTheDocument();
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<HandAndFootPage />);
    expect(await screen.findByText('ドロー', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('draw', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('HandAndFootPage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<HandAndFootPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<HandAndFootPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<HandAndFootPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

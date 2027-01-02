import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ramschApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, RamschResponse } from '../types/card';
import { RamschPhase } from '../types/phases';
import { RamschPage } from './RamschPage';

vi.mock('../api/gameApi', async () => {
  const actual = await vi.importActual<typeof import('../api/gameApi')>('../api/gameApi');
  return { ...actual, ramschApi: { exec: vi.fn() } };
});

const mockExec = vi.mocked(ramschApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as Card;

const player = (id: number, overrides: Partial<RamschResponse['players'][number]> = {}) => ({
  id,
  isHuman: id === 0,
  cardCount: 10,
  cards: id === 0 ? [card('SPADE', 7), card('SPADE', 8), card('HEART', 10)] : [],
  cardPoints: 0,
  roundsWon: 0,
  roundsLost: 0,
  roundScore: 0,
  cumulativeScore: 0,
  trickCount: 0,
  ...overrides,
});

const baseState: RamschResponse = {
  players: [player(0), player(1), player(2)],
  phase: RamschPhase.PLAY,
  roundNumber: 1,
  trickNumber: 1,
  currentPlayerIdx: 0,
  currentTrick: [],
  forehandIdx: 0,
  middlehandIdx: 1,
  rearhandIdx: 2,
  dealerIdx: 2,
  loserIdx: -1,
  durchmarsch: false,
  durchmarschIdx: -1,
  gameEndFlag: false,
  winnerIdx: -1,
  leadPlayerIdx: 0,
  trickWinnerIdx: -1,
  config: { cpuDifficulty: 1, targetScore: 500 },
  message: '',
} as RamschResponse;

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue(baseState);
});

describe('RamschPage', () => {
  it('celebrates when the human has the best cumulative score at game end', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.GAME_END,
      gameEndFlag: true,
      winnerIdx: 0,
      players: [
        player(0, { cumulativeScore: -5 }),
        player(1, { cumulativeScore: -20 }),
        player(2, { cumulativeScore: -32 }),
      ],
    });
    renderWithProviders(<RamschPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU has the best cumulative score at game end', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.GAME_END,
      gameEndFlag: true,
      winnerIdx: 1,
      players: [
        player(0, { cumulativeScore: -20 }),
        player(1, { cumulativeScore: -5 }),
        player(2, { cumulativeScore: -32 }),
      ],
    });
    renderWithProviders(<RamschPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('shows you when the human player is the dealer', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      dealerIdx: 0,
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByText(/ディーラー:/)).toBeInTheDocument());
    expect(screen.getByText(/ディーラー:/)).toHaveTextContent('ディーラー: あなた');
  });

  it('shows the CPU name using its zero-based player number when the dealer is a CPU', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      dealerIdx: 2,
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByText(/ディーラー:/)).toHaveTextContent('ディーラー: CPU 2'));
  });

  it('shows the three-player trick-taking skeleton while loading', () => {
    mockExec.mockReturnValue(new Promise(() => {}));
    const { container } = renderWithProviders(<RamschPage />);

    expect(container.querySelectorAll('[data-skeleton-section="opponent"]')).toHaveLength(2);
    expect(container.querySelector('[data-skeleton-section="trick-area"]')).toBeInTheDocument();
    expect(container.querySelector('[data-skeleton-section="footer-hand"]')).toBeInTheDocument();
  });

  // **切り札と得点の向きを常に出す。** スカート系のつもりで来た人が真っ先に
  // 取り違えるところで、無ければ盤が読めない。
  it('always states that jacks are trump and that points are penalties', async () => {
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-trump-note')).toBeInTheDocument());
    expect(screen.getByTestId('ramsch-trump-note')).toHaveTextContent('ジャック');
    expect(screen.getByTestId('ramsch-scoring-note')).toHaveTextContent('失います');
  });

  // **伏せ札はサーバが返すまで出さない。** 最終トリックの獲得者が受け取る 2 枚で、
  // 途中で見えると終盤の判断が完全情報になる。
  it('does not show the skat while the round is running', async () => {
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-trump-note')).toBeInTheDocument());
    expect(screen.queryByTestId('ramsch-skat-reveal')).not.toBeInTheDocument();
  });

  it('shows the skat once the server reveals it', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      skat: [card('SPADE', 1), card('HEART', 10)],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-skat-reveal')).toBeInTheDocument());
  });

  // **誰が負けたかを表の中で言う。** 罰点なので数字だけ並べると、多い人が
  // 勝っているように読める。
  it('marks the player who took the most points as the loser', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      loserIdx: 1,
      // 罰点を受けた席は roundScore が負になる (ドメインの `SetRoundScore(-cardPoints)`)。
      // ここを 0 のままにすると、サーバが返さない盤を検査することになる。
      players: [
        player(0, { cardPoints: 30 }),
        player(1, { cardPoints: 78, roundScore: -78 }),
        player(2, { cardPoints: 12 }),
      ],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-loser-1')).toBeInTheDocument());
    // **負のコントロール**: 点の少ない席には印が付かない。
    expect(screen.queryByTestId('ramsch-loser-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ramsch-loser-0')).not.toBeInTheDocument();
  });

  it('shows each round score and cumulative change only after the round ends', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      players: [
        player(0, { roundScore: 12, cumulativeScore: 12 }),
        player(1, { roundScore: -78, cumulativeScore: -78 }),
        player(2, { roundScore: 0, cumulativeScore: 0 }),
      ],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-round-score-1')).toHaveTextContent('-78'));
    expect(screen.getByTestId('ramsch-cumulative-change-1')).toHaveTextContent('-78');
    expect(screen.getByTestId('ramsch-cumulative-change-0')).toHaveTextContent('+12');
    expect(screen.getByTestId('ramsch-cumulative-change-2')).toHaveTextContent(/^±0$/);

    mockExec.mockResolvedValue({ ...baseState, phase: RamschPhase.PLAY });
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(screen.queryByTestId('ramsch-round-score-1')).not.toBeInTheDocument());
  });

  it('marks every player with the best cumulative score only when the game ends', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.GAME_END,
      gameEndFlag: true,
      players: [
        player(0, { cumulativeScore: -5 }),
        player(1, { cumulativeScore: -5 }),
        player(2, { cumulativeScore: -32 }),
      ],
    });
    renderWithProviders(<RamschPage />);

    await waitFor(() => expect(screen.getByTestId('ramsch-winner-0')).toHaveTextContent('勝者'));
    expect(screen.getByTestId('ramsch-winner-1')).toHaveTextContent('勝者');
    expect(screen.queryByTestId('ramsch-winner-2')).not.toBeInTheDocument();
  });

  it('does not mark a winner during play or at round end', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      players: [
        player(0, { cumulativeScore: -5 }),
        player(1, { cumulativeScore: -15 }),
        player(2, { cumulativeScore: -32 }),
      ],
    });
    renderWithProviders(<RamschPage />);

    await waitFor(() => expect(screen.getByTestId('ramsch-round-score-0')).toBeInTheDocument());
    expect(screen.queryByTestId('ramsch-winner-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ramsch-winner-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ramsch-winner-2')).not.toBeInTheDocument();
  });

  // Durchmarsch は別の印。敗者の印を出すと、総取りした人が負けたように読める。
  it('marks a Durchmarsch instead of a loser', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      loserIdx: -1,
      durchmarsch: true,
      durchmarschIdx: 0,
      players: [player(0, { cardPoints: 120 }), player(1), player(2)],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-durchmarsch-0')).toBeInTheDocument());
    expect(screen.queryByTestId('ramsch-loser-0')).not.toBeInTheDocument();
  });

  it('plays the selected card', async () => {
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-trump-note')).toBeInTheDocument());

    const playButton = screen.getByRole('button', { name: 'カードを出す' });
    // 手札から 1 枚選ぶまでは押せない（選択なしで出せてしまわないこと）。
    expect(playButton).toBeDisabled();

    const cards = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-label')?.startsWith('♠'));
    expect(cards.length).toBeGreaterThan(0);
    fireEvent.click(cards[0]);
    fireEvent.click(screen.getByRole('button', { name: 'カードを出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', expect.objectContaining({ cardIndex: 0 })));
  });

  it('advances the trick', async () => {
    mockExec.mockResolvedValue({ ...baseState, phase: RamschPhase.TRICK_END });
    renderWithProviders(<RamschPage />);
    fireEvent.click(await screen.findByRole('button', { name: '次のトリック' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('highlights only the winning card after the trick ends, even when the winner differs from the leader', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.TRICK_END,
      leadPlayerIdx: 1,
      trickWinnerIdx: 2,
      currentTrick: [
        { playerIdx: 1, card: card('SPADE', 7) },
        { playerIdx: 0, card: card('HEART', 10) },
        { playerIdx: 2, card: card('SPADE', 1) },
      ],
    });
    renderWithProviders(<RamschPage />);
    await screen.findByRole('button', { name: '次のトリック' });
    const cards = screen.getAllByTestId('trick-display-cards')[0].children;
    expect(cards[0]).not.toHaveAttribute('data-trick-winner');
    expect(cards[1]).not.toHaveAttribute('data-trick-winner');
    expect(cards[2]).toHaveAttribute('data-trick-winner', 'true');
    expect(screen.getByTestId('trick-winner-badge')).toHaveTextContent('獲得者');
  });

  it('does not show a winner while a trick is in progress', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      currentTrick: [{ playerIdx: 0, card: card('SPADE', 7) }],
    });
    renderWithProviders(<RamschPage />);
    await screen.findByTestId('trick-display-cards');
    expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument();
  });

  it('advances the round', async () => {
    mockExec.mockResolvedValue({ ...baseState, phase: RamschPhase.ROUND_END });
    renderWithProviders(<RamschPage />);
    fireEvent.click(await screen.findByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });
});

// **同点のラウンドが「誰も負けていない」ように見えていた (#6603)。**
// ドメインは同点なら loserIdx を -1 にしたうえで該当者全員に罰点を課すので、
// `loserIdx === p.id` だけを見ると印がどこにも付かない。CUI は roundTied で
// 同じ状況を明示している。
describe('RamschPage tied round', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks every tied player, not none of them', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      // 同点なので loserIdx は -1。罰点は両者が負う。
      loserIdx: -1,
      players: [
        player(0, { cardPoints: 55, roundScore: -55 }),
        player(1, { cardPoints: 55, roundScore: -55 }),
        player(2, { cardPoints: 10 }),
      ],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-loser-0')).toBeInTheDocument());
    expect(screen.getByTestId('ramsch-loser-1')).toBeInTheDocument();
    // **負のコントロール**: 失点していない席には付かない。
    expect(screen.queryByTestId('ramsch-loser-2')).not.toBeInTheDocument();
    // 2 人に印が付いた理由を言う。
    expect(screen.getByTestId('ramsch-round-tied')).toBeInTheDocument();
  });

  it('does not claim a tie when one player lost alone', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      phase: RamschPhase.ROUND_END,
      loserIdx: 1,
      players: [player(0), player(1, { cardPoints: 78, roundScore: -78 }), player(2)],
    });
    renderWithProviders(<RamschPage />);
    await waitFor(() => expect(screen.getByTestId('ramsch-loser-1')).toBeInTheDocument());
    expect(screen.queryByTestId('ramsch-round-tied')).not.toBeInTheDocument();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { whistApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, WhistResponse } from '../types/card';
import { WhistPage } from './WhistPage';

vi.mock('../api/gameApi', () => ({
  whistApi: { exec: vi.fn() },
  actionLogApi: { whist: vi.fn() },
}));

const mockExec = vi.mocked(whistApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<WhistResponse> = {}): WhistResponse {
  return {
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 3,
        cards: [card('SPADE', 1), card('HEART', 5), card('DIAMOND', 9)],
        roundScore: 0,
        cumulativeScore: 0,
        trickCount: 0,
        team: 0,
      },
      { id: 1, isHuman: false, cardCount: 3, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0, team: 1 },
      { id: 2, isHuman: false, cardCount: 3, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0, team: 0 },
      { id: 3, isHuman: false, cardCount: 3, cards: [], roundScore: 0, cumulativeScore: 0, trickCount: 0, team: 1 },
    ],
    phase: 0,
    roundNumber: 1,
    trickNumber: 1,
    currentPlayerIdx: 0,
    currentTrick: [],
    lastTrick: [],
    lastTrickWinner: -1,
    trumpSuit: 0,
    dealerIdx: 0,
    teamScores: [0, 0],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    validPlayIndices: [],
    message: '',
    config: { cpuDifficulty: 1, pointLimit: 5 },
    ...overrides,
  };
}

const playState = makeState();
const gameEndState = makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 });

beforeEach(() => {
  mockExec.mockResolvedValue(playState);
});

describe('WhistPage', () => {
  it('celebrates when the human team wins the game', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<WhistPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins the game', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 3, gameEndFlag: true, winnerTeam: 1 }));
    renderWithProviders(<WhistPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('keeps status labels intact and wraps between items', async () => {
    renderWithProviders(<WhistPage />);
    const row = await screen.findByTestId('wh-status-row');
    expect(row).toHaveClass('flex-wrap');
    expect(row.querySelectorAll('span.whitespace-nowrap').length).toBeGreaterThanOrEqual(3);
  });
  it('renders the game message in the footer message region', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'あなたの手番です' }));
    renderWithProviders(<WhistPage />);

    const footerMessage = await screen.findByTestId('game-footer-message');
    expect(footerMessage).toHaveTextContent('あなたの手番です');
  });

  it('announces trump beside its card name while preserving other card names', async () => {
    mockExec.mockResolvedValue(makeState({ trumpSuit: 1 }));
    renderWithProviders(<WhistPage />);

    expect(await screen.findByTestId('whist-human-team')).toHaveTextContent('あなた:');
    expect(screen.queryByText('label.you', { exact: true })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '♠ A (切り札)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♥ 5' })).toBeInTheDocument();
  });

  it('shows the configured target score alongside the team scores', async () => {
    mockExec.mockResolvedValue(makeState({ teamScores: [12, 8], config: { cpuDifficulty: 1, pointLimit: 37 } }));
    renderWithProviders(<WhistPage />);

    expect(await screen.findByText(/目標スコア: 37/)).toHaveTextContent('チームスコア · 目標スコア: 37');
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
  });

  it('announces round points separately from cumulative team scores, including zero-point rounds', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        teamScores: [12, 8],
        players: makeState().players.map((player) => ({
          ...player,
          roundScore: player.team === 0 ? 0 : 3,
        })),
      }),
    );
    renderWithProviders(<WhistPage />);

    await waitFor(() =>
      expect(screen.getByText(/ラウンド終了。チーム 0: \+0 \(合計 12\), チーム 1: \+3 \(合計 8\)/)).toBeInTheDocument(),
    );
  });

  it('shows the previous trick, its player and winner after advancing', async () => {
    const previous = [{ playerIdx: 0, card: card('SPADE', 1) }];
    mockExec.mockResolvedValue(makeState({ lastTrick: previous, lastTrickWinner: 0 }));
    renderWithProviders(<WhistPage />);
    expect(await screen.findByText('直前のトリック')).toBeInTheDocument();
    expect(screen.getByTestId('trick-winner-badge')).toHaveTextContent('勝者');
    expect(screen.getByTestId('trick-display-cards').querySelector('img')).toHaveAttribute('alt', 'あなたが出した♠ A');
  });

  it('highlights the winning card while a trick is awaiting confirmation', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        currentTrick: [
          { playerIdx: 0, card: card('SPADE', 1) },
          { playerIdx: 1, card: card('HEART', 5) },
          { playerIdx: 2, card: card('DIAMOND', 9) },
          { playerIdx: 3, card: card('CLUB', 13) },
        ],
        lastTrickWinner: 2,
      }),
    );
    renderWithProviders(<WhistPage />);

    const winningCard = await screen.findByTestId('trick-winner-badge');
    expect(winningCard).toHaveTextContent('勝者');
    expect(winningCard.parentElement).toHaveAttribute('data-trick-winner', 'true');
    expect(winningCard.parentElement?.querySelector('[class*="ring-ds-warning"]')).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<WhistPage />);
    // useTrickGameBase fires the mount reset with four positional args.
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, { cpuDifficulty: 1, pointLimit: 5 }),
    );
  });

  // The phase key map must hold bare keys; usePhaseNames adds the `phase.`
  // prefix itself, so a prefixed key resolved to the literal
  // "phase.phase.play" on screen. See issue #4374.
  it('renders the translated phase name, not the raw i18n key', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('プレイ'));
    expect(screen.getByTestId('phase-indicator')).not.toHaveTextContent('phase.');
  });

  it('lists the keyboard shortcuts in a collapsible panel', async () => {
    renderWithProviders(<WhistPage />);
    const panel = await screen.findByTestId('wh-kbd-shortcuts');
    // Closed by default so it stays discreet.
    expect(panel).not.toHaveAttribute('open');
    expect(screen.getByText('キーボードショートカット')).toBeInTheDocument();
    // While collapsed the rows are not mounted, so they add no text to the page
    // — the shortcut labels name the same actions as the buttons around them.
    // See KeyboardShortcutsPanel and issue #4369.
    expect(screen.queryByText('次のトリック / ラウンドへ進む')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('キーボードショートカット'));
    // The 'n' advance shortcut and card-selection keys are advertised.
    expect(screen.getByText('次のトリック / ラウンドへ進む')).toBeInTheDocument();
    expect(screen.getByText('数字キーで手札のカードを選択')).toBeInTheDocument();
  });

  it('shows a known hint reason translated', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValueOnce(makeState({ hint: { cardIndex: 0, reason: 'trump_cut' } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/トランプでカット/)).toBeInTheDocument());
  });

  it('names the recommended card (suit + rank) in the hint text, not just its index', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    // cardIndex 0 in the human hand is ♠ A.
    mockExec.mockResolvedValueOnce(makeState({ hint: { cardIndex: 0, reason: 'trump_cut' } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/♠ A/)).toBeInTheDocument());
  });

  it('falls back to generic text for an unknown hint reason', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValueOnce(makeState({ hint: { cardIndex: 1, reason: 'brand_new_reason' } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    // Unknown reason -> hintReason.fallback, not the raw "brand_new_reason" key.
    await waitFor(() => expect(screen.getByText(/最善手/)).toBeInTheDocument());
    expect(screen.queryByText(/brand_new_reason/)).not.toBeInTheDocument();
  });

  it('advances to the next trick when pressing n at trick end', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1 }));
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'n' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('advances to the next round when pressing n at round end', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2 }));
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.keyDown(document.body, { key: 'n' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows mid-game リセット button that opens confirm dialog', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('executes reset after confirm dialog is accepted', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, { cpuDifficulty: 1, pointLimit: 5 }),
    );
  });

  it('shows 次のゲーム and fires reset directly at game end (no confirm)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('color-codes the human player team badge (team 0 → info)', async () => {
    renderWithProviders(<WhistPage />);
    const humanTeam = await screen.findByTestId('whist-human-team');
    expect(humanTeam.querySelector('span')).toHaveClass('text-ds-info');
  });

  it('color-codes the score-table team rows (team 0 info, team 1 error)', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getAllByText('チーム 0').length).toBeGreaterThan(0));
    // Score-table cells render the team label inside a colored chip span.
    const team0Chips = screen.getAllByText('チーム 0').filter((el) => el.className.includes('text-ds-info'));
    const team1Chips = screen.getAllByText('チーム 1').filter((el) => el.className.includes('text-ds-error-text'));
    expect(team0Chips.length).toBeGreaterThan(0);
    expect(team1Chips.length).toBeGreaterThan(0);
  });

  it("shows each player's trick count in both desktop and mobile layouts", async () => {
    const originalWidth = window.innerWidth;
    const state = makeState({
      players: playState.players.map((p, index) => ({
        ...p,
        trickCount: index === 0 ? 2 : index === 1 ? 3 : p.trickCount,
      })),
    });
    mockExec.mockResolvedValue(state);

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
      window.dispatchEvent(new Event('resize'));
      renderWithProviders(<WhistPage />);

      await waitFor(() => {
        expect(screen.getByTestId('whist-human-team')).toHaveTextContent('獲得2トリック');
        expect(screen.getByText(/CPU 1: 獲得3トリック/)).toBeInTheDocument();
      });
      expect(document.body.textContent).not.toContain('{{');

      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
      window.dispatchEvent(new Event('resize'));

      await waitFor(() => {
        expect(screen.getByTestId('whist-human-team')).toHaveTextContent('獲得2トリック');
        expect(screen.getByText(/CPU 1: 獲得3トリック/)).toBeInTheDocument();
      });
      expect(document.body.textContent).not.toContain('{{');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  // **ドメインは合法手を判定済みなのに、画面が使っていなかった (#4742)。**
  // フォロースートに反する札もクリックでき、サーバーのエラーが返って初めて
  // 出せないと分かる状態だった。
  it('dims the cards that follow-suit forbids on the human play turn', async () => {
    // 手札は SPADE A / HEART 5 / DIAMOND 9。合法なのは index 1 だけ。
    mockExec.mockResolvedValue(makeState({ phase: 0, currentPlayerIdx: 0, validPlayIndices: [1] }));
    renderWithProviders(<WhistPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAttribute('aria-disabled', 'true');
    expect(cards[1]).not.toHaveAttribute('aria-disabled', 'true');
    expect(cards[2]).toHaveAttribute('aria-disabled', 'true');
  });

  // **空を「制限なし」と読まない。**CPU の手番では制限そのものを送っていない。
  // 長さで判定すると「1枚も出せない」局面と区別が付かなくなる。
  it('leaves every card enabled when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 0, currentPlayerIdx: 1, validPlayIndices: [] }));
    renderWithProviders(<WhistPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(3);
    for (const c of cards) {
      expect(c).not.toHaveAttribute('aria-disabled', 'true');
    }
  });

  // サーバが札を名指しせずに理由だけ返すことがある。そのとき名前と番号は
  // どちらもプレースホルダに落ちる ── ここを一度も通していなかったので、
  // ヒント行が壊れても誰も気付かない (#6663 のカバレッジ)。
  it('falls back to a placeholder when the server names no card', async () => {
    renderWithProviders(<WhistPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValueOnce(makeState({ hint: { reason: 'trump_cut' } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

    const region = await screen.findByTestId('whist-hint-live');
    await waitFor(() => expect(region).toHaveTextContent('[-]'));
    expect(region).toHaveTextContent('推奨');
    expect(region).not.toHaveTextContent('{{');
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'mobile placement check' }));
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      renderWithProviders(<WhistPage />);
      const message = await screen.findByText('mobile placement check');
      expect(message.closest('[data-testid="game-footer-message"]')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });
});

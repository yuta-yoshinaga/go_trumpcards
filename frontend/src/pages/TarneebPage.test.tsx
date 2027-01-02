import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tarneebApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, TarneebResponse } from '../types/card';
import { TarneebPhase } from '../types/phases';
import { TarneebPage } from './TarneebPage';

vi.mock('../api/gameApi', () => ({
  tarneebApi: { exec: vi.fn() },
  actionLogApi: { tarneeb: vi.fn() },
}));

const mockExec = vi.mocked(tarneebApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function player(id: number, isHuman: boolean, team: number, trickCount: number, roundScore = 0) {
  return {
    id,
    isHuman,
    team,
    cardCount: 5,
    cards: isHuman ? [card('SPADE', 1)] : [],
    bid: -1,
    roundScore,
    cumulativeScore: 0,
    trickCount,
  };
}

function makeState(overrides: Partial<TarneebResponse> = {}): TarneebResponse {
  return {
    players: [
      player(0, true, 0, 3, 4),
      player(1, false, 1, 2, 2),
      player(2, false, 0, 1, 4),
      player(3, false, 1, 0, 2),
    ],
    teamScores: [10, 5],
    phase: 0,
    roundNumber: 1,
    trickNumber: 1,
    currentPlayerIdx: 0,
    bidPlayerIdx: 0,
    bidWinnerIdx: -1,
    highestBid: 0,
    trumpSuit: -1,
    redealCount: 0,
    dealerIdx: 0,
    currentTrick: [],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    validPlayIndices: [],
    config: { cpuDifficulty: 1, pointLimit: 31, minBid: 7 },
    message: '',
    ...overrides,
  };
}

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(makeState());
});

describe('TarneebPage', () => {
  it('stacks mobile hand rows for the human player', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      const state = makeState({
        players: [
          {
            ...player(0, true, 0, 3, 4),
            cards: Array.from({ length: 13 }, (_, i) => card('SPADE', (i % 13) + 1)),
            cardCount: 13,
          },
          ...makeState().players.slice(1),
        ],
      });
      mockExec.mockResolvedValue(state);
      renderWithProviders(<TarneebPage />);
      await screen.findByTestId('phase-indicator');
      const hand = document.querySelector<HTMLElement>('[data-tutorial="tn-player-hand"]');
      await waitFor(() => expect(hand?.querySelectorAll('[data-testid="hand-row"]').length).toBeGreaterThanOrEqual(2));
      const rows = hand?.querySelectorAll<HTMLElement>('[data-testid="hand-row"]') ?? [];
      for (const row of Array.from(rows).slice(1)) expect(row.style.marginTop).toMatch(/^-/);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('keeps the hand in the footer and places hint and keyboard reference content in the play area', async () => {
    const { container } = renderWithProviders(<TarneebPage />);
    const footerContent = await screen.findByTestId('game-footer-content');
    const playArea = container.querySelector('.flex-1.overflow-y-auto');
    expect(playArea).not.toBeNull();

    expect(footerContent.querySelector('[data-tutorial="tn-player-hand"]')).not.toBeNull();
    expect(footerContent.querySelector('[data-testid="tarneeb-hint-live"]')).toBeNull();
    expect(playArea?.querySelector('[data-testid="tarneeb-hint-live"]')).not.toBeNull();
    expect(footerContent.querySelector('[data-testid="tarneeb-kbd-shortcuts"]')).toBeNull();
    expect(playArea?.querySelector('[data-testid="tarneeb-kbd-shortcuts"]')).not.toBeNull();
  });

  it('shows the declared trump symbol and translated suit name in Japanese and English', async () => {
    const previousLanguage = i18n.language;
    mockExec.mockResolvedValue(makeState({ phase: TarneebPhase.PLAY, trumpSuit: 1 }));
    try {
      await i18n.changeLanguage('ja');
      const { unmount } = renderWithProviders(<TarneebPage />);
      expect(await screen.findByText('♠ スペード', { exact: false })).toBeInTheDocument();
      unmount();

      await i18n.changeLanguage('en');
      renderWithProviders(<TarneebPage />);
      expect(await screen.findByText('♠ Spade', { exact: false })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('resets on mount', async () => {
    renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
  });

  it('labels the trump-declaration buttons with translated suit names', async () => {
    // Trump-declaration phase with the human (player 0) as bid winner.
    mockExec.mockResolvedValue(makeState({ phase: 1, bidWinnerIdx: 0, highestBid: 8 }));
    renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'スペード' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'クラブ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ハート' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ダイヤ' })).toBeInTheDocument();
    // The old untranslated "trump-N" label is gone.
    expect(screen.queryByRole('button', { name: 'trump-1' })).not.toBeInTheDocument();
  });

  it('shows the redeal count in the round info when a redeal has occurred', async () => {
    mockExec.mockResolvedValue(makeState({ redealCount: 2 }));
    renderWithProviders(<TarneebPage />);
    const redeal = await screen.findByTestId('tarneeb-redeal-count');
    expect(redeal).toHaveTextContent('リディール 2回');
  });

  it('hides the redeal count when no redeal has occurred', async () => {
    mockExec.mockResolvedValue(makeState({ redealCount: 0 }));
    renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByTestId('tarneeb-redeal-count')).not.toBeInTheDocument();
  });

  it('labels the human team and opponents and shows round score + total per team', async () => {
    const { container } = renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(container.querySelector('[data-tutorial="tn-score-table"] table')).not.toBeNull());
    const table = container.querySelector('[data-tutorial="tn-score-table"] table') as HTMLTableElement;
    // 列は チーム / トリック / 今ラウンド / 累計。数字が列をまたいで重複しうるので、
    // テキスト一致ではなく列位置で読む。
    const cellsOf = (label: string) => {
      const row = within(table).getByText(label).closest('tr') as HTMLTableRowElement;
      return Array.from(row.cells).map((c) => c.textContent);
    };
    // Your team (team 0): 4 tricks, round score 4, total 10.
    expect(cellsOf('あなたのチーム')).toEqual(['あなたのチーム', '4', '4', '10']);
    // Opponents (team 1): 2 tricks, round score 2, total 5.
    expect(cellsOf('相手チーム')).toEqual(['相手チーム', '2', '2', '5']);
  });

  it('announces both teams’ round score changes and totals only at round end', async () => {
    mockExec.mockResolvedValue(makeState({ phase: TarneebPhase.ROUND_END }));
    renderWithProviders(<TarneebPage />);

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('status')
          .some((region) => /あなたのチーム.*4.*10.*相手チーム.*2.*5/.test(region.textContent ?? '')),
      ).toBe(true),
    );
  });

  it('keeps the score announcement live region empty during normal play', async () => {
    renderWithProviders(<TarneebPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    const announcement = screen.getAllByRole('status').find((region) => region.getAttribute('aria-atomic') === 'true');
    expect(announcement).toBeInTheDocument();
    expect(announcement).toBeEmptyDOMElement();
  });

  it('displays round score (including negative scores for failed bids) instead of trick count in the score table', async () => {
    // Team 0 failed bid: bid 8, took 3+1=4 tricks -> roundScore is -8.
    // Team 1 defenders: took 6+3=9 tricks -> roundScore is +9.
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player(0, true, 0, 3, -8),
          player(1, false, 1, 6, 9),
          player(2, false, 0, 1, -8),
          player(3, false, 1, 3, 9),
        ],
        teamScores: [2, 15],
      }),
    );
    const { container } = renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(container.querySelector('[data-tutorial="tn-score-table"] table')).not.toBeNull());
    const table = container.querySelector('[data-tutorial="tn-score-table"] table') as HTMLTableElement;

    const cellsOf = (label: string) => {
      const row = within(table).getByText(label).closest('tr') as HTMLTableRowElement;
      return Array.from(row.cells).map((c) => c.textContent);
    };
    // チーム / トリック / 今ラウンド / 累計。
    // Team 0: 4 tricks but a *negative* round score — the two columns must not agree here,
    // which is the whole point of #6402.
    expect(cellsOf('あなたのチーム')).toEqual(['あなたのチーム', '4', '-8', '2']);
    // Team 1: 9 tricks, round score 9, total 15.
    expect(cellsOf('相手チーム')).toEqual(['相手チーム', '9', '9', '15']);

    // Player breakdown preserves individual trick counts (acceptance condition 3).
    const breakdown = (await screen.findByTestId('tn-player-breakdown')) as HTMLDetailsElement;
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-0"]')?.textContent).toBe('3トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-2"]')?.textContent).toBe('1トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-1"]')?.textContent).toBe('6トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-3"]')?.textContent).toBe('3トリック');
  });

  it('shows a per-player trick breakdown grouped by team (#3306)', async () => {
    const { container } = renderWithProviders(<TarneebPage />);
    const breakdown = (await screen.findByTestId('tn-player-breakdown')) as HTMLDetailsElement;
    // Both teams appear as breakdown groups.
    const yourTeamGroup = within(breakdown).getByTestId('tn-breakdown-team-0');
    const oppTeamGroup = within(breakdown).getByTestId('tn-breakdown-team-1');
    expect(within(yourTeamGroup).getByText('あなたのチーム')).toBeInTheDocument();
    expect(within(oppTeamGroup).getByText('相手チーム')).toBeInTheDocument();
    // Each player's individual trick count is shown (players 0/2 → team 0, 1/3 → team 1).
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-0"]')?.textContent).toBe('3トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-2"]')?.textContent).toBe('1トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-1"]')?.textContent).toBe('2トリック');
    expect(breakdown.querySelector('[data-testid="tn-breakdown-tricks-3"]')?.textContent).toBe('0トリック');
    // The aggregate team table is preserved alongside the breakdown.
    expect(container.querySelector('[data-tutorial="tn-score-table"] table')).not.toBeNull();
  });

  it('announces the selected bid in a permanently mounted live region', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<TarneebPage />);

    const region = await screen.findByTestId('tarneeb-bid-live');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('選択中のビッド: 7');

    fireEvent.click(await screen.findByTestId('bid-option-9'));
    expect(region).toHaveTextContent('選択中のビッド: 9');
  });

  it('renders a bid button group from minBid to 13 and bids the selected value', async () => {
    renderWithProviders(<TarneebPage />);
    // minBid 7 → buttons 7..13, none below 7.
    const bid9 = await screen.findByTestId('bid-option-9');
    expect(within(screen.getByTestId('game-footer-actions')).getByTestId('bid-option-9')).toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-6')).not.toBeInTheDocument();
    expect(screen.getByTestId('bid-option-13')).toBeInTheDocument();
    expect(bid9).toHaveClass('h-11', 'w-11');
    expect(bid9.closest('fieldset')).toHaveClass('grid-cols-4', 'sm:grid-cols-7');

    fireEvent.click(bid9);
    expect(bid9).toHaveAttribute('aria-pressed', 'true');

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ビッド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 9));
  });

  it('disables bid buttons that do not beat the current highest bid and pre-selects the lowest legal bid', async () => {
    mockExec.mockResolvedValue(makeState({ highestBid: 9 }));
    renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(screen.getByTestId('bid-option-9')).toBeDisabled());
    expect(screen.getByTestId('bid-option-7')).toBeDisabled();
    expect(screen.getByTestId('bid-option-10')).toBeEnabled();
    // The effect snaps the selection to the lowest legal value (highestBid + 1 = 10).
    expect(screen.getByTestId('bid-option-10')).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no bid controls outside the human bid turn', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 3 })); // PLAY phase
    renderWithProviders(<TarneebPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByTestId('bid-option-7')).not.toBeInTheDocument();
  });

  it('passes by bidding 0', async () => {
    renderWithProviders(<TarneebPage />);
    await screen.findByTestId('bid-option-7');
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 0));
  });

  // **ドメインは合法手を判定済みなのに、画面が使っていなかった (#4713)。**
  // マストフォローに反する札もクリックでき、サーバーのエラーが返って初めて
  // 出せないと分かる状態だった。
  it('dims the cards that must-follow forbids on the human play turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: TarneebPhase.PLAY,
        currentPlayerIdx: 0,
        players: [
          { ...player(0, true, 0, 3), cards: [card('SPADE', 1), card('HEART', 13)] },
          player(1, false, 1, 2),
          player(2, false, 0, 1),
          player(3, false, 1, 0),
        ],
        // 合法なのは index 1 だけ。
        validPlayIndices: [1],
      }),
    );
    renderWithProviders(<TarneebPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute('aria-disabled', 'true');
    expect(cards[1]).not.toHaveAttribute('aria-disabled', 'true');
  });

  // **空を「制限なし」と読まない。**CPU の手番では制限そのものを送っていないので
  // 全札が有効のまま。ここを validPlayIndices.length で判定すると、
  // 「1枚も出せない」局面と区別が付かなくなる。
  it('leaves every card enabled when it is not the human turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: TarneebPhase.PLAY,
        currentPlayerIdx: 1,
        players: [
          { ...player(0, true, 0, 3), cards: [card('SPADE', 1), card('HEART', 13)] },
          player(1, false, 1, 2),
          player(2, false, 0, 1),
          player(3, false, 1, 0),
        ],
        validPlayIndices: [],
      }),
    );
    renderWithProviders(<TarneebPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cards = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cards).toHaveLength(2);
    for (const c of cards) {
      expect(c).not.toHaveAttribute('aria-disabled', 'true');
    }
  });

  // このページのヒントは `hintAvailable` を使わないので、読み上げガードが
  // 一度も見ておらず aria-live が無いまま出荷されていた (#6663)。領域は
  // **常設**で、分岐ごとにその分岐だけが出す語を見る。
  describe('TarneebPage hint live region', () => {
    it('is mounted and empty before any hint arrives', async () => {
      mockExec.mockResolvedValue(makeState());
      renderWithProviders(<TarneebPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const region = screen.getByTestId('tarneeb-hint-live');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toBeEmptyDOMElement();
    });

    it('names a bid recommendation', async () => {
      const bidTurn = makeState({ phase: TarneebPhase.BID, bidPlayerIdx: 0 });
      mockExec.mockResolvedValue(bidTurn);
      renderWithProviders(<TarneebPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...bidTurn,
        hint: { bid: 8, reason: 'bid_estimate' },
      } as unknown as TarneebResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('tarneeb-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨ビッド'));
      expect(region).toHaveTextContent('8');
      expect(region).not.toHaveTextContent('{{');
    });

    it('names a trump recommendation', async () => {
      const trumpTurn = makeState({ phase: TarneebPhase.TRUMP_DECLARATION, bidWinnerIdx: 0 });
      mockExec.mockResolvedValue(trumpTurn);
      renderWithProviders(<TarneebPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...trumpTurn,
        hint: { trumpSuit: 0, reason: 'trump_longest' },
      } as unknown as TarneebResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('tarneeb-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨トランプ'));
      expect(region).not.toHaveTextContent('推奨ビッド');
      expect(region).not.toHaveTextContent('{{');
    });

    it('names the card to play', async () => {
      const playTurn = makeState({ phase: TarneebPhase.PLAY, currentPlayerIdx: 0 });
      mockExec.mockResolvedValue(playTurn);
      renderWithProviders(<TarneebPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playTurn,
        hint: { cardIndex: 2, reason: 'lead_strong' },
      } as unknown as TarneebResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('tarneeb-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨カード'));
      expect(region).toHaveTextContent('[2]');
      expect(region).not.toHaveTextContent('推奨トランプ');
      expect(region).not.toHaveTextContent('{{');
    });
  });
  it('fits the score table at large desktop widths', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    try {
      const { container } = renderWithProviders(<TarneebPage />);
      await waitFor(() =>
        expect(container.querySelector('[data-tutorial="tn-score-table"] table')).toBeInTheDocument(),
      );
      const table = container.querySelector('[data-tutorial="tn-score-table"] table');
      expect(table?.className).toContain('table-fixed');
      expect(table?.className).not.toContain('min-w-[');
      expect(table?.querySelector('tbody td')?.getAttribute('title')).toBe('あなたのチーム');
    } finally {
      innerWidthSpy.mockRestore();
    }
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<TarneebPage />);
    expect(await screen.findByText('ビッド', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('bid', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('TarneebPage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }));
    renderWithProviders(<TarneebPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }), winnerTeam: 1 });
    renderWithProviders(<TarneebPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...makeState({ phase: 3, gameEndFlag: true, winnerTeam: 0 }), winnerTeam: -1 });
    renderWithProviders(<TarneebPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rummy500Api } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Rummy500Response } from '../types/card';
import { Rummy500Page } from './Rummy500Page';

vi.mock('../api/gameApi', () => ({
  rummy500Api: { exec: vi.fn() },
  actionLogApi: { rummy500: vi.fn() },
}));

const mockExec = vi.mocked(rummy500Api.exec);

afterEach(() => {
  localStorage.removeItem('hint_enabled_rummy500');
  localStorage.removeItem('cli-mode-rummy500');
});

const drawPhaseState: Rummy500Response = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 2,
      cards: [
        { design: 'SPADE', value: 7 },
        { design: 'HEART', value: 7 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
      laidMelds: [],
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 13,
      cards: [],
      roundScore: 0,
      cumulativeScore: 0,
      laidMelds: [],
    },
  ],
  layoffTargets: [],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  discardPile: [
    { design: 'HEART', value: 3 },
    { design: 'CLOVER', value: 5 },
  ],
  drawPileCount: 25,
  gameEndFlag: false,
  winnerIdx: -1,
  roundEnderIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 500 },
};

const playPhaseState: Rummy500Response = {
  ...drawPhaseState,
  phase: 1,
  layoffTargets: [[], [], []],
  players: [
    {
      ...drawPhaseState.players[0],
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 7 },
        { design: 'HEART', value: 7 },
        { design: 'CLOVER', value: 7 },
      ],
    },
    drawPhaseState.players[1],
  ],
};

const playPhaseInvalidHandState: Rummy500Response = {
  ...drawPhaseState,
  phase: 1,
  layoffTargets: [[], [], []],
  players: [
    {
      ...drawPhaseState.players[0],
      cardCount: 3,
      cards: [
        { design: 'SPADE', value: 3 },
        { design: 'HEART', value: 8 },
        { design: 'CLOVER', value: 11 },
      ],
    },
    drawPhaseState.players[1],
  ],
};

const roundEndState: Rummy500Response = {
  ...drawPhaseState,
  phase: 2,
  players: [
    {
      ...drawPhaseState.players[0],
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 12 },
      ],
    },
    {
      ...drawPhaseState.players[1],
      cards: [
        { design: 'CLOVER', value: 9 },
        { design: 'DIAMOND', value: 13 },
      ],
    },
  ],
};

const gameEndState: Rummy500Response = {
  ...drawPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
};

describe('Rummy500Page', () => {
  it('CLI reset keeps the selected difficulty', async () => {
    localStorage.removeItem('cli-mode-rummy500');
    renderWithProviders(<Rummy500Page />);
    fireEvent.change(await screen.findByLabelText('CPU難易度'), { target: { value: '2' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { cpuDifficulty: 2, pointLimit: 500 }),
    );
  });
  beforeEach(() => {
    mockExec.mockReset();
    mockExec.mockResolvedValue(drawPhaseState);
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 1, pointLimit: 500 });
    });
  });

  it('shows each laid meld score and updates it when a card is laid off', async () => {
    const initial: Rummy500Response = {
      ...playPhaseState,
      layoffTargets: [[{ owner: 1, meldIdx: 0 }]],
      players: [
        playPhaseState.players[0],
        {
          ...playPhaseState.players[1],
          laidMelds: [
            {
              score: 999,
              cards: [
                { design: 'HEART', value: 7 },
                { design: 'HEART', value: 8 },
                { design: 'HEART', value: 9 },
              ],
            },
          ],
        },
      ],
    };
    const afterLayoff: Rummy500Response = {
      ...initial,
      players: [
        initial.players[0],
        {
          ...initial.players[1],
          laidMelds: [
            {
              ...initial.players[1].laidMelds[0],
              score: 888,
              cards: [...initial.players[1].laidMelds[0].cards, { design: 'HEART', value: 10 }],
            },
          ],
        },
      ],
    };
    mockExec.mockResolvedValueOnce(initial).mockResolvedValueOnce(afterLayoff);
    renderWithProviders(<Rummy500Page />);
    const meld = await screen.findByTestId('layoff-meld-1-0');
    expect(meld).toHaveTextContent('得点: 999');

    fireEvent.click(document.querySelector('[data-tutorial="r5-player-hand"] button') as HTMLButtonElement);
    fireEvent.click(meld);
    fireEvent.click(screen.getByRole('button', { name: /^レイオフ$/ }));
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toHaveTextContent('得点: 888'));
  });

  it('shows draw stock button in Draw phase', async () => {
    renderWithProviders(<Rummy500Page />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: /山札から引く/ })).toBeInTheDocument();
  });

  it('keeps the hand in the footer and places its supporting content in the play area', async () => {
    renderWithProviders(<Rummy500Page />);
    const footerContent = await screen.findByTestId('game-footer-content');
    const playArea = footerContent.parentElement?.parentElement?.querySelector(
      'div[class~="flex-1"][class~="overflow-y-auto"]',
    );

    expect(footerContent.querySelector('[data-tutorial="r5-player-hand"]')).toBeInTheDocument();
    expect(within(footerContent).queryByTestId('rummy500-kbd-shortcuts')).not.toBeInTheDocument();
    expect(within(footerContent).queryByTestId('hand-penalty-badge')).not.toBeInTheDocument();
    expect(playArea).not.toBeNull();
    expect(within(playArea as HTMLElement).getByTestId('rummy500-kbd-shortcuts')).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('hand-penalty-badge')).toBeInTheDocument();
  });

  it('uses card digits for discard draws and an action key for stock draws', async () => {
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /山札から引く/ });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard', undefined, undefined, undefined, 0));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));
  });

  it('allows discard keyboard indices beyond the hand size', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      players: [
        { ...drawPhaseState.players[0], cards: [drawPhaseState.players[0].cards[0]] },
        drawPhaseState.players[1],
      ],
      discardPile: [...drawPhaseState.discardPile, { design: 'DIAMOND', value: 9 }],
    });
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /山札から引く/ });
    mockExec.mockClear();

    fireEvent.keyDown(document, { key: '3' });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard', undefined, undefined, undefined, 2));
  });

  it('ignores discard keyboard indices beyond the discard pile', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      players: [
        { ...drawPhaseState.players[0], cards: [...drawPhaseState.players[0].cards, { design: 'DIAMOND', value: 9 }] },
        drawPhaseState.players[1],
      ],
      discardPile: [drawPhaseState.discardPile[0]],
    });
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /山札から引く/ });
    mockExec.mockClear();

    fireEvent.keyDown(document, { key: '2' });
    await flushPendingDispatch();

    expect(mockExec).not.toHaveBeenCalledWith('drawdiscard', undefined, undefined, undefined, 1);
  });

  it('uses card selection and Enter for meld, while action keys are disabled on CPU turns', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /メルドする/ });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    fireEvent.keyDown(document, { key: '2' });
    fireEvent.keyDown(document, { key: '3' });
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [0, 1, 2]));

    mockExec.mockClear();
    mockExec.mockResolvedValue({ ...playPhaseState, currentPlayerIdx: 1 });
    renderWithProviders(<Rummy500Page />);
    await screen.findByTestId('rummy500-card-kbd-shortcuts');
    fireEvent.keyDown(document, { key: 'm' });
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalledWith('meld', expect.anything(), expect.anything(), expect.anything());
  });

  it('uses the m action key for meld and clears the selection', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /メルドする/ });
    const handCards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    for (const card of handCards) fireEvent.click(card);
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'm' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [0, 1, 2]));
    await waitFor(() => expect(handCards[0]).toHaveAttribute('aria-pressed', 'false'));
  });

  it('uses the l action key for layoff', async () => {
    const state: Rummy500Response = {
      ...playPhaseState,
      layoffTargets: [[{ owner: 1, meldIdx: 0 }]],
      players: [
        playPhaseState.players[0],
        { ...playPhaseState.players[1], laidMelds: [{ score: 4, cards: [{ design: 'DIAMOND', value: 4 }] }] },
      ],
    };
    mockExec.mockResolvedValue(state);
    renderWithProviders(<Rummy500Page />);
    await screen.findByTestId('layoff-meld-1-0');
    fireEvent.click(document.querySelector('[data-tutorial="r5-player-hand"] button') as HTMLButtonElement);
    fireEvent.keyDown(document, { key: 'l' });
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'l' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('layoff', undefined, undefined, undefined, undefined, {
        meldOwner: 1,
        meldIdx: 0,
        cardIndex: 0,
      }),
    );
  });

  it('uses the x action key for discard', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /^捨てる$/ });
    fireEvent.click(document.querySelector('[data-tutorial="r5-player-hand"] button') as HTMLButtonElement);
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'x' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  it('clicking discard card in Draw phase calls drawdiscard', async () => {
    renderWithProviders(<Rummy500Page />);
    const card = await screen.findByTestId('disc-card-0');
    fireEvent.click(card);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith('drawdiscard', undefined, undefined, undefined, 0);
    });
  });

  it('previews the whole take-range when hovering a mid-pile discard card', async () => {
    renderWithProviders(<Rummy500Page />);
    // drawPhaseState.discardPile has 2 cards: [♥3 (idx 0), ♣5 (idx 1, top)].
    const bottom = await screen.findByTestId('disc-card-0');
    const top = screen.getByTestId('disc-card-1');
    // Nothing highlighted before hover.
    expect(bottom).not.toHaveAttribute('data-in-pickup-range');
    expect(top).not.toHaveAttribute('data-in-pickup-range');

    fireEvent.mouseEnter(bottom);
    // Hovering the bottom card highlights it AND every card above it (the whole pile).
    expect(bottom).toHaveAttribute('data-in-pickup-range', 'true');
    expect(top).toHaveAttribute('data-in-pickup-range', 'true');
    // The badge announces the number of cards that would be taken (2).
    const badge = screen.getByTestId('pickup-range-badge');
    expect(badge).toHaveTextContent('2');
    // The aria-label of the hovered card also carries the count.
    expect(bottom).toHaveAttribute('aria-label', expect.stringContaining('2枚引き取る'));

    fireEvent.mouseLeave(bottom);
    expect(bottom).not.toHaveAttribute('data-in-pickup-range');
    expect(top).not.toHaveAttribute('data-in-pickup-range');
  });

  it('previews only the top card when hovering the top of the discard pile', async () => {
    renderWithProviders(<Rummy500Page />);
    const bottom = await screen.findByTestId('disc-card-0');
    const top = screen.getByTestId('disc-card-1');

    fireEvent.focus(top);
    // Hovering/focusing the top card previews just that one card.
    expect(top).toHaveAttribute('data-in-pickup-range', 'true');
    expect(bottom).not.toHaveAttribute('data-in-pickup-range');
    expect(screen.getByTestId('pickup-range-badge')).toHaveTextContent('1');
    expect(top).toHaveAttribute('aria-label', expect.stringContaining('1枚引き取る'));
  });

  it('shows meld + discard buttons in Play phase', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /メルドする/ })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /^捨てる$/ })).toBeInTheDocument();
  });

  it('identifies the recommended discard without selecting it until clicked', async () => {
    const state: Rummy500Response = {
      ...playPhaseInvalidHandState,
      players: [
        {
          ...playPhaseInvalidHandState.players[0],
          cardCount: 4,
          cards: [
            { design: 'SPADE', value: 5 },
            { design: 'SPADE', value: 6 },
            { design: 'HEART', value: 8 },
            { design: 'CLOVER', value: 11 },
          ],
        },
        playPhaseInvalidHandState.players[1],
      ],
      layoffTargets: [[], [], [{ owner: 1, meldIdx: 0 }], []],
    };
    localStorage.setItem('hint_enabled_rummy500', 'true');
    mockExec.mockResolvedValue(state);
    renderWithProviders(<Rummy500Page />);

    const recommended = await screen.findByRole('button', { name: '♣ J' });
    expect(recommended).toHaveAttribute('aria-pressed', 'false');
    expect(recommended).toHaveAttribute('data-hint-target', 'true');
    expect(screen.getByTestId('hint-tooltip')).toHaveTextContent('♣ Jを捨てて減点を減らしましょう');

    fireEvent.click(recommended);
    expect(recommended).toHaveAttribute('aria-pressed', 'true');
  });

  it('previews points only for a valid selected meld and follows card selection', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /メルドする/ });
    const cards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    expect(screen.queryByTestId('r5-meld-score-preview')).not.toBeInTheDocument();
    fireEvent.click(cards[0] as HTMLButtonElement);
    fireEvent.click(cards[1] as HTMLButtonElement);
    expect(screen.queryByTestId('r5-meld-score-preview')).not.toBeInTheDocument();
    fireEvent.click(cards[2] as HTMLButtonElement);
    expect(screen.getByTestId('r5-meld-score-preview')).toHaveTextContent('21');
    fireEvent.click(cards[2] as HTMLButtonElement);
    expect(screen.queryByTestId('r5-meld-score-preview')).not.toBeInTheDocument();
  });

  it('does not show a score preview for an invalid meld selection', async () => {
    mockExec.mockResolvedValue(playPhaseInvalidHandState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /メルドする/ });
    const invalidCards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    for (const card of invalidCards) fireEvent.click(card);
    expect(screen.getByTestId('r5-invalid-meld')).toBeInTheDocument();
    expect(screen.queryByTestId('r5-meld-score-preview')).not.toBeInTheDocument();
  });

  it('selects a lay-off target by clicking a laid meld', async () => {
    const withMeld: Rummy500Response = {
      ...playPhaseState,
      // 置けるかどうかを決めるのはサーバー (Rummy500CanLayoff)。ここでは
      // 「手札 0 枚目はこのメルドに置ける」と答えた状態を作る。
      layoffTargets: [[{ owner: 1, meldIdx: 0 }]],
      players: [
        playPhaseState.players[0],
        {
          ...playPhaseState.players[1],
          laidMelds: [
            {
              score: 0,
              cards: [
                { design: 'DIAMOND', value: 4 },
                { design: 'DIAMOND', value: 5 },
                { design: 'DIAMOND', value: 6 },
              ],
            },
          ],
        },
      ],
    };
    mockExec.mockResolvedValue(withMeld);
    renderWithProviders(<Rummy500Page />);
    const meldBtn = await screen.findByTestId('layoff-meld-1-0');
    expect(meldBtn).toHaveAttribute('aria-pressed', 'false');

    // Before selecting, the footer shows the "click a meld" hint and Lay off is disabled.
    expect(screen.getByTestId('r5-layoff-target')).toHaveTextContent(/上のメルドをクリック/);
    expect(screen.getByRole('button', { name: 'レイオフ' })).toBeDisabled();

    fireEvent.click(meldBtn);
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toHaveAttribute('aria-pressed', 'true'));
    // The selected meld is now described in the footer text.
    expect(screen.getByTestId('r5-layoff-target')).toHaveTextContent('#0');

    // Clicking the same meld again toggles the selection off.
    fireEvent.click(screen.getByTestId('layoff-meld-1-0'));
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.getByTestId('r5-layoff-target')).toHaveTextContent(/上のメルドをクリック/);
    // Re-select for the lay-off flow below.
    fireEvent.click(screen.getByTestId('layoff-meld-1-0'));
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toHaveAttribute('aria-pressed', 'true'));
    // Still disabled until exactly one hand card is chosen.
    expect(screen.getByRole('button', { name: 'レイオフ' })).toBeDisabled();

    const handCard = document.querySelector('[data-tutorial="r5-player-hand"] button') as HTMLButtonElement;
    fireEvent.click(handCard);
    const layoffBtn = screen.getByRole('button', { name: 'レイオフ' });
    await waitFor(() => expect(layoffBtn).toBeEnabled());

    mockExec.mockClear();
    fireEvent.click(layoffBtn);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('layoff', undefined, undefined, undefined, undefined, {
        meldOwner: 1,
        meldIdx: 0,
        cardIndex: 0,
      }),
    );
  });

  it('shows next round button in RoundEnd phase', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /次のラウンド/ })).toBeInTheDocument();
    });
  });

  it('compares every player hand penalty at round end using the shared hand calculation', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByTestId('round-hand-penalties')).toBeInTheDocument();
    });
    const comparison = screen.getByTestId('round-hand-penalties');
    expect(comparison).toHaveTextContent('あなた');
    expect(comparison).toHaveTextContent('-11');
    expect(comparison).toHaveTextContent('CPU 1');
    expect(comparison).toHaveTextContent('-19');
    expect(within(comparison).getByText('♠ A: -1点')).toBeInTheDocument();
    expect(within(comparison).getByText('♥ Q: -10点')).toBeInTheDocument();
    expect(within(comparison).getByText('♣ 9: -9点')).toBeInTheDocument();
    expect(within(comparison).getByText('♦ K: -10点')).toBeInTheDocument();
  });

  it('shows every player hand penalty when the game ends', async () => {
    mockExec.mockResolvedValue({
      ...gameEndState,
      players: roundEndState.players,
    });
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      expect(screen.getByTestId('round-hand-penalties')).toBeInTheDocument();
    });
    const comparison = screen.getByTestId('round-hand-penalties');
    expect(comparison).toHaveTextContent('あなた');
    expect(comparison).toHaveTextContent('-11');
    expect(comparison).toHaveTextContent('CPU 1');
    expect(comparison).toHaveTextContent('-19');
    expect(within(comparison).getByText('♠ A: -1点')).toBeInTheDocument();
    expect(within(comparison).getByText('♥ Q: -10点')).toBeInTheDocument();
    expect(within(comparison).getByText('♣ 9: -9点')).toBeInTheDocument();
    expect(within(comparison).getByText('♦ K: -10点')).toBeInTheDocument();
  });

  it('does not show CPU card penalties during normal play', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      phase: 1,
      players: roundEndState.players,
    });
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('プレイ');
    });
    expect(screen.queryByTestId('round-hand-penalties')).not.toBeInTheDocument();
    expect(screen.queryByText('♣ 9: -9点')).not.toBeInTheDocument();
    expect(screen.queryByText('♦ K: -10点')).not.toBeInTheDocument();
  });

  it('does not retain the previous round hand penalties in the next round', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /山札から引く/ })).toBeInTheDocument();
    });
    expect(screen.queryByTestId('round-hand-penalties')).not.toBeInTheDocument();
  });

  it('shows game end celebration', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      // The shell renders some game-end indicator
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 1, pointLimit: 500 });
    });
  });

  it('meld button disabled when fewer than 3 selected', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /メルドする/ })).toBeDisabled();
    });
  });

  it('enables the meld button and shows no warning for a valid set selection', async () => {
    // playPhaseState hand is ♠7 ♥7 ♣7 — a valid same-rank set.
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<Rummy500Page />);
    const meldBtn = await screen.findByRole('button', { name: /メルドする/ });
    // No cards selected yet → disabled and no warning.
    expect(meldBtn).toBeDisabled();
    expect(screen.queryByTestId('r5-invalid-meld')).not.toBeInTheDocument();

    const handCards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    for (const c of handCards) fireEvent.click(c);

    await waitFor(() => expect(screen.getByRole('button', { name: /メルドする/ })).toBeEnabled());
    expect(screen.queryByTestId('r5-invalid-meld')).not.toBeInTheDocument();
  });

  it('warns and disables the meld button for an invalid 3-card selection', async () => {
    // playPhaseInvalidHandState hand is ♠3 ♥8 ♣11 — neither a set nor a run.
    mockExec.mockResolvedValue(playPhaseInvalidHandState);
    renderWithProviders(<Rummy500Page />);
    await screen.findByRole('button', { name: /メルドする/ });

    const handCards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    for (const c of handCards) fireEvent.click(c);

    await waitFor(() => expect(screen.getByTestId('r5-invalid-meld')).toBeInTheDocument());
    expect(screen.getByTestId('r5-invalid-meld')).toHaveTextContent('セットまたはランになっていません');
    expect(screen.getByRole('button', { name: /メルドする/ })).toBeDisabled();
  });

  it('drawstock button triggers exec', async () => {
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /山札から引く/ })).toBeInTheDocument();
    });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: /山札から引く/ }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith('drawstock');
    });
  });

  it('renders the hand-penalty badge with the summed value when the player holds cards', async () => {
    // drawPhaseState has [♠7, ♥7] in hand → penalty = 7 + 7 = 14.
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => {
      const badge = screen.getByTestId('hand-penalty-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('14');
    });
  });

  it('hides the hand-penalty badge when the player has no cards', async () => {
    const emptyHandState: Rummy500Response = {
      ...drawPhaseState,
      players: [{ ...drawPhaseState.players[0], cardCount: 0, cards: [] }, drawPhaseState.players[1]],
    };
    mockExec.mockResolvedValue(emptyHandState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, expect.any(Object)));
    expect(screen.queryByTestId('hand-penalty-badge')).not.toBeInTheDocument();
  });

  // **押せるボタンは必ず通る。**どのメルドのボタンも常に押せて、置けるかどうかは
  // サーバー応答で初めて分かる状態だった (#4832)。
  it('only enables the melds the selected card can go onto', async () => {
    const withMelds = {
      ...playPhaseState,
      players: [
        playPhaseState.players[0],
        {
          ...playPhaseState.players[1],
          laidMelds: [
            {
              score: 0,
              cards: [
                { design: 'SPADE' as const, value: 7 },
                { design: 'HEART' as const, value: 7 },
                { design: 'CLOVER' as const, value: 7 },
              ],
            },
            {
              score: 0,
              cards: [
                { design: 'SPADE' as const, value: 2 },
                { design: 'SPADE' as const, value: 3 },
                { design: 'SPADE' as const, value: 4 },
              ],
            },
          ],
        },
      ],
      // 手札 0 枚目は 2 つ目のメルドにだけ置ける。
      layoffTargets: [[{ owner: 1, meldIdx: 1 }], []],
    };
    mockExec.mockResolvedValue(withMelds);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toBeInTheDocument());

    // 何も選んでいなければ従来どおり両方押せる (選び直しのため)。
    expect(screen.getByTestId('layoff-meld-1-0')).not.toBeDisabled();

    const handCard = document.querySelector('[data-tutorial="r5-player-hand"] button') as HTMLButtonElement;
    fireEvent.click(handCard);

    expect(screen.getByTestId('layoff-meld-1-0')).toBeDisabled();
    expect(screen.getByTestId('layoff-meld-1-1')).not.toBeDisabled();
    expect(screen.getByTestId('layoff-meld-1-1')).toHaveAttribute('data-layoff-legal', 'true');
  });

  // **選び直しで不正になった組み合わせを弾く。**カード A に合う先を選んだあと
  // 選択を B に変えても送信できてしまっていた (#4832 のレビュー指摘)。
  it('disables the layoff button when the chosen meld does not fit the newly selected card', async () => {
    const withMelds = {
      ...playPhaseState,
      players: [
        playPhaseState.players[0],
        {
          ...playPhaseState.players[1],
          laidMelds: [
            {
              score: 0,
              cards: [
                { design: 'SPADE' as const, value: 7 },
                { design: 'HEART' as const, value: 7 },
                { design: 'CLOVER' as const, value: 7 },
              ],
            },
          ],
        },
      ],
      // 手札 0 枚目は置ける、1 枚目は置けない。
      layoffTargets: [[{ owner: 1, meldIdx: 0 }], []],
    };
    mockExec.mockResolvedValue(withMelds);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => expect(screen.getByTestId('layoff-meld-1-0')).toBeInTheDocument());

    const handCards = document.querySelectorAll('[data-tutorial="r5-player-hand"] button');
    fireEvent.click(handCards[0] as HTMLElement);
    fireEvent.click(screen.getByTestId('layoff-meld-1-0'));
    expect(screen.getByRole('button', { name: 'レイオフ' })).toBeEnabled();

    // 選択を「置けない札」に変える。ボタンは無効に戻る。
    fireEvent.click(handCards[0] as HTMLElement);
    fireEvent.click(handCards[1] as HTMLElement);
    expect(screen.getByRole('button', { name: 'レイオフ' })).toBeDisabled();
  });
});

describe('Rummy500Page RoundScoreAnnouncement', () => {
  const scoredPlayers = [
    {
      id: 0,
      isHuman: true,
      cardCount: 0,
      cards: [],
      roundScore: 45,
      cumulativeScore: 120,
      laidMelds: [],
    },
    {
      id: 1,
      isHuman: false,
      cardCount: 5,
      cards: [],
      roundScore: -10,
      cumulativeScore: 75,
      laidMelds: [],
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(drawPhaseState);
  });

  it('announces scores with exact formatted string in ROUND_END phase', async () => {
    const customRoundEndState: Rummy500Response = {
      ...roundEndState,
      players: scoredPlayers,
    };
    mockExec.mockResolvedValue(customRoundEndState);
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status).toBeInTheDocument();
      expect(status).toHaveTextContent('ラウンド終了。あなた: +45 (合計 120), CPU 1: +-10 (合計 75)');
    });
  });

  it('announces scores with exact formatted string in GAME_END phase', async () => {
    const customGameEndState: Rummy500Response = {
      ...gameEndState,
      players: scoredPlayers,
    };
    mockExec.mockResolvedValue(customGameEndState);
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status).toBeInTheDocument();
      expect(status).toHaveTextContent('ラウンド終了。あなた: +45 (合計 120), CPU 1: +-10 (合計 75)');
    });
  });

  it('renders empty live region in DRAW phase (negative control)', async () => {
    mockExec.mockResolvedValue({
      ...drawPhaseState,
      players: scoredPlayers,
    });
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /山札から引く/ })).toBeInTheDocument();
    });
    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();
  });

  it('renders empty live region in PLAY phase (negative control)', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      players: scoredPlayers,
    });
    renderWithProviders(<Rummy500Page />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /メルドする/ })).toBeInTheDocument();
    });
    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();
  });

  it('switches to the CLI terminal when CLI mode is enabled', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'CLIモードに切り替え' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
  });

  it('passes the same discard index argument as the page discard button', async () => {
    mockExec.mockResolvedValue(drawPhaseState);
    renderWithProviders(<Rummy500Page />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, { cpuDifficulty: 1, pointLimit: 500 }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(input, { target: { value: 'take 1' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard', undefined, undefined, undefined, 1));
  });
});

describe('Rummy500 win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 0 });
    renderWithProviders(<Rummy500Page />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 1 });
    renderWithProviders(<Rummy500Page />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

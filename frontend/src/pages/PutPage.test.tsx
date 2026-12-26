import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { putApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, PutResponse } from '../types/card';
import { PutPage } from './PutPage';

const mobileState = vi.hoisted(() => ({ isMobile: false }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileState.isMobile }),
  };
});

vi.mock('../api/gameApi', () => ({
  putApi: { exec: vi.fn() },
  actionLogApi: { put: vi.fn() },
}));

const mockExec = vi.mocked(putApi.exec);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<PutResponse> = {}): PutResponse {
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
    putCallerIdx: -1,
    canDeclarePut: true,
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
  mobileState.isMobile = false;
  mockExec.mockResolvedValue(makeState());
});

afterEach(() => localStorage.removeItem('cli-mode-put'));

describe('PutPage', () => {
  it('CLI reset keeps the selected match target', async () => {
    localStorage.removeItem('cli-mode-put');
    renderWithProviders(<PutPage />);
    fireEvent.change(await screen.findByLabelText('マッチ目標点'), { target: { value: '24' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, { matchTarget: 24 }));
  });
  it('renders the Put declaration in the primary action row above the hand', async () => {
    renderWithProviders(<PutPage />);
    const actions = await screen.findByTestId('put-primary-actions');
    expect(within(actions).getByRole('button', { name: 'Put を宣言' })).toBeInTheDocument();
    const footer = actions.closest('footer');
    expect(footer).not.toBeNull();
    expect((footer as HTMLElement).querySelector('[data-tutorial="put-hand"]')).not.toBeNull();
  });

  it('shows the response instruction once in the game message', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 1,
        responderIdx: 0,
        putCallerIdx: 1,
        message: 'Put 宣言に応答してください — 受諾すると賭け点が倍になります。',
      }),
    );
    renderWithProviders(<PutPage />);
    expect(
      await screen.findByText('Put 宣言に応答してください — 受諾すると賭け点が倍になります。'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/CPU が Put を宣言しました/)).not.toBeInTheDocument();
  });

  it('places the game message in the play area on mobile and in the footer on desktop', async () => {
    const message = 'Put 宣言に応答してください — 受諾すると賭け点が倍になります。';
    mockExec.mockResolvedValue(makeState({ message }));

    mobileState.isMobile = true;
    const mobile = renderWithProviders(<PutPage />);
    const mobileMessage = await screen.findByText(message);
    const playArea = mobile.container.querySelector('[data-tutorial="put-score"]')?.closest('.flex-1');
    expect(playArea).not.toBeNull();
    expect(playArea).toContainElement(mobileMessage);
    expect(mobile.container.querySelectorAll('[role="status"]').length).toBe(1);
    expect(mobile.container.querySelector('[data-testid="game-footer-message"]')).toBeNull();
    mobile.unmount();

    mobileState.isMobile = false;
    const desktop = renderWithProviders(<PutPage />);
    const desktopMessage = await screen.findByText(message);
    const footerMessage = desktop.container.querySelector('[data-testid="game-footer-message"]');
    expect(footerMessage).toContainElement(desktopMessage);
    expect(desktop.container.querySelector('[data-tutorial="put-score"]')?.closest('.flex-1')).not.toContainElement(
      desktopMessage,
    );
    expect(desktop.container.querySelectorAll('[role="status"]').length).toBe(1);
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<PutPage />);
    expect(await screen.findByTestId('put-hint-toggle')).toHaveTextContent('ヒント');
    expect(screen.queryByText('hint', { exact: true })).not.toBeInTheDocument();
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
  });

  it('plays a card with number keys and declares put with t during the play turn', async () => {
    mockExec.mockResolvedValue(makeState()); // PLAY phase, human turn, canDeclarePut
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: '1' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
    fireEvent.keyDown(document, { key: 't' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('put'));
  });

  it('accepts and declines with a/d during the respond phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, responderIdx: 0, putCallerIdx: 1 }));
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
    mockExec.mockClear();
    fireEvent.keyDown(document, { key: 'a' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
    fireEvent.keyDown(document, { key: 'd' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('decline'));
  });

  it('ignores play/respond shortcuts outside their phases', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true })); // GAME_END
    renderWithProviders(<PutPage />);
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
    expect(mockExec).not.toHaveBeenCalledWith('put');
  });

  it('renders match score and stake header', async () => {
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByText(/マッチ得点/)).toBeInTheDocument());
    expect(screen.getByTestId('put-header')).toHaveTextContent(/目標/);
    expect(screen.getByTestId('put-stake')).toBeInTheDocument();
  });

  it('exposes the tutorial target elements for the guided tour', async () => {
    // A card on the table so the trick area (conditionally rendered) is present.
    mockExec.mockResolvedValue(makeState({ currentTrick: [{ playerIdx: 1, card: card('CLOVER', 4) }] }));
    const { container } = renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByText(/マッチ得点/)).toBeInTheDocument());
    for (const target of ['put-score', 'put-rankref', 'put-trick', 'put-hand', 'put-call']) {
      expect(container.querySelector(`[data-tutorial="${target}"]`)).not.toBeNull();
    }
  });

  it('shows the trick winner badge only during trick end using the zero-based seat index', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 2,
        leadPlayerIdx: 1,
        currentTrick: [{ playerIdx: 1, card: card('CLOVER', 4) }],
      }),
    );
    const { container } = renderWithProviders(<PutPage />);

    expect(await screen.findByTestId('trick-winner-badge')).toHaveTextContent('勝者');
    expect(container.querySelector('[data-tutorial="put-trick"] [data-trick-winner="true"]')).not.toBeNull();
  });

  it('does not show the trick winner badge during normal play', async () => {
    mockExec.mockResolvedValue(
      makeState({ phase: 0, leadPlayerIdx: 1, currentTrick: [{ playerIdx: 1, card: card('CLOVER', 4) }] }),
    );
    const { container } = renderWithProviders(<PutPage />);
    await screen.findByText('現在のトリック');
    expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument();
    expect(container.querySelector('[data-tutorial="put-trick"] [data-trick-winner="true"]')).toBeNull();
  });

  it('renders the collapsible card-strength reference panel', async () => {
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByTestId('put-rank-ref')).toBeInTheDocument());
    // Panel content mirrors the Go domain strength order: one tier, suits
    // irrelevant. **Put has no matadores and no stripped deck** — the clone
    // source (Truco) does, and showing its two-tier panel here would state a
    // rule Put does not have.
    expect(screen.getByText('カードの強さ（強い順）')).toBeInTheDocument();
    expect(screen.getByText('3 ＞ 2 ＞ A ＞ K ＞ Q ＞ J ＞ 10 ＞ 9 ＞ 8 ＞ 7 ＞ 6 ＞ 5 ＞ 4')).toBeInTheDocument();
    expect(screen.queryByText(/マタドール/)).not.toBeInTheDocument();
    expect(screen.queryByText(/8・9・10 は使いません/)).not.toBeInTheDocument();
  });

  it('shows human hand as 3 play buttons', async () => {
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ A を出す' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '♥ 5 を出す' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '♦ J を出す' })).toBeInTheDocument();
  });

  it('keeps the human count and trick total visible after the hand is empty', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 3,
        players: [
          { ...makeState().players[0], cardCount: 0, cards: [], trickCount: 2 },
          { ...makeState().players[1], cardCount: 3, trickCount: 1 },
        ],
      }),
    );
    renderWithProviders(<PutPage />);

    const counts = await screen.findByTestId('put-player-counts');
    expect(counts).toHaveTextContent('あなた02CPU31');
    expect(screen.queryByRole('button', { name: '♠ A を出す' })).not.toBeInTheDocument();
  });

  it('falls back to zero counts and renders no hand buttons without a human player', async () => {
    const players = makeState().players.map((player) => ({ ...player, isHuman: false }));
    mockExec.mockResolvedValue(makeState({ players }));
    renderWithProviders(<PutPage />);

    const counts = await screen.findByTestId('put-player-counts');
    expect(counts).toHaveTextContent('あなた00');
    expect(screen.queryByRole('button', { name: /を出す$/ })).not.toBeInTheDocument();
  });

  it('keeps both count rows and the human cards visible during normal play', async () => {
    renderWithProviders(<PutPage />);

    const counts = await screen.findByTestId('put-player-counts');
    expect(counts).toHaveTextContent('あなた30');
    expect(counts).toHaveTextContent('CPU30');
    expect(screen.getByRole('button', { name: '♠ A を出す' })).toBeInTheDocument();
  });

  it('names the player card and trick comparison table accessibly', async () => {
    const previousLanguage = i18n.language;
    try {
      await i18n.changeLanguage('ja');
      const { unmount } = renderWithProviders(<PutPage />);
      const jaTable = await screen.findByRole('table', { name: 'プレイヤー別の手札枚数と獲得トリック数' });
      expect(jaTable).toHaveAttribute('data-testid', 'put-player-counts');
      expect(within(jaTable).getByRole('columnheader', { name: '手札' })).toBeInTheDocument();
      expect(within(jaTable).getByRole('columnheader', { name: '獲得トリック' })).toBeInTheDocument();
      unmount();

      await i18n.changeLanguage('en');
      renderWithProviders(<PutPage />);
      const enTable = await screen.findByRole('table', { name: 'Player hand counts and tricks won' });
      expect(within(enTable).getByRole('columnheader', { name: 'Cards' })).toBeInTheDocument();
      expect(within(enTable).getByRole('columnheader', { name: 'Tricks won' })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('hides the comparison table in the match result phase', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 0, matchPoints: [15, 8] }));
    renderWithProviders(<PutPage />);

    await screen.findByRole('status');
    expect(screen.queryByTestId('put-player-counts')).not.toBeInTheDocument();
  });

  it('fires play with the selected card index when a card is clicked', async () => {
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♥ 5 を出す' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '♥ 5 を出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('shows the Put button on the human turn and dispatches put', async () => {
    renderWithProviders(<PutPage />);
    const btn = await screen.findByRole('button', { name: 'Put を宣言' });

    mockExec.mockClear();
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('put'));
  });

  it('shows accept/decline buttons in respond phase and dispatches accept', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 1, responderIdx: 0, putCallerIdx: 1, pendingLevel: 1 }));
    renderWithProviders(<PutPage />);
    const acceptBtn = await screen.findByRole('button', { name: '受諾' });
    expect(screen.getByRole('button', { name: '拒否' })).toBeInTheDocument();
    expect(screen.getByText('受諾すると賭け点は 2 点になります')).toBeInTheDocument();
    expect(screen.getByText('拒否すると宣言者が現在の賭け点 1 点を獲得します')).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(acceptBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('accept'));
  });

  it('shows Next button at baza end and dispatches next', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 2 }));
    renderWithProviders(<PutPage />);
    const next = await screen.findByRole('button', { name: '次へ' });

    mockExec.mockClear();
    fireEvent.click(next);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('shows youWin banner when winnerIdx is 0', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 0, matchPoints: [15, 8] }));
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByText(/あなたの勝ち！.*15.*8/)).toBeInTheDocument());
  });

  it('shows cpuWin banner when winnerIdx is 1', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 4, gameEndFlag: true, winnerIdx: 1, matchPoints: [8, 15] }));
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByText(/CPUの勝ち.*8.*15/)).toBeInTheDocument());
  });

  it('disables play buttons when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1, canDeclarePut: false }));
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ A を出す' })).toBeDisabled());
  });

  it('shows confirm dialog on reset click and runs reset on accept', async () => {
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));
  });

  it('hides the hint tooltip by default and reveals a reasoned recommendation when the toggle is enabled', async () => {
    localStorage.removeItem('hint_enabled_put');
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(screen.getByTestId('put-hint-toggle')).toBeInTheDocument());
    expect(screen.queryByTestId('hint-tooltip')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox'));
    // Default hand leads with 1♠ (top matador) and canDeclarePut → declare-Put advice.
    await waitFor(() =>
      expect(screen.getByTestId('hint-tooltip')).toHaveTextContent('強い手です。Put を宣言しましょう'),
    );
  });

  it('shows the follow-to-win hint when a stronger card can beat the lead', async () => {
    localStorage.setItem('hint_enabled_put', 'true');
    mockExec.mockResolvedValue(
      makeState({
        currentTrick: [{ playerIdx: 1, card: card('DIAMOND', 5) }],
        canDeclarePut: false,
        players: [
          { id: 0, isHuman: true, cardCount: 2, cards: [card('HEART', 4), card('HEART', 3)], trickCount: 0 },
          { id: 1, isHuman: false, cardCount: 2, cards: [], trickCount: 0 },
        ],
      }),
    );
    renderWithProviders(<PutPage />);
    await waitFor(() =>
      expect(screen.getByTestId('hint-tooltip')).toHaveTextContent('強い札を出してこのトリックを取りましょう'),
    );
    localStorage.removeItem('hint_enabled_put');
  });

  it('sends the chosen match target on reset', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<PutPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 15 }));

    fireEvent.change(screen.getByLabelText('マッチ目標点'), { target: { value: '24' } });
    mockExec.mockClear();
    mockExec.mockResolvedValue(makeState());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, { matchTarget: 24 }));
  });

  it('switches to the CLI terminal when CLI mode is enabled', async () => {
    renderWithProviders(<PutPage />);
    expect(await screen.findByTestId('put-header')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    expect(await screen.findByRole('textbox', { name: 'コマンドを入力...' })).toBeInTheDocument();
    expect(screen.queryByTestId('put-header')).not.toBeInTheDocument();
  });
});

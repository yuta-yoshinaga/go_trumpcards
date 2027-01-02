import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { badugiApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BadugiResponse } from '../types/card';
import { BadugiPhase } from '../types/phases';
import { BadugiPage } from './BadugiPage';

vi.mock('../api/gameApi', () => ({
  badugiApi: { exec: vi.fn() },
  actionLogApi: { badugi: vi.fn() },
}));

const mockExec = vi.mocked(badugiApi.exec);

const humanPlayer = (overrides: Partial<import('../types/card').BadugiPlayerData> = {}) => ({
  id: 0,
  isHuman: true,
  cards: [
    { design: 'SPADE' as const, value: 1 },
    { design: 'HEART' as const, value: 2 },
    { design: 'DIAMOND' as const, value: 3 },
    { design: 'CLOVER' as const, value: 4 },
  ],
  chips: 990,
  currentBet: 0,
  folded: false,
  allIn: false,
  handSize: 0,
  handName: '',
  drawCount: 0,
  totalDraws: 0,
  playStyleName: '',
  ...overrides,
});

const cpuPlayer = (id: number): import('../types/card').BadugiPlayerData => ({
  id,
  isHuman: false,
  cards: [],
  chips: 980,
  currentBet: 0,
  folded: false,
  allIn: false,
  handSize: 0,
  handName: '',
  drawCount: 0,
  totalDraws: 0,
  playStyleName: `CPU ${id}`,
});

const baseState = (overrides: Partial<BadugiResponse> = {}): BadugiResponse => ({
  players: [humanPlayer(), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
  pot: 40,
  sidePots: [],
  dealerIdx: 0,
  currentTurn: 0,
  phase: BadugiPhase.DEAL,
  drawIndex: 0,
  gameEndFlag: false,
  lastBet: 0,
  minRaise: 10,
  ante: 10,
  bettingLimit: 0,
  raiseCount: 0,
  maxBetAmount: 0,
  roundResults: [],
  cpuActions: [],
  cpuExchanges: [],
  message: '',
  ...overrides,
});

describe('BadugiPage', () => {
  it.each([
    [0, 'ベット', 'bet'],
    [40, 'レイズ', 'raise'],
  ] as const)('uses fixed wager and disables all-in with lastBet %i', async (lastBet, label, action) => {
    mockExec.mockResolvedValue({ ...baseState({ lastBet }), fixedBetAmount: 40, allInAllowed: false });
    renderWithProviders(<BadugiPage />);
    const button = await screen.findByRole('button', { name: label });
    expect(screen.getByRole('button', { name: 'オールイン' })).toBeDisabled();
    mockExec.mockClear();
    fireEvent.click(button);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(action, undefined, 40, undefined, 0));
  });

  it('sends the entered amount in No Limit', async () => {
    const lastBet = 0;
    mockExec.mockResolvedValue({ ...baseState({ lastBet }), fixedBetAmount: 0, allInAllowed: true });
    renderWithProviders(<BadugiPage />);
    const input = await screen.findByLabelText('ベット額:');
    fireEvent.change(input, { target: { value: '70' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ベット' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bet', undefined, 70, undefined, 0));
  });

  beforeEach(() => {
    mockExec.mockReset();
  });

  it('calls reset on mount', async () => {
    mockExec.mockResolvedValue(baseState());
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('keeps the hand in the footer and places settings and keyboard shortcuts in the play area', async () => {
    mockExec.mockResolvedValue(baseState());
    renderWithProviders(<BadugiPage />);

    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.parentElement?.previousElementSibling as HTMLElement;
    expect(footer.querySelector('[data-tutorial="bg-player-hand"]')).toBeInTheDocument();
    expect(footer.querySelector('[data-tutorial="bg-reset-button"]')).not.toBeInTheDocument();
    expect(within(footer).queryByTestId('badugi-kbd-shortcuts')).not.toBeInTheDocument();
    expect(playArea.querySelector('[data-tutorial="bg-reset-button"]')).toBeInTheDocument();
    expect(within(playArea).getByTestId('badugi-kbd-shortcuts')).toBeInTheDocument();
  });

  it('renders the pot and dealer label', async () => {
    mockExec.mockResolvedValue(baseState({ pot: 120, dealerIdx: 2 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByText('120')).toBeInTheDocument());
    // Dealer renders via playerName (CPU 2), not the raw index.
    expect(screen.getAllByText('CPU 2').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Player 2|プレイヤー 2/)).not.toBeInTheDocument();
    expect(screen.queryByText(/サイドポット|Side pot/)).not.toBeInTheDocument();
  });

  it('does not list the main pot when there are no side pots', async () => {
    mockExec.mockResolvedValue(baseState({ sidePots: [{ amount: 40, eligiblePlayers: [0, 1, 2, 3] }] }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByText('40')).toBeInTheDocument());
    expect(screen.queryByText(/メインポット|サイドポット/)).not.toBeInTheDocument();
  });

  it('labels the first split pot as main and subsequent pots as numbered side pots', async () => {
    mockExec.mockResolvedValue(
      baseState({
        sidePots: [
          { amount: 25, eligiblePlayers: [0, 1, 2, 3] },
          { amount: 15, eligiblePlayers: [0, 2] },
          { amount: 10, eligiblePlayers: [2] },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    expect(
      await screen.findByText('メインポット: 25チップ（受給資格: あなた, CPU 1, CPU 2, CPU 3）'),
    ).toBeInTheDocument();
    expect(screen.getByText('サイドポット1: 15チップ（受給資格: あなた, CPU 2）')).toBeInTheDocument();
    expect(screen.getByText('サイドポット2: 10チップ（受給資格: CPU 2）')).toBeInTheDocument();
  });

  it('renders the pre-draw badge on the initial deal', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DEAL, drawIndex: 0 }));
    renderWithProviders(<BadugiPage />);
    // Japanese default locale renders "プリドロー" for the pre-draw badge.
    await waitFor(() => expect(screen.getByText('プリドロー')).toBeInTheDocument());
  });

  it('renders the draw counter badge during draw phases', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 2 }));
    renderWithProviders(<BadugiPage />);
    // The counter appears both in the phase name and in the info badge; just
    // assert presence of at least one occurrence.
    await waitFor(() => expect(screen.getAllByText('ドロー 2/3').length).toBeGreaterThan(0));
  });

  it('renders CPU exchange entries in Japanese', async () => {
    mockExec.mockResolvedValue(baseState({ cpuExchanges: [{ playerIdx: 1, drawIndex: 2, exchangeCount: 3 }] }));
    renderWithProviders(<BadugiPage />);
    expect(await screen.findByText('プレイヤー1（2回目のドロー）: 3枚交換')).toBeInTheDocument();
    expect(screen.queryByText(/Player 1 \(draw 2\)/)).not.toBeInTheDocument();
  });

  it('annotates card aria-labels with best-subset / exchange-candidate hints during the draw phase', async () => {
    // The lift/dim assist follows the hint setting, which defaults to off.
    localStorage.setItem('hint_enabled_badugi', 'true');
    // S1,H2,D3 form the best 3-card subset (lowest sum); the duplicate-suit S5
    // is the exchange candidate.
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.DRAW,
        currentTurn: 0,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'HEART', value: 2 },
              { design: 'DIAMOND', value: 3 },
              { design: 'SPADE', value: 5 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /ベストハンドの一部/ }).length).toBe(3));
    expect(screen.getAllByRole('button', { name: /交換候補/ })).toHaveLength(1);
  });

  it('announces whether each card is selected as an exchange target only during the draw phase', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, currentTurn: 0 }));
    const { unmount } = renderWithProviders(<BadugiPage />);

    const unselected = await screen.findByRole('button', { name: /♠ A/ });
    expect(unselected).toHaveAccessibleName(/交換対象ではありません/);
    fireEvent.click(unselected);
    expect(screen.getByRole('button', { name: /♠ A/ })).toHaveAccessibleName(/交換対象として選択中/);

    unmount();
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.BET, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /♠ A/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /♠ A/ })).not.toHaveAccessibleName(/交換対象/);
  });

  it('shows the end message at showdown', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        message: 'あなたの勝ちです。',
        messageCode: 'badugi.result.win',
        roundResults: [{ playerIdx: 0, handSize: 4, handName: 'Badugi', wonAmount: 40 }],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByText('あなたの勝ちです。')).toBeInTheDocument());
  });

  it('highlights the showdown best cards for the human and revealed CPUs only', async () => {
    const humanCards = humanPlayer().cards;
    const humanBestCards = humanCards.filter((_, index) => index === 0 || index === 2);
    const cpuCards = [
      { design: 'SPADE' as const, value: 5 },
      { design: 'HEART' as const, value: 6 },
    ];
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        players: [
          humanPlayer({ bestCards: humanBestCards }),
          { ...cpuPlayer(1), cards: cpuCards, bestCards: cpuCards.slice(1) },
          { ...cpuPlayer(2), folded: true, cards: cpuCards, bestCards: undefined },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);

    const humanHighlightedCards = await screen.findAllByTestId('bg-showdown-best-card');
    expect(humanHighlightedCards).toHaveLength(2);
    expect(humanHighlightedCards[0]).toHaveAccessibleName(/ショーダウンの役を構成するカード/);
    expect(screen.getAllByTestId('cpu-hole-used-indicator')).toHaveLength(1);
    expect(screen.getByTestId('cpu-hole-used-indicator')).toHaveAccessibleName('ショーダウンの役を構成するカード');
  });

  it('lists each showdown result with its hand name and winnings', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        roundResults: [
          { playerIdx: 0, handSize: 4, handName: 'Badugi', wonAmount: 40 },
          { playerIdx: 1, handSize: 3, handName: '3-card', wonAmount: 0 },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    expect(await screen.findByTestId('bg-round-results')).toHaveTextContent('あなた');
    expect(screen.getByTestId('bg-round-results')).toHaveTextContent('バドゥーギ');
    expect(screen.getByTestId('bg-round-results')).toHaveTextContent('獲得: 40チップ');
    expect(screen.getByTestId('bg-round-results')).toHaveTextContent('CPU 1');
    expect(screen.getByTestId('bg-round-results')).toHaveTextContent('3カード');
    expect(screen.getByTestId('bg-round-results')).toHaveTextContent('獲得: 0チップ');
  });

  // **サーバの handName は英語の生値。**バドゥーギの役名はポーカー役表と対応
  // しないので共通の訳表が無く、Web だけ英語のまま残っていた (#4987 の続き)。
  it('shows the localized hand name at showdown, not the raw English one', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        players: [humanPlayer({ handSize: 4, handName: 'Badugi' }), cpuPlayer(1), cpuPlayer(2)],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByTestId('bg-hand-name')).toHaveTextContent('バドゥーギ'));
    // 生の英語名がどこにも漏れていないこと。
    expect(screen.queryByText('Badugi')).not.toBeInTheDocument();
  });

  // CPU 側も同じ経路を通す。人間の席だけ直しても、相手の役名が英語のまま残る。
  it('localizes the CPU hand names at showdown as well', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        players: [
          humanPlayer({ handSize: 4, handName: 'Badugi' }),
          { ...cpuPlayer(1), handSize: 3, handName: '3-card' },
          { ...cpuPlayer(2), handSize: 2, handName: '2-card' },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByText('3カード')).toBeInTheDocument());
    expect(screen.getByText('2カード')).toBeInTheDocument();
    expect(screen.queryByText('3-card')).not.toBeInTheDocument();
    expect(screen.queryByText('2-card')).not.toBeInTheDocument();
  });

  // 未評価 (handSize 0) の席には役名を出さない。
  it('shows no hand name before the hand has been evaluated', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.END, gameEndFlag: true }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    expect(screen.queryByTestId('bg-hand-name')).not.toBeInTheDocument();
  });

  it('wires betting buttons during the human turn', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DEAL, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /チェック/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /チェック/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('check', undefined, undefined, undefined, 0));
  });

  it('wires fold and allin', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.BET, currentTurn: 0, lastBet: 20 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /フォールド/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /フォールド/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('fold', undefined, undefined, undefined, 0));

    fireEvent.click(screen.getByRole('button', { name: /オールイン/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('allin', undefined, undefined, undefined, 0));
  });

  it('exposes exchange and stand during draw phase', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: '交換' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '交換' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('exchange', [], undefined, undefined, 0));

    fireEvent.click(screen.getByRole('button', { name: /スタンド/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('stand', undefined, undefined, undefined, 0));
  });

  it('hides betting controls when the human has folded', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.BET,
        players: [humanPlayer({ folded: true }), cpuPlayer(1), cpuPlayer(2), cpuPlayer(3)],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByText(/フォールド/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /チェック/ })).toBeNull();
  });

  it('shows next game button at end phase', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.END, gameEndFlag: true }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /次のゲーム/ })).toBeInTheDocument());
  });

  it('toggles betting limit and reissues reset with the new config', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.END, gameEndFlag: true }));
    renderWithProviders(<BadugiPage />);
    // SettingsPanel wraps its form in <details>; open it via the summary.
    const summary = await screen.findByText('設定');
    fireEvent.click(summary);

    const limitSelect = await screen.findByLabelText(/リミット/);
    fireEvent.change(limitSelect, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /次のゲーム/ }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, undefined, { bettingLimit: 2, cpuMetaAI: false }),
    );
  });

  it('exposes next-hand application notes for the betting-limit and meta-AI settings', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.END, gameEndFlag: true }));
    renderWithProviders(<BadugiPage />);
    const summary = await screen.findByText('設定');
    fireEvent.click(summary);

    // Each setting exposes a (?) help button that reveals a note explaining the
    // change only takes effect from the next reset (new hand).
    const helpButtons = await screen.findAllByRole('button', { name: '説明を表示' });
    expect(helpButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(helpButtons[0]);
    expect(screen.getByText(/リミットの変更は現在のハンドには反映されず/)).toBeInTheDocument();

    fireEvent.click(helpButtons[1]);
    expect(screen.getByText(/メタAIの変更は現在のハンドには反映されず/)).toBeInTheDocument();
  });

  it('shows the complete-Badugi banner and pulses the stand button when the hand is already a 4-card Badugi', async () => {
    // The default humanPlayer() has 4 distinct ranks AND 4 distinct suits → complete Badugi.
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByTestId('bg-stand-btn')).toBeInTheDocument());
    expect(within(screen.getByTestId('game-footer-actions')).getByTestId('bg-stand-btn')).toBeInTheDocument();

    expect(screen.getByTestId('bg-complete-badugi-banner')).toBeInTheDocument();
    expect(screen.getByTestId('bg-stand-btn').className).toContain('animate-pulse');
  });

  it('hides the banner and skips the pulse when the hand is incomplete (suit dupe)', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.DRAW,
        drawIndex: 1,
        currentTurn: 0,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'SPADE', value: 2 },
              { design: 'DIAMOND', value: 3 },
              { design: 'CLOVER', value: 4 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByTestId('bg-stand-btn')).toBeInTheDocument());

    expect(screen.queryByTestId('bg-complete-badugi-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('bg-stand-btn').className).not.toContain('animate-pulse');
  });

  it('marks a selected card as pressed in draw phase', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '交換' })).toBeInTheDocument());

    // Card buttons come first in the footer; pick the first non-action button
    // by role=button and aria-pressed attribute presence.
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    expect(cardButtons.length).toBeGreaterThan(0);
    fireEvent.click(cardButtons[0]);
    await waitFor(() => expect(cardButtons[0]).toHaveAttribute('aria-pressed', 'true'));
  });

  it('does not select cards or expose a pressed state outside the draw phase', async () => {
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.BET, currentTurn: 0, lastBet: 20 }));
    renderWithProviders(<BadugiPage />);

    const card = await screen.findByRole('button', { name: /♠ A/ });
    expect(card).not.toHaveAttribute('aria-pressed');
    fireEvent.click(card);
    expect(card).not.toHaveAttribute('aria-pressed');
    expect(card).not.toHaveStyle({ transform: 'translateY(-4px)' });
  });

  it('marks every card with data-badugi-subset during the draw phase when the hand is a perfect Badugi', async () => {
    // The lift/dim assist follows the hint setting, which defaults to off.
    localStorage.setItem('hint_enabled_badugi', 'true');
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '交換' })).toBeInTheDocument());

    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    expect(cardButtons.length).toBe(4);
    for (const btn of cardButtons) {
      expect(btn).toHaveAttribute('data-badugi-subset', 'true');
      expect(btn.className).toContain('-translate-y-1');
      expect(btn.className).not.toContain('opacity-50');
    }
  });

  it('shows the current best hand rank during exchange, updates after exchange, and follows the hint setting', async () => {
    localStorage.setItem('hint_enabled_badugi', 'true');
    const initial = baseState({
      phase: BadugiPhase.DRAW,
      drawIndex: 1,
      currentTurn: 0,
      players: [
        humanPlayer({
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 2 },
            { design: 'DIAMOND', value: 3 },
            { design: 'SPADE', value: 5 },
          ],
        }),
        cpuPlayer(1),
        cpuPlayer(2),
        cpuPlayer(3),
      ],
    });
    mockExec.mockResolvedValueOnce(initial).mockResolvedValueOnce(
      baseState({
        phase: BadugiPhase.DRAW,
        drawIndex: 2,
        currentTurn: 0,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'HEART', value: 2 },
              { design: 'DIAMOND', value: 3 },
              { design: 'CLOVER', value: 4 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);

    expect(await screen.findByTestId('bg-current-hand-rank')).toHaveTextContent('3カード');
    fireEvent.click(screen.getByRole('button', { name: '交換' }));
    await waitFor(() => expect(screen.getByTestId('bg-current-hand-rank')).toHaveTextContent('バドゥーギ'));
  });

  it('hides the current hand rank when hints are disabled', async () => {
    localStorage.removeItem('hint_enabled_badugi');
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '交換' })).toBeInTheDocument());
    expect(screen.queryByTestId('bg-current-hand-rank')).not.toBeInTheDocument();
  });

  it('dims duplicate-suit cards in the draw phase and omits data-badugi-subset on them', async () => {
    // The lift/dim assist follows the hint setting, which defaults to off.
    localStorage.setItem('hint_enabled_badugi', 'true');
    // Force a duplicate suit so one card falls out of the best subset (lowball: keep the lower ♠).
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.DRAW,
        drawIndex: 1,
        currentTurn: 0,
        players: [
          humanPlayer({
            cards: [
              { design: 'SPADE', value: 1 },
              { design: 'SPADE', value: 9 },
              { design: 'HEART', value: 3 },
              { design: 'DIAMOND', value: 6 },
            ],
          }),
          cpuPlayer(1),
          cpuPlayer(2),
          cpuPlayer(3),
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '交換' })).toBeInTheDocument());

    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    // Subset = {SPADE 1, HEART 3, DIAMOND 6} = indices [0, 2, 3]; duplicate SPADE 9 = index 1.
    expect(cardButtons[0]).toHaveAttribute('data-badugi-subset', 'true');
    expect(cardButtons[1]).not.toHaveAttribute('data-badugi-subset');
    expect(cardButtons[1].className).toContain('opacity-50');
    expect(cardButtons[2]).toHaveAttribute('data-badugi-subset', 'true');
    expect(cardButtons[3]).toHaveAttribute('data-badugi-subset', 'true');
  });

  it('does not annotate subset cards outside the draw phase', async () => {
    // BET phase: subset hint should not appear (player cannot act on the dim/lift cue here).
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.BET, currentTurn: 0, lastBet: 20 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getAllByText(/ベット/).length).toBeGreaterThan(0));
    const cardButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    for (const btn of cardButtons) {
      expect(btn).not.toHaveAttribute('data-badugi-subset');
      expect(btn.className).not.toContain('opacity-50');
      expect(btn.className).not.toContain('-translate-y-1');
    }
  });

  it('renders the draw without a seated human', async () => {
    // Spectator-shaped state: no human seat, so there is no hand to advise on.
    localStorage.clear();
    localStorage.setItem('hint_enabled_badugi', 'true');
    mockExec.mockReset();
    const spectator = baseState({ phase: BadugiPhase.DRAW, drawIndex: 1 });
    mockExec.mockResolvedValue({ ...spectator, players: spectator.players.filter((p) => !p.isHuman) });
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(document.querySelectorAll('.-translate-y-1, .opacity-50').length).toBe(0);
  });

  it('keeps the exchange lift/dim off outside the exchange window even with hints on', async () => {
    // Outside the draw the player cannot act on "keep these" advice, so the
    // assist stays off however the hint setting is configured.
    localStorage.clear();
    localStorage.setItem('hint_enabled_badugi', 'true');
    mockExec.mockReset();
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.SHOWDOWN, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(document.querySelectorAll('.-translate-y-1, .opacity-50').length).toBe(0);
  });

  it('keeps the exchange lift/dim off until hints are switched on', async () => {
    // The assist is a hint in all but name, so it follows the hint setting —
    // which defaults to off (#4701/#4702).
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    const { unmount } = renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(document.querySelectorAll('.-translate-y-1, .opacity-50').length).toBe(0);
    unmount();

    localStorage.setItem('hint_enabled_badugi', 'true');
    mockExec.mockResolvedValue(baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 }));
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(document.querySelectorAll('.-translate-y-1, .opacity-50').length).toBeGreaterThan(0));
  });
});

describe('BadugiPage deliberation time during draw phase', () => {
  beforeEach(() => {
    localStorage.clear();
    mockExec.mockReset();
  });

  it('passes elapsed time to exchange and stand when cpuMetaAI is enabled', async () => {
    const drawState = baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 });
    mockExec.mockResolvedValue(drawState);
    renderWithProviders(<BadugiPage />);

    await waitFor(() => expect(screen.getByTestId('bg-exchange-btn')).toBeInTheDocument());

    // Open settings and enable cpuMetaAI
    const summary = await screen.findByText('設定');
    fireEvent.click(summary);
    const metaAICheckbox = await screen.findByLabelText(/メタAI/);
    fireEvent.click(metaAICheckbox);

    // Click exchange button
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawState);
    fireEvent.click(screen.getByTestId('bg-exchange-btn'));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('exchange', [], undefined, undefined, expect.any(Number)),
    );
    const exchangeElapsed = mockExec.mock.calls[0][4];
    expect(exchangeElapsed).toBeGreaterThanOrEqual(0);

    // Click stand button
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawState);
    fireEvent.click(screen.getByTestId('bg-stand-btn'));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('stand', undefined, undefined, undefined, expect.any(Number)),
    );
    const standElapsed = mockExec.mock.calls[0][4];
    expect(standElapsed).toBeGreaterThanOrEqual(0);
  });

  it('passes elapsed time to keyboard exchange when cpuMetaAI is enabled', async () => {
    const drawState = baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 });
    mockExec.mockResolvedValue(drawState);
    renderWithProviders(<BadugiPage />);

    await waitFor(() => expect(screen.getByTestId('bg-exchange-btn')).toBeInTheDocument());

    // Open settings and enable cpuMetaAI
    const summary = await screen.findByText('設定');
    fireEvent.click(summary);
    const metaAICheckbox = await screen.findByLabelText(/メタAI/);
    fireEvent.click(metaAICheckbox);

    // Trigger keyboard confirm (Enter key)
    mockExec.mockClear();
    mockExec.mockResolvedValue(drawState);
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('exchange', [], undefined, undefined, expect.any(Number)),
    );
    const exchangeElapsed = mockExec.mock.calls[0][4];
    expect(exchangeElapsed).toBeGreaterThanOrEqual(0);
  });

  it('passes 0 for elapsed time when cpuMetaAI is disabled', async () => {
    const drawState = baseState({ phase: BadugiPhase.DRAW, drawIndex: 1, currentTurn: 0 });
    mockExec.mockResolvedValue(drawState);
    renderWithProviders(<BadugiPage />);

    await waitFor(() => expect(screen.getByTestId('bg-exchange-btn')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawState);
    fireEvent.click(screen.getByTestId('bg-exchange-btn'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('exchange', [], undefined, undefined, 0));

    mockExec.mockClear();
    mockExec.mockResolvedValue(drawState);
    fireEvent.click(screen.getByTestId('bg-stand-btn'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('stand', undefined, undefined, undefined, 0));
  });
});

describe('BadugiPage win celebration', () => {
  it('celebrates when the human has wonAmount greater than zero', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        roundResults: [
          { playerIdx: 0, handSize: 4, handName: 'Badugi', wonAmount: 100 },
          { playerIdx: 1, handSize: 3, handName: '3-card', wonAmount: 0 },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when only a CPU has wonAmount greater than zero', async () => {
    mockExec.mockResolvedValue(
      baseState({
        phase: BadugiPhase.END,
        gameEndFlag: true,
        roundResults: [
          { playerIdx: 0, handSize: 4, handName: 'Badugi', wonAmount: 0 },
          { playerIdx: 1, handSize: 3, handName: '3-card', wonAmount: 100 },
        ],
      }),
    );
    renderWithProviders(<BadugiPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

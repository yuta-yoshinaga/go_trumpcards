import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { literatureApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, LiteraturePlayer, LiteratureResponse } from '../types/card';
import { LiteraturePhase } from '../types/phases';
import { LiteraturePage } from './LiteraturePage';

vi.mock('../api/gameApi', () => ({
  literatureApi: { exec: vi.fn() },
  actionLogApi: { literature: vi.fn() },
}));

const mobileState = vi.hoisted(() => ({ isMobile: undefined as boolean | undefined }));
vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => {
      const d = actual.useCardDimensions();
      return mobileState.isMobile ? { ...d, isMobile: true } : d;
    },
  };
});

const mockExec = vi.mocked(literatureApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

/** The six cards of half-suit `half`, in the order the server sends them. */
function halfSuitCards(half: number) {
  const suits: CardDesign[] = ['SPADE', 'CLOVER', 'HEART', 'DIAMOND'];
  const design = suits[Math.floor(half / 2)] ?? 'SPADE';
  const ranks = half % 2 === 0 ? [2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 1];
  return ranks.map((v) => card(design, v));
}

function seat(id: number, isHuman: boolean, overrides?: Partial<LiteraturePlayer>): LiteraturePlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 8,
    cards: isHuman ? [card('SPADE', 2), card('HEART', 9)] : [],
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function makeState(overrides?: Partial<LiteratureResponse>): LiteratureResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false), seat(4, false), seat(5, false)],
    phase: LiteraturePhase.PLAY,
    currentPlayerIdx: 0,
    halfSuits: [0, 0, 0, 0, 0, 0, 0, 0],
    halfSuitCards: Array.from({ length: 8 }, (_, h) => halfSuitCards(h)),
    asks: [],
    claims: [],
    lastAsk: null,
    lastClaim: null,
    teamHalfSuits: [0, 0],
    cancelledCount: 0,
    openCount: 8,
    winThreshold: 5,
    halfSuitCnt: 8,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    config: {},
    ...overrides,
  };
}

describe('LiteraturePage', () => {
  beforeEach(() => {
    mobileState.isMobile = undefined;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('renders the game message in the play area on mobile', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'Mobile message' }));
    mobileState.isMobile = true;
    renderWithProviders(<LiteraturePage />);

    const messageText = await screen.findByText('Mobile message');
    const message = messageText.closest('[role="status"]');
    expect(message).toHaveTextContent('Mobile message');
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('resets on mount', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  // **勝利には5組。**4組では決着しないことを画面に書く。
  it('states that winning takes five, not four', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-threshold-note')).toBeInTheDocument());
    const note = screen.getByTestId('literature-threshold-note');
    expect(note).toHaveTextContent('8組の過半数=5組');
    expect(note).toHaveTextContent('4組では相手も4組になり得るので決着しません');
    // **無効はどちらのものにもならない。**
    expect(note).toHaveTextContent('無効になった組はどちらのものにもなりません');
  });

  // **味方の手札も見えない。**推理が成立する前提。
  it('says that even a teammate hand is hidden', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-hidden-note')).toBeInTheDocument());
    expect(screen.getByTestId('literature-hidden-note')).toHaveTextContent('味方の手札も見えません');
  });

  // **席は交互。**味方に要求できない規則の前提。
  it('shows six alternating seats', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getAllByTestId('literature-player')).toHaveLength(6));
    const players = screen.getAllByTestId('literature-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[2]).toHaveTextContent('チーム0');
  });

  // **要求できるのは相手チームのみ。**味方は選択肢に出さない。
  it('offers only opponents as ask targets', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByLabelText(/相手/)).toBeInTheDocument());
    const select = screen.getByLabelText(/相手/) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['1', '3', '5']);
    expect(screen.getByTestId('literature-ask-rules')).toHaveTextContent('相手チームにのみ');
  });

  // **手札の尽きた相手には訊けない。**選択肢から外す。
  it('drops an opponent with no cards left', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          seat(0, true),
          seat(1, false, { cardCount: 0 }),
          seat(2, false),
          seat(3, false),
          seat(4, false),
          seat(5, false),
        ],
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByLabelText(/相手/)).toBeInTheDocument());
    expect(Array.from((screen.getByLabelText(/相手/) as HTMLSelectElement).options).map((o) => o.value)).toEqual([
      '3',
      '5',
    ]);
  });

  it('asks a specific card of a specific opponent', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '要求する' })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/相手/), { target: { value: '3' } });
    // 先頭は ♠ 低位の 2。
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '要求する' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('ask', { target: 3, suit: 1, value: 2 }));
  });

  // **決着した組の札は要求できない。**
  it('drops settled half-suits from the askable cards', async () => {
    mockExec.mockResolvedValue(makeState({ halfSuits: [1, 0, 0, 0, 0, 0, 0, 0], openCount: 7 }));
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByLabelText(/^札/)).toBeInTheDocument());
    const options = Array.from((screen.getByLabelText(/^札/) as HTMLSelectElement).options);
    // ♠ 低位 (2-7) は消え、残り 7 組 × 6 枚 = 42 枚。
    expect(options).toHaveLength(42);
    expect(options.map((o) => o.textContent)).not.toContain('♠2');
  });

  it('excludes only cards previously missed against the selected opponent', async () => {
    mockExec.mockResolvedValue(
      makeState({
        asks: [
          { from: 0, to: 1, card: card('SPADE', 2), success: false },
          { from: 0, to: 1, card: card('SPADE', 3), success: true },
          { from: 0, to: 3, card: card('SPADE', 4), success: false },
          { from: 2, to: 1, card: card('SPADE', 5), success: false },
        ],
      }),
    );
    renderWithProviders(<LiteraturePage />);

    const target = await screen.findByLabelText(/相手/);
    const cards = screen.getByLabelText(/^札/) as HTMLSelectElement;
    const options = () => Array.from(cards.options).map((option) => option.textContent);
    expect(options()).toHaveLength(47);
    expect(options()).not.toContain('♠2');
    expect(options()).toContain('♠3');
    expect(options()).toContain('♠4');
    expect(options()).toContain('♠5');

    fireEvent.change(target, { target: { value: '3' } });
    expect(options()).toHaveLength(47);
    expect(options()).toContain('♠2');
    expect(options()).not.toContain('♠4');

    fireEvent.change(target, { target: { value: '1' } });
    expect(options()).not.toContain('♠2');
  });

  it('keeps the fallback target when no opponents have cards', async () => {
    mockExec.mockResolvedValue(makeState({ players: [seat(0, true)] }));
    renderWithProviders(<LiteraturePage />);

    expect(((await screen.findByLabelText(/相手/)) as HTMLSelectElement).options).toHaveLength(0);
    expect(screen.getByLabelText(/^札/).querySelectorAll('option')).toHaveLength(48);
  });

  it('shows the existing empty state and disables asking when every candidate was missed', async () => {
    const asks = Array.from({ length: 48 }, (_, index) => {
      const half = Math.floor(index / 6);
      const cardIndex = index % 6;
      return {
        from: 0,
        to: 1,
        card: halfSuitCards(half)[cardIndex] ?? null,
        success: false,
      };
    });
    mockExec.mockResolvedValue(makeState({ asks }));
    renderWithProviders(<LiteraturePage />);

    expect(await screen.findByText('要求できる札がありません')).toBeInTheDocument();
    expect(screen.getByLabelText(/^札/)).toBeDisabled();
    expect(screen.getByRole('button', { name: '要求する' })).toBeDisabled();
    expect(screen.getByTestId('literature-ask-status')).toHaveTextContent('要求できる札がありません');
  });

  it('explains when no cards can be asked for and restores the form when cards return', async () => {
    mockExec.mockResolvedValueOnce(makeState({ halfSuits: Array(8).fill(1), openCount: 0 }));
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<LiteraturePage />);

    expect(await screen.findByText('要求できる札がありません')).toBeInTheDocument();
    const askStatus = screen.getByTestId('literature-ask-status');
    expect(askStatus).toHaveTextContent('要求できる札がありません');
    expect(screen.getByLabelText(/^札/)).toBeDisabled();
    expect(screen.getByRole('button', { name: '要求する' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(await screen.findByRole('button', { name: '確認' }));

    expect(await screen.findByRole('button', { name: '要求する' })).toBeEnabled();
    expect(screen.getByLabelText(/^札/)).toBeEnabled();
    expect(screen.getByLabelText(/^札/).querySelectorAll('option')).toHaveLength(48);
    expect(screen.getByTestId('literature-ask-status')).toBeEmptyDOMElement();
  });

  it('keeps the ask status region empty when askable cards are available', async () => {
    renderWithProviders(<LiteraturePage />);

    expect(await screen.findByLabelText(/^札/)).toBeEnabled();
    expect(screen.getByTestId('literature-ask-status')).toBeInTheDocument();
    expect(screen.getByTestId('literature-ask-status')).toBeEmptyDOMElement();
  });

  // **宣言は6枚すべての所在を申告する。**候補は自チームの席だけ。
  it('claims a half-suit by placing all six cards with own-team seats', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '宣言する' })).toBeInTheDocument());

    const holderSelects = screen.getAllByLabelText(/^♠[0-9]+$/);
    expect(holderSelects).toHaveLength(6);
    // 自チームの席だけ。
    expect(Array.from((holderSelects[0] as HTMLSelectElement).options).map((o) => o.value)).toEqual(['0', '2', '4']);
    expect(Array.from((holderSelects[0] as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      '席0',
      '席2',
      '席4',
    ]);

    fireEvent.change(holderSelects[0], { target: { value: '2' } });
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('claim', { halfSuit: 0, holders: [2, 0, 0, 0, 0, 0] }));
  });

  // **組を切り替えたら所在の申告はリセットされる。**前の組のために選んだ席を
  // 持ち越すと、選んでいない配置で宣言してしまう。
  it('does not carry placements across a change of half-suit', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '宣言する' })).toBeInTheDocument());

    // ♠ 低位 (組 0) の 1 枚目を席 4 に置く。
    fireEvent.change(screen.getAllByLabelText(/^♠[0-9]+$/)[0], { target: { value: '4' } });
    expect((screen.getAllByLabelText(/^♠[0-9]+$/)[0] as HTMLSelectElement).value).toBe('4');

    // 別の組へ切り替える。
    fireEvent.change(screen.getByLabelText(/^組/), { target: { value: '2' } });
    const holders = screen.getAllByLabelText(/^♣[0-9]+$/);
    expect(holders).toHaveLength(6);
    for (const h of holders) {
      expect((h as HTMLSelectElement).value).toBe('0');
    }

    // 送られるのも初期値。
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('claim', { halfSuit: 2, holders: [0, 0, 0, 0, 0, 0] }));
  });

  it('shows all six current card placements in the claim confirmation', async () => {
    renderWithProviders(<LiteraturePage />);
    await screen.findByRole('button', { name: '宣言する' });

    const holders = screen.getAllByLabelText(/^♠[0-9]+$/);
    fireEvent.change(holders[0], { target: { value: '2' } });
    fireEvent.change(holders[5], { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: '宣言する' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('♠ 2: 席2');
    expect(dialog).toHaveTextContent('♠ 3: 席0');
    expect(dialog).toHaveTextContent('♠ 4: 席0');
    expect(dialog).toHaveTextContent('♠ 5: 席0');
    expect(dialog).toHaveTextContent('♠ 6: 席0');
    expect(dialog).toHaveTextContent('♠ 7: 席4');
  });

  it('labels the six seat choices in English while keeping zero-based values', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<LiteraturePage />);
      await screen.findByRole('button', { name: 'Claim' });

      const holderSelects = screen.getAllByLabelText(/^♠[0-9]+$/);
      expect(holderSelects).toHaveLength(6);
      expect(Array.from((holderSelects[0] as HTMLSelectElement).options).map((o) => [o.value, o.textContent])).toEqual([
        ['0', 'Seat 0'],
        ['2', 'Seat 2'],
        ['4', 'Seat 4'],
      ]);
      fireEvent.change(holderSelects[0], { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Claim' }));
      expect(screen.getByRole('alertdialog')).toHaveTextContent('♠ 2: Seat 2');
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('claim', { halfSuit: 0, holders: [2, 0, 0, 0, 0, 0] }));
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  // **無効は「相手に渡る」とは違う。**宣言の説明に書く。
  it('explains that misplacing within your own team cancels the claim', async () => {
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-claim-rules')).toBeInTheDocument());
    const rules = screen.getByTestId('literature-claim-rules');
    expect(rules).toHaveTextContent('自チーム内で言い間違えると無効');
    expect(rules).toHaveTextContent('相手が1枚でも持っていれば相手の獲得');
  });

  // **無効を帰属の一覧でも区別する。**
  it('shows half-suit ownership with cancelled distinguished', async () => {
    mockExec.mockResolvedValue(
      makeState({ halfSuits: [1, 2, 3, 0, 0, 0, 0, 0], teamHalfSuits: [1, 1], cancelledCount: 1, openCount: 5 }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-halfsuits')).toBeInTheDocument());
    const panel = screen.getByTestId('literature-halfsuits');
    expect(panel).toHaveTextContent('[0] ♠ 低位 (2-7): チーム0');
    expect(panel).toHaveTextContent('[1] ♠ 高位 (9-A): チーム1');
    expect(panel).toHaveTextContent('[2] ♣ 低位 (2-7): 無効');
    expect(panel).toHaveTextContent('[3] ♣ 高位 (9-A): 未決');
  });

  // **要求の履歴は公開情報。**的中と空振りを区別して出す。
  it('shows the public ask history', async () => {
    mockExec.mockResolvedValue(
      makeState({
        asks: [
          { from: 0, to: 1, card: card('SPADE', 3), success: true },
          { from: 1, to: 0, card: card('HEART', 9), success: false },
        ],
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-history')).toBeInTheDocument());
    const history = screen.getByTestId('literature-history');
    expect(history).toHaveTextContent('全員に公開');
    expect(history).toHaveTextContent('的中');
    expect(history).toHaveTextContent('空振り');
  });

  it('keeps five recent asks outside the details and exposes older asks when expanded', async () => {
    mockExec.mockResolvedValue(
      makeState({
        asks: Array.from({ length: 6 }, (_, i) => ({
          from: 0,
          to: 1,
          card: card('SPADE', i + 2),
          success: false,
        })),
      }),
    );
    renderWithProviders(<LiteraturePage />);
    const history = await waitFor(() => screen.findByTestId('literature-history'));
    const details = history.querySelector('details');
    expect(details).not.toBeNull();
    const recentAsks = history.querySelectorAll('[data-testid="literature-recent-ask"]');
    expect(recentAsks).toHaveLength(5);
    for (const ask of recentAsks) expect(details?.contains(ask)).toBe(false);
    expect(details).toHaveTextContent('さらに1件（展開すると全件表示）');
    fireEvent.click(details?.querySelector('summary') as HTMLElement);
    expect(history).toHaveTextContent('♠2');
    expect(details).toHaveTextContent('♠2');
    expect(details?.querySelectorAll('[data-testid="literature-older-ask"]')).toHaveLength(1);
  });

  it('does not show details when there are exactly five asks', async () => {
    mockExec.mockResolvedValue(
      makeState({
        asks: Array.from({ length: 5 }, (_, i) => ({ from: 0, to: 1, card: card('SPADE', i + 2), success: false })),
      }),
    );
    renderWithProviders(<LiteraturePage />);
    const history = await screen.findByTestId('literature-history');
    expect(history.querySelector('details')).toBeNull();
  });

  it("renders '?' for an ask with no card", async () => {
    mockExec.mockResolvedValue(makeState({ asks: [{ from: 0, to: 1, card: null, success: false }] }));
    renderWithProviders(<LiteraturePage />);
    const history = await screen.findByTestId('literature-history');
    expect(history).toHaveTextContent('?');
  });

  it('shows claim history with the claimant and outcome, and hides it when empty', async () => {
    mockExec.mockResolvedValue(
      makeState({
        claims: [
          { player: 0, halfSuit: 0, outcome: 0, awardedTeam: 0 },
          { player: 1, halfSuit: 2, outcome: 1, awardedTeam: -1 },
          { player: 2, halfSuit: 4, outcome: 2, awardedTeam: 1 },
        ],
      }),
    );
    renderWithProviders(<LiteraturePage />);
    const history = await screen.findByTestId('literature-claim-history');
    expect(history).toHaveTextContent('所在宣言履歴');
    expect(history).toHaveTextContent('あなた: ♠ 低位 (2-7) をチーム0が獲得しました');
    expect(history).toHaveTextContent('CPU 1: ♣ 低位 (2-7) は【無効】');
    expect(history).toHaveTextContent('CPU 2: ♥ 低位 (2-7) は相手（チーム1）の獲得');
    expect(history.querySelectorAll('[data-testid="literature-recent-claim"]')).toHaveLength(3);
    expect(history.querySelectorAll('[data-testid="literature-older-claim"]')).toHaveLength(0);
  });

  it('does not render claim history when claims are empty', async () => {
    mockExec.mockResolvedValue(makeState({ claims: [] }));
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-threshold-note')).toBeInTheDocument());
    expect(screen.queryByTestId('literature-claim-history')).not.toBeInTheDocument();
  });

  it('collapses older claims when the claim history exceeds five entries', async () => {
    mockExec.mockResolvedValue(
      makeState({
        claims: Array.from({ length: 6 }, (_, i) => ({
          player: i % 2,
          halfSuit: i,
          outcome: 0,
          awardedTeam: i % 2,
        })),
      }),
    );
    renderWithProviders(<LiteraturePage />);
    const history = await screen.findByTestId('literature-claim-history');
    const details = history.querySelector('details');
    expect(details).not.toBeNull();
    expect(history.querySelectorAll('[data-testid="literature-recent-claim"]')).toHaveLength(5);
    expect(history.querySelectorAll('[data-testid="literature-older-claim"]')).toHaveLength(1);
    expect(details).toHaveTextContent('さらに1件（展開すると全件表示）');
  });

  // **同数で終わることがある。**無効が絡むため。
  it('reports the outcome, a level finish included', async () => {
    for (const [team, text] of [
      [0, /あなたのチームの勝利です！/],
      [1, /相手チームの勝利です。/],
      [-1, /同数で勝者なしです。/],
    ] as const) {
      mockExec.mockResolvedValue(makeState({ phase: LiteraturePhase.GAME_END, gameEndFlag: true, winnerTeam: team }));
      renderWithProviders(<LiteraturePage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // 相手の手番なら操作は出さない。
  it('hides the controls when it is not your turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        currentPlayerIdx: 1,
        players: [
          seat(0, true, { isCurrentTurn: false }),
          seat(1, false, { isCurrentTurn: true }),
          seat(2, false),
          seat(3, false),
          seat(4, false),
          seat(5, false),
        ],
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getAllByTestId('literature-player')).toHaveLength(6));
    expect(screen.queryByRole('button', { name: '要求する' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '宣言する' })).not.toBeInTheDocument();
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<LiteraturePage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });

  it('confirms before sending a claim', async () => {
    localStorage.clear();
    mockExec.mockReset();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<LiteraturePage />);
    const claim = await screen.findByRole('button', { name: '宣言する' });
    mockExec.mockClear();
    fireEvent.click(claim);
    // One wrong seat voids the set, so the click must not send anything yet.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
    expect(screen.getByText('所在宣言の確認')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
  });

  // **直近の宣言の結末を画面に出す。**
  it('renders won outcome for a successful claim', async () => {
    mockExec.mockResolvedValue(
      makeState({
        lastClaim: { player: 0, halfSuit: 0, outcome: 0, awardedTeam: 0 },
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-last-claim')).toBeInTheDocument());
    const panel = screen.getByTestId('literature-last-claim');
    expect(panel).toHaveTextContent('直近の宣言');
    expect(panel).toHaveTextContent('あなた: ♠ 低位 (2-7) をチーム0が獲得しました');
  });

  it('renders cancelled outcome when a claim misnames a teammate placement', async () => {
    mockExec.mockResolvedValue(
      makeState({
        lastClaim: { player: 1, halfSuit: 2, outcome: 1, awardedTeam: -1 },
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-last-claim')).toBeInTheDocument());
    const panel = screen.getByTestId('literature-last-claim');
    expect(panel).toHaveTextContent('直近の宣言');
    expect(panel).toHaveTextContent(
      'CPU 1: ♣ 低位 (2-7) は【無効】になりました（所在の申告が誤り。相手には渡りません）',
    );
    expect(panel).not.toHaveTextContent('が獲得しました');
    expect(panel).not.toHaveTextContent('相手（チーム');
  });

  it('renders lost outcome when a claim is lost to the opponents', async () => {
    mockExec.mockResolvedValue(
      makeState({
        lastClaim: { player: 0, halfSuit: 0, outcome: 2, awardedTeam: 1 },
      }),
    );
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-last-claim')).toBeInTheDocument());
    const panel = screen.getByTestId('literature-last-claim');
    expect(panel).toHaveTextContent('直近の宣言');
    expect(panel).toHaveTextContent('あなた: ♠ 低位 (2-7) は相手（チーム1）の獲得になりました');
  });

  it('does not render the last claim section when lastClaim is null', async () => {
    mockExec.mockResolvedValue(makeState({ lastClaim: null }));
    renderWithProviders(<LiteraturePage />);
    await waitFor(() => expect(screen.getByTestId('literature-threshold-note')).toBeInTheDocument());
    expect(screen.queryByTestId('literature-last-claim')).not.toBeInTheDocument();
    expect(screen.queryByText('直近の宣言')).not.toBeInTheDocument();
  });

  // CLIモードでない時のみスコア領域を出す（CLI時は端末が全画面になるため）。
  it('shows scores area only in non-CLI mode', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<LiteraturePage />);

    // 初期状態は non-CLI mode (GUI) なので出る
    expect(await screen.findByTestId('literature-scores')).toBeInTheDocument();

    // CLI モードに切り替え (GUI非表示)
    const toggle = screen.getByRole('button', { name: /CLI/i });
    fireEvent.click(toggle);

    // テキストボックス(CLI)が出るまで待つ
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
    expect(screen.queryByTestId('literature-scores')).not.toBeInTheDocument();
  });

  it('keeps the primary control in the pinned footer actions', async () => {
    localStorage.setItem('cli-mode-literature', 'false');
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<LiteraturePage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '要求する' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: '宣言する' })).toBeInTheDocument();

    const content = screen.getByTestId('game-footer-content');
    const playArea = content.parentElement?.previousElementSibling as HTMLElement;
    expect(within(playArea).getByLabelText(/相手/)).toBeInTheDocument();
    expect(within(playArea).getByLabelText(/^札/)).toBeInTheDocument();
    expect(within(playArea).getByLabelText(/^組/)).toBeInTheDocument();
    expect(within(content).queryByLabelText(/相手/)).not.toBeInTheDocument();
    expect(within(content).queryByRole('button', { name: '要求する' })).not.toBeInTheDocument();
    expect(within(content).queryByRole('button', { name: '宣言する' })).not.toBeInTheDocument();
  });

  it('keeps only the hand in the footer and puts choices and reference info in the play area', async () => {
    localStorage.setItem('cli-mode-literature', 'false');
    renderWithProviders(<LiteraturePage />);
    const footerContent = await screen.findByTestId('game-footer-content');
    const footer = footerContent.parentElement;
    const playArea = footer?.previousElementSibling;
    expect(playArea).not.toBeNull();

    expect(footerContent.querySelector('[data-tutorial="literature-hand"]')).toBeInTheDocument();
    expect(within(footerContent).queryByLabelText(/相手/)).not.toBeInTheDocument();
    expect(within(footerContent).queryByTestId('literature-halfsuits')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByLabelText(/相手/)).toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('literature-halfsuits')).toBeInTheDocument();
  });
});

describe('LiteraturePage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-literature', 'true');
    localStorage.removeItem('hint_enabled_literature');
    const view = renderWithProviders(<LiteraturePage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-literature');
      localStorage.removeItem('hint_enabled_literature');
    }
  });
});

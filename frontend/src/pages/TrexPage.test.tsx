import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, trexApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, TrexPlayer, TrexResponse } from '../types/card';
import { TrexContract, TrexPhase } from '../types/phases';
import { TrexPage } from './TrexPage';

const mobileState = vi.hoisted(() => ({ isMobile: true }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
}));

vi.mock('../api/gameApi', () => ({
  trexApi: { exec: vi.fn() },
  actionLogApi: { trex: vi.fn() },
}));

const mockExec = vi.mocked(trexApi.exec);
const mockActionLog = vi.mocked(actionLogApi.trex);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<TrexPlayer>): TrexPlayer {
  return {
    id,
    isHuman,
    cardCount: 13,
    cards: isHuman ? [card('SPADE', 11), card('HEART', 1), card('CLOVER', 5)] : [],
    score: 0,
    dealScore: 0,
    tricksWon: 0,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<TrexResponse>): TrexResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: TrexPhase.CHOOSE,
    currentPlayerIdx: 0,
    kingIdx: 0,
    contract: TrexContract.NONE,
    availableContracts: [
      TrexContract.KING_OF_HEARTS,
      TrexContract.DIAMONDS,
      TrexContract.QUEENS,
      TrexContract.TRICKS,
      TrexContract.DOMINOES,
    ],
    isTrix: false,
    dealNo: 0,
    totalDeals: 20,
    trick: [],
    trickNo: 0,
    runs: [
      { suit: 1, started: false, low: 0, high: 0 },
      { suit: 2, started: false, low: 0, high: 0 },
      { suit: 3, started: false, low: 0, high: 0 },
      { suit: 4, started: false, low: 0, high: 0 },
    ],
    finishOrder: [],
    validIndices: [],
    canPass: false,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

describe('TrexPage', () => {
  beforeEach(() => {
    mobileState.isMobile = true;
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('keeps rules and CPU details collapsed while their content stays in the DOM', async () => {
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const ruleDetails = screen.getByTestId('tx-rule-details');
    expect(ruleDetails).not.toHaveAttribute('open');
    const ruleText = ruleDetails.querySelector('[data-tutorial="tx-rule"]');
    expect(ruleText).toBeInTheDocument();
    expect(ruleText?.parentElement?.tagName).not.toBe('SUMMARY');
    expect(ruleText).not.toBeVisible();
    fireEvent.click(ruleDetails.querySelector('summary') as HTMLElement);
    expect(ruleDetails).toHaveAttribute('open');
    expect(ruleText).toBeVisible();
    const cpuDetails = screen.getByTestId('cpu-accordion');
    expect(cpuDetails).not.toHaveAttribute('open');
    expect(cpuDetails.querySelector('[role="img"]')).toBeInTheDocument();
    expect(cpuDetails.querySelector('[role="img"]')).not.toBeVisible();
    const seatRow = cpuDetails.querySelector('.flex.flex-wrap');
    expect(seatRow).toBeInTheDocument();
    expect(seatRow?.classList.contains('sm:flex-nowrap')).toBe(true);
  });

  it('keeps CPU seats collapsed on desktop with the tutorial target on details', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const cpuDetails = screen.getByTestId('cpu-accordion');
    expect(cpuDetails).not.toHaveAttribute('open');
    expect(cpuDetails).toHaveAttribute('data-tutorial', 'tx-seats');
    expect(cpuDetails.querySelector('[role="img"]')).not.toBeVisible();
  });

  it('resets on mount', async () => {
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows both rules permanently and the deal counter', async () => {
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    fireEvent.click(screen.getByTestId('tx-rule-details').querySelector('summary') as HTMLElement);
    expect(screen.getByText(/同じ契約は1王国に1度だけ/)).toBeInTheDocument();
    expect(screen.getByText(/Jを起点/)).toBeInTheDocument();
    expect(screen.getByText(/ディール: 0\/20/)).toBeInTheDocument();
  });

  it('opens the action log during play and shows its entries', async () => {
    mockActionLog.mockResolvedValue({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'play', detail: 'Public card played' }],
    });
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: '棋譜を見る' }));
    expect(await screen.findByText(/Public card played/)).toBeInTheDocument();
  });

  it('offers only the contracts this king has left', async () => {
    // 1王国に1度ずつなので、消化済みを出すと押しても弾かれる袋小路になる。
    mockExec.mockResolvedValue(makeState({ availableContracts: [TrexContract.QUEENS, TrexContract.DOMINOES] }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: /クイーン/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ドミノ/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ダイヤ/ })).not.toBeInTheDocument();
  });

  it('shows localized rules beside only the available contract choices', async () => {
    mockExec.mockResolvedValue(makeState({ availableContracts: [TrexContract.KING_OF_HEARTS, TrexContract.DOMINOES] }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.getByText('♥Kを取ると−75点')).toBeInTheDocument();
    expect(screen.getByText('上がり順に+200/+150/+100/+50点')).toBeInTheDocument();
    expect(screen.queryByText('♦1枚につき−10点')).not.toBeInTheDocument();
  });

  it('associates each available contract button with its description', async () => {
    mockExec.mockResolvedValue(makeState({ availableContracts: [TrexContract.KING_OF_HEARTS, TrexContract.DOMINOES] }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const contracts = [
      { name: /♥K/, id: `trex-contract-desc-${TrexContract.KING_OF_HEARTS}`, description: '♥Kを取ると−75点' },
      {
        name: /ドミノ/,
        id: `trex-contract-desc-${TrexContract.DOMINOES}`,
        description: '上がり順に+200/+150/+100/+50点',
      },
    ];
    for (const contract of contracts) {
      const button = screen.getByRole('button', { name: contract.name });
      expect(button).toHaveAttribute('aria-describedby', contract.id);
      expect(document.getElementById(contract.id)).toHaveTextContent(contract.description);
      expect(button).toHaveAccessibleDescription(contract.description);
    }
  });

  it('sends contract zero, the king of hearts, as a value', async () => {
    // 省略にすると ♥K 契約だけ選べなくなる。
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /♥K/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('choose', TrexContract.KING_OF_HEARTS));
  });

  it('waits quietly while another seat is king', async () => {
    // 人間が王でないときに契約ボタンを出すと、押せない選択肢が並ぶ。
    mockExec.mockResolvedValue(makeState({ kingIdx: 2 }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.getByText(/席2 が契約を選んでいます/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /クイーン/ })).not.toBeInTheDocument();
  });

  it('only plays the hand cards the server marked valid', async () => {
    mockExec.mockResolvedValue(makeState({ phase: TrexPhase.PLAY, contract: TrexContract.QUEENS, validIndices: [2] }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    mockExec.mockClear();

    fireEvent.click(handButtons[0]);
    // Without the flush this cannot fail: nothing has had a chance to dispatch.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons[2]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 2));
  });

  it('describes unavailable hand cards and leaves playable cards without that description', async () => {
    mockExec.mockResolvedValue(makeState({ phase: TrexPhase.PLAY, contract: TrexContract.QUEENS, validIndices: [2] }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((button) => button.dataset.hintAction === 'play');
    expect(handButtons[0]).toHaveAttribute('aria-disabled', 'true');
    expect(handButtons[0]).toHaveAccessibleDescription('この札は現在の合法手ではありません');
    const cardName = handButtons[0].querySelector('img')?.getAttribute('alt');
    expect(cardName).toBeTruthy();
    expect(screen.getByRole('button', { name: cardName ?? '' })).toBe(handButtons[0]);
    expect(handButtons[0]).not.toHaveAccessibleName(`${cardName} この札は現在の合法手ではありません`);
    expect(handButtons[2]).toHaveAttribute('aria-disabled', 'false');
    expect(handButtons[2]).not.toHaveAttribute('aria-describedby');

    mockExec.mockClear();
    fireEvent.click(handButtons[0]);
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('explains when hand cards cannot be played during contract selection or another seat turn', async () => {
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    let handButtons = screen.getAllByRole('button').filter((button) => button.dataset.hintAction === 'play');
    expect(handButtons[0]).toHaveAccessibleDescription('契約を選んでいる間は手札を出せません');

    cleanup();
    mockExec.mockResolvedValue(
      makeState({ phase: TrexPhase.PLAY, currentPlayerIdx: 2, contract: TrexContract.QUEENS, validIndices: [0] }),
    );
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledTimes(2));
    handButtons = screen.getAllByRole('button').filter((button) => button.dataset.hintAction === 'play');
    expect(handButtons[0]).toHaveAccessibleDescription('あなたの手番ではありません');
  });

  it('shows the four runs during the dominoes and the trick otherwise', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: TrexPhase.PLAY,
        contract: TrexContract.DOMINOES,
        isTrix: true,
        runs: [
          { suit: 1, started: true, low: 11, high: 13 },
          { suit: 2, started: false, low: 0, high: 0 },
          { suit: 3, started: false, low: 0, high: 0 },
          { suit: 4, started: false, low: 0, high: 0 },
        ],
      }),
    );
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.getAllByTestId('trex-run')).toHaveLength(4));
    expect(screen.getAllByTestId('trex-run')[0]).toHaveTextContent('11–13');
  });

  it('offers the pass only in the dominoes with no legal play', async () => {
    // トリック契約にパスは存在しない。
    mockExec.mockResolvedValue(makeState({ phase: TrexPhase.PLAY, contract: TrexContract.QUEENS }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'パス' })).not.toBeInTheDocument();

    mockExec.mockResolvedValue(
      makeState({ phase: TrexPhase.PLAY, contract: TrexContract.DOMINOES, isTrix: true, canPass: true }),
    );
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'パス' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('moves to the next deal on request', async () => {
    mockExec.mockResolvedValue(makeState({ phase: TrexPhase.DEAL_END, contract: TrexContract.QUEENS }));
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のディールへ' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のディールへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('reports each outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'trex.win', '勝ちました'],
      [2, 'trex.lose', '負けました'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: TrexPhase.GAME_END, gameEndFlag: true, winnerIdx: winner, messageCode: code }),
      );
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **失点対象は契約ごとに違う。**5 種が 1 王国内で切り替わるので、どれが危険かを
  // 記憶と暗算で追わせることになる (#4911)。
  describe('penalty-card highlight', () => {
    const withTrick = (contract: number) =>
      makeState({
        phase: TrexPhase.PLAY,
        contract,
        trick: [
          { playerIdx: 0, card: card('HEART', 13) },
          { playerIdx: 1, card: card('DIAMOND', 5) },
          { playerIdx: 2, card: card('SPADE', 12) },
          { playerIdx: 3, card: card('CLOVER', 3) },
        ],
      });

    it('marks the king of hearts under the King of Hearts contract', async () => {
      mockExec.mockResolvedValue(withTrick(TrexContract.KING_OF_HEARTS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-penalty-card')).toHaveLength(1));
      expect(screen.getByAltText('♥ K、失点 -75 点')).toBeInTheDocument();
      expect(screen.getByAltText('♦ 5')).toBeInTheDocument();
    });

    it('announces penalty points in English', async () => {
      await i18n.changeLanguage('en');
      try {
        mockExec.mockResolvedValue(withTrick(TrexContract.KING_OF_HEARTS));
        renderWithProviders(<TrexPage />);
        await waitFor(() => expect(screen.getAllByTestId('trex-penalty-card')).toHaveLength(1));
        expect(screen.getByAltText('♥ K, penalty -75 points')).toBeInTheDocument();
        expect(screen.getByAltText('♦ 5')).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage('ja');
      }
    });

    // **クイーンはスートを問わない。**♥Q だけ見ると 3 枚見落とす。
    it('marks every queen under the Queens contract', async () => {
      mockExec.mockResolvedValue(withTrick(TrexContract.QUEENS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-penalty-card')).toHaveLength(1));
    });

    it('marks the diamonds under the Diamonds contract', async () => {
      mockExec.mockResolvedValue(withTrick(TrexContract.DIAMONDS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-penalty-card')).toHaveLength(1));
    });

    // **トリック契約では個々の札に失点は無い。**赤くすると嘘になる。
    it('marks nothing under the trick-counting contract', async () => {
      mockExec.mockResolvedValue(withTrick(TrexContract.TRICKS));
      renderWithProviders(<TrexPage />);
      // トリックが描かれたことを、赤くない札の存在で確かめてから否定を見る。
      await waitFor(() => expect(screen.getAllByRole('img', { hidden: true }).length).toBeGreaterThan(0));
      expect(screen.queryByTestId('trex-penalty-card')).not.toBeInTheDocument();
    });
  });

  describe('hand penalty-card highlight', () => {
    beforeEach(() => {
      localStorage.clear();
      vi.clearAllMocks();
      mockExec.mockResolvedValue(makeState());
    });

    const withHand = (contract: number, isTrix = false) =>
      makeState({
        phase: TrexPhase.PLAY,
        contract,
        isTrix,
        players: [
          seat(0, true, {
            cards: [card('HEART', 13), card('DIAMOND', 5), card('SPADE', 12), card('CLOVER', 3)],
          }),
          seat(1, false),
          seat(2, false),
          seat(3, false),
        ],
      });

    it('marks only the king of hearts in hand under King of Hearts contract with -75 points', async () => {
      mockExec.mockResolvedValue(withHand(TrexContract.KING_OF_HEARTS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-hand-penalty-card')).toHaveLength(1));
      const penaltyCard = screen.getByTestId('trex-hand-penalty-card');
      expect(penaltyCard.className).toContain('ring-2 ring-ds-error');
      expect(penaltyCard).toHaveAttribute('title', '失点札（-75点）');
      expect(penaltyCard).toHaveAccessibleDescription('この札は現在の合法手ではありません 失点札（-75点）');
      expect(penaltyCard.getAttribute('title')).not.toContain('penaltyCardWithPoints');
      expect(screen.queryByText(/penaltyCardWithPoints/)).not.toBeInTheDocument();
    });

    it('marks only the diamonds in hand under Diamonds contract with -10 points', async () => {
      mockExec.mockResolvedValue(withHand(TrexContract.DIAMONDS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-hand-penalty-card')).toHaveLength(1));
      const penaltyCard = screen.getByTestId('trex-hand-penalty-card');
      expect(penaltyCard.className).toContain('ring-2 ring-ds-error');
      expect(penaltyCard).toHaveAttribute('title', '失点札（-10点）');
      expect(penaltyCard.getAttribute('title')).not.toContain('penaltyCardWithPoints');
    });

    it('marks only the queens in hand under Queens contract with -25 points', async () => {
      mockExec.mockResolvedValue(withHand(TrexContract.QUEENS));
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-hand-penalty-card')).toHaveLength(1));
      const penaltyCard = screen.getByTestId('trex-hand-penalty-card');
      expect(penaltyCard.className).toContain('ring-2 ring-ds-error');
      expect(penaltyCard).toHaveAttribute('title', '失点札（-25点）');
      expect(penaltyCard.getAttribute('title')).not.toContain('penaltyCardWithPoints');
    });

    it('marks penalty cards in trick with exact points', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: TrexPhase.PLAY,
          contract: TrexContract.KING_OF_HEARTS,
          trick: [
            { playerIdx: 1, card: card('HEART', 13) },
            { playerIdx: 2, card: card('SPADE', 10) },
          ],
        }),
      );
      renderWithProviders(<TrexPage />);
      await waitFor(() => expect(screen.getAllByTestId('trex-penalty-card')).toHaveLength(1));
      const penaltyCard = screen.getByTestId('trex-penalty-card');
      expect(penaltyCard.className).toContain('ring-2 ring-ds-error');
      expect(penaltyCard).toHaveAttribute('title', '失点札（-75点）');
      expect(penaltyCard.getAttribute('title')).not.toContain('penaltyCardWithPoints');
    });

    it('marks nothing in hand under Dominoes (Trix) contract', async () => {
      mockExec.mockResolvedValue(withHand(TrexContract.DOMINOES, true));
      renderWithProviders(<TrexPage />);
      await waitFor(() =>
        expect(screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play')).toHaveLength(4),
      );
      expect(screen.queryByTestId('trex-hand-penalty-card')).not.toBeInTheDocument();
    });

    it('marks nothing in hand under Tricks contract', async () => {
      mockExec.mockResolvedValue(withHand(TrexContract.TRICKS));
      renderWithProviders(<TrexPage />);
      await waitFor(() =>
        expect(screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play')).toHaveLength(4),
      );
      expect(screen.queryByTestId('trex-hand-penalty-card')).not.toBeInTheDocument();
    });
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<TrexPage />);
    expect(await screen.findByText('契約選択', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('choose', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('TrexPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: TrexPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<TrexPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = makeState({ phase: TrexPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<TrexPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = makeState({ phase: TrexPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = makeState({ phase: TrexPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 });
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<TrexPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, lobaApi } from '../api/gameApi';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, LobaPlayer, LobaResponse } from '../types/card';
import { LobaPhase } from '../types/phases';
import { LobaPage } from './LobaPage';

const mobileState = vi.hoisted(() => ({ isMobile: true, largeDesktop: false }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
  useBreakpoint: () => (mobileState.largeDesktop ? 'largeDesktop' : 'desktop'),
}));

vi.mock('../api/gameApi', () => ({
  lobaApi: { exec: vi.fn() },
  actionLogApi: { loba: vi.fn() },
}));

const mockExec = vi.mocked(lobaApi.exec);
const mockActionLog = vi.mocked(actionLogApi.loba);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<LobaPlayer>): LobaPlayer {
  return {
    id,
    isHuman,
    cardCount: 9,
    cards: isHuman ? [card('SPADE', 7), card('HEART', 7), card('CLOVER', 7), card('DIAMOND', 2)] : [],
    score: 12,
    roundScore: 0,
    eliminated: false,
    hasMelded: false,
    hidden: !isHuman,
    ...overrides,
  };
}

function makeState(overrides?: Partial<LobaResponse>): LobaResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: LobaPhase.ACT,
    currentPlayerIdx: 0,
    stockCount: 70,
    discardTop: card('HEART', 9),
    melds: [{ owner: 1, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }],
    roundNo: 0,
    knockOut: 101,
    roundWinner: -1,
    roundClean: false,
    gameEndFlag: false,
    winnerIdx: -1,
    message: '',
    ...overrides,
  };
}

/** Select the given hand indices by clicking them. */
function selectCards(indices: number[]) {
  const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
  for (const i of indices) {
    fireEvent.click(handButtons[i]);
  }
}

describe('LobaPage', () => {
  it('does not make the player hand sticky on large desktop', async () => {
    mobileState.largeDesktop = true;
    const { unmount } = renderWithProviders(<LobaPage />);
    await waitFor(() => expect(document.querySelector('[data-tutorial="lb-hand"]')).toBeInTheDocument());
    expect(document.querySelector('.grid-cols-2')).toBeInTheDocument();
    expect(document.querySelector('[data-tutorial="lb-hand"]')).not.toHaveClass('lg:sticky');
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
    unmount();
    mobileState.largeDesktop = false;
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(document.querySelector('.grid-cols-2')).not.toBeInTheDocument());
    unmount();
  });

  it('wraps melds on large desktop while retaining the narrow layout elsewhere', async () => {
    mobileState.largeDesktop = true;
    const { unmount } = renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getByTestId('loba-meld').parentElement).toHaveClass('flex-wrap'));
    unmount();
    mobileState.largeDesktop = false;
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getByTestId('loba-meld').parentElement).toHaveClass('sm:flex-col'));
  });

  beforeEach(() => {
    mobileState.isMobile = true;
    mobileState.largeDesktop = false;
    vi.clearAllMocks();
    // ヒントのトグルは localStorage に残る。消さないと次のテストが
    // チェック済みで始まり、クリックで off になる。
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    mockActionLog.mockResolvedValue({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'discard', detail: 'VISIBLE LOG ENTRY' }],
    });
  });

  it('keeps rules and CPU details collapsed while their content stays in the DOM', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const ruleDetails = screen.getByTestId('lb-rule-details');
    expect(ruleDetails).not.toHaveAttribute('open');
    expect(ruleDetails).toHaveClass('flex-1', 'open:basis-full');
    expect(ruleDetails.parentElement).toHaveClass('flex', 'flex-wrap', 'gap-2', 'sm:block');
    const ruleText = ruleDetails.querySelector('[data-tutorial="lb-rule"]');
    expect(ruleText).toBeInTheDocument();
    expect(ruleText?.parentElement?.tagName).not.toBe('SUMMARY');
    expect(ruleText).not.toBeVisible();
    fireEvent.click(ruleDetails.querySelector('summary') as HTMLElement);
    expect(ruleDetails).toHaveAttribute('open');
    expect(ruleText).toBeVisible();
    const cpuDetails = screen.getByTestId('cpu-accordion');
    expect(cpuDetails).not.toHaveAttribute('open');
    expect(cpuDetails).toHaveClass('flex-1', 'open:basis-full');
    expect(cpuDetails.querySelector('[role="img"]')).toBeInTheDocument();
    expect(cpuDetails.querySelector('.flex.flex-wrap')).toBeInTheDocument();
    const cpuHand = cpuDetails.querySelector('[role="img"]');
    expect(cpuHand).toBeInTheDocument();
    expect(cpuHand?.querySelector('img')).toHaveStyle({ width: '44px' });
    expect(cpuHand?.querySelectorAll('img')[1]).toHaveClass('-ml-5');
    const meldList = screen.getByTestId('loba-meld').parentElement;
    expect(meldList?.classList.contains('flex-wrap')).toBe(true);
    expect(meldList?.classList.contains('sm:flex-col')).toBe(true);
    expect(screen.getByTestId('loba-meld').querySelector('.-ml-3')).toBeInTheDocument();
  });

  it('shows the eliminated label beside an eliminated CPU seat', async () => {
    mockExec.mockResolvedValue(
      makeState({ players: [seat(0, true), seat(1, false, { eliminated: true }), seat(2, false), seat(3, false)] }),
    );
    renderWithProviders(<LobaPage />);

    const cpuDetails = await screen.findByTestId('cpu-accordion');
    expect(cpuDetails).toHaveTextContent('CPU 1: 手札9枚 · 失点12 · 脱落');
  });

  it('opens the action log during play and shows its entries', async () => {
    renderWithProviders(<LobaPage />);
    const button = await screen.findByRole('button', { name: '棋譜を見る' });
    fireEvent.click(button);
    expect(await screen.findByText(/VISIBLE LOG ENTRY/)).toBeInTheDocument();
    expect(mockActionLog).toHaveBeenCalled();
  });

  it('keeps CPU seats collapsed on desktop', async () => {
    mobileState.isMobile = false;
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByTestId('cpu-accordion')).not.toHaveAttribute('open');
    expect(screen.getByTestId('cpu-accordion').querySelector('.sm\\:grid-cols-3')).toBeInTheDocument();
    const meldList = screen.getByTestId('loba-meld').parentElement;
    expect(meldList).toHaveClass('sm:flex-col');
  });

  it('resets on mount', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('shows both rules permanently and the knock-out threshold', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    fireEvent.click(screen.getByTestId('lb-rule-details').querySelector('summary') as HTMLElement);
    expect(screen.getByText(/異なる3スート/)).toBeInTheDocument();
    expect(screen.getByText(/ジョーカーは1枚まで、ピエルナ不可/)).toBeInTheDocument();
    expect(screen.getByText(/101点で脱落/)).toBeInTheDocument();
  });

  it('offers the two draws only in the draw step', async () => {
    mockExec.mockResolvedValue(makeState({ phase: LobaPhase.DRAW }));
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '山札から引く' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawstock'));

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '捨て札を取る' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('drawdiscard'));
  });

  it('selects the card added from the discard pile so it can be discarded next', async () => {
    const beforeDraw = makeState({ phase: LobaPhase.DRAW, melds: [] });
    const drawnCard = card('HEART', 9);
    const afterDraw = makeState({
      phase: LobaPhase.ACT,
      discardTop: undefined,
      melds: [],
      players: [
        seat(0, true, { cards: [...seat(0, true).cards, drawnCard] }),
        seat(1, false),
        seat(2, false),
        seat(3, false),
      ],
    });
    mockExec.mockReset().mockResolvedValueOnce(beforeDraw).mockResolvedValueOnce(afterDraw);
    renderWithProviders(<LobaPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: '捨て札を取る' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '捨て札を取る' }));

    const getHand = () => screen.getAllByRole('button').filter((button) => button.dataset.hintAction === 'discard');
    await waitFor(() => expect(getHand()[4]).toHaveAttribute('aria-pressed', 'true'));
    const hand = getHand();
    expect(hand[0]).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 4));
  });

  it('needs three selected cards before it will meld', async () => {
    // 2 枚では押せない。押せてしまうとサーバー往復が無駄になる。
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([0, 1]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    selectCards([2]);
    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [0, 1, 2]));
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('button')
          .filter((b) => b.dataset.hintAction === 'discard')
          .slice(0, 3)
          .every((b) => b.getAttribute('aria-pressed') === 'false'),
      ).toBe(true),
    );
  });

  it('keeps selected cards after a rejected meld', async () => {
    mockExec.mockResolvedValue(makeState({ message: 'illegal meld', messageCode: '' }));
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    selectCards([0, 1, 2]);

    fireEvent.click(screen.getByRole('button', { name: 'メルド' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('meld', undefined, undefined, [0, 1, 2]));
    await waitFor(() => {
      const hand = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
      expect(hand.slice(0, 3).every((button) => button.getAttribute('aria-pressed') === 'true')).toBe(true);
    });
  });

  it('lays off exactly one card onto a chosen meld', async () => {
    // 手札の添字と場の添字は別物なので、両方を選ばないと押せない。
    mockExec.mockResolvedValue(
      makeState({ players: [seat(0, true, { hasMelded: true }), seat(1, false), seat(2, false), seat(3, false)] }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([3]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '付ける' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByTestId('loba-meld')[0]);
    fireEvent.click(screen.getByRole('button', { name: '付ける' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', 3, 0));
    await waitFor(() =>
      expect(screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard')[3]).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    );
  });

  it('keeps the selected card and meld target after a rejected layoff', async () => {
    mockExec.mockResolvedValue(
      makeState({
        message: 'illegal layoff',
        messageCode: '',
        players: [seat(0, true, { hasMelded: true }), seat(1, false), seat(2, false), seat(3, false)],
      }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    selectCards([3]);
    const meld = screen.getAllByTestId('loba-meld')[0];
    fireEvent.click(meld);
    fireEvent.click(screen.getByRole('button', { name: '付ける' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('layoff', 3, 0));
    expect(screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard')[3]).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(meld).toHaveAttribute('aria-pressed', 'true');
  });

  it('discards exactly one card', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    selectCards([0, 1]);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    selectCards([1]); // deselect, leaving one
    fireEvent.click(screen.getByRole('button', { name: '捨てる' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('discard', 0));
  });

  // ピエルナとエスカレラで付けられる札が違うので、種別が見えている必要がある。
  // 1 つの it で 2 度 render すると前の DOM が残り、[0] が古い方を指すので分ける。
  it('names a pierna on the table', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toHaveTextContent('ピエルナ'));
  });

  it('names an escalera on the table', async () => {
    mockExec.mockResolvedValue(
      makeState({ melds: [{ owner: 0, kind: 1, cards: [card('SPADE', 5), card('SPADE', 6), card('SPADE', 7)] }] }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toHaveTextContent('エスカレラ'));
  });

  it('names the owner of a meld via playerName for human player', async () => {
    mockExec.mockResolvedValue(
      makeState({ melds: [{ owner: 0, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }] }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toHaveTextContent('ピエルナ · あなた'));
    expect(screen.getAllByTestId('loba-meld')[0]).not.toHaveTextContent('席0');
  });

  it('names the owner of a meld via playerName for CPU player', async () => {
    mockExec.mockResolvedValue(
      makeState({ melds: [{ owner: 1, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }] }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toHaveTextContent('ピエルナ · CPU 1'));
    expect(screen.getAllByTestId('loba-meld')[0]).not.toHaveTextContent('席1');
  });

  it('renders meld owner labels through the shared playerName helper, not a literal', async () => {
    i18n.addResourceBundle('ja', 'common', { player: { cpu: 'コンピュータ{{id}}' } }, true, true);
    try {
      mockExec.mockResolvedValue(
        makeState({ melds: [{ owner: 2, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }] }),
      );
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toHaveTextContent('ピエルナ · コンピュータ2'));
    } finally {
      i18n.addResourceBundle('ja', 'common', { player: { cpu: 'CPU {{id}}' } }, true, true);
    }
  });

  it('tells a clean go-out apart at the end of a round', async () => {
    mobileState.largeDesktop = true;
    mockExec.mockResolvedValue(
      makeState({
        phase: LobaPhase.ROUND_END,
        roundWinner: 2,
        roundClean: true,
        players: [
          seat(0, true, { roundScore: 12, score: 25 }),
          seat(1, false, { roundScore: 8, score: 20 }),
          seat(2, false, { roundScore: -10, score: 2 }),
          seat(3, false, { roundScore: 5, score: 17 }),
        ],
      }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getByTestId('loba-round-result')).toHaveTextContent('-10'));
    expect(screen.getByTestId('loba-round-result')).toHaveClass('row-start-3');
    expect(document.querySelector('[data-tutorial="lb-hand"]')).toHaveClass('row-start-4');
    const announcement = screen.getByRole('status');
    expect(announcement).toHaveTextContent('あなた: +12 (合計 25)');
    expect(announcement).toHaveTextContent('CPU 2: +-10 (合計 2)');

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のラウンドへ' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('keeps the round score live region empty during play', async () => {
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the resolved winner name for ordinary and clean rounds, and hides an unset winner', async () => {
    for (const [winner, clean, expected] of [
      [0, false, 'あなた'],
      [2, false, 'CPU 2'],
      [2, true, 'CPU 2'],
    ] as const) {
      mockExec.mockResolvedValue(makeState({ phase: LobaPhase.ROUND_END, roundWinner: winner, roundClean: clean }));
      const { unmount } = renderWithProviders(<LobaPage />);
      const result = await screen.findByTestId('loba-round-result');
      expect(result).toHaveTextContent(expected);
      expect(result).not.toHaveTextContent(/席\d/);
      unmount();
    }

    mockExec.mockResolvedValue(makeState({ phase: LobaPhase.ROUND_END, roundWinner: -1 }));
    renderWithProviders(<LobaPage />);
    expect(await screen.findByText('ラウンド終了')).toBeInTheDocument();
    expect(screen.queryByTestId('loba-round-result')).not.toBeInTheDocument();
  });

  it('reports each outcome', async () => {
    for (const [winner, code, text] of [
      [0, 'loba.win', '最後まで残りました'],
      [2, 'loba.lose', '脱落しました'],
    ] as const) {
      mockExec.mockResolvedValue(
        makeState({ phase: LobaPhase.GAME_END, gameEndFlag: true, winnerIdx: winner, messageCode: code }),
      );
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  // **ロバの核心の 2 アクション。**CUI は hintDraw / hintMeld で明示しているのに、
  // Web は捨て札 1 枚のリングしか使っていなかった (#4882)。
  describe('meld and draw hints', () => {
    const enableHints = async () => {
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);
    };

    it('rings every card of the suggested meld', async () => {
      mockExec.mockResolvedValue(makeState({ hint: { cardIndices: [0, 2], drawStock: false, reason: 'x' } }));
      renderWithProviders(<LobaPage />);
      await enableHints();

      await waitFor(() => {
        const hand = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
        expect(hand.filter((b) => b.className.includes('ring-ds-warning'))).toHaveLength(2);
      });
    });

    it('does not ring meld cards outside the act phase', async () => {
      mockExec.mockResolvedValue(
        makeState({ phase: LobaPhase.DRAW, hint: { cardIndices: [0, 2], drawStock: true, reason: 'x' } }),
      );
      renderWithProviders(<LobaPage />);
      await enableHints();

      await waitFor(() => expect(document.querySelectorAll('[data-hint-draw="true"]')).toHaveLength(1));
      const hand = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'discard');
      expect(hand.filter((b) => b.className.includes('ring-ds-warning'))).toHaveLength(0);
    });

    it('rings the stock button when the hint says draw from stock', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LobaPhase.DRAW, hint: { drawStock: true, reason: 'x' } }));
      renderWithProviders(<LobaPage />);
      await enableHints();

      await waitFor(() => expect(document.querySelectorAll('[data-hint-draw="true"]')).toHaveLength(1));
      expect(screen.getByRole('button', { name: '山札から引く' })).toHaveAttribute('data-hint-draw', 'true');
    });

    it('rings the discard button when the hint says draw from the discard', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LobaPhase.DRAW, hint: { drawStock: false, reason: 'x' } }));
      renderWithProviders(<LobaPage />);
      await enableHints();

      await waitFor(() =>
        expect(screen.getByRole('button', { name: '捨て札を取る' })).toHaveAttribute('data-hint-draw', 'true'),
      );
      expect(screen.getByRole('button', { name: '山札から引く' })).not.toHaveAttribute('data-hint-draw');
    });

    it('rings nothing while hints are off', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LobaPhase.DRAW, hint: { drawStock: true, reason: 'x' } }));
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '山札から引く' })).toBeInTheDocument());
      expect(document.querySelectorAll('[data-hint-draw="true"]')).toHaveLength(0);
    });
  });

  // #5574: 「付ける」だけが二段階（手札1枚 + 付け先のメルド）なのに、その条件は
  // ボタンの disabled にしか無く、選んだのに押せない理由が画面のどこにも無かった。
  describe('LobaPage lay-off hint', () => {
    const hint = () => screen.queryByTestId('loba-layoff-hint');

    it('appears once a card is selected and no meld is', async () => {
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(hint()).not.toBeInTheDocument();

      selectCards([3]);
      await waitFor(() => expect(hint()).toBeInTheDocument());
    });

    it('explains and disables lay-off before the human has melded', async () => {
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      selectCards([3]);
      const layOff = screen.getByRole('button', { name: '付ける' });
      expect(layOff).toBeDisabled();
      expect(screen.getByTestId('loba-layoff-hint')).toHaveTextContent('先に自分のメルドを出してください');
    });

    it('keeps the prerequisite warning until the human has melded', async () => {
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([3]);
      await waitFor(() => expect(hint()).toBeInTheDocument());
      fireEvent.click(screen.getAllByTestId('loba-meld')[0]);
      expect(hint()).toHaveTextContent('先に自分のメルドを出してください');
    });

    it('shows the target hint for a melded human before a meld is selected', async () => {
      mockExec.mockResolvedValue(
        makeState({ players: [seat(0, true, { hasMelded: true }), seat(1, false), seat(2, false), seat(3, false)] }),
      );
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([3]);
      expect(screen.getByTestId('loba-layoff-hint')).toHaveTextContent('付ける先のメルドもクリックしてください');
    });

    it('hides the target hint and enables lay-off once a meld is selected', async () => {
      mockExec.mockResolvedValue(
        makeState({ players: [seat(0, true, { hasMelded: true }), seat(1, false), seat(2, false), seat(3, false)] }),
      );
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([3]);
      fireEvent.click(screen.getAllByTestId('loba-meld')[0]);
      expect(hint()).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '付ける' })).toBeEnabled();
    });

    // 2 枚以上を選んでいる人はメルドを作ろうとしている。付ける話をしない。
    it('stays away while more than one card is selected', async () => {
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([0, 1]);
      await flushPendingDispatch();
      expect(hint()).not.toBeInTheDocument();
    });

    // 付ける先が 1 つも無い局面で「メルドをクリックしてください」は嘘になる。
    it('stays away when there is no meld to lay off onto', async () => {
      mockExec.mockResolvedValue(makeState({ melds: [] }));
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([3]);
      await flushPendingDispatch();
      expect(hint()).not.toBeInTheDocument();
    });

    // 常時ヒントは置き換えない。捨てるつもりの人を急かさないため (受け入れ条件2)。
    it('does not replace the standing hint', async () => {
      renderWithProviders(<LobaPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      selectCards([3]);
      await waitFor(() => expect(hint()).toBeInTheDocument());
      expect(screen.getByText(/手札をクリックして選び/)).toBeInTheDocument();
    });
  });
});

describe('LobaPage names the same opponent one way', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  // メルド欄と相手の手札欄が別々に名前を組んでいると、同じ相手が
  // 「CPU 1」と「CPU1」の二通りで同じ画面に出る (#6370)。
  it('uses the shared helper everywhere, so no CPU label is spelled two ways', async () => {
    mockExec.mockResolvedValue(
      makeState({ melds: [{ owner: 1, kind: 0, cards: [card('SPADE', 5), card('HEART', 5), card('CLOVER', 5)] }] }),
    );
    renderWithProviders(<LobaPage />);
    await waitFor(() => expect(screen.getAllByTestId('loba-meld')[0]).toBeInTheDocument());

    const body = document.body.textContent ?? '';
    // 共有ヘルパの綴りは "CPU 1" (player.cpu = "CPU {{id}}")。
    expect(body).toContain('CPU 1');
    // 空白なしの綴りはどこにも残っていない。
    expect(body).not.toMatch(/CPU\d/);
  });
});

describe('Loba win celebration', () => {
  it('shows when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: LobaPhase.GAME_END, gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<LobaPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not show when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: LobaPhase.GAME_END, gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<LobaPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

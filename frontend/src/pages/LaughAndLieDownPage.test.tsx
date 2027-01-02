import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, laughandliedownApi } from '../api/gameApi';
import i18n from '../i18n';
import { flushPendingDispatch } from '../test/flushPendingDispatch';
import { renderWithProviders } from '../test/renderWithProviders';
import type { Card, CardDesign, LaughAndLieDownPlayer, LaughAndLieDownResponse } from '../types/card';
import { LaughAndLieDownPhase } from '../types/phases';
import { LaughAndLieDownPage } from './LaughAndLieDownPage';

vi.mock('../api/gameApi', () => ({
  laughandliedownApi: { exec: vi.fn() },
  actionLogApi: { laughandliedown: vi.fn() },
}));

const mockExec = vi.mocked(laughandliedownApi.exec);
const mockActionLog = vi.mocked(actionLogApi.laughandliedown);

const card = (design: CardDesign, value: number): Card => ({ design, value });

function human(overrides?: Partial<LaughAndLieDownPlayer>): LaughAndLieDownPlayer {
  return {
    id: 0,
    isHuman: true,
    cardCount: 3,
    cards: [card('SPADE', 7), card('HEART', 9), card('CLOVER', 13)],
    wonCount: 4,
    laidDown: false,
    score: 0,
    runningScore: 0,
    hidden: false,
    ...overrides,
  };
}

function cpu(id: number, overrides?: Partial<LaughAndLieDownPlayer>): LaughAndLieDownPlayer {
  return {
    id,
    isHuman: false,
    cardCount: 3,
    cards: [],
    wonCount: 2,
    laidDown: false,
    score: 0,
    runningScore: 0,
    hidden: true,
    ...overrides,
  };
}

function makeState(overrides?: Partial<LaughAndLieDownResponse>): LaughAndLieDownResponse {
  return {
    players: [human(), cpu(1), cpu(2), cpu(3), cpu(4)],
    layout: [card('CLOVER', 7), card('DIAMOND', 7), card('SPADE', 3)],
    phase: 0,
    currentPlayerIdx: 0,
    validIndices: [0],
    threeTakeIndices: [],
    dealerIdx: 0,
    lastInIdx: -1,
    lastInBonus: 5,
    pot: 11,
    gameEndFlag: false,
    humanWon: false,
    message: '',
    ...overrides,
  };
}

describe('LaughAndLieDownPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('opens a populated action log during play', async () => {
    mockActionLog.mockResolvedValue({
      entries: [
        {
          turnNumber: 1,
          playerIdx: -1,
          actionType: 'deal',
          detailCode: 'laughandliedown.log.deal',
          detail: '',
          cards: [],
        },
      ],
    });
    renderWithProviders(<LaughAndLieDownPage />);

    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    expect(await screen.findByRole('region', { name: '棋譜' })).toHaveTextContent('カードを配りました');
  });

  it('resets on mount', async () => {
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('announces each later human-turn response and clears on game end', async () => {
    mockExec
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makeState({ phase: LaughAndLieDownPhase.GAME_END, gameEndFlag: true }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    const initialStatus = screen.getByRole('status');
    expect(initialStatus).toHaveAttribute('aria-live', 'polite');
    expect(initialStatus).toHaveClass('sr-only');
    expect(initialStatus).toBeEmptyDOMElement();

    const playButton = () => {
      const button = screen.getAllByRole('button').find((candidate) => candidate.dataset.hintAction === 'play');
      if (!button) throw new Error('Expected a playable hand card');
      return button;
    };
    fireEvent.click(playButton());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('あなたの番です'));

    const firstAnnouncement = screen.getByRole('status');
    fireEvent.click(playButton());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('あなたの番です'));
    expect(screen.getByRole('status')).not.toBe(firstAnnouncement);

    fireEvent.click(playButton());
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
    expect(mockExec).toHaveBeenCalledTimes(4);
  });

  it('does not repeat the turn announcement when the language changes without a new state', async () => {
    mockExec.mockResolvedValueOnce(makeState()).mockResolvedValueOnce(makeState());
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    const playButton = screen.getAllByRole('button').find((candidate) => candidate.dataset.hintAction === 'play');
    if (!playButton) throw new Error('Expected a playable hand card');
    fireEvent.click(playButton);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('あなたの番です'));

    const announcement = screen.getByRole('status');
    expect(mockExec).toHaveBeenCalledTimes(2);

    try {
      await act(async () => {
        await i18n.changeLanguage('en');
      });

      expect(screen.getByRole('status')).toBe(announcement);
      expect(screen.getByRole('status')).toHaveTextContent('あなたの番です');
      expect(mockExec).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => {
        await i18n.changeLanguage('ja');
      });
    }
  });

  it('shows the pot and dealer and keeps the rule text collapsed on mobile', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByText(/ポット: 11/)).toBeInTheDocument();
    const rules = screen.getByTestId('lld-rules');
    expect(rules).not.toHaveAttribute('open');
    expect(screen.getByText('ルール')).toBeVisible();
    expect(screen.getByText(/1枚か3枚/)).not.toBeVisible();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('keeps CPU seats collapsed and fits the maximum hand on large desktop', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    mockExec.mockResolvedValue(
      makeState({ players: [human({ cards: Array.from({ length: 8 }, (_, i) => card('SPADE', i + 1)) }), cpu(1)] }),
    );
    renderWithProviders(<LaughAndLieDownPage />);
    expect(await screen.findByTestId('lld-rules')).toHaveAttribute('open');
    const cpuAccordion = screen.getByTestId('cpu-accordion');
    expect(cpuAccordion).not.toHaveAttribute('open');
    const hand = document.querySelector('[data-tutorial="lld-hand"] .flex');
    expect(hand).toHaveClass('gap-1', 'flex-wrap');
    expect(hand?.querySelectorAll('button[data-hint-action="play"]')).toHaveLength(8);
    const cpuHand = screen.getByRole('img', { name: /CPU1.*3/ });
    const cpuCards = cpuHand.querySelectorAll('img');
    expect(cpuCards).toHaveLength(3);
    expect(Array.from(cpuCards, (image) => image.style.width)).toEqual(['36px', '36px', '36px']);
    expect(cpuCards[1]?.style.marginLeft).toBe('-22px');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('shows every seat won count and marks who has laid down', async () => {
    // 取り札の枚数は 8 との差がそのまま収支なので、常に見えている必要がある。
    mockExec.mockResolvedValue(makeState({ players: [human(), cpu(1, { laidDown: true, wonCount: 9 })] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByText(/取り札9枚 · 降りた/)).toBeInTheDocument();
  });

  it('keeps CPU cards face down during play even if cards are present in the response', async () => {
    const cpuWithCards = cpu(1, { cardCount: 2, cards: [card('SPADE', 2), card('HEART', 4)] });
    mockExec.mockResolvedValueOnce(makeState({ players: [human(), cpuWithCards] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.getByRole('img', { name: /CPU1.*2/ })).toBeInTheDocument();
    expect(screen.queryByAltText('♠ 2')).not.toBeInTheDocument();
  });

  it('shows CPU cards face up with their card alt text after the game ends', async () => {
    const cpuWithCards = cpu(1, { cardCount: 2, cards: [card('SPADE', 2), card('HEART', 4)] });
    mockExec.mockResolvedValue(
      makeState({
        phase: LaughAndLieDownPhase.GAME_END,
        gameEndFlag: true,
        players: [human(), cpuWithCards],
      }),
    );
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(screen.getByAltText('♠ 2')).toBeInTheDocument());
    expect(screen.getByAltText('♥ 4')).toBeInTheDocument();
  });

  it('marks the human as laid down when the server reports it', async () => {
    mockExec.mockResolvedValue(makeState({ players: [human({ laidDown: true, cards: [] }), cpu(1)] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札 · 取り札4枚 · 降りた/)).toBeInTheDocument());
  });

  it('does not mark the human as laid down when the server reports they are still in', async () => {
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(screen.getByText(/あなたの手札 · 取り札4枚/)).toBeInTheDocument());
    expect(screen.queryByText(/あなたの手札 · 取り札4枚 · 降りた/)).not.toBeInTheDocument();
  });

  it('only plays the hand cards the server marked valid', async () => {
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    mockExec.mockClear();

    fireEvent.click(handButtons[1]);
    // Without the flush this cannot fail: nothing has had a chance to dispatch.
    await flushPendingDispatch();
    expect(mockExec).not.toHaveBeenCalled();

    fireEvent.click(handButtons[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0, 1));
  });

  it('offers the three-card take only where the server said three are on the table', async () => {
    mockExec.mockResolvedValue(makeState({ validIndices: [0, 1], threeTakeIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    // 2 枚の合法手のうち、3 枚取りが提示されるのは 1 枚だけ。
    expect(screen.getAllByRole('button', { name: /ランクで3枚取る/ })).toHaveLength(1);
  });

  it('names the three-card take by rank and exposes its selected state', async () => {
    mockExec.mockResolvedValue(makeState({ validIndices: [0], threeTakeIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);

    const toggle = await screen.findByRole('button', { name: '7のランクで3枚取る' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the three-card take selected across CLI mode', async () => {
    mockExec.mockResolvedValue(makeState({ validIndices: [0], threeTakeIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);

    fireEvent.click(await screen.findByRole('button', { name: '7のランクで3枚取る' }));
    expect(screen.getByRole('button', { name: '7のランクで3枚取る' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /CLI|GUI/i }));
    await screen.findByLabelText(/コマンドを入力/);
    fireEvent.click(screen.getByRole('button', { name: /CLI|GUI/i }));

    expect(await screen.findByRole('button', { name: '7のランクで3枚取る' })).toHaveAttribute('aria-pressed', 'true');
  });

  // **CUI は「1枚 or 3枚」を書いている。**Web はカードを光らせるだけで
  // takeCount を捨てており、さらにボタンを押す必要があることが伝わらなかった (#4884)。
  describe('three-take hint', () => {
    const armed = (takeCount: number) =>
      makeState({
        validIndices: [0],
        threeTakeIndices: [0],
        hint: { cardIndex: 0, takeCount, reason: 'x' },
      });

    it('marks the three-take button when the hint asks for three', async () => {
      mockExec.mockResolvedValue(armed(3));
      renderWithProviders(<LaughAndLieDownPage />);
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);

      await waitFor(() => expect(document.querySelectorAll('[data-hint-take-three="true"]')).toHaveLength(1));
    });

    it('leaves it unmarked when the hint asks for one', async () => {
      mockExec.mockResolvedValue(armed(1));
      renderWithProviders(<LaughAndLieDownPage />);
      const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
      fireEvent.click(toggle);

      await waitFor(() => expect(screen.getByRole('button', { name: /ランクで3枚取る/ })).toBeInTheDocument());
      expect(document.querySelectorAll('[data-hint-take-three="true"]')).toHaveLength(0);
    });

    it('leaves it unmarked while hints are off', async () => {
      mockExec.mockResolvedValue(armed(3));
      renderWithProviders(<LaughAndLieDownPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: /ランクで3枚取る/ })).toBeInTheDocument());
      expect(document.querySelectorAll('[data-hint-take-three="true"]')).toHaveLength(0);
    });
  });

  it('sends a take count of three once the option is armed', async () => {
    mockExec.mockResolvedValue(makeState({ validIndices: [0], threeTakeIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /ランクで3枚取る/ }));
    mockExec.mockClear();

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    fireEvent.click(handButtons[0]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0, 3));
  });

  it('reports each outcome by net result, not by finishing order', async () => {
    for (const [score, text] of [
      [3, '勝ち越しました'],
      [0, '収支ゼロでした'],
      [-2, '負け越しました'],
    ] as const) {
      const code = score > 0 ? 'laughandliedown.win' : score === 0 ? 'laughandliedown.even' : 'laughandliedown.lose';
      mockExec.mockResolvedValue(
        makeState({
          phase: 1,
          gameEndFlag: true,
          players: [human({ cards: [], cardCount: 0, score }), cpu(1)],
          messageCode: code,
        }),
      );
      renderWithProviders(<LaughAndLieDownPage />);
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    }
  });

  it('shows running scores during play and final scores after the game ends', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: LaughAndLieDownPhase.PLAY,
        players: [
          human({ score: -20, runningScore: -2 }),
          cpu(1, { score: 10, runningScore: 1 }),
          cpu(2, { score: 30, runningScore: 3 }),
          cpu(3),
          cpu(4),
        ],
      }),
    );
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(document.body.textContent).toContain('暫定収支 -2'));
    const renderedText = document.body.textContent ?? '';
    expect(renderedText).toContain('暫定収支 1');
    expect(renderedText).toContain('暫定収支 3');
    expect(renderedText.match(/暫定収支 0/g)).toHaveLength(2);
    expect(renderedText).not.toContain('収支 -20');

    cleanup();
    mockExec.mockResolvedValue(
      makeState({
        phase: LaughAndLieDownPhase.GAME_END,
        gameEndFlag: true,
        players: [human({ score: -2, runningScore: -2 }), cpu(1, { score: 1, runningScore: 1 })],
      }),
    );
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(document.body.textContent).toContain('収支 -2'));
    expect(document.body.textContent).not.toContain('暫定収支');
  });

  // #5576: 訳文 (`lastIn`) もサーバのデータ (`lastInIdx`) も既にあったのに、
  // 画面が一度も読んでいなかった。最終点差の理由の一つが出ないまま終わっていた。
  describe('last-in bonus', () => {
    it('names the opponent who was last in, with the amount', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, lastInIdx: 1, lastInBonus: 5 }));
      renderWithProviders(<LaughAndLieDownPage />);
      const row = await screen.findByTestId('lld-lastin-1');
      expect(row).toHaveTextContent('5');
      // 他の席には出ない。全員に出すと誰が受け取ったか分からない。
      expect(screen.queryByTestId('lld-lastin-0')).not.toBeInTheDocument();
      expect(screen.queryByTestId('lld-lastin-2')).not.toBeInTheDocument();
    });

    it('names the human seat when it was last in', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, lastInIdx: 0, lastInBonus: 5 }));
      renderWithProviders(<LaughAndLieDownPage />);
      expect(await screen.findByTestId('lld-lastin-0')).toBeInTheDocument();
    });

    // -1 は「該当なし」。出すと、誰も受け取っていないボーナスを説明することになる。
    it('says nothing when nobody was last in', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, lastInIdx: -1 }));
      renderWithProviders(<LaughAndLieDownPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(document.querySelector('[data-testid^="lld-lastin-"]')).toBeNull();
    });

    // 決着前は出さない。まだ確定していない。
    it('says nothing before the game ends', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.PLAY, lastInIdx: 1, lastInBonus: 5 }));
      renderWithProviders(<LaughAndLieDownPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());
      expect(document.querySelector('[data-testid^="lld-lastin-"]')).toBeNull();
    });

    // **額はサーバから。**訳文に数字を書くと、額を変えたとき片方だけ嘘になる。
    it('renders whatever amount the server sends', async () => {
      mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, lastInIdx: 1, lastInBonus: 9 }));
      renderWithProviders(<LaughAndLieDownPage />);
      const row = await screen.findByTestId('lld-lastin-1');
      expect(row).toHaveTextContent('9');
      expect(row).not.toHaveTextContent('5');
    });
  });
});

// #5936: チュートリアルの精算ステップは「ポットから5を受け取る」と訳文に
// 数字を書いていた。ドメイン定数を変えると盤面だけが追随し、チュートリアルは
// 古い数字を教え続ける。**盤面と同じ値**を補間で渡す。
describe('LaughAndLieDownPage tutorial amount', () => {
  it('teaches the amount the server sent, not a number baked into the translation', async () => {
    mockExec.mockResolvedValue(makeState({ lastInBonus: 9 }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(document.querySelector('[data-tutorial="lld-table"]')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    // 精算は最後のステップ。手前の 3 つを送る。
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(await screen.findByRole('button', { name: '次へ' }));
    }

    const tooltip = await screen.findByText(/ポットから/);
    expect(tooltip).toHaveTextContent('9');
    expect(tooltip).not.toHaveTextContent('5を受け取ります');
  });
});

// #6372: 手札の aria-label と title で「手番でない」と「場のランクと一致しない」の
// 2 つの理由を区別し、出せる札には理由文言を付けない。
describe('LaughAndLieDownPage hand card aria and tooltip reasons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
  });

  it('explains why a card cannot be played when it is not human turn', async () => {
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 1, validIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    expect(handButtons).toHaveLength(3);
    for (const btn of handButtons) {
      expect(btn).toHaveAttribute('aria-disabled', 'true');
      expect(btn).toHaveAttribute('title', 'いまは自分の手番ではありません');
      expect(btn.getAttribute('aria-label')).toContain('手番ではありません');
      expect(btn.getAttribute('aria-label')).not.toContain('場に同じランク');
    }
  });

  it('distinguishes between playable and unmatchable cards on human turn', async () => {
    // human().cards are [SPADE 7, HEART 9, CLOVER 13]
    // validIndices: [0] -> ♠ 7 is playable, ♥ 9 and ♣ K are blocked because rank doesn't match table
    mockExec.mockResolvedValue(makeState({ currentPlayerIdx: 0, validIndices: [0] }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const handButtons = screen.getAllByRole('button').filter((b) => b.dataset.hintAction === 'play');
    expect(handButtons).toHaveLength(3);

    // 出せる札: cardAlt だけ（理由文言なし）
    const playableBtn = handButtons[0];
    expect(playableBtn).toHaveAttribute('aria-disabled', 'false');
    expect(playableBtn).not.toHaveAttribute('title');
    expect(playableBtn.getAttribute('aria-label')).toBe('♠ 7');
    expect(playableBtn.getAttribute('aria-label')).not.toContain('手番ではありません');
    expect(playableBtn.getAttribute('aria-label')).not.toContain('場に同じランク');

    // 出せない札: ランク不一致の理由が付き、「手番でない」理由は含まれない
    const unmatchableBtn1 = handButtons[1];
    expect(unmatchableBtn1).toHaveAttribute('aria-disabled', 'true');
    expect(unmatchableBtn1).toHaveAttribute('title', '場に同じランクの札が1枚もありません（1枚でもあれば出せます）');
    expect(unmatchableBtn1.getAttribute('aria-label')).toBe('♥ 9 (場に同じランクの札がありません)');
    expect(unmatchableBtn1.getAttribute('aria-label')).toContain('場に同じランクの札がありません');
    expect(unmatchableBtn1.getAttribute('aria-label')).not.toContain('手番ではありません');

    const unmatchableBtn2 = handButtons[2];
    expect(unmatchableBtn2).toHaveAttribute('aria-disabled', 'true');
    expect(unmatchableBtn2).toHaveAttribute('title', '場に同じランクの札が1枚もありません（1枚でもあれば出せます）');
    expect(unmatchableBtn2.getAttribute('aria-label')).toBe('♣ K (場に同じランクの札がありません)');
    expect(unmatchableBtn2.getAttribute('aria-label')).toContain('場に同じランクの札がありません');
    expect(unmatchableBtn2.getAttribute('aria-label')).not.toContain('手番ではありません');
  });
});

describe('LaughAndLieDownPage phase display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<LaughAndLieDownPage />);
    expect(await screen.findByText('進行中', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('LaughAndLieDownPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, gameEndFlag: true, humanWon: true }));
    renderWithProviders(<LaughAndLieDownPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeState({ phase: LaughAndLieDownPhase.GAME_END, gameEndFlag: true, humanWon: false }));
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate when the human breaks even', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: LaughAndLieDownPhase.GAME_END,
        gameEndFlag: true,
        humanWon: false,
        players: [human({ score: 0 }), cpu(1, { score: 0 }), cpu(2), cpu(3), cpu(4)],
      }),
    );
    renderWithProviders(<LaughAndLieDownPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

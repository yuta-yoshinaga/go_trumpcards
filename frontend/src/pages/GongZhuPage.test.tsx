import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gongzhuApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeGongZhuState } from '../test/stateFactories';
import { GongZhuPage } from './GongZhuPage';

vi.mock('../api/gameApi', () => ({
  gongzhuApi: { exec: vi.fn() },
  actionLogApi: { gongzhu: vi.fn() },
}));

const mockExec = vi.mocked(gongzhuApi.exec);
const mobileFlag = { value: false };

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileFlag.value }),
  };
});

const playPhaseState = makeGongZhuState();
const exposePhaseState = makeGongZhuState({ phase: 0, trickNumber: 0, exposableIndices: [0, 1] });
const trickEndState = makeGongZhuState({
  phase: 2,
  currentTrick: [
    { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
    { playerIdx: 2, card: { design: 'CLOVER', value: 9 } },
    { playerIdx: 3, card: { design: 'SPADE', value: 12 } },
  ],
  winnerIdx: -1,
  leadPlayerIdx: 2,
});
const roundEndState = makeGongZhuState({ phase: 3 });
const gameEndState = makeGongZhuState({ phase: 4, gameEndFlag: true, winnerIdx: 0, message: 'ゲーム終了！' });
const cpuTurnState = makeGongZhuState({ currentPlayerIdx: 1 });

beforeEach(() => {
  mobileFlag.value = false;
  mockExec.mockResolvedValue(playPhaseState);
});

describe('GongZhuPage', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<GongZhuPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ phase: 4, gameEndFlag: true, winnerIdx: 1 }));
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('always shows opponent names and both scores in the mobile opponent list', async () => {
    mobileFlag.value = true;
    mockExec.mockResolvedValue(
      makeGongZhuState({
        players: makeGongZhuState().players.map((player) =>
          player.id === 1
            ? { ...player, cumulativeScore: 125, roundScore: -25 }
            : player.id === 2
              ? { ...player, cumulativeScore: -75, roundScore: 50 }
              : player,
        ),
      }),
    );
    renderWithProviders(<GongZhuPage />);

    const opponentList = await screen.findByTestId('gz-mobile-opponent-scores');
    expect(opponentList).toHaveTextContent('CPU 1');
    expect(opponentList).toHaveTextContent('累計: 125');
    expect(opponentList).toHaveTextContent('ラウンド: -25');
    expect(opponentList).toHaveTextContent('CPU 2');
    expect(opponentList).toHaveTextContent('累計: -75');
    expect(opponentList).toHaveTextContent('ラウンド: 50');
    expect(opponentList.closest('details')).toBeNull();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<GongZhuPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with config', async () => {
    renderWithProviders(<GongZhuPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 1000,
      }),
    );
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ Q')).toBeInTheDocument();
      expect(screen.getByAltText('♦ J')).toBeInTheDocument();
    });
  });

  it('keeps the exposure summary on one line', async () => {
    mockExec.mockResolvedValue(exposePhaseState);
    renderWithProviders(<GongZhuPage />);
    expect(await screen.findByTestId('exposure-summary')).toHaveClass('whitespace-nowrap');
  });

  it('shows heart-break state and announces its transition once, then clears it at round start', async () => {
    const unbroken = makeGongZhuState({ heartsBroken: false });
    const broken = makeGongZhuState({ phase: 3, heartsBroken: true });
    const nextRound = makeGongZhuState({ phase: 0, trickNumber: 0, heartsBroken: false });
    mockExec.mockResolvedValue(unbroken);
    renderWithProviders(<GongZhuPage />);

    const live = await screen.findByTestId('gongzhu-hearts-broken-live');
    expect(screen.getByTestId('gongzhu-hearts-broken-state')).toHaveTextContent('ハート未ブレイク');
    expect(live).toBeEmptyDOMElement();

    mockExec.mockResolvedValue(broken);
    fireEvent.click(screen.getByAltText('♠ Q'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() =>
      expect(screen.getByTestId('gongzhu-hearts-broken-state')).toHaveTextContent('ハートブレイク済み'),
    );
    expect(live).toHaveTextContent('ハートがブレイクされました');

    mockExec.mockResolvedValue(nextRound);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() =>
      expect(screen.getByTestId('gongzhu-hearts-broken-state')).toHaveTextContent('ハート未ブレイク'),
    );
    expect(live).toBeEmptyDOMElement();
  });

  it('renders an already broken heart state without announcing a change on mount', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ heartsBroken: true }));
    renderWithProviders(<GongZhuPage />);

    expect(await screen.findByTestId('gongzhu-hearts-broken-state')).toHaveTextContent('ハートブレイク済み');
    expect(screen.getByTestId('gongzhu-hearts-broken-live')).toBeEmptyDOMElement();
  });

  it('labels each trick card with its player and updates the label for the next trick', async () => {
    const firstTrick = makeGongZhuState({
      phase: 2,
      currentTrick: [
        { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
        { playerIdx: 1, card: { design: 'HEART', value: 5 } },
      ],
    });
    const nextTrick = makeGongZhuState({
      currentTrick: [{ playerIdx: 2, card: { design: 'CLOVER', value: 9 } }],
    });
    mockExec.mockResolvedValueOnce(firstTrick).mockResolvedValueOnce(nextTrick);
    renderWithProviders(<GongZhuPage />);

    expect(await screen.findByRole('img', { name: 'あなた、♦ 3' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'CPU 1、♥ 5' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '次のトリック' }));
    expect(await screen.findByRole('img', { name: 'CPU 2、♣ 9' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'あなた、♦ 3' })).not.toBeInTheDocument();
  });

  it('renders expose phase with expose button', async () => {
    mockExec.mockResolvedValue(exposePhaseState);
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '公開しない' })).toBeInTheDocument());
  });

  it('names the exposable cards (index + card name) in a role=status hint', async () => {
    mockExec.mockResolvedValue(exposePhaseState); // exposableIndices [0, 1] → ♠ Q, ♦ J
    const { container } = renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(container.querySelector('[data-tutorial="gz-expose-area"]')).not.toBeNull());
    const hint = container.querySelector('[data-tutorial="gz-expose-area"]') as HTMLElement;
    expect(hint).toHaveAttribute('role', 'status');
    expect(hint.textContent).toContain('[0] ♠ Q');
    expect(hint.textContent).toContain('[1] ♦ J');
  });

  it('names the cards in the live region when a server hint is returned', async () => {
    mockExec.mockResolvedValueOnce(playPhaseState).mockResolvedValueOnce({
      ...playPhaseState,
      hint: { cardIndices: [0, 1], reason: 'lead_low' },
    });
    renderWithProviders(<GongZhuPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'ヒント' }));
    const live = await screen.findByTestId('gongzhu-hint-live');
    await waitFor(() => expect(live).toHaveTextContent('[0] ♠ Q, [1] ♦ J'));
  });

  it('falls back to only the index for an out-of-range server hint', async () => {
    mockExec.mockResolvedValueOnce(playPhaseState).mockResolvedValueOnce({
      ...playPhaseState,
      hint: { cardIndices: [99], reason: 'lead_low' },
    });
    renderWithProviders(<GongZhuPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'ヒント' }));
    const live = await screen.findByTestId('gongzhu-hint-live');
    await waitFor(() => {
      expect(live).toHaveTextContent('[99]');
      expect(live).not.toHaveTextContent('undefined');
    });
  });

  it('shows exposed point cards with localized symbols and an aria-label', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ exposed: { pig: true, sheep: true, ace: true, doubler: true } }));
    renderWithProviders(<GongZhuPage />);
    const summary = await screen.findByTestId('exposure-summary');
    expect(summary).toHaveTextContent('♠Q');
    expect(summary).toHaveTextContent('♦J');
    expect(summary).toHaveTextContent('♥A');
    expect(summary).toHaveTextContent('♣10');
    expect(summary).toHaveAttribute('aria-label');
  });

  it('shows the exposed-none label when nothing is exposed', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ exposed: { pig: false, sheep: false, ace: false, doubler: false } }));
    renderWithProviders(<GongZhuPage />);
    const summary = await screen.findByTestId('exposure-summary');
    expect(summary).toHaveTextContent('なし');
  });

  it('highlights the exposable cards during the expose phase', async () => {
    // Human hand has 2 cards; only index 0 is exposable so index 1 is the dimmed one.
    mockExec.mockResolvedValue(makeGongZhuState({ phase: 0, trickNumber: 0, exposableIndices: [0] }));
    const { container } = renderWithProviders(<GongZhuPage />);
    const hand = await waitFor(() => {
      const el = container.querySelector('[data-tutorial="gz-player-hand"]');
      if (!el) throw new Error('hand not rendered yet');
      return el as HTMLElement;
    });
    const cards = hand.querySelectorAll('button');
    // The exposable card (idx 0) carries the warning glow.
    expect((cards[0] as HTMLElement).style.boxShadow).toContain('rgba(232, 146, 58');
    // The non-exposable card (idx 1) is dimmed.
    expect(cards[1]).toHaveClass('opacity-60');
  });

  it('does not dim any card when there are no exposable cards', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ phase: 0, trickNumber: 0, exposableIndices: [] }));
    const { container } = renderWithProviders(<GongZhuPage />);
    const hand = await waitFor(() => {
      const el = container.querySelector('[data-tutorial="gz-player-hand"]');
      if (!el) throw new Error('hand not rendered yet');
      return el as HTMLElement;
    });
    for (const card of hand.querySelectorAll('button')) expect(card).not.toHaveClass('opacity-60');
  });

  it('expose button dispatches expose with empty selection', async () => {
    mockExec.mockResolvedValue(exposePhaseState);
    renderWithProviders(<GongZhuPage />);
    const btn = await screen.findByRole('button', { name: '公開しない' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(btn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('expose', []));
  });

  it('selecting a card then playing dispatches play', async () => {
    renderWithProviders(<GongZhuPage />);
    const card = await screen.findByAltText('♠ Q');
    fireEvent.click(card);
    const playBtn = await screen.findByRole('button', { name: '出す' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(playBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('renders trick end with next trick button', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
  });

  it('announces the trick winner and all cards, then clears the live region on the next update', async () => {
    mockExec.mockResolvedValueOnce(trickEndState).mockResolvedValueOnce(playPhaseState);
    renderWithProviders(<GongZhuPage />);

    const announcement = await screen.findByTestId('gongzhu-trick-announcement');
    expect(announcement).toHaveAttribute('role', 'status');
    expect(announcement).toHaveTextContent('CPU 2がトリックに勝ち、♦ 3、♥ 5、♣ 9、♠ Qを獲得しました');

    fireEvent.click(screen.getByRole('button', { name: '次のトリック' }));
    await waitFor(() => expect(announcement).toBeEmptyDOMElement());
    expect(announcement).toBeInTheDocument();
  });

  it('announces the trick result in English', async () => {
    const previousLanguage = i18n.language;
    try {
      await i18n.changeLanguage('en');
      mockExec.mockResolvedValue(trickEndState);
      renderWithProviders(<GongZhuPage />);

      expect(await screen.findByTestId('gongzhu-trick-announcement')).toHaveTextContent(
        'CPU 2 won the trick and took ♦ 3, ♥ 5, ♣ 9, ♠ Q',
      );
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('renders round end with next round button', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('renders game end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！')).toBeInTheDocument());
  });

  it('shows each player captured point cards summary in the score table', async () => {
    mockExec.mockResolvedValue(
      makeGongZhuState({
        players: [
          {
            id: 0,
            isHuman: true,
            cardCount: 11,
            cards: [{ design: 'SPADE', value: 12 }],
            capturedPointCards: [
              { design: 'SPADE', value: 12 }, // pig
              { design: 'HEART', value: 5 },
              { design: 'HEART', value: 13 },
            ],
            roundScore: 0,
            cumulativeScore: 0,
            trickCount: 1,
          },
          {
            id: 1,
            isHuman: false,
            cardCount: 11,
            cards: [],
            capturedPointCards: [{ design: 'DIAMOND', value: 11 }], // sheep
            roundScore: 0,
            cumulativeScore: 0,
            trickCount: 1,
          },
          {
            id: 2,
            isHuman: false,
            cardCount: 12,
            cards: [],
            capturedPointCards: [],
            roundScore: 0,
            cumulativeScore: 0,
            trickCount: 0,
          },
          {
            id: 3,
            isHuman: false,
            cardCount: 12,
            cards: [],
            capturedPointCards: [],
            roundScore: 0,
            cumulativeScore: 0,
            trickCount: 0,
          },
        ],
      }),
    );
    renderWithProviders(<GongZhuPage />);
    const p0 = await screen.findByTestId('gz-captured-0');
    expect(p0).toHaveTextContent('♠Q');
    expect(p0).toHaveTextContent('♥×2');
    expect(p0).toHaveAttribute('aria-label');
    expect(screen.getByTestId('gz-captured-1')).toHaveTextContent('♦J');
    // A player with no captured point cards shows the "none" placeholder.
    expect(screen.getByTestId('gz-captured-2')).toHaveTextContent('なし');
  });

  it('does not show play button on CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(screen.getByAltText('♠ Q')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  // **マストフォローの可視化 (#4812)。**どのカードが出せるかを画面が一切
  // 示しておらず、プレイヤーが自力で判断するしかなかった。
  it('disables the hand cards that cannot follow suit', async () => {
    mockExec.mockResolvedValue(makeGongZhuState({ playableIndices: [0] }));
    renderWithProviders(<GongZhuPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    // 出せない札は aria-disabled になる (PlayerHandSection の validIndices の規約)。
    await waitFor(() => expect(document.querySelectorAll('[aria-disabled="true"]').length).toBe(1));
  });
});

// #5630: ラウンド終了時に「なぜその点なのか」を出す。
describe('GongZhuPage score breakdown', () => {
  it('shows the breakdown at round end', async () => {
    mockExec.mockResolvedValue(
      makeGongZhuState({
        phase: 3, // ROUND_END
        scoreBreakdowns: [
          {
            heartCount: 2,
            heartsSum: -90,
            allHearts: false,
            aceExposed: false,
            hasPig: true,
            pigExposed: false,
            hasSheep: false,
            sheepExposed: false,
            hasDoubler: false,
            doublerMultiplier: 0,
            doublerStandalone: 0,
            subtotal: -190,
            total: -190,
          },
        ],
      }),
    );
    renderWithProviders(<GongZhuPage />);

    const panel = await screen.findByTestId('gz-score-breakdown');
    expect(panel).toHaveTextContent('猪 (♠Q): -100');
    expect(panel).toHaveTextContent('合計: -190');
  });

  // #6426: 勝敗を決めた最終ラウンドの内訳はゲーム終了画面でも出す。
  it('shows the breakdown at game end (#6426)', async () => {
    mockExec.mockResolvedValue(
      makeGongZhuState({
        phase: 4, // GAME_END
        gameEndFlag: true,
        scoreBreakdowns: [
          {
            heartCount: 2,
            heartsSum: -90,
            allHearts: false,
            aceExposed: false,
            hasPig: true,
            pigExposed: false,
            hasSheep: false,
            sheepExposed: false,
            hasDoubler: false,
            doublerMultiplier: 0,
            doublerStandalone: 0,
            subtotal: -190,
            total: -190,
          },
        ],
      }),
    );
    renderWithProviders(<GongZhuPage />);

    const panel = await screen.findByTestId('gz-score-breakdown');
    expect(panel).toHaveTextContent('猪 (♠Q): -100');
    expect(panel).toHaveTextContent('合計: -190');
  });

  // プレイ中は出さない。未確定の数字を並べても読めない。
  it('shows nothing during play', async () => {
    // **内訳を渡した上で**プレイ中を見る。渡さないと、フェーズ判定が消えていても
    // 「そもそもデータが無いから出ない」で通ってしまう。
    mockExec.mockResolvedValue(
      makeGongZhuState({
        scoreBreakdowns: [
          {
            heartCount: 2,
            heartsSum: -90,
            allHearts: false,
            aceExposed: false,
            hasPig: false,
            pigExposed: false,
            hasSheep: false,
            sheepExposed: false,
            hasDoubler: false,
            doublerMultiplier: 0,
            doublerStandalone: 0,
            subtotal: -90,
            total: -90,
          },
        ],
      }),
    );
    renderWithProviders(<GongZhuPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    expect(screen.queryByTestId('gz-score-breakdown')).not.toBeInTheDocument();
  });
});

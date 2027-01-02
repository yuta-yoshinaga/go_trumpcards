import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batakApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeBatakState } from '../test/stateFactories';
import type { BatakResponse, BatakTrickCard } from '../types/card';
import { BatakPage } from './BatakPage';

vi.mock('../api/gameApi', () => ({
  batakApi: { exec: vi.fn() },
  actionLogApi: { batak: vi.fn() },
}));

const mobileFlag = { value: false };

vi.mock('../hooks/useCardDimensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useCardDimensions')>();
  return {
    ...actual,
    useCardDimensions: () => ({ ...actual.useCardDimensions(), isMobile: mobileFlag.value }),
  };
});

const mockExec = vi.mocked(batakApi.exec);

const playPhaseState = makeBatakState({
  validPlayIndices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  playRejectCodes: Array(13).fill(''),
});

const bidPhaseState = makeBatakState({
  phase: 0,
  bidPlayerIdx: 0,
  declarerIdx: -1,
  highBid: 0,
  minLegalBid: 5,
  players: makeBatakState().players.map((p) => ({ ...p, bid: -1 })),
});

const bidPhaseCpuTurnState = makeBatakState({
  ...bidPhaseState,
  bidPlayerIdx: 1,
});

const trickEndState = makeBatakState({
  phase: 2,
  currentTrick: [
    { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
  ],
});

const roundEndState = makeBatakState({ phase: 3 });

const gameEndState = makeBatakState({
  phase: 4,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const gameEndByFlagState = makeBatakState({
  phase: 1,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const spadesBrokenState = makeBatakState({ spadesBroken: true });

const cpuTurnState = makeBatakState({ currentPlayerIdx: 1 });

beforeEach(() => {
  mobileFlag.value = false;
  mockExec.mockResolvedValue(playPhaseState);
});

afterEach(() => {
  mobileFlag.value = false;
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
});

describe('BatakPage', () => {
  it('keeps score table column headings on one line', async () => {
    mockExec.mockResolvedValue(roundEndState);
    const { container } = renderWithProviders(<BatakPage />);
    await waitFor(() => expect(container.querySelectorAll('th[scope="col"]').length).toBeGreaterThan(0));
    const headings = container.querySelectorAll('th[scope="col"]');
    for (const heading of headings) {
      expect(heading.classList.contains('whitespace-nowrap')).toBe(true);
      expect(heading.classList.contains('text-[10px]')).toBe(true);
    }
  });

  it('renders turn guidance in the footer on desktop', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
    mockExec.mockResolvedValue({ ...playPhaseState, message: 'Footer guidance' });
    renderWithProviders(<BatakPage />);
    const message = await screen.findByText('Footer guidance');
    expect(message.closest('[data-testid="game-footer-message"]')).toBeInTheDocument();
  });

  it('keeps turn guidance in the play area on mobile', async () => {
    mobileFlag.value = true;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    mockExec.mockResolvedValue({ ...playPhaseState, message: 'Mobile guidance' });
    renderWithProviders(<BatakPage />);
    const message = await screen.findByText('Mobile guidance');
    expect(message.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BatakPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        maxRounds: 5,
      }),
    );
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<BatakPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('shows the translated lead suit only when the trick contains cards', async () => {
    mockExec.mockResolvedValue(
      makeBatakState({
        currentTrick: [{ playerIdx: 0, card: { design: 'DIAMOND', value: 3 } }],
      }),
    );
    renderWithProviders(<BatakPage />);

    expect(await screen.findByText('リードスート: ダイヤ')).toBeInTheDocument();
  });

  it('does not show a lead suit when the trick is empty', async () => {
    mockExec.mockResolvedValue(makeBatakState({ currentTrick: [] }));
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.queryByText(/リードスート:/)).not.toBeInTheDocument();
  });

  it('labels the lead suit in English', async () => {
    await i18n.changeLanguage('en');
    try {
      mockExec.mockResolvedValue(
        makeBatakState({
          currentTrick: [{ playerIdx: 0, card: { design: 'HEART', value: 3 } }],
        }),
      );
      renderWithProviders(<BatakPage />);

      expect(await screen.findByText(`Led suit: ${i18n.t('common.suit.heart')}`)).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it.each([false, true])('shows score breakdown in the %s layout without negative zero', async (isMobile) => {
    mobileFlag.value = isMobile;
    const scoredState = makeBatakState({
      phase: 3,
      players: makeBatakState().players.map((player, index) => ({
        ...player,
        scoreBreakdown:
          index === 0
            ? { declarerBidPoints: 7, declarerBidPenalty: 0, defenderTricks: 0 }
            : { declarerBidPoints: 0, declarerBidPenalty: 5, defenderTricks: 2 },
      })),
    });
    mockExec.mockResolvedValue(scoredState);
    renderWithProviders(<BatakPage />);

    const breakdown = await screen.findByTestId('batak-score-breakdown');
    expect(breakdown).toHaveTextContent('ビッド成功 7');
    expect(breakdown).toHaveTextContent('ビッド失敗 −5');
    expect(breakdown).toHaveTextContent('子の獲得トリック 2');
    expect(breakdown).toHaveTextContent('ビッド成功 0');
    expect(breakdown).not.toHaveTextContent('−0');
  });

  it('does not show score breakdown while playing', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.queryByTestId('batak-score-breakdown')).not.toBeInTheDocument();
  });

  it('renders bid buttons only from minLegalBid to 13, and does not show buttons below minLegalBid', async () => {
    const customBidState = makeBatakState({
      ...bidPhaseState,
      minLegalBid: 6,
      highBid: 5,
    });
    mockExec.mockResolvedValue(customBidState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ビッド' })).toBeInTheDocument();
    });
    // Buttons below minLegalBid (1..5) MUST NOT be in the document!
    expect(screen.queryByTestId('bid-option-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-3')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-4')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-5')).not.toBeInTheDocument();
    // Buttons from minLegalBid to 13 are present, defaulting to minLegalBid pressed.
    expect(screen.getByTestId('bid-option-6')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('bid-option-13')).toBeInTheDocument();
    expect(screen.getByTestId('bid-pass')).toBeInTheDocument();
  });

  it('renders only the pass button and no bid number buttons when minLegalBid is 0', async () => {
    const passOnlyState = makeBatakState({
      ...bidPhaseState,
      minLegalBid: 0,
      highBid: 13,
    });
    mockExec.mockResolvedValue(passOnlyState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByTestId('bid-pass')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'ビッド' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-5')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-option-13')).not.toBeInTheDocument();
    expect(screen.getByTestId('batak-bid-selected-visible')).toHaveTextContent('パス');
  });

  it('calls bid command with 0 when pass button is clicked', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByTestId('bid-pass')).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(bidPhaseState);
    fireEvent.click(screen.getByTestId('bid-pass'));

    expect(screen.getByTestId('batak-bid-selected-visible')).toHaveTextContent('パス');
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 0));
  });

  it('announces pass in the live region while the bid response is pending', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByTestId('bid-pass')).toBeInTheDocument());

    mockExec.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(screen.getByTestId('bid-pass'));

    const liveRegion = screen.getByTestId('batak-bid-selected');
    expect(liveRegion).toHaveTextContent('パス');
    expect(liveRegion).not.toHaveTextContent(': 0');
  });

  it('shows the current highest bid to the human in Japanese and English', async () => {
    mockExec.mockResolvedValue(makeBatakState({ ...bidPhaseState, highBid: 7, minLegalBid: 8 }));
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByTestId('bid-pass')).toBeInTheDocument());

    expect(screen.getByTestId('batak-high-bid')).toHaveTextContent('最高ビッド: 7');
    try {
      await i18n.changeLanguage('en');
      expect(screen.getByTestId('batak-high-bid')).toHaveTextContent('Highest bid: 7');
    } finally {
      await i18n.changeLanguage('ja');
    }
  });

  it('shows bid phase instruction when human bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByText('ビッド宣言 (5-13 または パス)')).toBeInTheDocument();
    });
  });

  it('does not show bid instruction on CPU bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseCpuTurnState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getAllByText(/CPU 1/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/ビッド宣言/)).not.toBeInTheDocument();
  });

  it('calls bid command when bid button is clicked', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ビッド' })).toBeInTheDocument());

    // Select bid 7 from the button group.
    fireEvent.click(screen.getByTestId('bid-option-7'));
    expect(screen.getByTestId('bid-option-7')).toHaveAttribute('aria-pressed', 'true');
    // The visible value and live region both reflect the selected option.
    expect(screen.getByTestId('batak-bid-selected')).toHaveTextContent('7');
    expect(screen.getByTestId('batak-bid-selected-visible')).toHaveTextContent('7');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'ビッド' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 7));
  });

  it('play button disabled when not 1 card selected', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeDisabled());
  });

  it('play button enabled when 1 card selected', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '出す' })).not.toBeDisabled();
  });

  it('marks cards outside validPlayIndices as aria-disabled with tooltip on human play turn', async () => {
    const must = makeBatakState({ validPlayIndices: [0], playRejectCodes: ['', 'shared.errFollowLeadSuit'] });
    mockExec.mockResolvedValue(must);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const allowed = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;
    const blocked = screen.getByAltText('♥ J').closest('button') as HTMLButtonElement;

    expect(allowed).not.toHaveAttribute('aria-disabled');
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    // Critical accessibility constraint: aria-disabled cards must stay focusable
    // so keyboard / screen-reader users can reach the tooltip explaining the rule.
    expect(blocked).not.toBeDisabled();
    expect(blocked).toHaveAttribute('title', 'このカードは出せません (リードスートに従ってください)');

    fireEvent.click(blocked);
    expect(screen.getByRole('button', { name: '出す' })).toBeDisabled();
  });

  it('shows the reason-specific tooltip for each illegal Batak play', async () => {
    const stateFor = (
      cards: { design: 'SPADE' | 'HEART' | 'DIAMOND'; value: number }[],
      rejectCodes: string[],
      currentTrick: BatakResponse['currentTrick'],
    ) =>
      makeBatakState({
        validPlayIndices: [],
        playRejectCodes: rejectCodes,
        currentTrick,
        players: makeBatakState().players.map((player, index) =>
          index === 0 ? { ...player, cards, cardCount: cards.length } : player,
        ),
      });

    const cases = [
      {
        state: stateFor(
          [
            { design: 'SPADE', value: 1 },
            { design: 'HEART', value: 11 },
          ],
          ['batak.errSpadesNotBroken', ''],
          [],
        ),
        card: '♠ A',
        tooltip: 'このカードは出せません (スペードはまだブレイクされていません)',
      },
      {
        state: stateFor(
          [
            { design: 'DIAMOND', value: 3 },
            { design: 'HEART', value: 11 },
          ],
          ['', 'shared.errFollowLeadSuit'],
          [{ playerIdx: 1, card: { design: 'DIAMOND', value: 3 } }],
        ),
        card: '♥ J',
        tooltip: 'このカードは出せません (リードスートに従ってください)',
      },
      {
        state: stateFor(
          [
            { design: 'HEART', value: 11 },
            { design: 'SPADE', value: 1 },
          ],
          ['batak.errMustTrumpWhenVoid', ''],
          [{ playerIdx: 1, card: { design: 'DIAMOND', value: 3 } }],
        ),
        card: '♥ J',
        tooltip: 'このカードは出せません (リードスートが無い場合はスペードで切らなければなりません)',
      },
    ];

    for (const { state, card, tooltip } of cases) {
      mockExec.mockResolvedValue(state);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(screen.getByAltText(card)).toBeInTheDocument());
      expect(screen.getByAltText(card).closest('button')).toHaveAttribute('title', tooltip);
      cleanup();
    }
  });

  it('uses the server reason even when local card state disagrees', async () => {
    const state = makeBatakState({
      playRejectCodes: ['', 'shared.errFollowLeadSuit'],
      currentTrick: [],
      validPlayIndices: [0],
    });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♥ J')).toBeInTheDocument());
    expect(screen.getByAltText('♥ J').closest('button')).toHaveAttribute(
      'title',
      'このカードは出せません (リードスートに従ってください)',
    );
  });

  it('ignores unknown rejection codes', async () => {
    mockExec.mockResolvedValue(
      makeBatakState({ validPlayIndices: Array.from({ length: 13 }, (_, i) => i), playRejectCodes: ['unknown.code'] }),
    );
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute('title');
  });

  it('falls back to the generic restricted tooltip for an unknown code on an illegal card', async () => {
    mockExec.mockResolvedValue(makeBatakState({ validPlayIndices: [1, 2, 3], playRejectCodes: ['unknown.reason'] }));
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).toHaveAttribute(
      'title',
      'このカードは出せません (リードスートに従うか、ボイドならスペードで切ってください)',
    );
  });

  it('does not show rejection titles on a CPU turn', async () => {
    mockExec.mockResolvedValue(
      makeBatakState({
        currentPlayerIdx: 1,
        validPlayIndices: Array.from({ length: 13 }, (_, i) => i),
        playRejectCodes: ['batak.errSpadesNotBroken'],
      }),
    );
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute('title');
  });

  it('does not show play button when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getAllByText(/CPU 1/).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('shows next trick button on trick end', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('shows game end with action log button (phase 4)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-4 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('renders spades-broken status text', async () => {
    mockExec.mockResolvedValue(spadesBrokenState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getAllByText('スペードブレイク済').length).toBeGreaterThan(0));
  });

  it('shows a persistent spades-break indicator in the footer hand area', async () => {
    mockExec.mockResolvedValue(spadesBrokenState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByTestId('batak-spades-break-footer')).toHaveTextContent('スペードブレイク済');
    });
  });

  it('shows raw integer scores in the score table', async () => {
    const scoreState = makeBatakState({
      players: [
        { ...makeBatakState().players[0], roundScore: 5, cumulativeScore: 12 },
        { ...makeBatakState().players[1], roundScore: 2, cumulativeScore: 4 },
        { ...makeBatakState().players[2], roundScore: 0, cumulativeScore: -5 },
        { ...makeBatakState().players[3], roundScore: 3, cumulativeScore: 8 },
      ],
    });
    mockExec.mockResolvedValue(scoreState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.getByText('-5')).toBeInTheDocument();
    });
    expect(screen.queryByText('1.2')).not.toBeInTheDocument();
  });

  it('colors negative and positive round scores, but not zero, on both score table layouts', async () => {
    const originalWidth = window.innerWidth;
    const scoreState = makeBatakState({
      players: makeBatakState().players.map((p, index) => ({
        ...p,
        roundScore: index === 0 ? -5 : index === 1 ? 5 : 0,
      })),
    });

    try {
      for (const width of [1024, 375]) {
        window.innerWidth = width;
        window.dispatchEvent(new Event('resize'));
        mockExec.mockResolvedValue(scoreState);
        const { unmount } = renderWithProviders(<BatakPage />);

        await waitFor(() => expect(mockExec).toHaveBeenCalled());
        const scoreCells = screen.getAllByRole('cell').filter((cell) => cell.hasAttribute('data-score-sign'));
        expect(scoreCells).toHaveLength(4);
        expect(scoreCells.map((cell) => cell.getAttribute('data-score-sign'))).toEqual([
          'negative',
          'positive',
          'zero',
          'zero',
        ]);
        expect(scoreCells[0]).toHaveClass('text-ds-error-text');
        expect(scoreCells[1]).toHaveClass('text-ds-success');
        expect(scoreCells[0]).not.toHaveClass('text-ds-danger');
        expect(scoreCells[1]).not.toHaveClass('text-ds-danger');
        expect(scoreCells[2]).not.toHaveClass('text-ds-error-text');
        expect(scoreCells[2]).not.toHaveClass('text-ds-success');
        expect(document.querySelectorAll('.text-ds-danger')).toHaveLength(0);

        unmount();
      }
    } finally {
      window.innerWidth = originalWidth;
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('renders declarer information on the page', async () => {
    const declarerState = makeBatakState({
      declarerIdx: 0,
      highBid: 7,
    });
    mockExec.mockResolvedValue(declarerState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByTestId('batak-declarer')).toBeInTheDocument());
    expect(screen.getByTestId('batak-declarer')).toHaveTextContent('親: あなた');
  });

  it('displays pass as パス rather than 0 in player rows and score table', async () => {
    const passedState = makeBatakState({
      players: [
        { ...makeBatakState().players[0], bid: 6 },
        { ...makeBatakState().players[1], bid: 0 },
        { ...makeBatakState().players[2], bid: -1 },
        { ...makeBatakState().players[3], bid: 0 },
      ],
      declarerIdx: 0,
    });
    mockExec.mockResolvedValue(passedState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => {
      expect(screen.getAllByText('パス').length).toBeGreaterThan(0);
    });
  });

  it('renders BidProgressBar only for the declarer', async () => {
    const declarerState = makeBatakState({
      declarerIdx: 0,
      players: [
        { ...makeBatakState().players[0], id: 0, bid: 6, trickCount: 2 },
        { ...makeBatakState().players[1], id: 1, bid: 0, trickCount: 1 },
      ],
    });
    mockExec.mockResolvedValue(declarerState);
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByTestId('bid-progress-0')).toBeInTheDocument());
    expect(screen.queryByTestId('bid-progress-1')).not.toBeInTheDocument();
  });

  it('renders BidProgressBar for CPU declarer and never for defender players even with positive bids', async () => {
    const base = makeBatakState();
    const cpuDeclarerState = makeBatakState({
      declarerIdx: 1,
      players: base.players.map((p) =>
        p.id === 1 ? { ...p, bid: 6, trickCount: 2 } : { ...p, bid: 5, trickCount: 1 },
      ),
    });
    mockExec.mockResolvedValue(cpuDeclarerState);
    renderWithProviders(<BatakPage />);

    await waitFor(() => expect(screen.getByTestId('bid-progress-1')).toBeInTheDocument());
    expect(screen.queryByTestId('bid-progress-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-progress-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bid-progress-3')).not.toBeInTheDocument();
  });

  it('shows error alert when API rejects', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByText('バタック')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 2,
        maxRounds: 5,
      }),
    );
  });

  it('settings panel changes maxRounds', async () => {
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getByText('バタック')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '10' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        maxRounds: 10,
      }),
    );
  });

  // このページのヒントは `hintAvailable` を使わないので、読み上げガードが
  // 一度も見ておらず aria-live が無いまま出荷されていた (#6663)。領域は
  // **常設**で、分岐ごとにその分岐だけが出す語を見る。
  describe('BatakPage hint live region', () => {
    it('is mounted and empty before any hint arrives', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const region = screen.getByTestId('batak-hint-live');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toBeEmptyDOMElement();
    });

    it('names a bid recommendation', async () => {
      mockExec.mockResolvedValue(bidPhaseState);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...bidPhaseState,
        hint: { bid: 5, reason: 'strategic_bid' },
      } as unknown as BatakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('batak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨ビッド: 5 (戦略的なビッド)'));
      expect(region).not.toHaveTextContent('{{');
    });

    it('names pass recommendation when hint.bid is 0', async () => {
      mockExec.mockResolvedValue(bidPhaseState);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...bidPhaseState,
        hint: { bid: 0, reason: 'pass_weak_hand' },
      } as unknown as BatakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('batak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨ビッド: パス (手札が弱いためパス)'));
      expect(region).not.toHaveTextContent('0');
      expect(region).not.toHaveTextContent('{{');
    });

    it('names the card to play with suit and rank', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 0, reason: 'lead_strong' },
      } as unknown as BatakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('batak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨カード: ♠ A [0] (強いカードでリード)'));
      expect(region).toHaveTextContent('♠ A');
      expect(region).toHaveTextContent('[0]');
      expect(region).not.toHaveTextContent('推奨ビッド');
      expect(region).not.toHaveTextContent('{{');
      expect(region).not.toHaveTextContent('{{card}}');
      expect(region).not.toHaveTextContent('{{idx}}');
    });

    it('falls back to dash when hint.cardIndex exceeds hand length', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<BatakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 99, reason: 'lead_strong' },
      } as unknown as BatakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('batak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨カード: - [99] (強いカードでリード)'));
      expect(region).toHaveTextContent('[99]');
      expect(region).toHaveTextContent('-');
      expect(region).not.toHaveTextContent('{{');
    });
  });
});

describe('BatakPage trick winner badge', () => {
  const settledTrick: BatakTrickCard[] = [
    { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
    { playerIdx: 2, card: { design: 'SPADE', value: 10 } },
    { playerIdx: 3, card: { design: 'CLOVER', value: 2 } },
  ];

  it('marks the trick winner once the trick ends', async () => {
    mockExec.mockResolvedValue({
      ...trickEndState,
      leadPlayerIdx: 2,
      currentTrick: settledTrick,
    });
    renderWithProviders(<BatakPage />);
    const badge = await screen.findByTestId('trick-winner-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('勝者');
    expect(badge.parentElement).toHaveAttribute('data-trick-winner', 'true');
    expect(screen.getAllByTestId('trick-display-cards')[0].querySelectorAll('[data-trick-winner="true"]')).toHaveLength(
      1,
    );
  });

  it('follows leadPlayerIdx rather than a fixed seat', async () => {
    const badgedCardAlt = async () => {
      const badge = await screen.findByTestId('trick-winner-badge');
      const cell = badge.closest('[data-trick-winner]');
      return cell?.querySelector('img')?.getAttribute('alt') ?? null;
    };

    mockExec.mockResolvedValue({
      ...trickEndState,
      leadPlayerIdx: 0,
      currentTrick: settledTrick,
    });
    const { unmount } = renderWithProviders(<BatakPage />);
    const first = await badgedCardAlt();
    expect(first).toBeTruthy();
    unmount();

    mockExec.mockResolvedValue({
      ...trickEndState,
      leadPlayerIdx: 1,
      currentTrick: settledTrick,
    });
    renderWithProviders(<BatakPage />);
    expect(await badgedCardAlt()).not.toBe(first);
  });

  it('stays quiet while the trick is still being played', async () => {
    mockExec.mockResolvedValue({
      ...trickEndState,
      phase: 1,
      leadPlayerIdx: 1,
      currentTrick: settledTrick,
    });
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.getAllByRole('img').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument();
  });

  it('removes the trick winner display after starting the next trick', async () => {
    mockExec.mockResolvedValue({
      ...trickEndState,
      leadPlayerIdx: 2,
      currentTrick: settledTrick,
    });
    renderWithProviders(<BatakPage />);
    await screen.findByTestId('trick-winner-badge');

    mockExec.mockResolvedValue({
      ...playPhaseState,
      trickNumber: 2,
      currentTrick: [],
    });
    fireEvent.click(screen.getByRole('button', { name: '次のトリック' }));
    await waitFor(() => expect(screen.queryByTestId('trick-winner-badge')).not.toBeInTheDocument());
  });

  it('keeps the primary control in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BatakPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '出す' })).toBeInTheDocument();
  });

  it('keeps bid choices above the pinned bid action row', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: 'ビッド' })).toBeInTheDocument();
    expect(screen.getByTestId('bid-option-6')).toBeInTheDocument();
    expect(actions).not.toContainElement(screen.getByTestId('bid-option-6'));
  });

  it('keeps bid choices and keyboard help in the play area while the hand stays in the footer', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<BatakPage />);

    const bidChoice = await screen.findByTestId('bid-option-6');
    const playArea = document.querySelector('.flex-1.overflow-y-auto.pt-3');
    const footerContent = screen.getByTestId('game-footer-content');
    const keyboardHelp = screen.getByTestId('batak-kbd-shortcuts');

    expect(playArea).toContainElement(bidChoice);
    expect(playArea).toContainElement(keyboardHelp);
    expect(footerContent).not.toContainElement(bidChoice);
    expect(footerContent).not.toContainElement(keyboardHelp);
    expect(footerContent).toContainElement(screen.getByAltText('♠ A'));
  });
  it('fits the score table at large desktop widths', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    try {
      const { container } = renderWithProviders(<BatakPage />);
      await waitFor(() =>
        expect(container.querySelector('[data-tutorial="batak-score-table"] table')).toBeInTheDocument(),
      );
      const table = container.querySelector('[data-tutorial="batak-score-table"] table');
      expect(table?.className).toContain('table-fixed');
      expect(table?.className).not.toContain('min-w-[');
    } finally {
      innerWidthSpy.mockRestore();
    }
  });
});

describe('BatakPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BatakPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<BatakPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<BatakPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

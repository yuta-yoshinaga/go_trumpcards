import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callBreakApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeCallBreakState } from '../test/stateFactories';
import type { CallBreakResponse } from '../types/card';
import { CallBreakPage, fmtScore } from './CallBreakPage';

vi.mock('../api/gameApi', () => ({
  callBreakApi: { exec: vi.fn() },
  actionLogApi: { callbreak: vi.fn() },
}));

const mockExec = vi.mocked(callBreakApi.exec);

const playPhaseState = makeCallBreakState({ validPlayIndices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });

const bidPhaseState = makeCallBreakState({
  phase: 0,
  bidPlayerIdx: 0,
  players: makeCallBreakState().players.map((p) => ({ ...p, bid: -1 })),
});

const bidPhaseCpuTurnState = makeCallBreakState({
  ...bidPhaseState,
  bidPlayerIdx: 1,
});

const trickEndState = makeCallBreakState({
  phase: 2,
  leadPlayerIdx: 2,
  players: makeCallBreakState().players.slice(0, 3),
  currentTrick: [
    { playerIdx: 0, card: { design: 'DIAMOND', value: 3 } },
    { playerIdx: 1, card: { design: 'HEART', value: 5 } },
    { playerIdx: 2, card: { design: 'SPADE', value: 10 } },
  ],
});

const roundEndState = makeCallBreakState({ phase: 3 });

const gameEndState = makeCallBreakState({
  phase: 4,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const gameEndByFlagState = makeCallBreakState({
  phase: 1,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
});

const spadesBrokenState = makeCallBreakState({ spadesBroken: true });

const cpuTurnState = makeCallBreakState({ currentPlayerIdx: 1 });

beforeEach(() => {
  mockExec.mockResolvedValue(playPhaseState);
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
});

describe('fmtScore', () => {
  it('formats int×10 scores as X.Y for en/ja locales (period separator)', () => {
    expect(fmtScore(41, 'en')).toBe('4.1');
    expect(fmtScore(40, 'en')).toBe('4.0');
    expect(fmtScore(5, 'en')).toBe('0.5');
    expect(fmtScore(-41, 'en')).toBe('-4.1');
    expect(fmtScore(105, 'ja')).toBe('10.5');
  });

  it('uses the locale decimal separator for comma-decimal locales', () => {
    expect(fmtScore(41, 'de-DE')).toBe('4,1');
    expect(fmtScore(-5, 'de-DE')).toBe('-0,5');
  });
});

describe('CallBreakPage', () => {
  it('keeps score table column headings on one line', async () => {
    mockExec.mockResolvedValue(roundEndState);
    const { container } = renderWithProviders(<CallBreakPage />);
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
    renderWithProviders(<CallBreakPage />);
    const message = await screen.findByText('Footer guidance');
    expect(message.closest('[data-testid="game-footer-message"]')).toBeInTheDocument();
  });

  it('keeps turn guidance in the play area on mobile', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    mockExec.mockResolvedValue({ ...playPhaseState, message: 'Mobile guidance' });
    renderWithProviders(<CallBreakPage />);
    const message = await screen.findByText('Mobile guidance');
    expect(message.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-message')).not.toBeInTheDocument();
  });

  it('keeps bid choices in the play area and the hand in the footer', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    const { container } = renderWithProviders(<CallBreakPage />);

    const footer = await screen.findByTestId('game-footer-content');
    const playArea = container.querySelector('.flex-1.overflow-y-auto');
    expect(playArea).not.toBeNull();
    expect(within(footer).queryByTestId('bid-option-1')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('bid-option-1')).toBeInTheDocument();
    expect(within(footer).queryByTestId('callbreak-hint-live')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('callbreak-hint-live')).toBeInTheDocument();
    expect(within(footer).getByAltText('♠ A')).toBeInTheDocument();
  });

  it('names the mobile and desktop score tables with the localized scores caption', async () => {
    const originalWidth = window.innerWidth;
    window.innerWidth = 1024;
    const desktop = renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('table', { name: 'スコア' })).toBeInTheDocument());
    desktop.unmount();

    await i18n.changeLanguage('en');
    window.innerWidth = 375;
    const mobile = renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('table', { name: 'Scores' })).toBeInTheDocument());
    mobile.unmount();
    await i18n.changeLanguage('ja');
    window.innerWidth = originalWidth;
  });

  it('explains bags without claiming the game always has five rounds', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    const bagsInfo = i18n.t('tutorial.bagsInfo', { ns: 'callbreak' });
    expect(bagsInfo).toContain('超過 1 トリック毎に +0.1 点');
    expect(bagsInfo).toContain('バッグペナルティはなく');
    expect(bagsInfo).not.toContain('5 ラウンド固定');
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<CallBreakPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        maxRounds: 5,
      }),
    );
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('keeps the tutorial action anchor available on a CPU bid turn and labels the selected bid', async () => {
    mockExec.mockResolvedValue(bidPhaseCpuTurnState);
    const cpuTurn = renderWithProviders(<CallBreakPage />);
    const footer = await screen.findByTestId('game-footer-content');
    expect(footer.closest('footer')).toHaveAttribute('data-tutorial', 'cb-play-button');
    cpuTurn.unmount();

    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ビッド 1' })).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('bid-option-5'));
    expect(screen.getByRole('button', { name: 'ビッド 5' })).toBeInTheDocument();
  });

  // **バッグの式はドメインの GetBags() が唯一の出どころ (#4752)。**以前はこの
  // ページが bid と trickCount から自前で組み立てており、CUI 側と二重化していた。
  // ここで確かめるのは「サーバーの値をそのまま出すこと」— わざと式と矛盾する
  // bags を送り、ページが再計算していないことを踏む。
  it('renders the bags value the server sent instead of recomputing it', async () => {
    const bagsState = makeCallBreakState({
      players: makeCallBreakState().players.map((p, i) =>
        // bid 3 / 5 トリックなら式の上では 2 だが、サーバーは 7 と言っている。
        i === 0 ? { ...p, bid: 3, trickCount: 5, bags: 7 } : { ...p, bid: 4, trickCount: 1, bags: 0 },
      ),
    });
    mockExec.mockResolvedValue(bagsState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByTestId('cb-bags-counter')).toBeInTheDocument());
    expect(screen.getByTestId('cb-bags-0')).toHaveTextContent('7');
    expect(screen.getByTestId('cb-bags-1')).toHaveTextContent('0');
  });

  it('renders bid phase with a 1-13 bid button group', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(
        within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: 'ビッド 1' }),
      ).toBeInTheDocument();
    });
    // 13 selectable bid options, defaulting to 1 pressed.
    expect(screen.getByTestId('bid-option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('cb-bid-selected')).toHaveTextContent('1');
    expect(screen.getByTestId('bid-option-13')).toBeInTheDocument();
    expect(screen.queryByLabelText('bid-input')).not.toBeInTheDocument();
  });

  it('resets the selected bid when a new round starts', async () => {
    const nextRoundBidState = makeCallBreakState({
      ...bidPhaseState,
      roundNumber: 2,
    });
    mockExec.mockImplementation((command) =>
      Promise.resolve(
        command === 'reset' || command === 'bid'
          ? bidPhaseState
          : command === 'nextround'
            ? nextRoundBidState
            : roundEndState,
      ),
    );

    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByTestId('bid-option-1')).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByTestId('bid-option-5'));
    expect(screen.getByTestId('cb-bid-selected')).toHaveTextContent('5');

    mockExec.mockImplementation((command) =>
      Promise.resolve(command === 'nextround' ? nextRoundBidState : roundEndState),
    );
    fireEvent.click(screen.getByRole('button', { name: 'ビッド 5' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));
    await waitFor(() => expect(screen.getByTestId('bid-option-1')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('bid-option-5')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('cb-bid-selected')).toHaveTextContent('1');
  });

  it('shows bid phase instruction when human bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getByText('ビッド宣言 (1-13)')).toBeInTheDocument();
    });
  });

  it('does not show bid instruction on CPU bid turn', async () => {
    mockExec.mockResolvedValue(bidPhaseCpuTurnState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getAllByText(/CPU 1/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/ビッド宣言/)).not.toBeInTheDocument();
  });

  it('calls bid command when bid button is clicked', async () => {
    mockExec.mockResolvedValue(bidPhaseState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ビッド 1' })).toBeInTheDocument());

    // Select bid 5 from the button group.
    fireEvent.click(screen.getByTestId('bid-option-5'));
    expect(screen.getByTestId('bid-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('bid-option-5')).not.toHaveClass('text-white');
    expect(screen.getByTestId('bid-option-5')).toHaveClass('text-ds-text-on-accent');
    expect(screen.getByTestId('bid-option-1')).not.toHaveClass('text-white', 'text-ds-text-on-accent');
    expect(screen.getByTestId('bid-option-1')).toHaveClass('text-ds-text-primary');
    // The live region reflects the current selection for screen readers.
    expect(screen.getByTestId('cb-bid-selected')).toHaveTextContent('5');

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'ビッド 5' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('bid', 5));
  });

  it('play button disabled when not 1 card selected', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeDisabled());
  });

  it('play button enabled when 1 card selected', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('♠ A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '出す' })).not.toBeDisabled();
  });

  it('marks cards outside validPlayIndices as aria-disabled with tooltip on human play turn', async () => {
    const must = makeCallBreakState({ validPlayIndices: [1], playRejectCodes: ['callbreak.errSpadesNotBroken', ''] });
    mockExec.mockResolvedValue(must);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());

    const allowed = screen.getByAltText('♥ J').closest('button') as HTMLButtonElement;
    const blocked = screen.getByAltText('♠ A').closest('button') as HTMLButtonElement;

    expect(allowed).not.toHaveAttribute('aria-disabled');
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    // Critical accessibility constraint: aria-disabled cards must stay focusable
    // so keyboard / screen-reader users can reach the tooltip explaining the rule.
    expect(blocked).not.toBeDisabled();
    expect(blocked).toHaveAttribute('title', 'このカードは出せません (スペードはまだブレイクされていません)');

    fireEvent.click(blocked);
    expect(screen.getByRole('button', { name: '出す' })).toBeDisabled();
  });

  it.each([
    {
      name: 'unbroken spade lead',
      state: makeCallBreakState({ validPlayIndices: [1], playRejectCodes: ['callbreak.errSpadesNotBroken', ''] }),
      card: '♠ A',
      title: 'このカードは出せません (スペードはまだブレイクされていません)',
    },
    {
      name: 'following the lead suit',
      state: makeCallBreakState({
        players: makeCallBreakState().players.map((p, i) =>
          i === 0
            ? {
                ...p,
                cards: [
                  { design: 'DIAMOND' as const, value: 3 },
                  { design: 'HEART' as const, value: 11 },
                ],
              }
            : p,
        ),
        currentTrick: [{ playerIdx: 1, card: { design: 'DIAMOND', value: 5 } }],
        validPlayIndices: [0],
        playRejectCodes: ['', 'shared.errFollowLeadSuit'],
      }),
      card: '♥ J',
      title: 'このカードは出せません (リードスートに従ってください)',
    },
    {
      name: 'trumping with a spade when void',
      state: makeCallBreakState({
        players: makeCallBreakState().players.map((p, i) =>
          i === 0
            ? {
                ...p,
                cards: [
                  { design: 'HEART' as const, value: 11 },
                  { design: 'SPADE' as const, value: 1 },
                ],
              }
            : p,
        ),
        currentTrick: [{ playerIdx: 1, card: { design: 'DIAMOND', value: 5 } }],
        validPlayIndices: [1],
        playRejectCodes: ['callbreak.errMustTrump', ''],
      }),
      card: '♥ J',
      title: 'このカードは出せません (リードスートが無い場合はスペードで切らなければなりません)',
    },
  ])('shows the $name reason on the restricted card', async ({ state, card, title }) => {
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText(card)).toBeInTheDocument());
    expect(screen.getByAltText(card).closest('button')).toHaveAttribute('title', title);
  });

  it('does not show a restriction reason on a playable card', async () => {
    const state = makeCallBreakState({ validPlayIndices: [0], playRejectCodes: ['', ''] });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute('title');
  });

  it('does not show a title for an unknown server rejection code', async () => {
    const state = makeCallBreakState({
      players: makeCallBreakState().players.map((p, i) =>
        i === 0
          ? {
              ...p,
              cards: [
                { design: 'DIAMOND' as const, value: 3 },
                { design: 'HEART' as const, value: 11 },
              ],
            }
          : p,
      ),
      currentTrick: [{ playerIdx: 1, card: { design: 'DIAMOND', value: 5 } }],
      validPlayIndices: [0, 1],
      playRejectCodes: ['unknown.reason', ''],
    });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♦ 3')).toBeInTheDocument());
    expect(screen.getByAltText('♦ 3').closest('button')).not.toHaveAttribute('title');
  });

  it('falls back to the generic tooltip for an unknown code on a restricted card', async () => {
    const state = makeCallBreakState({ validPlayIndices: [1], playRejectCodes: ['unknown.reason', ''] });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).toHaveAttribute(
      'title',
      'このカードは出せません (リードスートが無い場合はスペードで切らなければなりません)',
    );
  });

  it('uses the server rejection code even when it contradicts the old rule mirror', async () => {
    const state = makeCallBreakState({ validPlayIndices: [0, 1], playRejectCodes: ['shared.errFollowLeadSuit', ''] });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    expect(screen.getByAltText('♠ A').closest('button')).toHaveAttribute(
      'title',
      'このカードは出せません (リードスートに従ってください)',
    );
  });

  it('does not show play button when not human turn', async () => {
    mockExec.mockResolvedValue({ ...cpuTurnState, playRejectCodes: ['callbreak.errSpadesNotBroken'] });
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getAllByText(/CPU 1/).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    expect(screen.getByAltText('♠ A').closest('button')).not.toHaveAttribute('title');
  });

  it('shows next trick button on trick end', async () => {
    mockExec.mockResolvedValue(trickEndState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のトリック' })).toBeInTheDocument());
    expect(screen.getByTestId('trick-winner-badge')).toHaveTextContent('勝者');
    expect(screen.getByTestId('trick-winner-badge').parentElement).toHaveAttribute('data-trick-winner', 'true');
    expect(screen.getAllByTestId('trick-display-cards')[0].querySelectorAll('[data-trick-winner="true"]')).toHaveLength(
      1,
    );
    const winnerStatus = screen.getByTestId('callbreak-trick-winner-status');
    expect(winnerStatus).toHaveAttribute('role', 'status');
    expect(winnerStatus).toHaveAttribute('aria-live', 'polite');
    expect(winnerStatus).toHaveClass('sr-only');
    expect(winnerStatus).toHaveTextContent('CPU 2がトリックを獲得');
    expect(winnerStatus.textContent).toBe('CPU 2がトリックを獲得');
  });

  it('clears the trick winner announcement after moving to the next trick', async () => {
    mockExec.mockResolvedValueOnce(trickEndState).mockResolvedValueOnce(playPhaseState);
    renderWithProviders(<CallBreakPage />);
    const winnerStatus = await screen.findByTestId('callbreak-trick-winner-status');
    await waitFor(() => expect(winnerStatus).toHaveTextContent('CPU 2がトリックを獲得'));

    fireEvent.click(screen.getByRole('button', { name: '次のトリック' }));
    await waitFor(() => expect(winnerStatus).toBeEmptyDOMElement());
    expect(winnerStatus).toHaveAttribute('aria-live', 'polite');
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('shows game end with action log button (phase 4)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-4 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('renders spades-broken status text', async () => {
    mockExec.mockResolvedValue(spadesBrokenState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getAllByText('スペードブレイク済').length).toBeGreaterThan(0));
  });

  it('shows a persistent spades-break indicator in the footer hand area', async () => {
    mockExec.mockResolvedValue(spadesBrokenState);
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getByTestId('cb-spades-break-footer')).toHaveTextContent('スペードブレイク済');
    });
  });

  it('shows decimal score in the score table (cumulativeScore 41 → 4.1)', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => {
      expect(screen.getAllByText(/4\.1/).length).toBeGreaterThan(0);
    });
  });

  it('shows error alert when API rejects', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('keeps the spades-broken and bid rows above the error alert, and the hint region below it', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    const alert = await screen.findByText(NETWORK_ERROR_MESSAGE());
    const spadesBreak = screen.getByTestId('cb-spades-break-footer');
    const hintLive = screen.getByTestId('callbreak-hint-live');
    expect(spadesBreak.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.compareDocumentPosition(hintLive) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByText('コールブレイク')).toBeInTheDocument());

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
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.getByText('コールブレイク')).toBeInTheDocument());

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
  describe('CallBreakPage hint live region', () => {
    it('is mounted and empty before any hint arrives', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<CallBreakPage />);
      await waitFor(() => expect(mockExec).toHaveBeenCalled());

      const region = screen.getByTestId('callbreak-hint-live');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toBeEmptyDOMElement();
    });

    it('names a bid recommendation', async () => {
      mockExec.mockResolvedValue(bidPhaseState);
      renderWithProviders(<CallBreakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...bidPhaseState,
        hint: { bid: 4, reason: 'strategic_bid' },
      } as unknown as CallBreakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('callbreak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨ビッド: 4 (戦略的なビッド)'));
      expect(region).not.toHaveTextContent('{{');
    });

    it('names the card to play with suit and rank', async () => {
      mockExec.mockResolvedValue(playPhaseState);
      renderWithProviders(<CallBreakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 0, reason: 'lead_strong' },
      } as unknown as CallBreakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('callbreak-hint-live');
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
      renderWithProviders(<CallBreakPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());

      mockExec.mockResolvedValue({
        ...playPhaseState,
        hint: { cardIndex: 99, reason: 'lead_strong' },
      } as unknown as CallBreakResponse);
      fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));

      const region = await screen.findByTestId('callbreak-hint-live');
      await waitFor(() => expect(region).toHaveTextContent('推奨カード: - [99] (強いカードでリード)'));
      expect(region).toHaveTextContent('[99]');
      expect(region).toHaveTextContent('-');
      expect(region).not.toHaveTextContent('{{');
    });
  });
  it('fits the score table at large desktop widths', async () => {
    const innerWidthSpy = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    try {
      const { container } = renderWithProviders(<CallBreakPage />);
      await waitFor(() =>
        expect(container.querySelector('[data-tutorial="cb-score-table"] table')).toBeInTheDocument(),
      );
      const table = container.querySelector('[data-tutorial="cb-score-table"] table');
      expect(table?.className).toContain('table-fixed');
      expect(table?.className).not.toContain('min-w-[');
    } finally {
      innerWidthSpy.mockRestore();
    }
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<CallBreakPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

describe('CallBreakPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CallBreakPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('uses isHuman to find the human seat', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({
      ...state,
      winnerIdx: 1,
      players: state.players.map((player, index) => ({ ...player, isHuman: index === 1 })),
    });
    renderWithProviders(<CallBreakPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: 1 });
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate a draw', async () => {
    const state = gameEndState;
    mockExec.mockResolvedValue({ ...state, winnerIdx: -1 });
    renderWithProviders(<CallBreakPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

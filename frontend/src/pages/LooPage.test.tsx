import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { looApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeLooState } from '../test/stateFactories';
import { LooPhase } from '../types/phases';
import { LooPage } from './LooPage';

vi.mock('../api/gameApi', () => ({
  looApi: { exec: vi.fn() },
  actionLogApi: { loo: vi.fn() },
}));

const mockExec = vi.mocked(looApi.exec);

const playPhaseState = makeLooState();
const decidePhaseState = makeLooState({
  phase: 0,
  decidePlayerIdx: 0,
  isHumanTurn: true,
});
const roundEndState = makeLooState({
  phase: 3,
  lastDealDetail: {
    potStart: 12,
    trumpSuit: 1,
    playing: [true, true, true, false],
    tricks: { 0: 3, 1: 2, 2: 0, 3: 0 },
    gained: { 0: 4, 1: 1, 2: -12, 3: 0 },
    looed: [2],
    potCarry: 12,
  },
});
const cpuTurnState = makeLooState({ currentTurn: 1, isHumanTurn: false });
const cpuDecideState = makeLooState({ phase: 0, decidePlayerIdx: 1, isHumanTurn: false });

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(playPhaseState);
});

describe('LooPage', () => {
  it('does not celebrate at a deal end because Loo has no game winner', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      players: roundEndState.players.map((player, index) => ({
        ...player,
        chips: index === 0 ? 20 : -5,
      })),
    });
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('stacks mobile hand rows for the human player', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    try {
      const cards = Array.from({ length: 13 }, (_, i) => ({ design: 'SPADE' as const, value: (i % 13) + 1 }));
      const base = makeLooState();
      mockExec.mockResolvedValue(
        makeLooState({ players: [{ ...base.players[0], cards, cardCount: cards.length }, ...base.players.slice(1)] }),
      );
      renderWithProviders(<LooPage />);
      const hand = await screen.findByAltText('♠ A');
      const handSection = hand.closest('[data-tutorial="loo-player-hand"]');
      expect(handSection).not.toBeNull();
      await waitFor(() =>
        expect(handSection?.querySelectorAll('[data-testid="hand-row"]').length).toBeGreaterThanOrEqual(2),
      );
      const rows = handSection?.querySelectorAll<HTMLElement>('[data-testid="hand-row"]') ?? [];
      for (const row of Array.from(rows).slice(1)) expect(row.style.marginTop).toMatch(/^-/);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('shows the turn-up card alongside the trump suit', async () => {
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('めくり札:')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '♠ 7' })).toBeInTheDocument();
    expect(screen.getByText('♠ 7')).toBeInTheDocument();
  });

  it('shows the lead suit for a non-empty trick', async () => {
    mockExec.mockResolvedValue(
      makeLooState({
        currentTrick: [{ playerIdx: 1, card: { design: 'HEART', value: 10 } }],
      }),
    );
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('リードスート: ハート')).toBeInTheDocument();
  });

  it('does not show a lead suit for an empty trick', async () => {
    mockExec.mockResolvedValue(makeLooState({ currentTrick: [] }));
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('ディール 1')).toBeInTheDocument();
    expect(screen.queryByTestId('trick-lead-suit')).not.toBeInTheDocument();
  });

  it('keeps the trump display stable when there is no turn-up card', async () => {
    mockExec.mockResolvedValue(makeLooState({ trumpSuit: 0, turnUp: null }));
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('切り札: -')).toBeInTheDocument();
    expect(screen.queryByText('めくり札:')).not.toBeInTheDocument();
  });

  it('shows - when no trump suit has been set', async () => {
    mockExec.mockResolvedValue(makeLooState({ trumpSuit: 0 }));
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('切り札: -')).toBeInTheDocument();
  });

  it('renders loo-decide-buttons when it is human turn to decide', async () => {
    // 参加するか降りるかの選択フェーズで人間の手番ならボタンを出す
    const state = makeLooState({ phase: LooPhase.DECIDE, decidePlayerIdx: 0, isHumanTurn: true });
    mockExec.mockResolvedValue(state);
    const { getByTestId } = renderWithProviders(<LooPage />);
    await waitFor(() => expect(getByTestId('loo-decide-buttons')).toBeInTheDocument());
    expect(within(screen.getByTestId('game-footer-actions')).getByTestId('loo-decide-buttons')).toBeInTheDocument();
  });

  it('does not render loo-decide-buttons when it is cpu turn', async () => {
    // 参加するか降りるかの選択フェーズでもCPUの手番なら出さない
    const state = makeLooState({ phase: LooPhase.DECIDE, decidePlayerIdx: 1, isHumanTurn: false });
    mockExec.mockResolvedValue(state);
    const { queryByTestId, getByTestId } = renderWithProviders(<LooPage />);
    await waitFor(() => expect(getByTestId('loo-hint-live')).toBeInTheDocument());
    expect(queryByTestId('loo-decide-buttons')).not.toBeInTheDocument();
  });

  it('keeps the pot-risk live region mounted when there are no action buttons', async () => {
    mockExec.mockResolvedValue(cpuDecideState);
    renderWithProviders(<LooPage />);

    await waitFor(() => expect(screen.getByTestId('loo-hint-live')).toBeInTheDocument());
    expect(screen.getByTestId('loo-pot-risk-live')).toBeInTheDocument();
    expect(screen.queryByTestId('game-footer-actions')).not.toBeInTheDocument();
  });

  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<LooPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount with the default config', async () => {
    renderWithProviders(<LooPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: { cpuDifficulty: 1, ante: 3 },
      }),
    );
  });

  it('renders the play phase with the human cards', async () => {
    renderWithProviders(<LooPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♥ Q')).toBeInTheDocument();
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
    });
  });

  it('keeps moved hints and reset controls in the play area while the hand stays in the footer', async () => {
    renderWithProviders(<LooPage />);
    await screen.findByAltText('♥ Q');
    const playArea = document.querySelector('.flex-1.overflow-y-auto');
    const footerContent = screen.getByTestId('game-footer-content');

    expect(playArea).not.toBeNull();
    expect(within(playArea as HTMLElement).getByTestId('loo-hint-live')).toBeInTheDocument();
    expect(playArea?.querySelector('[data-tutorial="loo-reset-button"]')).toBeInTheDocument();
    expect(footerContent.querySelector('[data-tutorial="loo-player-hand"]')).toBeInTheDocument();
    expect(within(footerContent).queryByTestId('loo-hint-live')).not.toBeInTheDocument();
    expect(footerContent.querySelector('[data-tutorial="loo-reset-button"]')).not.toBeInTheDocument();
  });

  it('keeps decision counts in the play area outside the footer content', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);

    const decisionCounts = await screen.findByTestId('loo-decision-counts');
    const playArea = document.querySelector('.flex-1.overflow-y-auto');
    const footerContent = screen.getByTestId('game-footer-content');

    expect(playArea).not.toBeNull();
    expect(within(playArea as HTMLElement).getByTestId('loo-decision-counts')).toBe(decisionCounts);
    expect(within(footerContent).queryByTestId('loo-decision-counts')).not.toBeInTheDocument();
  });

  it('marks each player Play/Pass with an icon and a status aria-label', async () => {
    renderWithProviders(<LooPage />); // player 0 playing, player 3 passing
    const playing = await screen.findByTestId('loo-status-0');
    expect(playing).toHaveAttribute('role', 'status');
    expect(playing).toHaveTextContent('●');
    expect(playing).toHaveAttribute('aria-label', expect.stringContaining('参加'));
    expect(playing).toHaveAttribute('title'); // risk tooltip
    const passing = screen.getByTestId('loo-status-3');
    expect(passing).toHaveTextContent('○');
    expect(passing).toHaveAttribute('aria-label', expect.stringContaining('降り'));
  });

  it('marks the dealer in the player list with an accessible label', async () => {
    mockExec.mockResolvedValue(makeLooState({ dealerIdx: 2 }));
    renderWithProviders(<LooPage />);

    const dealer = await screen.findByTestId('loo-dealer-2');
    expect(dealer).toHaveTextContent('ディーラー');
    expect(dealer).toHaveAttribute('aria-label', 'ディーラー');
    expect(screen.queryByTestId('loo-dealer-1')).not.toBeInTheDocument();
  });

  // #5693: ルーの罰金 (looed = ポット全額) には下限が無いので、チップ残高は
  // 実際に赤字になる。色だけに頼らず、記号と aria-label でも警告する。
  it('warns when a chip balance has gone negative', async () => {
    mockExec.mockResolvedValue(
      makeLooState({
        players: [
          { id: 0, isHuman: true, cardCount: 3, cards: [], trickCount: 0, playing: true, chips: -12 },
          { id: 1, isHuman: false, cardCount: 3, cards: [], trickCount: 0, playing: true, chips: 0 },
          { id: 2, isHuman: false, cardCount: 3, cards: [], trickCount: 0, playing: true, chips: 5 },
          { id: 3, isHuman: false, cardCount: 3, cards: [], trickCount: 0, playing: false, chips: -1 },
        ],
      }),
    );
    renderWithProviders(<LooPage />);

    const inDebt = await screen.findByTestId('loo-chips-0');
    expect(inDebt).toHaveClass('text-ds-error-text');
    expect(inDebt).toHaveTextContent('▼');
    expect(within(inDebt).getByRole('img')).toHaveAccessibleName('赤字');

    // 0 と正の残高は現状どおり中立。
    expect(screen.getByTestId('loo-chips-1')).not.toHaveClass('text-ds-error-text');
    expect(screen.getByTestId('loo-chips-1')).not.toHaveTextContent('▼');
    expect(screen.getByTestId('loo-chips-2')).not.toHaveClass('text-ds-error-text');
    expect(screen.getByTestId('loo-chips-3')).toHaveClass('text-ds-error-text');
  });

  it('renders the decide phase with play and pass buttons', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.getByTestId('loo-decide-prompt')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '参加' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '降りる' })).toBeInTheDocument();
  });

  it('shows current play, pass, and undecided totals only during the decide phase', async () => {
    mockExec.mockResolvedValue(
      makeLooState({
        phase: LooPhase.DECIDE,
        dealerIdx: 3,
        decidePlayerIdx: 0,
        players: [
          { ...makeLooState().players[0], playing: false },
          { ...makeLooState().players[1], playing: false },
          { ...makeLooState().players[2], playing: true },
          { ...makeLooState().players[3], playing: true },
        ],
      }),
    );
    renderWithProviders(<LooPage />);
    expect(await screen.findByTestId('loo-decision-counts')).toHaveTextContent('参加: 0人');
    expect(screen.getByTestId('loo-decision-counts')).toHaveTextContent('降り: 0人');
    expect(screen.getByTestId('loo-decision-counts')).toHaveTextContent('未決定: 4人');

    mockExec.mockResolvedValue(
      makeLooState({
        phase: LooPhase.DECIDE,
        dealerIdx: 3,
        decidePlayerIdx: 1,
        players: [{ ...makeLooState().players[0], playing: true }, ...makeLooState().players.slice(1)],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '参加' }));
    await waitFor(() => expect(screen.getByTestId('loo-decision-counts')).toHaveTextContent('参加: 1人'));
    expect(screen.getByTestId('loo-decision-counts')).toHaveTextContent('未決定: 3人');
  });

  it('deciding to play dispatches decide with play=true', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);
    const playBtn = await screen.findByRole('button', { name: '参加' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(decidePhaseState);
    fireEvent.click(playBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('decide', { play: true }));
  });

  it('deciding to pass dispatches decide with play=false', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);
    const passBtn = await screen.findByRole('button', { name: '降りる' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(decidePhaseState);
    fireEvent.click(passBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('decide', { play: false }));
  });

  it('shows the pot reward and loo risk at the decide phase', async () => {
    // Default deal pot/potStart = 12 → 2 per trick, so a sweep pays 10, not 12:
    // the remainder stays in the pot. The penalty is the full 12 (#4921).
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);
    const potRisk = await screen.findByTestId('loo-pot-risk');
    expect(potRisk).toHaveTextContent('+10');
    expect(potRisk).toHaveTextContent('+2');
    expect(potRisk).toHaveTextContent('-12');
    // **ポット全額は入らない。**「最大 +12」は実際より多く見せることになる。
    expect(potRisk).not.toHaveTextContent('+12');
  });

  it('keeps the loo pot-risk live region mounted outside the decide phase', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<LooPage />);

    await waitFor(() => expect(screen.getByAltText('♥ Q')).toBeInTheDocument());
    expect(screen.getByTestId('loo-pot-risk-live')).toBeInTheDocument();
  });

  it('renders the loo pot-risk block inside its live region at the decide phase', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);

    const live = await screen.findByTestId('loo-pot-risk-live');
    expect(within(live).getByTestId('loo-pot-risk')).toBeInTheDocument();
  });

  it('does not show the pot-risk block outside the human decide turn', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.getByAltText('♥ Q')).toBeInTheDocument());
    expect(screen.queryByTestId('loo-pot-risk')).not.toBeInTheDocument();
    expect(screen.queryByTestId('loo-decision-counts')).not.toBeInTheDocument();
  });

  it('shows a CPU decide notice on a CPU decide turn', async () => {
    mockExec.mockResolvedValue(cpuDecideState);
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.getByTestId('loo-decide-cpu')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '参加' })).not.toBeInTheDocument();
  });

  it('selecting a card then playing dispatches play', async () => {
    renderWithProviders(<LooPage />);
    const card = await screen.findByAltText('♥ Q');
    fireEvent.click(card);
    const playBtn = await screen.findByRole('button', { name: '出す' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(playBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 0 }));
  });

  it('renders deal end with the next deal button and the deal result', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のディール' })).toBeInTheDocument());
    expect(screen.getByText('ディール結果')).toBeInTheDocument();
  });

  it('clicking next deal dispatches nextround', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<LooPage />);
    const nextBtn = await screen.findByRole('button', { name: '次のディール' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(roundEndState);
    fireEvent.click(nextBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('does not show the play button on a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(screen.getByAltText('♥ Q')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  // **押していない人にヒントを見せない。**#4483 以降 `Output()` が毎回
  // ヒントを載せるので、`state.hint` だけを見て描画すると常時表示になる (#4605)。
  it('renders no hint banner when the hint was not requested', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, hint: { cardIndices: [0], decision: null, reason: 'x' } });
    renderWithProviders(<LooPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByText(/\(\[0\]\)/)).not.toBeInTheDocument();
  });

  // **押したときは出る。**押していない側だけを見ていると、`isRequestedHint` を
  // 定数 false にしても通ってしまう。真の分岐も踏んでおく。
  it('renders the hint banner once the hint was requested', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      hint: { cardIndices: [0], decision: null, reason: 'x' },
      messageCode: 'loo.hintRequested',
    });
    renderWithProviders(<LooPage />);
    expect(await screen.findByText(/\(\[0\]\)/)).toBeInTheDocument();
  });

  // **誰も Loo されなければポットは次ディールへ繰り越される。**次の pot が
  // ante 分より大きくなる理由がこれなのに、looed と gained は出るのに
  // potCarry だけ読まれていなかった (#6489)。
  it('shows how much of the pot carries to the next deal', async () => {
    mockExec.mockResolvedValue(roundEndState); // potCarry: 12
    renderWithProviders(<LooPage />);

    const line = await screen.findByTestId('loo-pot-carry');
    expect(line).toHaveTextContent('12');
    expect(line.textContent).not.toContain('{{');
  });

  // 0 のときは出さない ── looed と同じ扱い。繰り越しが無い局で「0 チップ
  // 繰り越し」と書くと、起きていないことを報告することになる。
  it('says nothing when nothing carries over', async () => {
    mockExec.mockResolvedValue({
      ...roundEndState,
      // 非 null なのは fixture の定義から明らか。`?.` を挟むと部分型になり、
      // 必須フィールドを落とした形が通ってしまう。
      lastDealDetail: {
        ...(roundEndState.lastDealDetail as NonNullable<typeof roundEndState.lastDealDetail>),
        potCarry: 0,
      },
    });
    renderWithProviders(<LooPage />);

    await waitFor(() => expect(screen.getByTestId('loo-deal-result')).toBeInTheDocument());
    expect(screen.queryByTestId('loo-pot-carry')).not.toBeInTheDocument();
  });

  // 催促はフェーズや手番が変わったときに現れるテキスト。領域が無いと、あるいは
  // 領域が催促と**同時に**生えると、スクリーンリーダには何も届かない (#6880)。
  it('announces the loo-decide-prompt from the always-mounted live region', async () => {
    mockExec.mockResolvedValue(decidePhaseState);
    renderWithProviders(<LooPage />);

    const live = await screen.findByTestId('loo-prompt-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    // 隣に置いただけの実装は属性の検査を通る。**中にあること**を見る。
    expect(live).toContainElement(await screen.findByTestId('loo-decide-prompt'));
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<LooPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });

  it('offers the action log at round end, as the hand-wired page did', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<LooPage />);
    expect(await screen.findByRole('button', { name: '棋譜を見る' })).toBeInTheDocument();
  });

  it('does not offer the action log during play', async () => {
    renderWithProviders(<LooPage />);
    await screen.findByText('プレイ', { selector: 'strong' });
    expect(screen.queryByRole('button', { name: '棋譜を見る' })).not.toBeInTheDocument();
  });
});

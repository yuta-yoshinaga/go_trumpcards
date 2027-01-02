import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, bauernschnapsenApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { BauernschnapsenResponse, Card } from '../types/card';
import { BauernschnapsenPhase } from '../types/phases';
import { BauernschnapsenPage } from './BauernschnapsenPage';

vi.mock('../api/gameApi', () => ({
  bauernschnapsenApi: { exec: vi.fn() },
  actionLogApi: { bauernschnapsen: vi.fn() },
}));

const mockPlaySound = vi.fn();
const mockSoundValue = { playSound: mockPlaySound, muted: false, toggleMute: vi.fn() };
vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: React.ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const mockExec = vi.mocked(bauernschnapsenApi.exec);
const mockActionLog = vi.mocked(actionLogApi.bauernschnapsen);

const card = (design: string, value: number): Card => ({ design, value }) as unknown as Card;

function makeState(overrides: Partial<BauernschnapsenResponse> = {}): BauernschnapsenResponse {
  return {
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 5,
        cards: [card('SPADE', 13), card('SPADE', 12), card('HEART', 10)],
        team: 0,
        trickCount: 0,
      },
      { id: 1, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
      { id: 2, isHuman: false, cardCount: 5, cards: [], team: 0, trickCount: 0 },
      { id: 3, isHuman: false, cardCount: 5, cards: [], team: 1, trickCount: 0 },
    ],
    phase: BauernschnapsenPhase.PLAY,
    roundNumber: 1,
    trickNumber: 1,
    currentPlayerIdx: 0,
    dealerIdx: 3,
    trumpSuit: 1,
    contract: 1,
    declarerIdx: 0,
    validPlayIndices: [0, 1, 2, 3, 4],
    currentTrick: [],
    teamScores: [0, 0],
    roundPoints: [0, 0],
    roundMarriage: [0, 0],
    marriageIndices: [],
    gameEndFlag: false,
    winnerTeam: -1,
    leadPlayerIdx: 0,
    message: '',
    config: { cpuDifficulty: 1, targetScore: 24 },
    ...overrides,
  };
}

const initialState = makeState();
const gameEndState = makeState({
  phase: BauernschnapsenPhase.GAME_END,
  gameEndFlag: true,
  winnerTeam: 0,
  teamScores: [101, 60],
});

afterEach(() => {
  localStorage.removeItem('cli-mode-bauernschnapsen');
});

beforeEach(() => {
  mockExec.mockReset();
  mockActionLog.mockReset();
  mockActionLog.mockResolvedValue({
    entries: [
      {
        turnNumber: 1,
        playerIdx: 0,
        actionType: 'play',
        detail: 'あなたが♠ Kを出した',
        detailParams: { player: 'あなた', card: '♠ K' },
        cards: [],
      },
    ],
  });
  mockPlaySound.mockClear();
  mockExec.mockResolvedValue(initialState);
});

describe('BauernschnapsenPage', () => {
  it('switches to the CLI terminal when the toggle is enabled', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    fireEvent.click(await screen.findByRole('button', { name: /CLIモードに切り替え/ }));
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
  });

  it('dispatches CLI play index zero to the play action', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    fireEvent.click(await screen.findByRole('button', { name: /CLIモードに切り替え/ }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'p 0' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
  });

  it('opens the action log during play and shows its entry', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    fireEvent.click(await screen.findByRole('button', { name: '棋譜を見る' }));
    expect(await screen.findByText(/あなたが♠ Kを出した/)).toBeInTheDocument();
  });
  it('calls reset on mount with default config', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        targetScore: 24,
      }),
    );
  });

  // The phase key map must hold bare keys; usePhaseNames adds the `phase.`
  // prefix itself, so a prefixed key resolved to the literal
  // "phase.phase.play" on screen. See issue #4374.
  it('renders the translated phase name, not the raw i18n key', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('プレイ'));
    expect(screen.getByTestId('phase-indicator')).not.toHaveTextContent('phase.');
  });

  it('renders the team score table and the settled contract during play', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.getByText('ターゲットスコア: 24点')).toBeInTheDocument();
    expect(screen.getByTestId('bauernschnapsen-contract')).toHaveTextContent('契約: 通常');
    // **山札もめくり札もこのゲームには無い。** クローン元の遺物が残っていないこと。
    expect(screen.queryByText(/山札/)).not.toBeInTheDocument();
    expect(screen.queryByText('めくり札')).not.toBeInTheDocument();
  });

  it('shows the target score from the latest game state', async () => {
    mockExec.mockResolvedValueOnce(makeState({ config: { cpuDifficulty: 1, targetScore: 51 } }));
    renderWithProviders(<BauernschnapsenPage />);
    expect(await screen.findByText('ターゲットスコア: 51点')).toBeInTheDocument();
  });

  it('lists every player with their team, hand size, and trick count', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    const players = await screen.findByTestId('bauernschnapsen-player-list');
    const rows = players.querySelectorAll(':scope > div');
    expect(rows).toHaveLength(5);
    expect(players).toHaveTextContent('プレイヤー一覧');
    expect(players).toHaveTextContent('あなた');
    expect(players).toHaveTextContent('CPU 1');
    expect(players).toHaveTextContent('CPU 2');
    expect(players).toHaveTextContent('CPU 3');
    expect(rows[1]).toHaveTextContent('あなた');
    expect(rows[1]).toHaveTextContent('チーム0');
    expect(rows[1]).toHaveTextContent('5枚');
    expect(rows[1]).toHaveTextContent('獲得トリック: 0');
  });

  it('shows an undecided trump during the contract phase instead of no trump', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BauernschnapsenPhase.CONTRACT, trumpSuit: 0 }));
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('切り札: 未定')).toBeInTheDocument());
    expect(screen.queryByText('切り札なし')).not.toBeInTheDocument();
    expect(screen.queryByText('trumpPending')).not.toBeInTheDocument();
  });

  it('shows the settled trump suit after a trump-taking contract', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('切り札: スペード')).toBeInTheDocument());
    expect(screen.queryByText('trumpPending')).not.toBeInTheDocument();
  });

  it('shows no trump after a settled Bettel contract', async () => {
    mockExec.mockResolvedValue(makeState({ contract: 3, trumpSuit: 0 }));
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('切り札なし')).toBeInTheDocument());
    expect(screen.queryByText('trumpPending')).not.toBeInTheDocument();
  });

  // 契約フェーズを抜ける操作面が無いと、盤面は最初の手番で固まる。
  it('offers the contract controls on the human bid, and dispatches the declaration', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BauernschnapsenPhase.CONTRACT, contract: 0, declarerIdx: -1 }));
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByTestId('bauernschnapsen-contract-controls')).toBeInTheDocument());
    expect(screen.getByTestId('bauernschnapsen-contract')).toHaveTextContent('宣言中');
    const actions = screen.getByTestId('game-footer-actions');
    expect(within(actions).queryByTestId('bauernschnapsen-contract-controls')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('game-footer-content')).queryByTestId('bauernschnapsen-contract-controls'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('bauernschnapsen-contract-controls')).toBeInTheDocument();

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'ベテル' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(mockExec).toHaveBeenCalledWith('contract', 3, undefined, undefined, 1);
  });

  it('keeps only the hand in the footer while contract choices and settings stay in the play area', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BauernschnapsenPhase.CONTRACT, contract: 0, declarerIdx: -1 }));
    renderWithProviders(<BauernschnapsenPage />);

    const footer = await screen.findByTestId('game-footer-content');
    const playArea = footer.parentElement?.parentElement?.querySelector(':scope > div.flex-1.overflow-y-auto');
    expect(playArea).not.toBeNull();
    expect(within(footer).getByRole('button', { name: '♠ K' })).toBeInTheDocument();
    expect(within(footer).queryByTestId('bauernschnapsen-contract-controls')).not.toBeInTheDocument();
    expect(within(playArea as HTMLElement).getByTestId('bauernschnapsen-contract-controls')).toBeInTheDocument();
  });

  it('shows each contract condition and associates it with its contract buttons', async () => {
    mockExec.mockResolvedValue(makeState({ phase: BauernschnapsenPhase.CONTRACT, contract: 0, declarerIdx: -1 }));
    renderWithProviders(<BauernschnapsenPage />);

    await screen.findByTestId('bauernschnapsen-contract-controls');
    expect(screen.getByText('切り札を決めて、自チームでカード点の過半 (61点以上) を取る')).toBeInTheDocument();
    expect(screen.getByText('切り札を決めて、相手に1トリックも渡さない')).toBeInTheDocument();
    expect(screen.getByText('切り札なしで、自分は1トリックも取らない')).toBeInTheDocument();

    for (const button of screen.getAllByRole('button', { name: /^(通常|同スート縛り) / })) {
      expect(button).toHaveAttribute(
        'aria-describedby',
        button.textContent?.startsWith('通常')
          ? 'bauernschnapsen-contract-rufer-help'
          : 'bauernschnapsen-contract-farbenzwang-help',
      );
    }
    expect(screen.getByRole('button', { name: 'ベテル' })).toHaveAttribute(
      'aria-describedby',
      'bauernschnapsen-contract-bettel-help',
    );
  });

  it('hides the contract controls once play has started', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.queryByTestId('bauernschnapsen-contract-controls')).not.toBeInTheDocument();
  });

  // **追従はトリック 1 から必須。** 出せない札は押せないこと。
  it('disables hand cards outside validPlayIndices', async () => {
    mockExec.mockResolvedValue(makeState({ validPlayIndices: [0] }));
    renderWithProviders(<BauernschnapsenPage />);
    const allowed = await screen.findByRole('button', { name: '♠ K' });
    expect(allowed).not.toHaveAttribute('aria-disabled', 'true');
    const blocked = screen.getByRole('button', { name: '♠ Q' });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
  });

  it('dispatches play with the selected card index during play', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ K' });
    fireEvent.click(cardBtn);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 0));
  });

  it('shows the marriage button when the selected card can declare and dispatches marriage', async () => {
    mockExec.mockResolvedValue(makeState({ marriageIndices: [0] }));
    renderWithProviders(<BauernschnapsenPage />);
    // 結婚できる札は名前にバッジの説明が付くので、完全一致では引けない (#6612)。
    const cardBtn = await screen.findByRole('button', { name: /^♠ K/ });
    fireEvent.click(cardBtn);
    const marriageBtn = await screen.findByRole('button', { name: 'マリッジ' });
    mockExec.mockClear();
    fireEvent.click(marriageBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('marriage', undefined, 0));
  });

  it('hides the marriage button when the selected card cannot declare', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ K' });
    fireEvent.click(cardBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'マリッジ' })).not.toBeInTheDocument();
  });

  it('badges both King and Queen when a marriage is available on the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ marriageIndices: [0, 1] }));
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByTestId('card-role-badge-0')).toBeInTheDocument());
    expect(screen.getByTestId('card-role-badge-1')).toBeInTheDocument();
    // The non-marriage card (index 2) gets no badge.
    expect(screen.queryByTestId('card-role-badge-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('card-role-badge-0')).toHaveTextContent('💍');
  });

  it('shows no marriage badge when no marriage is available', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument());
    expect(screen.queryByTestId('card-role-badge-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('card-role-badge-1')).not.toBeInTheDocument();
  });

  it('shows no marriage badge when it is not the human turn', async () => {
    mockExec.mockResolvedValue(makeState({ marriageIndices: [0, 1], currentPlayerIdx: 1 }));
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByText('チームスコア')).toBeInTheDocument());
    expect(screen.queryByTestId('card-role-badge-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('card-role-badge-1')).not.toBeInTheDocument();
  });

  it('shows reset button mid-game and opens confirm dialog', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('shows 次のゲーム at game end with no confirm', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, expect.any(Object)));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('translates the server hint reason instead of leaking the raw code', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValue(makeState({ hint: { cardIndex: 2, reason: 'lead_trump', isMarriage: false } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/切り札でリード/)).toBeInTheDocument());
    expect(screen.queryByText(/lead_trump/)).not.toBeInTheDocument();
  });

  it("shows '-' when the hint carries no card index", async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValue(makeState({ hint: { reason: 'marriage', isMarriage: true } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/\[-\]/)).toBeInTheDocument());
  });

  it('falls back to the raw code for an unknown hint reason', async () => {
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<BauernschnapsenPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'ヒント' })).toBeInTheDocument());
    mockExec.mockResolvedValue(makeState({ hint: { cardIndex: 0, reason: 'no_such_reason', isMarriage: false } }));
    fireEvent.click(screen.getByRole('button', { name: 'ヒント' }));
    await waitFor(() => expect(screen.getByText(/no_such_reason/)).toBeInTheDocument());
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<BauernschnapsenPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

// **バッジは読み上げに届かないと存在しないのと同じ (#6612)。**
// バッジは title だけを持つ span で、button の aria-label がアクセシブル名を
// 完全に上書きするため、結婚できる札も「♠ K」としか読まれなかった。
describe('BauernschnapsenPage marriage badge accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('announces the marriage chance in the card name', async () => {
    mockExec.mockResolvedValue(makeState({ marriageIndices: [0] }));
    renderWithProviders(<BauernschnapsenPage />);
    const cardBtn = await screen.findByRole('button', { name: /^♠ K/ });
    // 札の名前と、バッジが意味することの両方が読めること。
    expect(cardBtn.getAttribute('aria-label')).toContain('♠ K');
    expect(cardBtn.getAttribute('aria-label')).toContain('マリッジ可能');
  });

  // **負のコントロール**: バッジの付かない札は名前を変えない。
  it('leaves an ordinary card name alone', async () => {
    mockExec.mockResolvedValue(makeState({ marriageIndices: [] }));
    renderWithProviders(<BauernschnapsenPage />);
    const cardBtn = await screen.findByRole('button', { name: '♠ K' });
    expect(cardBtn.getAttribute('aria-label')).not.toContain('マリッジ可能');
  });

  it('keeps the primary control in the pinned footer actions', async () => {
    mockExec.mockResolvedValue(initialState);
    renderWithProviders(<BauernschnapsenPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '出す' })).toBeInTheDocument();
  });
});

describe('BauernschnapsenPage win celebration', () => {
  it('celebrates when the human team wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BauernschnapsenPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when the CPU team wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: 1 });
    renderWithProviders(<BauernschnapsenPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not celebrate on a draw', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerTeam: -1 });
    renderWithProviders(<BauernschnapsenPage />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});

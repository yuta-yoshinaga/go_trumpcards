import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { durakApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import type { DurakConfig, DurakResponse } from '../types/card';
import { DurakPage } from './DurakPage';

vi.mock('../api/gameApi', () => ({
  durakApi: { exec: vi.fn() },
  actionLogApi: { durak: vi.fn() },
}));

// Mock the sound provider so we can assert playback without loading audio. The
// page renders AnimatedCard, which calls useOptionalSound, so both hooks are stubbed.
const mockPlaySound = vi.fn();
const mockSoundValue = {
  playSound: mockPlaySound,
  muted: false,
  toggleMute: vi.fn(),
  claimExecSound: vi.fn(),
  consumeExecClaim: () => false,
};
vi.mock('../providers/SoundProvider', () => ({
  SoundProvider: ({ children }: { children: ReactNode }) => children,
  useSound: () => mockSoundValue,
  useOptionalSound: () => mockSoundValue,
}));

const mockExec = vi.mocked(durakApi.exec);

const defaultConfig: DurakConfig = {
  playerCount: 4,
  cpuDifficulty: 0,
  transferEnabled: false,
};

const baseState: DurakResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      isFinished: false,
      cardCount: 6,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
    },
    { id: 1, isHuman: false, isFinished: false, cardCount: 6, cards: [] },
    { id: 2, isHuman: false, isFinished: false, cardCount: 6, cards: [] },
    { id: 3, isHuman: false, isFinished: false, cardCount: 6, cards: [] },
  ],
  currentTurn: 0,
  phase: 0,
  attackerIdx: 0,
  defenderIdx: 1,
  tablePairs: [],
  trumpSuit: 'HEART',
  trumpCard: { design: 'HEART', value: 6 },
  stockCount: 12,
  loserIdx: -1,
  gameEndFlag: false,
  config: defaultConfig,
  cpuActions: [],
  humanAction: null,
  boutNumber: 1,
  sortMode: 0,
  message: '',
};

const defendPhaseState: DurakResponse = {
  ...baseState,
  phase: 1,
  attackerIdx: 1,
  defenderIdx: 0,
  currentTurn: 0,
  tablePairs: [{ attack: { design: 'CLOVER', value: 7 }, defense: null }],
};

const gameEndState: DurakResponse = {
  ...baseState,
  phase: 3,
  gameEndFlag: true,
  loserIdx: 1,
  message: 'ゲーム終了！',
};

beforeEach(() => {
  mockExec.mockResolvedValue(baseState);
  mockPlaySound.mockClear();
});

afterEach(() => {
  localStorage.clear();
});

describe('DurakPage', () => {
  it('CLI reset keeps the selected transfer setting', async () => {
    localStorage.removeItem('cli-mode-durak');
    renderWithProviders(<DurakPage />);
    const toggle = await screen.findByLabelText('ペレヴォード');
    fireEvent.click(toggle);
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', undefined, undefined, {
        ...defaultConfig,
        transferEnabled: true,
      }),
    );
  });
  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<DurakPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset command on mount', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, defaultConfig));
  });

  it('announces CPU actions in a polite live region', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      cpuActions: [{ playerIdx: 1, actionType: 0, card: null, attackIdx: -1 }],
    });
    renderWithProviders(<DurakPage />);
    const log = await screen.findByTestId('durak-cpu-actions');
    expect(log).toHaveAttribute('aria-live', 'polite');
    expect(log).toHaveAttribute('role', 'status');
  });

  it('shows cards and the zero-based attack index in CPU action logs', async () => {
    mockExec.mockResolvedValue({
      ...baseState,
      cpuActions: [
        { playerIdx: 1, actionType: 0, card: { design: 'SPADE', value: 1 }, attackIdx: -1 },
        { playerIdx: 2, actionType: 1, card: { design: 'HEART', value: 11 }, attackIdx: 0 },
        { playerIdx: 3, actionType: 4, card: { design: 'DIAMOND', value: 10 }, attackIdx: -1 },
        { playerIdx: 1, actionType: 2, card: null, attackIdx: -1 },
      ],
    });
    renderWithProviders(<DurakPage />);

    const log = await screen.findByTestId('durak-cpu-actions');
    expect(log).toHaveTextContent('CPU 1: 攻撃: ♠ A');
    expect(log).toHaveTextContent('CPU 2: 防御: ♥ J（攻撃 0）');
    expect(log).toHaveTextContent('CPU 3: 転送: ♦ 10');
    expect(log).toHaveTextContent('CPU 1: パス');
  });

  it('renders CPU player areas', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => {
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
      expect(screen.getByText('CPU 2')).toBeInTheDocument();
      expect(screen.getByText('CPU 3')).toBeInTheDocument();
    });
  });

  it('renders trump info', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByText(/切り札/)).toBeInTheDocument());
  });

  it('shows human player hand cards', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => {
      expect(screen.getByAltText('♠ A')).toBeInTheDocument();
      expect(screen.getByAltText('♥ J')).toBeInTheDocument();
    });
  });

  it('labels hand card buttons with cardAlt and tracks selection via aria-pressed', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ A' })).toBeInTheDocument());

    const aceBtn = screen.getByRole('button', { name: '♠ A' });
    const jackBtn = screen.getByRole('button', { name: '♥ J' });
    expect(aceBtn).toHaveAttribute('aria-pressed', 'false');
    expect(jackBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(aceBtn);
    expect(aceBtn).toHaveAttribute('aria-pressed', 'true');
    expect(jackBtn).toHaveAttribute('aria-pressed', 'false');

    // Clicking again deselects.
    fireEvent.click(aceBtn);
    expect(aceBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the selected hand card beside the action buttons and updates or clears it', async () => {
    renderWithProviders(<DurakPage />);
    const aceBtn = await screen.findByRole('button', { name: '♠ A' });
    const jackBtn = screen.getByRole('button', { name: '♥ J' });

    expect(screen.queryByTestId('durak-selected-card')).not.toBeInTheDocument();

    fireEvent.click(aceBtn);
    expect(await screen.findByTestId('durak-selected-card')).toHaveTextContent('選択中: ♠ A');

    fireEvent.click(jackBtn);
    expect(screen.getByTestId('durak-selected-card')).toHaveTextContent('選択中: ♥ J');

    fireEvent.click(jackBtn);
    expect(screen.queryByTestId('durak-selected-card')).not.toBeInTheDocument();
  });

  it('shows attack button when human is attacker in attack phase', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '攻撃' })).toBeInTheDocument());
  });

  it('shows pass button when table has pairs and human is attacker', async () => {
    const stateWithPairs: DurakResponse = {
      ...baseState,
      tablePairs: [{ attack: { design: 'SPADE', value: 7 }, defense: { design: 'HEART', value: 8 } }],
    };
    mockExec.mockResolvedValue(stateWithPairs);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'パス' })).toBeInTheDocument());
  });

  it('shows defend and take buttons in defend phase', async () => {
    mockExec.mockResolvedValue(defendPhaseState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '防御' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '引き取り' })).toBeInTheDocument();
    });
  });

  it('calls attack on attack button click', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    // Select a card first
    fireEvent.click(screen.getByAltText('♠ A'));
    // Click attack
    fireEvent.click(screen.getByRole('button', { name: '攻撃' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('attack', 0));
  });

  it('runs the selected-card attack shortcut and advertises it', async () => {
    renderWithProviders(<DurakPage />);
    const card = await screen.findByRole('button', { name: '♠ A' });
    fireEvent.click(card);
    fireEvent.click(screen.getByText('キーボードショートカット'));
    expect(screen.getByTestId('durak-kbd-shortcuts')).toHaveTextContent('a');
    expect(screen.getByTestId('durak-kbd-shortcuts')).toHaveTextContent('攻撃する');
    expect(screen.getByTestId('durak-kbd-shortcuts')).not.toHaveTextContent('カードを出す');
    mockExec.mockClear();

    fireEvent.keyDown(document, { key: 'a' });

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('attack', 0));
  });

  it('calls pass on pass button click', async () => {
    const stateWithPairs: DurakResponse = {
      ...baseState,
      tablePairs: [{ attack: { design: 'SPADE', value: 7 }, defense: { design: 'HEART', value: 8 } }],
    };
    mockExec.mockResolvedValue(stateWithPairs);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'パス' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('shows game end message', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！')).toBeInTheDocument());
  });

  it('hides attack/defend buttons at game end', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '攻撃' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '防御' })).not.toBeInTheDocument();
  });

  it('shows sort buttons when game is not ended', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'スート順' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '値順' })).toBeInTheDocument();
    });
  });

  it('calls sort on sort button click', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '値順' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '値順' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('sort', undefined, undefined, undefined, 1));
  });

  it('does not show win celebration when human is the loser', async () => {
    const humanLosesState: DurakResponse = {
      ...gameEndState,
      loserIdx: 0,
    };
    mockExec.mockResolvedValue(humanLosesState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！')).toBeInTheDocument());
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('does not show win celebration on draw (loserIdx -1)', async () => {
    const drawState: DurakResponse = {
      ...gameEndState,
      loserIdx: -1,
    };
    mockExec.mockResolvedValue(drawState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByText('ゲーム終了！')).toBeInTheDocument());
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('shows CLI toggle button', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: /CLI/i })).toBeInTheDocument());
  });

  it('switches to CLI terminal on toggle click', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => screen.getByRole('button', { name: /CLI/i }));
    fireEvent.click(screen.getByRole('button', { name: /CLI/i }));
    expect(screen.queryByRole('button', { name: '攻撃' })).not.toBeInTheDocument();
  });

  it('renders hint toggle checkbox', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '攻撃' })).toBeInTheDocument());
    // The SettingsPanel renders the hint checkbox with id="frontendHint"
    expect(screen.getByRole('checkbox', { name: 'ヒント表示' })).toBeInTheDocument();
  });

  it('shows HintTooltip when hint is enabled on attack turn', async () => {
    localStorage.setItem('hint_enabled_durak', 'true');
    // baseState: human is attacker (attackerIdx=0), phase=0 (ATTACK), hand has non-trump cards
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('hint-tooltip')).toBeInTheDocument());
  });

  it('marks an undefended attack and pulses when human is defender', async () => {
    mockExec.mockResolvedValue(defendPhaseState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('dk-pair-0')).toBeInTheDocument());
    const attack = screen.getByTestId('dk-attack-0');
    expect(attack).toHaveAttribute('data-undefended', 'true');
    expect(attack.className).toContain('animate-pulse');
    expect(screen.queryByTestId('dk-defense-0')).not.toBeInTheDocument();
    // ARIA label includes suit + rank so screen readers convey "Undefended attack: ♣ 7".
    expect(screen.getByTestId('dk-pair-0')).toHaveAttribute('aria-label', '未防御の攻撃: ♣ 7');
  });

  it('exposes the selected defense target and updates it when selection moves or clears', async () => {
    mockExec.mockResolvedValue({
      ...defendPhaseState,
      tablePairs: [
        { attack: { design: 'CLOVER', value: 7 }, defense: null },
        { attack: { design: 'SPADE', value: 8 }, defense: null },
      ],
    });
    renderWithProviders(<DurakPage />);

    const firstAttack = await screen.findByTestId('dk-pair-0');
    const secondAttack = screen.getByTestId('dk-pair-1');
    expect(firstAttack).toHaveAttribute('aria-pressed', 'false');
    expect(secondAttack).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(firstAttack);
    expect(firstAttack).toHaveAttribute('aria-pressed', 'true');
    expect(secondAttack).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(secondAttack);
    expect(firstAttack).toHaveAttribute('aria-pressed', 'false');
    expect(secondAttack).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(secondAttack);
    expect(firstAttack).toHaveAttribute('aria-pressed', 'false');
    expect(secondAttack).toHaveAttribute('aria-pressed', 'false');
  });

  it('does not pulse an undefended attack when the human is not the defender', async () => {
    // baseState: human is attacker (defenderIdx=1), so undefended attacks should NOT pulse.
    mockExec.mockResolvedValue({
      ...baseState,
      tablePairs: [{ attack: { design: 'CLOVER', value: 7 }, defense: null }],
    });
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('dk-attack-0')).toBeInTheDocument());
    const attack = screen.getByTestId('dk-attack-0');
    expect(attack).toHaveAttribute('data-undefended', 'true');
    expect(attack.className).not.toContain('animate-pulse');
  });

  it('renders a stacked defense card and no pulse when the pair is defended', async () => {
    mockExec.mockResolvedValue({
      ...defendPhaseState,
      defenderIdx: 1,
      tablePairs: [{ attack: { design: 'CLOVER', value: 7 }, defense: { design: 'HEART', value: 9 } }],
    });
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('dk-pair-0')).toBeInTheDocument());
    expect(screen.getByTestId('dk-defense-0')).toBeInTheDocument();
    const attack = screen.getByTestId('dk-attack-0');
    expect(attack).toHaveAttribute('data-undefended', 'false');
    expect(attack.className).not.toContain('animate-pulse');
    // Defended ARIA label names both attack and defense cards.
    expect(screen.getByTestId('dk-pair-0')).toHaveAttribute('aria-label', '防御済みペア: ♣ 7 を ♥ 9 で防御');
  });

  it('plays a card-place sound when attacking', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByAltText('♠ A')).toBeInTheDocument());
    fireEvent.click(screen.getByAltText('♠ A'));
    fireEvent.click(screen.getByRole('button', { name: '攻撃' }));
    // The central tap plays after the exec resolves, so await it.
    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('cardPlace'));
  });

  it('plays a card-place sound when defending', async () => {
    mockExec.mockResolvedValue(defendPhaseState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '防御' })).toBeInTheDocument());
    // Select a hand card and a table pair so the defend button is enabled.
    fireEvent.click(screen.getByAltText('♠ A'));
    fireEvent.click(screen.getByTestId('dk-pair-0'));
    fireEvent.click(screen.getByRole('button', { name: '防御' }));
    // The central tap plays after the exec resolves, so await it.
    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('cardPlace'));
  });

  it('plays an error buzz when taking the table (disadvantageous action)', async () => {
    mockExec.mockResolvedValue(defendPhaseState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '引き取り' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '引き取り' }));
    expect(mockPlaySound).toHaveBeenCalledWith('errorBuzz');
  });

  it('plays a win fanfare when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('win-celebration')).toBeInTheDocument());
    await waitFor(() => expect(mockPlaySound).toHaveBeenCalledWith('winFanfare'));
  });

  it('shows 次のゲーム at game-end and fires reset directly (no confirm)', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のゲーム' })).toBeInTheDocument());

    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, defaultConfig));
    expect(screen.queryByRole('button', { name: '確認' })).not.toBeInTheDocument();
  });

  // **他のトリック系はサーバー計算の理由付きヒントを持つのに、Durak は CUI に
  // hint コマンドすら無く、Web もクライアント完結の簡易ヒューリスティックだけ
  // だった (#4740)。**
  it('fetches a server hint and shows the recommended card with its reason', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('durak-hint-button')).toBeInTheDocument());

    mockExec.mockResolvedValueOnce({ ...baseState, hint: { cardIndex: 1, reason: 'attack_weakest' } });
    fireEvent.click(screen.getByTestId('durak-hint-button'));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('hint'));
    const shown = await screen.findByTestId('durak-server-hint');
    expect(shown).toHaveTextContent('1');
    expect(shown).toHaveTextContent('最弱の非切り札で攻める');
  });

  // **「引き取る」も助言のうち。**カードを勧められない局面で黙ると、手が無いのか
  // 判断が付かない。cardIndex が無い分岐を踏む。
  it('advises picking the cards up when nothing beats the attack', async () => {
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('durak-hint-button')).toBeInTheDocument());

    mockExec.mockResolvedValueOnce({ ...baseState, hint: { takeCards: true, reason: 'take_cannot_beat' } });
    fireEvent.click(screen.getByTestId('durak-hint-button'));

    const shown = await screen.findByTestId('durak-server-hint');
    expect(shown).toHaveTextContent('返せる札が無い');
  });

  it('shows no server hint before the button is pressed', async () => {
    renderWithProviders(<DurakPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('durak-server-hint')).not.toBeInTheDocument();
  });
});

// #5524: CUI は上がった相手の手札欄を「上がり」に差し替えるのに、Web は
// カード枚数を出すだけで、勝ち抜けた CPU と対局中の CPU の区別が付かなかった。
describe('DurakPage finished players', () => {
  it('badges the CPU that has gone out, and only that one', async () => {
    const players = baseState.players.map((p) => ({ ...p }));
    players[1] = { ...players[1], isFinished: true, cardCount: 0 };
    mockExec.mockResolvedValue({ ...baseState, players });
    renderWithProviders(<DurakPage />);

    const finished = await screen.findByTestId('cpu-finished-1');
    expect(finished).toHaveTextContent('上がり');
    expect(screen.queryByTestId('cpu-finished-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cpu-finished-3')).not.toBeInTheDocument();
  });

  // **枚数の 0 では代用できない。**配り直しの直前など、まだ抜けていないのに
  // 0 枚の瞬間がある。
  it('does not badge a player who merely has no cards yet', async () => {
    const players = baseState.players.map((p) => ({ ...p }));
    players[2] = { ...players[2], cardCount: 0 };
    mockExec.mockResolvedValue({ ...baseState, players });
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(screen.queryByTestId('cpu-finished-2')).not.toBeInTheDocument();
  });
});

describe('DurakPage transfer (perevod)', () => {
  beforeEach(() => {
    localStorage.clear();
    mockExec.mockResolvedValue(baseState);
    mockPlaySound.mockClear();
  });

  const transferableState: DurakResponse = {
    ...defendPhaseState,
    config: { ...defaultConfig, transferEnabled: true },
  };

  const transferBtn = () => screen.queryByRole('button', { name: '転送' });

  it('offers the transfer button to the defender before anything is defended', async () => {
    mockExec.mockResolvedValue(transferableState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(transferBtn()).toBeInTheDocument());
  });

  it('hides the transfer button when the setting is off', async () => {
    // 既定は無効。設定を切ったままボタンが出ると、押しても必ず断られる。
    mockExec.mockResolvedValue({ ...defendPhaseState, config: { ...defaultConfig, transferEnabled: false } });
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(transferBtn()).not.toBeInTheDocument();
  });

  it('hides the transfer button once an attack has been defended', async () => {
    // 1 枚でも防御済みなら転送はできない (ドメインが拒否する)。
    mockExec.mockResolvedValue({
      ...transferableState,
      tablePairs: [{ attack: { design: 'CLOVER', value: 7 }, defense: { design: 'HEART', value: 8 } }],
    });
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    expect(transferBtn()).not.toBeInTheDocument();
  });

  it('sends the selected card index with the transfer command', async () => {
    mockExec.mockResolvedValue(transferableState);
    renderWithProviders(<DurakPage />);
    await waitFor(() => expect(transferBtn()).toBeInTheDocument());

    // 選択前は押せない。押しても無反応、では理由が伝わらない。
    expect(transferBtn()).toBeDisabled();

    // 手札は cardAlt が名前になる (♠ A が index 0、♥ J が index 1)。
    fireEvent.click(screen.getByRole('button', { name: '♥ J' }));
    await waitFor(() => expect(transferBtn()).toBeEnabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(transferableState);
    fireEvent.click(transferBtn() as HTMLElement);
    // 0 でない番号で確かめる。0 だと渡していない実装でも一致する。
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('transfer', 1));
  });
});

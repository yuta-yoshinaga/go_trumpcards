import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tichuApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { TichuPlayerData, TichuResponse } from '../types/card';
import { formatTichuState, TichuPage } from './TichuPage';

vi.mock('../api/gameApi', () => ({
  tichuApi: { exec: vi.fn() },
  actionLogApi: { tichu: vi.fn() },
}));

const mockExec = vi.mocked(tichuApi.exec);

function player(overrides: Partial<TichuPlayerData>): TichuPlayerData {
  return {
    id: 0,
    isHuman: false,
    isFinished: false,
    team: 0,
    rank: 0,
    declType: 0,
    cardCount: 14,
    cards: [],
    ...overrides,
  };
}

function makeState(overrides: Partial<TichuResponse> = {}): TichuResponse {
  return {
    players: [
      player({ id: 0, isHuman: true, team: 0 }),
      player({ id: 1, team: 1 }),
      player({ id: 2, team: 0 }),
      player({ id: 3, team: 1 }),
    ],
    phase: 'play',
    currentTurn: 0,
    tableCards: [],
    tableCombo: '',
    lastPlayIdx: -1,
    startLeader: 0,
    finishOrder: [],
    scores: [0, 0],
    isOneTwo: false,
    bombCount: 0,
    gameEndFlag: false,
    config: { cpuDifficulty: 0 },
    cpuActions: [],
    humanAction: null,
    message: '',
    ...overrides,
  } as TichuResponse;
}

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(makeState());
});

afterEach(() => localStorage.removeItem('cli-mode-tichu'));

describe('TichuPage', () => {
  it('keeps GUI and CLI difficulty in sync on reset', async () => {
    localStorage.removeItem('cli-mode-tichu');
    renderWithProviders(<TichuPage />);
    fireEvent.click(await screen.findByText('設定'));
    fireEvent.change(screen.getByLabelText('CPUの難易度'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    const send = (command: string) => {
      fireEvent.change(input, { target: { value: command } });
      fireEvent.keyDown(input, { key: 'Enter' });
    };
    mockExec.mockClear();
    send('reset');
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith({ command: 'reset', config: { cpuDifficulty: 1 } }));
    mockExec.mockClear();
    send('sd 2');
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith({ command: 'reset', config: { cpuDifficulty: 2 } }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockExec.mockClear();
    send('reset');
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith({ command: 'reset', config: { cpuDifficulty: 2 } }));
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(screen.getByLabelText('CPUの難易度')).toHaveValue('2');
  });
  it('shows each CPU play and pass with the acting player and cards', async () => {
    mockExec.mockResolvedValue(
      makeState({
        cpuActions: [
          { playerIdx: 1, playedCards: [{ design: 'HEART', value: 7 }], declType: 0, isPass: false },
          { playerIdx: 2, playedCards: null, declType: 0, isPass: true },
          { playerIdx: 3, playedCards: null, declType: 0, isPass: false },
        ],
      }),
    );

    renderWithProviders(<TichuPage />);

    expect(await screen.findByRole('region', { name: 'CPUの応手' })).toHaveTextContent('CPU 1: ♥ 7 を出しました');
    expect(screen.getByRole('region', { name: 'CPUの応手' })).toHaveTextContent('CPU 2: パスしました');
    expect(screen.getByRole('region', { name: 'CPUの応手' })).toHaveTextContent(/CPU 3:.*を出しました/);
  });

  it('does not show CPU responses when there are none', async () => {
    mockExec.mockResolvedValue(makeState({ cpuActions: [] }));

    renderWithProviders(<TichuPage />);

    await screen.findByRole('button', { name: '出す' });
    expect(screen.queryByRole('region', { name: 'CPUの応手' })).not.toBeInTheDocument();
  });

  it('renders skeleton before first API response', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<TichuPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    expect(screen.queryByText('loading', { exact: true })).not.toBeInTheDocument();
  });

  it('calls reset command on mount', async () => {
    renderWithProviders(<TichuPage />);
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'reset' }));
    });
  });

  it('exposes each hand card selection state while keeping its card name', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'SPADE', value: 9 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    const card = container.querySelector('[data-tutorial="tichu-hand"] button');
    if (!card) throw new Error('Expected a hand card');
    const cardName = card.getAttribute('aria-label');

    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(cardName).toBeTruthy();
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(card).toHaveAttribute('aria-label', cardName);
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(card).toHaveAttribute('aria-label', cardName);
  });

  it('changing CPU difficulty in settings resets with the new config', async () => {
    renderWithProviders(<TichuPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'reset' })));
    fireEvent.click(screen.getByText('設定')); // open the collapsed settings panel
    fireEvent.change(screen.getByLabelText('CPUの難易度'), { target: { value: '2' } });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith(
        expect.objectContaining({ command: 'reset', config: { cpuDifficulty: 2 } }),
      ),
    );
  });

  it('toggles the hint setting from the settings panel', async () => {
    renderWithProviders(<TichuPage />);
    await screen.findByText('設定');
    fireEvent.click(screen.getByText('設定'));
    const hintToggle = screen.getByLabelText('ヒント表示');
    expect(hintToggle).not.toBeChecked();
    fireEvent.click(hintToggle);
    expect(hintToggle).toBeChecked();
  });

  it('renders CPU player areas and declaration labels after load', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({ id: 0, isHuman: true, team: 0 }),
          player({ id: 1, team: 1, declType: 1 }),
          player({ id: 2, team: 0, declType: 2 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    renderWithProviders(<TichuPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1/)).toBeInTheDocument();
    });
    expect(screen.getByText(/14\s*枚\s*·\s*ティチュー/)).toBeInTheDocument();
    expect(screen.getByText(/グランドティチュー/)).toBeInTheDocument();
  });

  it('shows the current table play owner and team, then clears it when the table resets', async () => {
    mockExec
      .mockResolvedValueOnce(
        makeState({
          tableCards: [{ design: 'HEART', value: 7 }],
          tableCombo: 'single',
          lastPlayIdx: 1,
        }),
      )
      .mockResolvedValueOnce(makeState({ tableCards: [], tableCombo: '', lastPlayIdx: -1 }));
    renderWithProviders(<TichuPage />);
    expect(await screen.findByTestId('tichu-table-owner')).toHaveTextContent('CPU 1');
    expect(screen.getByTestId('tichu-table-owner')).toHaveTextContent('チーム 1');
    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'p', indices: [] })));
    await waitFor(() => expect(screen.queryByTestId('tichu-table-owner')).not.toBeInTheDocument());
  });

  it('play phase: shows the human Tichu declaration badge', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({ id: 0, isHuman: true, declType: 1 }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    renderWithProviders(<TichuPage />);
    expect(await screen.findByTestId('tichu-declaration-badge')).toHaveTextContent('ティチュー');
  });

  it('play phase: shows the human Grand Tichu declaration badge', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({ id: 0, isHuman: true, declType: 2 }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    renderWithProviders(<TichuPage />);
    expect(await screen.findByTestId('tichu-declaration-badge')).toHaveTextContent('グランドティチュー');
  });

  it('play phase: hides the human declaration badge when no declaration was made', async () => {
    renderWithProviders(<TichuPage />);
    await screen.findByTestId('tichu-score-bar');
    expect(screen.queryByTestId('tichu-declaration-badge')).not.toBeInTheDocument();
  });

  it('declaration phase: all three buttons dispatch declare', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 'declare',
        currentTurn: 0,
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'SPADE', value: 9 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByTestId('tichu-score-bar');
    const handCard = container.querySelector('[data-tutorial="tichu-hand"] button');
    if (!handCard) throw new Error('Expected a hand card');
    expect(handCard).toBeDisabled();
    expect(handCard).not.toHaveAttribute('aria-disabled');
    fireEvent.click(await screen.findByRole('button', { name: '宣言しない' }));
    fireEvent.click(screen.getByRole('button', { name: 'ティチュー宣言' }));
    fireEvent.click(screen.getByRole('button', { name: 'グランド宣言' }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'declare', declType: 0 }));
    });
    expect(mockExec).toHaveBeenCalledTimes(2);
  });

  it('play phase: selecting a card enables Play, and Pass is shown when following', async () => {
    mockExec.mockResolvedValue(
      makeState({
        tableCards: [{ design: 'HEART', value: 7 }],
        tableCombo: 'single',
        lastPlayIdx: 1,
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 2,
            cards: [
              { design: 'SPADE', value: 9 },
              { design: 'CLOVER', value: 5 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    const playBtn = await screen.findByRole('button', { name: '出す' });
    expect(playBtn).toHaveAttribute('aria-disabled', 'true');

    const cardBtn = container.querySelector('[data-tutorial="tichu-hand"] button');
    expect(cardBtn).not.toBeNull();
    fireEvent.click(cardBtn as Element);
    expect(screen.getByRole('button', { name: '出す' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'p' }));
    });

    fireEvent.click(screen.getByRole('button', { name: 'パス' }));
    await waitFor(() => {
      expect(mockExec).toHaveBeenCalledWith(expect.objectContaining({ command: 'p', indices: [] }));
    });
  });

  it('locks declaration controls during a request and unlocks them after completion', async () => {
    let resolve!: (state: TichuResponse) => void;
    mockExec
      .mockResolvedValueOnce(makeState({ phase: 'declare', currentTurn: 0 }))
      .mockReturnValueOnce(
        new Promise((r) => {
          resolve = r;
        }),
      )
      .mockResolvedValueOnce(makeState({ phase: 'declare', currentTurn: 0 }));
    renderWithProviders(<TichuPage />);
    const noDeclare = await screen.findByRole('button', { name: '宣言しない' });
    fireEvent.click(noDeclare);
    await waitFor(() => expect(mockExec).toHaveBeenCalledTimes(2));
    const declarations = [
      noDeclare,
      screen.getByRole('button', { name: 'ティチュー宣言' }),
      screen.getByRole('button', { name: 'グランド宣言' }),
    ];
    expect(declarations.every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true);
    fireEvent.click(noDeclare);
    expect(mockExec).toHaveBeenCalledTimes(2);

    await act(async () => resolve(makeState({ phase: 'declare', currentTurn: 0 })));
    expect(noDeclare).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(noDeclare);
    await waitFor(() => expect(mockExec).toHaveBeenCalledTimes(3));
  });

  it('locks hand selection, play, and pass during a request', async () => {
    let resolve!: (state: TichuResponse) => void;
    mockExec
      .mockResolvedValueOnce(
        makeState({
          tableCards: [{ design: 'HEART', value: 7 }],
          players: [
            player({ id: 0, isHuman: true, cards: [{ design: 'SPADE', value: 9 }] }),
            player({ id: 1, team: 1 }),
            player({ id: 2, team: 0 }),
            player({ id: 3, team: 1 }),
          ],
        }),
      )
      .mockReturnValueOnce(
        new Promise((r) => {
          resolve = r;
        }),
      );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    const card = container.querySelector('[data-tutorial="tichu-hand"] button');
    if (!card) throw new Error('Expected a hand card');
    const pass = screen.getByRole('button', { name: 'パス' });
    fireEvent.click(pass);
    await waitFor(() => expect(mockExec).toHaveBeenCalledTimes(2));
    const play = screen.getByRole('button', { name: '出す' });
    expect(card).not.toBeDisabled();
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(play).toHaveAttribute('aria-disabled', 'true');
    expect(pass).toHaveAttribute('aria-disabled', 'true');
    const pressed = card.getAttribute('aria-pressed');
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', pressed);
    fireEvent.click(play);
    fireEvent.click(pass);
    expect(mockExec).toHaveBeenCalledTimes(2);

    await act(async () => resolve(makeState({ tableCards: [{ design: 'HEART', value: 7 }] })));
    expect(screen.getByRole('button', { name: 'パス' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('play phase: marks the cards that form a bomb with a badge and aria-label', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 5,
            // Four sevens (a four-of-a-kind bomb) + a lone nine.
            cards: [
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
              { design: 'CLOVER', value: 7 },
              { design: 'DIAMOND', value: 7 },
              { design: 'SPADE', value: 9 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    renderWithProviders(<TichuPage />);
    await waitFor(() => expect(screen.getByTestId('tichu-bomb-badge-0')).toBeInTheDocument());
    expect(screen.getByTestId('tichu-bomb-badge-0')).toHaveClass('bg-ds-error', 'text-white');
    // All four sevens are badged; the nine is not.
    expect(screen.getByTestId('tichu-bomb-badge-3')).toBeInTheDocument();
    expect(screen.queryByTestId('tichu-bomb-badge-4')).not.toBeInTheDocument();
    // A bomb card's accessible name flags the bomb.
    expect(screen.getByRole('button', { name: '♠ 7（ボム構成カード）' })).toBeInTheDocument();
  });

  it('declare phase: bomb cards are badged in the hand too', async () => {
    mockExec.mockResolvedValue(
      makeState({
        phase: 'declare',
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 4,
            cards: [
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
              { design: 'CLOVER', value: 7 },
              { design: 'DIAMOND', value: 7 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    renderWithProviders(<TichuPage />);
    await waitFor(() => expect(screen.getByTestId('tichu-bomb-badge-0')).toBeInTheDocument());
  });

  it('play phase: shows the live team-score bar with the human team highlighted', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 'play', scores: [30, 70] }));
    renderWithProviders(<TichuPage />);
    const bar = await screen.findByTestId('tichu-score-bar');
    expect(bar).toHaveTextContent(/チームA.*30/);
    expect(bar).toHaveTextContent(/チームB.*70/);
    // Human (P0) is on team A, so Team A is emphasised.
    const teamA = screen.getByText(/チームA.*30/);
    expect(teamA).toHaveClass('text-ds-accent');
    expect(teamA).toHaveTextContent('チームA (P0/P2)');
  });

  it('formatTichuState localizes an end-of-game message for the CLI', async () => {
    const state = makeState({
      phase: 'end',
      gameEndFlag: true,
      message: '',
      messageCode: 'tichu.result.summary',
      messageParams: { winnerKey: 'tichu.teamA', scoreA: '10', scoreB: '5' },
    });

    await i18n.changeLanguage('ja');
    const japanese = formatTichuState(state);
    expect(japanese).toContain('チームA');
    expect(japanese).not.toContain('Team A');

    await i18n.changeLanguage('en');
    const english = formatTichuState(state);
    expect(english).toContain('Team A');
    expect(english).not.toContain('チームA');

    await i18n.changeLanguage('ja');
  });

  it('end phase: hides the live score bar (only the result block shows scores)', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 'end', gameEndFlag: true, scores: [100, 0] }));
    renderWithProviders(<TichuPage />);
    await waitFor(() => expect(screen.getByText(/あなたのチームの勝利/)).toBeInTheDocument());
    expect(screen.queryByTestId('tichu-score-bar')).not.toBeInTheDocument();
  });

  it('end phase: shows team scores, the win banner, and the one-two note', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 'end', gameEndFlag: true, isOneTwo: true, scores: [200, -100] }));
    renderWithProviders(<TichuPage />);
    await waitFor(() => {
      expect(screen.getByText(/チームA/)).toBeInTheDocument();
    });
    expect(screen.getByText(/チームB/)).toBeInTheDocument();
    expect(screen.getByText(/あなたのチームの勝利/)).toBeInTheDocument();
    expect(screen.getByText(/ワンツー/)).toBeInTheDocument();
  });

  it('end phase: shows the losing banner when opponents win', async () => {
    mockExec.mockResolvedValue(makeState({ phase: 'end', gameEndFlag: true, scores: [0, 100] }));
    renderWithProviders(<TichuPage />);
    await waitFor(() => {
      expect(screen.getByText(/相手チームの勝利/)).toBeInTheDocument();
    });
  });

  it('play phase: previews the combo type for a valid selection and warns on an invalid one', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 3,
            cards: [
              { design: 'SPADE', value: 9 },
              { design: 'HEART', value: 9 },
              { design: 'CLOVER', value: 8 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    const cards = container.querySelectorAll('[data-tutorial="tichu-hand"] button');

    // Select the two nines -> a pair.
    fireEvent.click(cards[0]);
    fireEvent.click(cards[1]);
    const preview = screen.getByTestId('tichu-combo-preview');
    expect(preview).toHaveTextContent('ペア');

    // Swap the second nine for the eight -> no legal combo, warning shown.
    fireEvent.click(cards[1]);
    fireEvent.click(cards[2]);
    expect(screen.getByTestId('tichu-combo-invalid')).toBeInTheDocument();
    // The Play button stays enabled — the warning is additive, the backend decides.
    expect(screen.getByRole('button', { name: '出す' })).toBeEnabled();
  });

  it('previews whether a selected play beats the table and omits comparison on lead', async () => {
    mockExec.mockResolvedValue(
      makeState({
        tableCards: [{ design: 'SPADE', value: 8 }],
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'HEART', value: 9 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    fireEvent.click(container.querySelector('[data-tutorial="tichu-hand"] button') as HTMLElement);
    expect(screen.getByTestId('tichu-combo-comparison')).toHaveTextContent('場の役に勝てます');
    mockExec.mockResolvedValue(
      makeState({
        tableCards: [],
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'HEART', value: 9 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    cleanup();
    const { container: leadContainer } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    fireEvent.click(leadContainer.querySelector('[data-tutorial="tichu-hand"] button') as HTMLElement);
    expect(screen.queryByTestId('tichu-combo-comparison')).not.toBeInTheDocument();
  });

  it('omits comparison when the table is a Phoenix single with unknown rank', async () => {
    mockExec.mockResolvedValue(
      makeState({
        tableCards: [{ design: 'JOKER', value: 3 }],
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'SPADE', value: 1 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    fireEvent.click(container.querySelector('[data-tutorial="tichu-hand"] button') as HTMLElement);
    expect(screen.queryByTestId('tichu-combo-comparison')).not.toBeInTheDocument();
  });

  it('shows the incomparable message when the selected combo has a different type', async () => {
    mockExec.mockResolvedValue(
      makeState({
        tableCards: [
          { design: 'SPADE', value: 9 },
          { design: 'HEART', value: 9 },
        ],
        players: [
          player({ id: 0, isHuman: true, cards: [{ design: 'SPADE', value: 1 }] }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    fireEvent.click(container.querySelector('[data-tutorial="tichu-hand"] button') as HTMLElement);
    expect(screen.getByTestId('tichu-combo-comparison')).toHaveTextContent('場の役と比較できません');
  });

  it('play phase: previews a full house for a 3+2 selection', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 5,
            cards: [
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
              { design: 'CLOVER', value: 7 },
              { design: 'SPADE', value: 4 },
              { design: 'HEART', value: 4 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    // The hand div also holds the Play button; only the first five buttons are cards.
    const cards = container.querySelectorAll('[data-tutorial="tichu-hand"] button');
    for (let i = 0; i < 5; i++) fireEvent.click(cards[i]);
    expect(screen.getByTestId('tichu-combo-preview')).toHaveTextContent('フルハウス');
  });

  it('play phase: previews dog note when dog card is selected and not for other combos', async () => {
    mockExec.mockResolvedValue(
      makeState({
        players: [
          player({
            id: 0,
            isHuman: true,
            team: 0,
            cardCount: 3,
            cards: [
              { design: 'JOKER', value: 2 }, // Dog card
              { design: 'SPADE', value: 7 },
              { design: 'HEART', value: 7 },
            ],
          }),
          player({ id: 1, team: 1 }),
          player({ id: 2, team: 0 }),
          player({ id: 3, team: 1 }),
        ],
      }),
    );
    const { container } = renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    const cards = container.querySelectorAll('[data-tutorial="tichu-hand"] button');

    // 1. Select the Dog card -> combo preview has dog and dog note
    fireEvent.click(cards[0]);
    const preview = screen.getByTestId('tichu-combo-preview');
    expect(preview).toHaveTextContent('犬');
    expect(screen.getByTestId('tichu-dog-note')).toBeInTheDocument();
    expect(screen.getByTestId('tichu-dog-note')).toHaveTextContent('出すとリード権がパートナーに移ります');

    // Deselect the Dog card
    fireEvent.click(cards[0]);
    expect(screen.queryByTestId('tichu-dog-note')).not.toBeInTheDocument();

    // 2. Select the pair of 7s -> combo preview has pair but NO dog note
    fireEvent.click(cards[1]);
    fireEvent.click(cards[2]);
    expect(screen.getByTestId('tichu-combo-preview')).toHaveTextContent('ペア');
    expect(screen.queryByTestId('tichu-dog-note')).not.toBeInTheDocument();
  });

  // **なぜ手番が対面に飛んだのか、画面のどこにも書かれていなかった (#6431)。**
  // 席の名前を Go 側で埋めていないことを、ここで解決した文言まで見て固定する。
  it('explains that the dog moved the lead, resolved in the page locale', async () => {
    mockExec.mockResolvedValue(
      makeState({ messageCode: 'tichu.dogLeadPassedByYou', messageParams: { to: '2' }, message: 'raw' }),
    );
    renderWithProviders(<TichuPage />);
    const box = await screen.findByText(/リード権/);
    expect(box).toHaveTextContent('あなたが犬を出したため');
    expect(box).toHaveTextContent('CPU 2');
    expect(box.textContent).not.toContain('{{');
  });

  it('says nothing about the dog on an ordinary message', async () => {
    mockExec.mockResolvedValue(makeState({ messageCode: undefined, message: '' }));
    renderWithProviders(<TichuPage />);
    await screen.findByRole('button', { name: '出す' });
    expect(screen.queryByText(/リード権/)).not.toBeInTheDocument();
  });

  it('toggles CLI mode', async () => {
    renderWithProviders(<TichuPage />);
    await waitFor(() => expect(screen.getByText(/CPU 1/)).toBeInTheDocument());
    const cliToggle = screen.getByRole('button', { name: /CLI/i });
    fireEvent.click(cliToggle);
    // toggling hides the GUI CPU areas in favour of the CLI terminal
    await waitFor(() => expect(screen.queryByText(/CPU 1/)).not.toBeInTheDocument());
  });
});

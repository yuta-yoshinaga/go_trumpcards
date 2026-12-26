import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cirullaApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeCirullaState } from '../test/stateFactories';
import { CirullaPage } from './CirullaPage';

vi.mock('../api/gameApi', () => ({
  cirullaApi: { exec: vi.fn() },
  actionLogApi: { cirulla: vi.fn() },
}));

const mockExec = vi.mocked(cirullaApi.exec);

const playState = makeCirullaState();

/** Selects the human's card at the given hand index. */
async function pickHand(idx: number) {
  const cards = await screen.findAllByRole('button', { name: /♠|♥|♦|♣/ });
  fireEvent.click(cards[idx]);
}

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(playState);
});

afterEach(() => localStorage.removeItem('cli-mode-cirulla'));

describe('CirullaPage', () => {
  it('preserves GUI settings on CLI reset and updates the panel after a CLI setting', async () => {
    renderWithProviders(<CirullaPage />);
    await screen.findByTestId('cirulla-table');
    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByLabelText('目標点'), { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 1, targetScore: 21 } }),
    );
    fireEvent.change(prompt, { target: { value: 'sd 2' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2, targetScore: 21 } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByLabelText('CPU難易度')).toHaveValue('2');
  });
  it.each([11, 21, 31, 51])('uses the active %i-point target in the scores tutorial step', async (targetScore) => {
    mockExec.mockResolvedValue(makeCirullaState({ config: { cpuDifficulty: 1, targetScore } }));
    localStorage.removeItem('tutorial_progress_cirulla');
    localStorage.removeItem('tutorial_completed_cirulla');
    renderWithProviders(<CirullaPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'チュートリアル' }));
    fireEvent.click(await screen.findByRole('button', { name: '次へ' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(`${targetScore} 点`));
  });

  it('marks every hand card that has a server-provided capture', async () => {
    renderWithProviders(<CirullaPage />);
    const hand = await screen.findByTestId('cirulla-capture-markers');
    expect(hand.querySelector('[data-testid="card-role-badge-0"]')).toHaveTextContent('取');
    expect(hand.querySelector('[data-testid="card-role-badge-2"]')).toHaveTextContent('取');
    expect(hand.querySelector('[data-testid="card-role-badge-1"]')).not.toBeInTheDocument();
  });

  it('calls reset on mount with the configured target', async () => {
    renderWithProviders(<CirullaPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', { config: { cpuDifficulty: 1, targetScore: 51 } }),
    );
  });

  it('renders CPU difficulty options with localized labels', async () => {
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByRole('option', { name: 'かんたん' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'ふつう' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'むずかしい' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Easy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Normal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Hard' })).not.toBeInTheDocument();
  });

  it('shows the round and the stock', async () => {
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByText('ラウンド 1（51 点勝負）')).toBeInTheDocument();
    expect(screen.getByTestId('cirulla-deck')).toHaveTextContent('30');
    expect(screen.getAllByTestId('cirulla-scope')).toHaveLength(2);
    expect(screen.getAllByTestId('cirulla-scope').every((scope) => scope.classList.contains('whitespace-nowrap'))).toBe(
      true,
    );
  });

  // **場札には番号が要る。** 取る札はこの番号で指す。
  it('numbers the table cards', async () => {
    renderWithProviders(<CirullaPage />);
    const table = await screen.findByTestId('cirulla-table');
    for (const n of ['0', '1', '2', '3']) {
      expect(table).toHaveTextContent(n);
    }
  });

  // **取れる組はサーバが数えたものだけ。** 3 つの規則が絡むので、画面側で
  // 組み直すと必ずずれる。
  it('offers exactly the capture groups the server sent', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(0); // ♠3 → [[2]]
    const box = await screen.findByTestId('cirulla-capture-options');
    expect(box.querySelectorAll('button')).toHaveLength(1);
    expect(screen.getByTestId('cirulla-take-2')).toBeInTheDocument();
  });

  it('highlights the matching table cards while a capture option is hovered', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(2); // ♦A → [[0, 1, 2, 3]]
    const option = await screen.findByTestId('cirulla-take-0-1-2-3');
    const tableCards = [0, 1, 2, 3].map((idx) => screen.getByTestId(`cirulla-table-card-${idx}`));

    fireEvent.mouseEnter(option);
    for (const card of tableCards) expect(card).toHaveClass('ring-2', 'ring-ds-warning');

    fireEvent.mouseLeave(option);
    for (const card of tableCards) expect(card).not.toHaveClass('ring-2');
  });

  it('highlights matching table cards while a capture option is focused and clears on blur', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(2); // ♦A → [[0, 1, 2, 3]]
    const option = await screen.findByTestId('cirulla-take-0-1-2-3');
    const tableCards = [0, 1, 2, 3].map((idx) => screen.getByTestId(`cirulla-table-card-${idx}`));

    fireEvent.focus(option);
    for (const card of tableCards) expect(card).toHaveClass('ring-2', 'ring-ds-warning');

    fireEvent.blur(option);
    for (const card of tableCards) expect(card).not.toHaveClass('ring-2');
  });

  it('clears the table highlight after a hovered capture option is clicked', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(2);
    const option = await screen.findByTestId('cirulla-take-0-1-2-3');
    const tableCards = [0, 1, 2, 3].map((idx) => screen.getByTestId(`cirulla-table-card-${idx}`));

    fireEvent.mouseEnter(option);
    for (const card of tableCards) expect(card).toHaveClass('ring-2', 'ring-ds-warning');

    fireEvent.click(option);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 2, captureIndices: [0, 1, 2, 3] }));
    await waitFor(() => {
      for (const card of tableCards) expect(card).not.toHaveClass('ring-2');
    });
  });

  it('sends the chosen group with the card', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(0);
    fireEvent.click(await screen.findByTestId('cirulla-take-2'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 0, captureIndices: [2] }));
  });

  // **アッソの総取りも 1 つの候補として来る。**
  it('offers the whole table for an ace', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(2); // ♦A → [[0,1,2,3]]
    fireEvent.click(await screen.findByTestId('cirulla-take-0-1-2-3'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 2, captureIndices: [0, 1, 2, 3] }));
  });

  // **取れないときだけ置ける。**
  it('offers lay off only when nothing can be captured', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(1); // ♥5 → []
    expect(await screen.findByTestId('cirulla-lay-off')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('cirulla-lay-off'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 1, captureIndices: undefined }));
  });

  it('does not offer lay off while a capture is available', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(0);
    await screen.findByTestId('cirulla-take-2');
    expect(screen.queryByTestId('cirulla-lay-off')).not.toBeInTheDocument();
  });

  // **配札ボーナスは出た瞬間に見せる。**
  it('surfaces a deal bonus', async () => {
    const base = makeCirullaState();
    mockExec.mockResolvedValue(
      makeCirullaState({ players: base.players.map((p, i) => (i === 0 ? { ...p, lastBonus: 'barsegon' } : p)) }),
    );
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByTestId('cirulla-bonus-0')).toHaveTextContent('バルセゴン');
    expect(screen.queryByTestId('cirulla-bonus-1')).not.toBeInTheDocument();
  });

  it('breaks the round scoring down and advances', async () => {
    mockExec.mockResolvedValue(
      makeCirullaState({
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: {
          lines: [
            { key: 'cards', points: [1, 0] },
            { key: 'denari', points: [0, 0] },
            { key: 'grande', points: [5, 0] },
          ],
          totals: [6, 0],
          sweptDenari: -1,
        },
      }),
    );
    renderWithProviders(<CirullaPage />);
    const box = await screen.findByTestId('cirulla-round-result');
    expect(box).toHaveTextContent('最多枚数');
    expect(box).toHaveTextContent('グランデ');
    // 0 - 0 の項目は並べない。
    expect(box).not.toHaveTextContent('最多デナリ');
    expect(box).toHaveTextContent('ラウンド計: 6 - 0');
    fireEvent.click(screen.getByTestId('cirulla-next-round'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  // **デナリ総取りは即勝ち。** 画面でもそう言う。
  it('calls out a denari sweep', async () => {
    mockExec.mockResolvedValue(
      makeCirullaState({
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: { lines: [{ key: 'denari', points: [1, 0] }], totals: [1, 0], sweptDenari: 0 },
      }),
    );
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByTestId('cirulla-swept-denari')).toBeInTheDocument();
  });

  it('names the winner at the end', async () => {
    mockExec.mockResolvedValue(
      makeCirullaState({ phase: 'gameEnd', gameEndFlag: true, isHumanTurn: false, winnerIdx: 1 }),
    );
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByTestId('cirulla-winner')).toHaveTextContent('CPU 1');
  });

  // ヒントのゲート: 頼んでいないヒントは出さない。
  it('does not render the hint banner unless it was requested', async () => {
    mockExec.mockResolvedValue(
      makeCirullaState({ hintHandIdx: 0, hintCaptureIdxs: [2], hintReason: 'capture', messageCode: '' }),
    );
    renderWithProviders(<CirullaPage />);
    await screen.findByTestId('cirulla-table');
    expect(screen.queryByText(/\[0\]/)).not.toBeInTheDocument();
  });

  it('renders the hint banner once the hint was requested', async () => {
    mockExec.mockResolvedValue(
      makeCirullaState({
        hintHandIdx: 0,
        hintCaptureIdxs: [2],
        hintReason: 'capture',
        messageCode: 'cirulla.hintRequested',
      }),
    );
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByText(/\[0\]/)).toBeInTheDocument();
  });

  // **取り札ボタンの読み上げには場札の実際の名前が要る。**
  // 索引だけの「場の 2 を取る」では、スクリーンリーダー利用者はどの札の組を
  // 取ろうとしているのか分からない (#6628)。
  it('names the captured cards in aria-label of capture buttons', async () => {
    renderWithProviders(<CirullaPage />);
    await pickHand(0); // ♠3 → [[2]] (場の 2 は ♠ 2)
    const btn2 = await screen.findByTestId('cirulla-take-2');

    expect(btn2).toHaveTextContent('場の 2（♠ 2）を取る');
    // aria-label には実際のカード名が含まれる。
    expect(btn2).toHaveAttribute('aria-label', '場の ♠ 2 を取る');
    expect(btn2.getAttribute('aria-label')).not.toContain('{{');
  });

  it('names all cards for multi-card capture groups and updates when table cards change', async () => {
    // 負のコントロール: テーブルのカードが変われば aria-label も変わる。
    const customTable = [
      { design: 'CLOVER' as const, value: 1 },
      { design: 'HEART' as const, value: 2 },
      { design: 'DIAMOND' as const, value: 3 },
      { design: 'SPADE' as const, value: 4 },
    ];
    mockExec.mockResolvedValue(makeCirullaState({ table: customTable }));
    renderWithProviders(<CirullaPage />);
    await pickHand(2); // ♦A → [[0, 1, 2, 3]]
    const btnAll = await screen.findByTestId('cirulla-take-0-1-2-3');

    expect(btnAll).toHaveTextContent('場の 0、1、2、3（♣ A、♥ 2、♦ 3、♠ 4）を取る');
    expect(btnAll).toHaveAttribute('aria-label', '場の ♣ A、♥ 2、♦ 3、♠ 4 を取る');
    expect(btnAll.getAttribute('aria-label')).not.toContain('{{');
  });

  it('does not add capture aria-label to the lay off button', async () => {
    // 負のコントロール: レイオフボタンには影響しない。
    renderWithProviders(<CirullaPage />);
    await pickHand(1); // ♥5 → []
    const layOffBtn = await screen.findByTestId('cirulla-lay-off');
    expect(layOffBtn).toHaveTextContent('場に置く');
    expect(layOffBtn).not.toHaveAttribute('aria-label');
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<CirullaPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});

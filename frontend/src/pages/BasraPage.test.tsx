import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { basraApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeBasraState } from '../test/stateFactories';
import * as basraCaptures from '../utils/basraCaptures';
import { BasraPage } from './BasraPage';

vi.mock('../api/gameApi', () => ({
  basraApi: { exec: vi.fn() },
  actionLogApi: { basra: vi.fn() },
}));

const mockExec = vi.mocked(basraApi.exec);

const playPhaseState = makeBasraState();
// 内訳は各テストで一部だけ差し替えるので、素の値をここに置いて使い回す
// (`endDealDetail` と書かずに済む)。
const endDealDetail = {
  cards: { 0: 30, 1: 10, 2: 8, 3: 4 },
  aces: { 0: 2, 1: 1, 2: 1, 3: 0 },
  basras: { 0: 2, 1: 0, 2: 0, 3: 0 },
  hasSevenDiamonds: 0,
  hasTenDiamonds: 0,
  mostCards: 0,
  gained: { 0: 27, 1: 5, 2: 4, 3: 1 },
};
const cpuTurnState = makeBasraState({ currentTurn: 1, isHumanTurn: false });
const gameEndState = makeBasraState({
  phase: 1,
  gameEndFlag: true,
  winners: [0],
  players: [
    { id: 0, isHuman: true, cardCount: 0, cards: [], capturedCount: 30, capturedCards: [], basraCount: 2, score: 27 },
    { id: 1, isHuman: false, cardCount: 0, cards: [], capturedCount: 10, capturedCards: [], basraCount: 0, score: 5 },
    { id: 2, isHuman: false, cardCount: 0, cards: [], capturedCount: 8, capturedCards: [], basraCount: 0, score: 4 },
    { id: 3, isHuman: false, cardCount: 0, cards: [], capturedCount: 4, capturedCards: [], basraCount: 0, score: 1 },
  ],
  lastDealDetail: endDealDetail,
});

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(playPhaseState);
});

afterEach(() => localStorage.removeItem('cli-mode-basra'));

describe('BasraPage', () => {
  it('CLI reset は選んだ CPU 難易度を保つ', async () => {
    localStorage.removeItem('cli-mode-basra');
    renderWithProviders(<BasraPage />);
    await screen.findByTestId('hand-card-0');
    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'reset' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config: { cpuDifficulty: 2 } }));
  });

  it('renders skeleton fallback when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BasraPage />);
    // The skeleton fallback marks its container aria-busy.
    expect(document.querySelector('[aria-busy]')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<BasraPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('renders the play phase with table and hand cards', async () => {
    renderWithProviders(<BasraPage />);
    await waitFor(() => {
      expect(screen.getByTestId('hand-card-0')).toBeInTheDocument();
      expect(screen.getByTestId('table-card-0')).toBeInTheDocument();
    });
  });

  it('announces each CPU hand count in Japanese and English', async () => {
    mockExec.mockResolvedValue(
      makeBasraState({
        players: playPhaseState.players.map((player) => (player.id === 1 ? { ...player, cardCount: 2 } : player)),
      }),
    );
    await i18n.changeLanguage('ja');
    const { unmount } = renderWithProviders(<BasraPage />);
    expect(await screen.findByRole('group', { name: 'CPU 1 の手札: 2枚' })).toBeInTheDocument();
    unmount();

    await i18n.changeLanguage('en');
    renderWithProviders(<BasraPage />);
    expect(await screen.findByRole('group', { name: "CPU 1's hand: 2 cards" })).toBeInTheDocument();
    await i18n.changeLanguage('ja');
  });

  it('shows captured card faces alongside the captured count', async () => {
    const card = { design: 'HEART' as const, value: 5 };
    mockExec.mockResolvedValue(
      makeBasraState({
        players: [
          { ...playPhaseState.players[0], capturedCount: 1, capturedCards: [card] },
          { ...playPhaseState.players[1], capturedCount: 1, capturedCards: [card] },
          ...playPhaseState.players.slice(2),
        ],
      }),
    );
    renderWithProviders(<BasraPage />);
    const captured = await screen.findByTestId('basra-captured-0');
    expect(captured.querySelector('[aria-label="♥ 5"]')).toBeInTheDocument();
    expect(captured).toHaveAttribute('data-captured-count', '1');
    expect(captured.querySelectorAll('[aria-label]')).toHaveLength(1);
    expect(screen.getByTestId('basra-captured-1').querySelector('[aria-label="♥ 5"]')).toBeInTheDocument();
  });

  it('labels hand cards and exposes their selection state', async () => {
    renderWithProviders(<BasraPage />);
    const handCard = await screen.findByTestId('hand-card-0');
    expect(handCard).toHaveAttribute('aria-label', '♥ 5');
    expect(handCard).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(handCard);
    expect(handCard).toHaveAttribute('aria-pressed', 'true');
  });

  it('capturing dispatches play with the selected hand and table indices', async () => {
    renderWithProviders(<BasraPage />);
    const handCard = await screen.findByTestId('hand-card-0');
    fireEvent.click(handCard);
    fireEvent.click(screen.getByTestId('table-card-0'));
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '1枚捕獲' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 0, tableIndices: [0] }));
  });

  it('marks capture candidates and selected table cards with shape + aria (not colour)', async () => {
    renderWithProviders(<BasraPage />);
    const table0 = await screen.findByTestId('table-card-0');
    // Before selecting a hand card, table-card-0 is just its name.
    expect(table0).toHaveAttribute('aria-label', '♠ 5');
    // Selecting hand card 0 makes table card 0 a capture candidate (✓ badge + aria).
    fireEvent.click(screen.getByTestId('hand-card-0'));
    expect(screen.getByTestId('table-card-0')).toHaveAttribute('aria-label', '♠ 5、キャプチャ可能');
    expect(screen.getByTestId('table-card-0')).toHaveTextContent('✓');
    // Selecting the table card flips to selected (● badge + aria-pressed).
    fireEvent.click(screen.getByTestId('table-card-0'));
    expect(screen.getByTestId('table-card-0')).toHaveAttribute('aria-label', '♠ 5、選択済み');
    expect(screen.getByTestId('table-card-0')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('table-card-0')).toHaveTextContent('●');
  });

  it('trailing (no table cards) dispatches play with an empty capture set', async () => {
    renderWithProviders(<BasraPage />);
    // Hand card 3 (♣3) matches nothing on the table [♠5, ♥9], so it can only trail.
    const handCard = await screen.findByTestId('hand-card-3');
    fireEvent.click(handCard);
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'トレイル' }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndex: 3, tableIndices: [] }));
  });

  it('previews the capture set and shows the captured count on the button', async () => {
    renderWithProviders(<BasraPage />);
    const handCard = await screen.findByTestId('hand-card-0');
    expect(screen.getByTestId('basra-capture-preview')).toBeEmptyDOMElement();
    // Selecting hand card 0 (♥5) previews table card 0 (♠5, same rank) as capturable.
    fireEvent.click(handCard);
    expect(screen.getByTestId('basra-capture-preview')).toHaveTextContent('捕獲候補: 1枚');
    expect(screen.getByTestId('table-card-0')).toHaveAttribute('data-capture-candidate', 'true');
    expect(screen.getByTestId('table-card-1')).not.toHaveAttribute('data-capture-candidate');
    // Selecting it makes the action button report the captured count.
    fireEvent.click(screen.getByTestId('table-card-0'));
    expect(screen.getByRole('button', { name: '1枚捕獲' })).toBeInTheDocument();
  });

  it('explains every capture rule represented in the selected card preview', async () => {
    mockExec.mockResolvedValue(
      makeBasraState({
        tableCards: [
          { design: 'SPADE', value: 5 },
          { design: 'HEART', value: 2 },
          { design: 'DIAMOND', value: 3 },
        ],
        players: playPhaseState.players.map((player) =>
          player.isHuman ? { ...player, cards: [...player.cards.slice(0, 3), { design: 'CLOVER', value: 4 }] } : player,
        ),
      }),
    );
    renderWithProviders(<BasraPage />);
    fireEvent.click(await screen.findByTestId('hand-card-0'));
    expect(screen.getByTestId('basra-capture-reasons')).toHaveTextContent('同ランク捕獲');
    expect(screen.getByTestId('basra-capture-reasons')).toHaveTextContent('合計値捕獲');

    fireEvent.click(screen.getByTestId('hand-card-0'));
    expect(screen.queryByTestId('basra-capture-reasons')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('hand-card-3'));
    expect(screen.getByRole('button', { name: 'トレイル' })).toBeInTheDocument();
    expect(screen.queryByTestId('basra-capture-reasons')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('hand-card-1'));
    expect(screen.getByTestId('basra-capture-reasons')).toHaveTextContent('ジャックで一掃');
  });

  it('does not explain sum captures for a Queen even when numeric cards are in the preview', async () => {
    mockExec.mockResolvedValue(
      makeBasraState({
        tableCards: [
          { design: 'SPADE', value: 12 },
          { design: 'HEART', value: 5 },
          { design: 'DIAMOND', value: 7 },
        ],
        players: playPhaseState.players.map((player) =>
          player.isHuman ? { ...player, cards: [{ design: 'CLOVER', value: 12 }, ...player.cards.slice(1)] } : player,
        ),
      }),
    );
    // Hold the preview candidates to a same-rank Queen and numeric cards so this
    // assertion exercises the page's face-card reason guard directly.
    const captureSpy = vi.spyOn(basraCaptures, 'basraFindCaptures').mockReturnValue([0, 1, 2]);
    try {
      renderWithProviders(<BasraPage />);
      fireEvent.click(await screen.findByTestId('hand-card-0'));
      expect(screen.getByTestId('basra-capture-reasons')).toHaveTextContent('同ランク捕獲');
      expect(screen.getByTestId('basra-capture-reasons')).not.toHaveTextContent('合計値捕獲');
    } finally {
      captureSpy.mockRestore();
    }
  });

  it('previews a Jack as a full board sweep and labels the button with the swept count', async () => {
    renderWithProviders(<BasraPage />);
    // Hand card 1 (♠J) sweeps every non-Jack table card ([♠5, ♥9]) — a 2-card sweep,
    // previewed without any manual table selection.
    fireEvent.click(await screen.findByTestId('hand-card-1'));
    expect(screen.getByTestId('table-card-0')).toHaveAttribute('data-capture-candidate', 'true');
    expect(screen.getByTestId('table-card-1')).toHaveAttribute('data-capture-candidate', 'true');
    expect(screen.getByTestId('basra-capture-preview')).toHaveTextContent('捕獲候補: 2枚');
    expect(screen.getByRole('button', { name: '2枚捕獲' })).toBeInTheDocument();
  });

  it('offers only the trail button for a hand card that captures nothing', async () => {
    renderWithProviders(<BasraPage />);
    // Hand card 3 (♣3) captures nothing: no candidates highlighted, trail button only.
    fireEvent.click(await screen.findByTestId('hand-card-3'));
    expect(screen.getByTestId('basra-capture-preview')).toHaveTextContent('捕獲候補なし。トレイルになります。');
    expect(screen.getByTestId('table-card-0')).not.toHaveAttribute('data-capture-candidate');
    expect(screen.getByRole('button', { name: 'トレイル' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /捕獲/ })).not.toBeInTheDocument();
  });

  it('shows the capture preview in English', async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage('en');
    try {
      renderWithProviders(<BasraPage />);
      fireEvent.click(await screen.findByTestId('hand-card-0'));
      expect(screen.getByTestId('basra-capture-preview')).toHaveTextContent('Capture candidates: 1');
      fireEvent.click(screen.getByTestId('hand-card-3'));
      expect(screen.getByTestId('basra-capture-preview')).toHaveTextContent(
        'No capture candidates. This card will trail.',
      );
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('does not show the play button on a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<BasraPage />);
    await waitFor(() => expect(screen.getByTestId('basra-prompt')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('renders the game-end result with final scores and the new-game button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BasraPage />);
    await waitFor(() => expect(screen.getByTestId('basra-result')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '新しいゲーム' })).toBeInTheDocument();
  });

  it('clicking new game dispatches nextround', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BasraPage />);
    const nextBtn = await screen.findByRole('button', { name: '新しいゲーム' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(gameEndState);
    fireEvent.click(nextBtn);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  // Drives a play action whose response bumps `seat`'s basraCount, simulating a sweep.
  const withBasra = (seat: number) =>
    makeBasraState({
      players: playPhaseState.players.map((p) => (p.id === seat ? { ...p, basraCount: 1 } : p)),
    });

  it('does not show the Basra celebration badge on a steady play state', async () => {
    renderWithProviders(<BasraPage />);
    await screen.findByTestId('hand-card-0');
    expect(screen.queryByTestId('basra-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('basra-count-0')).not.toHaveAttribute('data-emphasised');
  });

  it('celebrates and emphasises the counter when the human achieves a Basra', async () => {
    renderWithProviders(<BasraPage />);
    const handCard = await screen.findByTestId('hand-card-0');
    fireEvent.click(handCard);
    mockExec.mockResolvedValue(withBasra(0));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    const badge = await screen.findByTestId('basra-celebration');
    expect(badge).toHaveAttribute('role', 'status');
    expect(badge).toHaveTextContent('あなた');
    expect(screen.getByTestId('basra-count-0')).toHaveAttribute('data-emphasised', 'true');
  });

  it('celebrates a CPU Basra with the neutral badge and emphasises that seat', async () => {
    renderWithProviders(<BasraPage />);
    const handCard = await screen.findByTestId('hand-card-0');
    fireEvent.click(handCard);
    mockExec.mockResolvedValue(withBasra(1));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));
    const badge = await screen.findByTestId('basra-celebration');
    expect(badge).toHaveTextContent('場を一掃');
    expect(screen.getByTestId('basra-count-1')).toHaveAttribute('data-emphasised', 'true');
    expect(screen.getByTestId('basra-count-0')).not.toHaveAttribute('data-emphasised');
  });

  // **合計だけでは、なぜその点なのかが分からない。**サーバは A / バスラ /
  // 7♦ / 10♦ / 最多枚数の内訳を全部返しているのに、一度も読まれていなかった
  // (#6490)。
  it('breaks the final score down into where the points came from', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<BasraPage />);

    const row = await screen.findByTestId('basra-breakdown-0');
    // A 2 枚 / バスラ 2 回 / 捕獲 30 枚 ── 合計 (27) からは出せない数字。
    expect(row).toHaveTextContent('2');
    expect(row).toHaveTextContent('30');
    expect(row).toHaveTextContent('今回獲得 27点');
    expect(row.textContent).not.toContain('{{');

    const cpuRow = await screen.findByTestId('basra-breakdown-1');
    expect(cpuRow).toHaveTextContent('今回獲得 5点');

    // 各賞は取った席の名前で出る。
    expect(screen.getByTestId('basra-seven-diamonds')).toHaveTextContent('あなた');
    expect(screen.getByTestId('basra-ten-diamonds')).toHaveTextContent('あなた');
    expect(screen.getByTestId('basra-most-cards')).toHaveTextContent('あなた');
  });

  it('names the seat that actually took each bonus', async () => {
    mockExec.mockResolvedValue({
      ...gameEndState,
      lastDealDetail: { ...endDealDetail, hasSevenDiamonds: 2, mostCards: 1 },
    });
    renderWithProviders(<BasraPage />);

    expect(await screen.findByTestId('basra-seven-diamonds')).toHaveTextContent('CPU 2');
    expect(screen.getByTestId('basra-most-cards')).toHaveTextContent('CPU 1');
    // 席を取り違える実装はここで落ちる。
    expect(screen.getByTestId('basra-seven-diamonds')).not.toHaveTextContent('あなた');
  });

  // **誰も取っていない賞は行ごと出さない。**-1 を名前に直すと、存在しない席を
  // 名指しすることになる。
  it('omits a bonus nobody took', async () => {
    mockExec.mockResolvedValue({
      ...gameEndState,
      lastDealDetail: { ...endDealDetail, hasSevenDiamonds: -1, hasTenDiamonds: -1, mostCards: -1 },
    });
    renderWithProviders(<BasraPage />);

    await waitFor(() => expect(screen.getByTestId('basra-breakdown')).toBeInTheDocument());
    expect(screen.queryByTestId('basra-seven-diamonds')).not.toBeInTheDocument();
    expect(screen.queryByTestId('basra-ten-diamonds')).not.toBeInTheDocument();
    expect(screen.queryByTestId('basra-most-cards')).not.toBeInTheDocument();
  });
  // 内訳を持たない終局 (旧セッションの復元など) では、表そのものを出さない。
  it('shows no breakdown when the server sent none', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, lastDealDetail: null });
    renderWithProviders(<BasraPage />);

    await waitFor(() => expect(screen.getByTestId('basra-count-0')).toBeInTheDocument());
    expect(screen.queryByTestId('basra-breakdown')).not.toBeInTheDocument();
  });

  // 催促はフェーズや手番が変わったときに現れるテキスト。領域が無いと、あるいは
  // 領域が催促と**同時に**生えると、スクリーンリーダには何も届かない (#6880)。
  it('announces the basra-prompt from the always-mounted live region', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<BasraPage />);

    const live = await screen.findByTestId('basra-prompt-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    // 隣に置いただけの実装は属性の検査を通る。**中にあること**を見る。
    expect(live).toContainElement(await screen.findByTestId('basra-prompt'));
  });
});

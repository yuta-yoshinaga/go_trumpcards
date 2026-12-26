import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BjTableSettings, type BjTableSettingsProps } from './BjTableSettings';

function props(overrides: Partial<BjTableSettingsProps> = {}): BjTableSettingsProps {
  return {
    deckCount: 1,
    onDeckCountChange: vi.fn(),
    cpuPlayerCount: 0,
    onCpuPlayerCountChange: vi.fn(),
    hintEnabled: false,
    onToggleHint: vi.fn(),
    dealerHitsSoft17: false,
    onToggleSoft17: vi.fn(),
    countingEnabled: false,
    onToggleCounting: vi.fn(),
    doubleAfterSplit: true,
    onToggleDAS: vi.fn(),
    countingSystem: 0,
    onCountingSystemChange: vi.fn(),
    deckPenetration: 75,
    onDeckPenetrationChange: vi.fn(),
    surrenderRule: 0,
    onSurrenderRuleChange: vi.fn(),
    loading: false,
    ...overrides,
  };
}

describe('BjTableSettings', () => {
  it('routes each setting change to its callback with a numeric value', () => {
    const p = props();
    render(<BjTableSettings {...p} />);
    fireEvent.change(screen.getByLabelText('デッキ数:'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('CPU人数:'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'ヒント OFF' }));
    fireEvent.click(screen.getByRole('button', { name: 'S17' }));
    fireEvent.click(screen.getByRole('button', { name: 'カウント OFF' }));
    fireEvent.click(screen.getByRole('button', { name: 'DAS ON' }));
    fireEvent.change(screen.getByLabelText('カウンティング方式'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('ペネトレーション:'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('サレンダー:'), { target: { value: '2' } });
    expect(p.onDeckCountChange).toHaveBeenCalledWith(4);
    expect(p.onCpuPlayerCountChange).toHaveBeenCalledWith(2);
    expect(p.onToggleHint).toHaveBeenCalledOnce();
    expect(p.onToggleSoft17).toHaveBeenCalledOnce();
    expect(p.onToggleCounting).toHaveBeenCalledOnce();
    expect(p.onToggleDAS).toHaveBeenCalledOnce();
    expect(p.onCountingSystemChange).toHaveBeenCalledWith(1);
    expect(p.onDeckPenetrationChange).toHaveBeenCalledWith(50);
    expect(p.onSurrenderRuleChange).toHaveBeenCalledWith(2);
  });

  it('disables the counting system when counting is off and disables all settings while loading', () => {
    const { rerender } = render(<BjTableSettings {...props()} />);
    expect(screen.getByLabelText('カウンティング方式')).toBeDisabled();
    rerender(<BjTableSettings {...props({ countingEnabled: true, loading: true })} />);
    expect(screen.getByLabelText('カウンティング方式')).toBeDisabled();
    expect(screen.getByLabelText('デッキ数:')).toBeDisabled();
    expect(screen.getByLabelText('CPU人数:')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'ヒント OFF' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'S17' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'カウント ON' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'DAS ON' })).toBeDisabled();
    expect(screen.getByLabelText('ペネトレーション:')).toBeDisabled();
    expect(screen.getByLabelText('サレンダー:')).toBeDisabled();
  });
});

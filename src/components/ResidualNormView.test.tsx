import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('ResidualNormView', () => {
  it('renders ProblemBanner, residual skip toggle, gradient norm bars, mean/std stats, CodePanel, and PlaybackControls', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Residual & LayerNorm' }));

    expect(screen.getByTestId('residual-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/gradient|deep|stable/i);
    expect(screen.getByTestId('grad-bars')).toBeTruthy();
    expect(screen.getByTestId('norm-stats')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Residual Skip: ON/i })).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Residual Skip: ON/i }));
    expect(screen.getByRole('button', { name: /Residual Skip: OFF/i })).toBeTruthy();
  });
});

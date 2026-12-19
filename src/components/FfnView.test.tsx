import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('FfnView', () => {
  it('renders ProblemBanner, ReLU/GELU toggle, d->4d->d neuron bars, CodePanel, and PlaybackControls', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'FFN / MLP' }));

    expect(screen.getByTestId('ffn-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/feature|non-linear|token/i);
    expect(screen.getByTestId('ffn-neurons')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'GELU' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ReLU' })).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ReLU' }));
    expect(screen.getByTestId('ffn-suppressed').textContent).toMatch(/zeroed/i);
  });
});

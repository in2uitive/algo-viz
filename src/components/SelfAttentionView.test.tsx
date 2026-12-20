import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';

afterEach(cleanup);

describe('SelfAttentionView', () => {
  it('renders LLM track, ProblemBanner, causal toggle, heatmap, query selector, CodePanel, and PlaybackControls', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'LLM' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Self-Attention' }));

    expect(screen.getByTestId('self-attn-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/context|sequence|token/i);
    expect(screen.getByTestId('attention-heatmap')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Causal Mask: ON/i })).toBeTruthy();
    expect(screen.getByLabelText('Query token')).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Causal Mask: ON/i }));
    expect(screen.getByRole('button', { name: /Causal Mask: OFF/i })).toBeTruthy();
  });
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('SoftmaxSamplingView', () => {
  it('renders ProblemBanner, temperature/top-k/top-p controls, probability bars, Sample button, CodePanel, and PlaybackControls', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Output Softmax' }));

    expect(screen.getByTestId('softmax-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/creative|greedy|token/i);
    expect(screen.getByLabelText('Temperature')).toBeTruthy();
    expect(screen.getByLabelText('Top-k')).toBeTruthy();
    expect(screen.getByLabelText('Top-p')).toBeTruthy();
    expect(screen.getByTestId('prob-bars')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sample Next Token' })).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sample Next Token' }));
    expect(screen.getByTestId('sampled-token').textContent).toMatch(/Sampled:/);
  });
});

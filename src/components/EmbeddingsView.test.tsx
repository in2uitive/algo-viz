import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('EmbeddingsView', () => {
  it('renders ProblemBanner, text input, token/ID chips, heatmap, CodePanel, and PlaybackControls', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Embeddings' }));

    expect(screen.getByTestId('embeddings-banner')).toBeTruthy();
    expect(screen.getByLabelText('Prompt text')).toBeTruthy();
    expect(screen.getByTestId('token-chips')).toBeTruthy();
    expect(screen.getByTestId('embeddings-heatmap')).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Prompt text'), { target: { value: 'hello world' } });
    expect(screen.getByTestId('token-chips').textContent).toContain('hello');
    expect(screen.getByTestId('token-chips').textContent).toContain('world');
  });
});

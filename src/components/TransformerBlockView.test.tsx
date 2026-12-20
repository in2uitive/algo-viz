import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('TransformerBlockView', () => {
  it('renders full pipeline map, updates block count N, and navigates to live LLM tabs on click', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Full Block' }));

    expect(screen.getByTestId('transformer-banner')).toBeTruthy();
    expect(screen.getByTestId('transformer-pipeline')).toBeTruthy();
    expect(screen.getByLabelText('Transformer layers')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Transformer layers'), { target: { value: '32' } });
    expect(screen.getByTestId('block-repeat-badge').textContent).toMatch(/× 32 layers/);
    expect(screen.getByRole('button', { name: 'Llama-8B (32 Layers)' }).className).toContain('bg-indigo-600');

    fireEvent.change(screen.getByLabelText('Transformer layers'), { target: { value: '6' } });
    expect(screen.getByTestId('block-repeat-badge').textContent).toMatch(/× 6 layers/);
    expect(screen.getByRole('button', { name: 'Llama-8B (32 Layers)' }).className).not.toContain('bg-indigo-600');

    fireEvent.click(screen.getByRole('button', { name: /Self-Attention/i }));
    expect(screen.getByTestId('self-attn-banner')).toBeTruthy();
  });
});

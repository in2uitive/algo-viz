import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmView } from './LlmView';

afterEach(cleanup);

describe('KvCacheView', () => {
  it('renders ProblemBanner, KV Cache toggle, K/V slot grid, savings badge, CodePanel, and PlaybackControls', () => {
    render(<LlmView />);
    fireEvent.click(screen.getByRole('tab', { name: 'KV Cache' }));

    expect(screen.getByTestId('kv-banner')).toBeTruthy();
    expect(screen.getByTestId('kv-slots')).toBeTruthy();
    expect(screen.getByTestId('kv-savings')).toBeTruthy();
    expect(screen.getByRole('button', { name: /KV Cache: ON/i })).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /KV Cache: ON/i }));
    expect(screen.getByRole('button', { name: /KV Cache: OFF/i })).toBeTruthy();
  });
});

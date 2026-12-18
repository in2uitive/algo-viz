import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemDesignView } from './SystemDesignView';

afterEach(cleanup);

describe('LruCacheView', () => {
  it('renders ProblemBanner with When to use, synced Hash Map + DLL, capacity selector, Hit/Miss ratio, CodePanel, and PlaybackControls', () => {
    render(<SystemDesignView />);
    fireEvent.click(screen.getByRole('tab', { name: 'LRU Cache' }));

    expect(screen.getByTestId('lru-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/cache|evict/i);
    expect(screen.getByRole('button', { name: 'API Response Cache' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'CDN Hot Objects' })).toBeTruthy();
    expect(screen.getByTestId('lru-map')).toBeTruthy();
    expect(screen.getByTestId('lru-dll')).toBeTruthy();
    expect(screen.getByTestId('hit-miss-badge')).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();
  });

  it('supports Put, Get hit/miss, and capacity change updating DLL and Hit/Miss stats', () => {
    render(<SystemDesignView />);
    fireEvent.click(screen.getByRole('tab', { name: 'LRU Cache' }));

    fireEvent.change(screen.getByLabelText('Cache capacity'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Cache key'), { target: { value: 'user:1' } });
    fireEvent.change(screen.getByLabelText('Cache value'), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Put' }));
    expect(screen.getByTestId('lru-dll').textContent).toContain('user:1');

    fireEvent.change(screen.getByLabelText('Cache key'), { target: { value: 'user:1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get' }));
    expect(screen.getByTestId('hit-miss-badge').textContent).toMatch(/Hits: 1/);

    fireEvent.change(screen.getByLabelText('Cache key'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get' }));
    expect(screen.getByTestId('hit-miss-badge').textContent).toMatch(/Misses: 1/);
  });
});

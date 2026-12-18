import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';

afterEach(cleanup);

describe('ConsistentHashingView', () => {
  it('renders System Design tab, ProblemBanner with When to use, SVG ring, CodePanel, and PlaybackControls', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'System Design' }));

    expect(screen.getByTestId('consistent-hash-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/sharding|cache/i);
    expect(screen.getByRole('button', { name: 'Distributed Cache Cluster' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sharded DB Cluster' })).toBeTruthy();
    expect(screen.getByTestId('hash-ring-svg')).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();
  });

  it('supports adding/removing servers, switching vnodes, and looking up keys', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'System Design' }));

    fireEvent.change(screen.getByLabelText('Virtual nodes per server'), { target: { value: '3' } });
    expect(screen.getAllByTestId('ring-vnode')).toHaveLength(9);

    fireEvent.change(screen.getByLabelText('New server name'), { target: { value: 'cache-d' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Server' }));
    expect(screen.getByTestId('step-narration').textContent).toMatch(/cache-d|migrated/i);

    fireEvent.change(screen.getByLabelText('Lookup key'), { target: { value: 'session:99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lookup Key' }));
    expect(screen.getByTestId('step-narration').textContent).toMatch(/session:99/i);

    fireEvent.click(screen.getByRole('button', { name: 'Remove cache-d' }));
    expect(screen.getByTestId('step-narration').textContent).toMatch(/Removed cache-d|migrated/i);
  });
});

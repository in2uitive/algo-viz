import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemDesignView } from './SystemDesignView';

afterEach(cleanup);

describe('RateLimiterView', () => {
  it('renders ProblemBanner with When to use, mode toggle, visual gauge, Send Request / +1s Tick, CodePanel, and PlaybackControls', () => {
    render(<SystemDesignView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rate Limiter' }));

    expect(screen.getByTestId('rate-limiter-banner')).toBeTruthy();
    expect(screen.getByTestId('when-to-use').textContent).toMatch(/burst|quota|api/i);
    expect(screen.getByRole('button', { name: 'Steady Traffic' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Burst Spike' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Token Bucket' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sliding Window Log' })).toBeTruthy();
    expect(screen.getByTestId('rate-limiter-gauge')).toBeTruthy();
    expect(screen.getByTestId('code-panel')).toBeTruthy();
    expect(screen.getByTestId('step-counter')).toBeTruthy();
  });

  it('toggles modes and updates 200/429 decision badges on Send Request and +1s Tick', () => {
    render(<SystemDesignView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Rate Limiter' }));

    fireEvent.click(screen.getByRole('button', { name: 'Send Request' }));
    expect(screen.getByTestId('decision-summary').textContent).toMatch(/200 ALLOW: 5/);

    fireEvent.click(screen.getByRole('button', { name: '+1s Tick' }));
    expect(screen.getByTestId('step-narration').textContent).toMatch(/t=4s \(\+1s\): Refilled/);

    fireEvent.click(screen.getByRole('button', { name: 'Sliding Window Log' }));
    fireEvent.click(screen.getByRole('button', { name: 'Burst Spike' }));
    expect(screen.getByTestId('decision-summary').textContent).toMatch(/429 THROTTLE: 3/);
  });
});

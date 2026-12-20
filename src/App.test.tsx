import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';

afterEach(cleanup);

describe('App', () => {
  it('renders the application title and symmetric 2-level navigation between Algorithms and System Design', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('heading', { name: /HowItRuns/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Algorithms' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tab', { name: 'Sorting' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Graph' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'System Design' }));
    expect(screen.getByRole('button', { name: 'System Design' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tab', { name: 'Consistent Hashing' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'LRU Cache' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Rate Limiter' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Sorting' })).not.toBeInTheDocument();
  });
});

describe('Playback and QuickSort UI', () => {
  it('steps forward/backward, scrubs to arbitrary step, changes speed, and switches presets', async () => {
    const user = userEvent.setup();
    render(<App />);
    const counter = () => screen.getByTestId('step-counter').textContent ?? '';
    expect(counter()).toMatch(/^Step 1 \/ \d+$/);
    expect(screen.getByTestId('bar-index-0')).toHaveTextContent('0');
    expect(screen.getByTestId('bar-index-13')).toHaveTextContent('13');

    await user.click(screen.getByRole('button', { name: /step forward/i }));
    expect(counter()).toMatch(/^Step 2 \/ \d+$/);
    expect(screen.getByTestId('operation-bubble')).toHaveTextContent(/pivot/i);
    expect(screen.getByTestId('active-range')).toHaveTextContent('Partition [0..13]');
    expect(screen.getByTestId('bar-pointers-0')).toHaveTextContent('i');
    expect(screen.getByTestId('bar-pointers-13')).toHaveTextContent('P');
    await user.click(screen.getByRole('button', { name: /step back/i }));
    expect(counter()).toMatch(/^Step 1 \/ \d+$/);

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    const maxStep = Number(scrubber.max);
    expect(maxStep).toBeGreaterThan(2);
    fireEvent.change(scrubber, { target: { value: String(maxStep) } });
    expect(counter()).toBe(`Step ${maxStep + 1} / ${maxStep + 1}`);
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/complete/i);

    await user.selectOptions(screen.getByLabelText(/playback speed/i), '180');
    expect((screen.getByLabelText(/playback speed/i) as HTMLSelectElement).value).toBe('180');
    await user.click(screen.getByRole('button', { name: /reversed/i }));
    expect(counter()).toMatch(/^Step 1 \/ \d+$/);
  });

  it('shows inline error on invalid custom input without overwriting the active trace', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /step forward/i }));
    const narrationBefore = screen.getByTestId('step-narration').textContent;
    const counterBefore = screen.getByTestId('step-counter').textContent;

    const input = screen.getByLabelText(/custom values/i);
    await user.clear(input);
    await user.type(input, '10, nope, 5');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/invalid number/i);
    expect(screen.getByTestId('step-narration').textContent).toBe(narrationBefore);
    expect(screen.getByTestId('step-counter').textContent).toBe(counterBefore);
  });
});

describe('MergeSort switching', () => {
  it('switches between QuickSort and MergeSort on the active dataset, updating badge and resetting to Step 1', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /step forward/i }));
    expect(screen.getByTestId('step-counter').textContent).toMatch(/^Step 2 \/ \d+$/);

    await user.click(screen.getByRole('button', { name: /mergesort/i }));
    expect(screen.getByTestId('algo-complexity')).toHaveTextContent(/MergeSort: O\(n log n\) all cases/);
    expect(screen.getByTestId('step-counter').textContent).toMatch(/^Step 1 \/ \d+$/);

    await user.click(screen.getByRole('button', { name: /step forward/i }));
    expect(screen.getByTestId('active-range')).toHaveTextContent(/Range \[\d+\.\.\d+\]/);

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/MergeSort complete/i);

    await user.click(screen.getByRole('button', { name: /quicksort/i }));
    expect(screen.getByTestId('algo-complexity')).toHaveTextContent(/QuickSort:/);
    expect(screen.getByTestId('step-counter').textContent).toMatch(/^Step 1 \/ \d+$/);

    await user.click(screen.getByRole('button', { name: /api latencies/i }));
    expect(screen.getByTestId('sorting-guide')).toHaveTextContent(/real-world/i);
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/12 elements/);
  });
});

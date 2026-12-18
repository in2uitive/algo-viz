import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { activeHashingLine, DP_CODE, SORTING_CODE } from '../engine/pseudocode';
import { createHashTableState, runHashOperationTrace } from '../engine/hashing';
import { CodePanel } from './CodePanel';

afterEach(cleanup);

describe('CodePanel', () => {
  it('highlights the active skeletal code line and supports Practice Blanks peek/reveal', async () => {
    const user = userEvent.setup();
    render(<CodePanel template={SORTING_CODE.quicksort} activeLineId="swap" />);

    expect(screen.getByTestId('code-panel')).toHaveTextContent(/def partition\(latencies/);
    const active = document.querySelector('[data-code-active="true"]');
    expect(active).toHaveTextContent(/arr\[i\], arr\[j\] = arr\[j\], arr\[i\]/);

    await user.click(screen.getByRole('button', { name: /practice blanks/i }));
    const todoBtn = screen.getByRole('button', { name: /move smaller item into left partition/i });
    expect(todoBtn).toBeInTheDocument();

    await user.click(todoBtn);
    expect(screen.getByTestId('code-panel')).toHaveTextContent(/arr\[i\], arr\[j\] = arr\[j\], arr\[i\]/);
  });

  it('renders DP skeletal code templates cleanly', () => {
    render(<CodePanel template={DP_CODE.knapsack} activeLineId="take" />);
    expect(document.querySelector('[data-code-active="true"]')).toHaveTextContent(/max\(dp\[i - 1\]\[w\]/);
  });

  it('walks through hashing skeletal lines 1 -> 2 -> 3 sequentially without skipping line 2', () => {
    const res = runHashOperationTrace(createHashTableState('chaining', 4), { type: 'insert', key: 'auth', value: 'jwt' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const lineIds = res.trace.steps.map((s) => activeHashingLine('chaining', s.state, s.description));
    expect(lineIds).toEqual(['hash', 'lookup', 'mutate']);
  });
});

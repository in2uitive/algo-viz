import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DP_CODE, SORTING_CODE } from '../engine/pseudocode';
import { CodePanel } from './CodePanel';

afterEach(cleanup);

describe('CodePanel', () => {
  it('highlights the active skeletal code line and supports Practice Blanks peek/reveal', async () => {
    const user = userEvent.setup();
    render(<CodePanel template={SORTING_CODE.quicksort} activeLineId="swap" />);

    expect(screen.getByTestId('code-panel')).toHaveTextContent(/partition\(latencies/);
    const active = document.querySelector('[data-code-active="true"]');
    expect(active).toHaveTextContent(/swap\(arr, i, j\)/);

    await user.click(screen.getByRole('button', { name: /practice blanks/i }));
    const todoBtn = screen.getByRole('button', { name: /move smaller item into left partition/i });
    expect(todoBtn).toBeInTheDocument();

    await user.click(todoBtn);
    expect(screen.getByTestId('code-panel')).toHaveTextContent(/swap\(arr, i, j\)/);
  });

  it('renders DP skeletal code templates cleanly', () => {
    render(<CodePanel template={DP_CODE.knapsack} activeLineId="take" />);
    expect(document.querySelector('[data-code-active="true"]')).toHaveTextContent(/Math\.max/);
  });
});

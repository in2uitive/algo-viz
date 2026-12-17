import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DpView } from './DpView';

afterEach(cleanup);

describe('DpView', () => {
  it('switches between 0/1 Knapsack and LCS, highlights active/dependency/backtrack cells, and validates bounds', async () => {
    const user = userEvent.setup();
    render(<DpView />);

    expect(screen.getByTestId('dp-guide')).toHaveTextContent(/0\/1 knapsack problem/i);
    expect(screen.getByTestId('dp-recurrence')).toHaveTextContent(/dp\[i\]\[w\]/);
    await user.click(screen.getByRole('button', { name: /step forward/i }));
    expect(document.querySelector('[data-dp-role="active"]')).not.toBeNull();
    expect(document.querySelector('[data-dp-role="dep"]')).not.toBeNull();

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('dp-solution')).toHaveTextContent(/11/);
    expect(document.querySelector('[data-dp-role="backtrack"]')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: /cloud containers/i }));
    expect(screen.getByTestId('dp-guide')).toHaveTextContent(/ML-Rank/);

    await user.click(screen.getByRole('button', { name: /lcs/i }));
    expect(screen.getByTestId('dp-guide')).toHaveTextContent(/longest common subsequence/i);

    await user.click(screen.getByRole('button', { name: /dna alignment/i }));
    expect(screen.getByTestId('dp-guide')).toHaveTextContent(/AGCTTAGC/);

    await user.click(screen.getByRole('button', { name: /^classic$/i }));
    expect(screen.getByTestId('step-counter')).toHaveTextContent(/^Step 1 \/ \d+$/);

    const lcsScrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(lcsScrubber, { target: { value: lcsScrubber.max } });
    expect(screen.getByTestId('dp-solution')).toHaveTextContent(/4/);

    const strA = screen.getByLabelText(/string a/i);
    await user.clear(strA);
    await user.type(strA, 'ABCDEFGHIJK');
    await user.click(screen.getByRole('button', { name: /apply/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 10 characters/i);
  });
});

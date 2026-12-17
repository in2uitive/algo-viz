import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HashingView } from './HashingView';

afterEach(cleanup);

describe('HashingView', () => {
  it('renders preset workload, scrubs through rehash, toggles Linear Probing, and handles insert/search/delete + blank key validation', async () => {
    const user = userEvent.setup();
    render(<HashingView />);

    expect(screen.getByTestId('hashing-guide')).toHaveTextContent(/separate chaining/i);
    expect(screen.getByTestId('load-factor')).toBeInTheDocument();
    expect(screen.getByTestId('hash-calc')).toHaveTextContent(/%/);

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('hash-capacity')).toHaveTextContent('8');

    await user.click(screen.getByRole('button', { name: /linear probing/i }));
    expect(screen.getByTestId('hashing-guide')).toHaveTextContent(/linear probing/i);
    expect(screen.getByTestId('step-counter')).toHaveTextContent(/^Step 1 \/ \d+$/);

    const keyInput = screen.getByLabelText(/hash key/i);
    await user.clear(keyInput);
    await user.click(screen.getByRole('button', { name: /^insert$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/key cannot be empty/i);

    await user.type(keyInput, 'metrics');
    await user.click(screen.getByRole('button', { name: /^insert$/i }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('hash-calc')).toHaveTextContent(/metrics/);

    await user.click(screen.getByRole('button', { name: /^search$/i }));
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/metrics/);

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    const delScrub = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(delScrub, { target: { value: delScrub.max } });
    expect(screen.getByText(/^TOMBSTONE$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /url shortener/i }));
    expect(screen.getByTestId('hash-calc')).toHaveTextContent(/a7f2/);
  });
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HeapView } from './HeapView';

afterEach(cleanup);

describe('HeapView core', () => {
  it('renders ProblemBanner, synced SVG tree and backing array, Min/Max toggle, and push/pop with validation', async () => {
    const user = userEvent.setup();
    render(<HeapView />);

    expect(screen.getByTestId('heap-guide')).toHaveTextContent(/min-heap/i);
    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('heap-tree-node-0')).toHaveTextContent('10');
    expect(screen.getByTestId('heap-array-0')).toHaveTextContent('10');

    await user.click(screen.getByRole('button', { name: /max-heap/i }));
    expect(screen.getByTestId('heap-guide')).toHaveTextContent(/max-heap/i);

    const input = screen.getByLabelText(/push value/i);
    await user.clear(input);
    await user.type(input, 'nope');
    await user.click(screen.getByRole('button', { name: /^push$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid integer/i);

    await user.clear(input);
    await user.type(input, '99');
    await user.click(screen.getByRole('button', { name: /^push$/i }));
    const pushScrub = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(pushScrub, { target: { value: pushScrub.max } });
    expect(screen.getByTestId('heap-tree-node-0')).toHaveTextContent('99');
    expect(screen.getByTestId('heap-array-0')).toHaveTextContent('99');

    await user.click(screen.getByRole('button', { name: /^pop root$/i }));
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/extract root 99/i);

    await user.click(screen.getByRole('button', { name: /er triage/i }));
    expect(screen.getByTestId('heap-guide')).toHaveTextContent(/urgent patient/i);
  });
});

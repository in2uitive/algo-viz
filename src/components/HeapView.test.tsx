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

describe('Heapify and Python CodePanel', () => {
  it('validates custom Heapify input, builds a heap bottom-up, and syncs Python CodePanel with Practice Blanks', async () => {
    const user = userEvent.setup();
    render(<HeapView />);

    expect(screen.getByTestId('code-panel')).toHaveTextContent(/def heappush/);
    const arrInput = screen.getByLabelText(/heapify array/i);
    await user.clear(arrInput);
    await user.type(arrInput, '9, bad, 2');
    await user.click(screen.getByRole('button', { name: /^heapify$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid integer/i);

    await user.clear(arrInput);
    await user.type(arrInput, '9, 4, 7, 1, 8, 2');
    await user.click(screen.getByRole('button', { name: /^heapify$/i }));
    expect(screen.getByTestId('code-panel')).toHaveTextContent(/def heapify/);
    expect(document.querySelector('[data-code-active="true"]')).not.toBeNull();

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('heap-tree-node-0')).toHaveTextContent('1');
    expect(screen.getByTestId('heap-array-0')).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: /practice blanks/i }));
    expect(screen.getByTestId('code-panel')).toHaveTextContent(/# TODO:/);
  });
});

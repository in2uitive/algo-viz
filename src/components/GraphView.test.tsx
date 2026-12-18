import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { GraphView } from './GraphView';

afterEach(cleanup);

describe('GraphView BFS/DFS', () => {
  it('renders ProblemBanner, SVG graph, Queue/Stack frontier, directed arrowheads, and handles unreachable route', async () => {
    const user = userEvent.setup();
    render(<GraphView />);

    expect(screen.getByTestId('graph-guide')).toHaveTextContent(/breadth-first search/i);
    expect(screen.getByTestId('when-to-use')).toBeInTheDocument();
    expect(screen.getByTestId('graph-node-SF')).toBeInTheDocument();
    expect(screen.getByTestId('graph-frontier')).toHaveTextContent(/Queue/i);

    const scrubber = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/2 hop\(s\)/i);

    await user.click(screen.getByRole('button', { name: /^dfs$/i }));
    expect(screen.getByTestId('graph-frontier')).toHaveTextContent(/Stack/i);

    await user.click(screen.getByRole('button', { name: /microservice call graph/i }));
    expect(document.querySelector('marker#graph-arrow')).not.toBeNull();

    await user.selectOptions(screen.getByLabelText(/start node/i), 'DB');
    await user.selectOptions(screen.getByLabelText(/target node/i), 'GW');
    const revScrub = screen.getByLabelText(/timeline scrubber/i) as HTMLInputElement;
    fireEvent.change(revScrub, { target: { value: revScrub.max } });
    expect(screen.getByTestId('step-narration')).toHaveTextContent(/unreachable/i);
  });
});

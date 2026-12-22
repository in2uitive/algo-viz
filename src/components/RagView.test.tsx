import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';

afterEach(cleanup);

const openTrack = () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'AI System Design' }));
};

describe('RagView', () => {
  it('opens from a fourth track button with its banner, controls, chunk table, context window, answer, code and playback', () => {
    openTrack();
    expect(screen.getByRole('button', { name: 'AI System Design' })).toHaveAttribute('aria-pressed', 'true');
    for (const track of ['Algorithms', 'System Design', 'LLM']) expect(screen.getByRole('button', { name: track })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('tab', { name: 'RAG Retrieval' })).toHaveAttribute('aria-selected', 'true');

    for (const id of ['rag-banner', 'rag-context', 'rag-answer', 'code-panel', 'step-counter']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByLabelText('Top-k')).toHaveValue('3');
    expect(screen.getByLabelText('Token budget')).toHaveValue('800');
    expect(screen.getByRole('button', { name: 'Rerank: ON' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByTestId('rag-chunks')).getAllByRole('row')).toHaveLength(7);
  });

  it('updates the answer when a setting or the question changes', () => {
    openTrack();
    const answer = screen.getByTestId('rag-answer');
    expect(answer).toHaveTextContent(/Grounded answer.*\[returns-policy\]/);

    fireEvent.click(screen.getByRole('button', { name: 'Rerank: ON' }));
    expect(answer).toHaveTextContent('Not found');
    fireEvent.change(screen.getByLabelText('Token budget'), { target: { value: '1200' } });
    expect(answer).toHaveTextContent('Grounded answer');
    expect(screen.getByTestId('rag-context')).toHaveTextContent('1050/1200 tokens');
    fireEvent.change(screen.getByLabelText('Top-k'), { target: { value: '1' } });
    expect(answer).toHaveTextContent('Not found');
    fireEvent.click(screen.getByRole('button', { name: 'Easy Question' }));
    expect(answer).toHaveTextContent('[shipping-times]');
  });

  it('draws the pipeline as a flowchart that follows the run and marks where the right chunk is lost', () => {
    openTrack();
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const stages = () => within(screen.getByTestId('rag-flow')).getAllByRole('listitem');
    const read = () => stages().map((li) => [...li.firstElementChild!.children].map((c) => c.textContent).join(': '));
    const current = () => stages().filter((li) => li.getAttribute('aria-current') === 'step').map((li) => li.textContent);

    expect(read()).toEqual(['1. Embed: question to vector', '2. Score: against 6 chunks', '3. Top-k: keep 3 of 6', '4. Rerank: reorder those 3', '5. Pack: 750/800 tokens', '6. Answer: grounded']);
    expect(screen.getByTestId('rag-flow')).toHaveTextContent('Done beforehand, not covered here: docs → chunks → embed → vector index');
    click('Rerank: ON');
    expect(read().slice(3)).toEqual(['4. Rerank: off, skipped', '5. Pack: right chunk lost', '6. Answer: not found']);
    fireEvent.change(screen.getByLabelText('Top-k'), { target: { value: '1' } });
    expect(read()[2]).toBe('3. Top-k: right chunk lost');
    click('Unanswerable Question');
    expect(read().join()).not.toContain('lost'); // nothing to lose: no chunk holds the answer

    click('Reset');
    expect(current()).toEqual([expect.stringContaining('1. Embed')]);
    click('Step Forward');
    expect(current()).toEqual([expect.stringContaining('2. Score')]);
  });

  it('jumps to the new answer when a control changes partway through a run', () => {
    openTrack();
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    for (const change of [() => set('Token budget', '1200'), () => set('Top-k', '5'), () => click('Rerank: ON'), () => click('Easy Question')]) {
      click('Reset');
      expect(screen.getByTestId('rag-answer')).toHaveTextContent('Answer pending');
      change();
      expect(screen.getByTestId('rag-answer')).toHaveTextContent('Grounded answer');
    }
  });

  it('holds the answer back until its step and highlights the matching code line', () => {
    openTrack();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByTestId('rag-answer')).toHaveTextContent('Answer pending');
    const activeLine = () => document.querySelector('[data-code-active="true"]');
    expect(activeLine()).toHaveTextContent('embed(question)');

    fireEvent.click(screen.getByRole('button', { name: 'Step Forward' }));
    expect(screen.getByTestId('step-narration')).toHaveTextContent('Similarity to returns-policy: 0.80');
    expect(activeLine()).toHaveTextContent('cosine(q, c.vec)');
  });
});

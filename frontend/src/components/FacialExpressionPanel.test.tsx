import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type {
  EmotionalTone,
  FacialExpressionState,
  SentenceType,
} from '../tracking/facialExpressions';
import { FacialExpressionPanel } from './FacialExpressionPanel';

const state = (
  sentenceType: SentenceType,
  tone: EmotionalTone,
): FacialExpressionState => ({
  sentenceType,
  tone,
  scores: { question: 0, positive: 0, urgent: 0 },
  headShakeActive: sentenceType === 'negation',
  confidence: 1,
});

describe('FacialExpressionPanel', () => {
  it('labels the Grammar and Tone panels', () => {
    render(<FacialExpressionPanel state={state('statement', 'neutral')} />);

    expect(within(screen.getByTestId('facial-grammar')).getByText('Grammar')).toBeInTheDocument();
    expect(within(screen.getByTestId('facial-tone')).getByText('Tone')).toBeInTheDocument();
  });

  it.each([
    ['statement', 'Statement'],
    ['question', 'Question'],
    ['negation', 'Negation'],
  ] as const)('renders grammar state %s as "%s"', (sentenceType, label) => {
    render(<FacialExpressionPanel state={state(sentenceType, 'neutral')} />);

    const grammar = screen.getByTestId('facial-grammar');
    expect(grammar).toHaveTextContent(label);
    expect(within(grammar).getByText(label)).toHaveAttribute('data-state', sentenceType);
  });

  it.each([
    ['neutral', 'Neutral'],
    ['positive', 'Positive'],
    ['urgent', 'Urgent'],
  ] as const)('renders tone %s as "%s"', (tone, label) => {
    render(<FacialExpressionPanel state={state('statement', tone)} />);

    const toneEntry = screen.getByTestId('facial-tone');
    expect(toneEntry).toHaveTextContent(label);
    expect(within(toneEntry).getByText(label)).toHaveAttribute('data-state', tone);
  });

  it('shows "Not detected" for both panels when state is null', () => {
    render(<FacialExpressionPanel state={null} />);

    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Not detected');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Not detected');
    expect(screen.getAllByText('Not detected')).toHaveLength(2);
  });

  it('announces values via aria-live="polite"', () => {
    const { rerender } = render(<FacialExpressionPanel state={state('question', 'positive')} />);

    expect(screen.getByText('Question')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Positive')).toHaveAttribute('aria-live', 'polite');

    rerender(<FacialExpressionPanel state={null} />);
    for (const el of screen.getAllByText('Not detected')) {
      expect(el).toHaveAttribute('aria-live', 'polite');
    }
  });

  it('updates when the state changes', () => {
    const { rerender } = render(<FacialExpressionPanel state={state('statement', 'neutral')} />);

    rerender(<FacialExpressionPanel state={state('negation', 'urgent')} />);

    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Negation');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Urgent');
  });
});

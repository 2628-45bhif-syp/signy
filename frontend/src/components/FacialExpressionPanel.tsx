import { memo } from 'react';
import type {
  EmotionalTone,
  FacialExpressionState,
  SentenceType,
} from '../tracking/facialExpressions';

const GRAMMAR_LABELS: Record<SentenceType, string> = {
  statement: 'Statement',
  question: 'Question',
  negation: 'Negation',
};

const TONE_LABELS: Record<EmotionalTone, string> = {
  neutral: 'Neutral',
  positive: 'Positive',
  urgent: 'Urgent',
};

interface FacialExpressionPanelProps {
  state: FacialExpressionState | null;
}

/** Only re-render when the displayed labels change, not on every score update. */
function areExpressionPropsEqual(
  prev: FacialExpressionPanelProps,
  next: FacialExpressionPanelProps,
): boolean {
  if (prev.state === next.state) return true;
  if (!prev.state || !next.state) return false;
  return (
    prev.state.sentenceType === next.state.sentenceType &&
    prev.state.tone === next.state.tone
  );
}

function ExpressionEntry({
  id,
  label,
  value,
  valueLabel,
}: {
  id: string;
  label: string;
  value: string | null;
  valueLabel: string | null;
}) {
  return (
    <div className="facial-expression-entry" data-testid={id}>
      <span className="panel-label">{label}</span>
      {value && valueLabel ? (
        <span
          className={`facial-expression-value facial-expression-value--${value}`}
          data-state={value}
          aria-live="polite"
        >
          {valueLabel}
        </span>
      ) : (
        <span className="facial-expression-missing" aria-live="polite">
          Not detected
        </span>
      )}
    </div>
  );
}

/** Live grammatical non-manual state and affective tone, or "Not detected". */
export const FacialExpressionPanel = memo(function FacialExpressionPanel({
  state,
}: FacialExpressionPanelProps) {
  return (
    <div className="facial-expression-panel" aria-label="Facial expression">
      <ExpressionEntry
        id="facial-grammar"
        label="Grammar"
        value={state?.sentenceType ?? null}
        valueLabel={state ? GRAMMAR_LABELS[state.sentenceType] : null}
      />
      <ExpressionEntry
        id="facial-tone"
        label="Tone"
        value={state?.tone ?? null}
        valueLabel={state ? TONE_LABELS[state.tone] : null}
      />
    </div>
  );
}, areExpressionPropsEqual);

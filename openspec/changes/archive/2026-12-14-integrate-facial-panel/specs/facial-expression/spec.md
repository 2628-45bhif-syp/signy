# Spec Delta

## ADDED Requirements

### Requirement: Live Facial Expression Readout Panel Presentation
The system SHALL present the live facial expression readout as two clearly labeled entries — `Grammar` (`Statement`, `Question`, `Negation`) and `Tone` (`Neutral`, `Positive`, `Urgent`) — exposing live state updates accessibly via `aria-live="polite"` and falling back to `Not detected` when the expression state is `null`.

#### Scenario: Detected state renders Grammar and Tone labels accessibly
- **WHEN** a non-null `FacialExpressionState` is passed to the readout panel
- **THEN** the panel displays the mapped `Grammar` and `Tone` labels with `aria-live="polite"` and avoids unnecessary re-renders when only continuous scores change

#### Scenario: Null state renders Not detected fallback
- **WHEN** `null` is passed to the readout panel
- **THEN** both `Grammar` and `Tone` entries display `Not detected` with `aria-live="polite"`

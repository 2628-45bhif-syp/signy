# Spec Delta

## ADDED Requirements

### Requirement: Live TrackingFrame Expression Hook
The system SHALL provide a reactive hook that consumes a live `TrackingFrame | null` stream and returns the latest hysteresis-smoothed `FacialExpressionState | null`, preserving classifier history across consecutive frames for the lifetime of the mounted consumer.

#### Scenario: Multi-frame sustained cue is detected
- **WHEN** a mounted consumer receives a sequence of tracking frames containing a sustained raised-eyebrow question, Duchenne smile, furrowed tension, or lateral head shake
- **THEN** the hook transitions from neutral `statement` / `neutral` to the corresponding active `sentenceType` and `tone` once the classifier's hysteresis or head-shake criteria are met

#### Scenario: Unchanged frame reference does not advance classifier twice
- **WHEN** the consumer re-renders with the exact same `TrackingFrame` object reference
- **THEN** the hook does not feed the duplicate frame into the classifier a second time

### Requirement: Immediate Face-Loss and Tracking-Stop Reset
The system SHALL reset the hook's facial expression state immediately to `null` and clear internal classifier history whenever the input frame becomes `null` or arrives without face landmarks or blendshapes, ensuring no stale expression state persists.

#### Scenario: Tracking stops with null frame
- **WHEN** the input frame transitions from an active detected facial expression to `null`
- **THEN** the hook immediately returns `null` and clears classifier history so a subsequent face does not inherit the previous cue

#### Scenario: Face disappears from frame
- **WHEN** a tracking frame arrives with an empty `face` array or an empty `blendshapes` array while a cue is active
- **THEN** the hook immediately returns `null` and discards prior hysteresis and head-shake state

### Requirement: State Stability Across Unchanged Discrete Expressions
The system SHALL avoid redundant React state updates and preserve the returned `FacialExpressionState` object reference across consecutive frames when `sentenceType`, `tone`, and `headShakeActive` have not changed.

#### Scenario: Continuous score jitter does not trigger redundant updates
- **WHEN** consecutive frames yield slightly different smoothed `scores` or `confidence` values while `sentenceType`, `tone`, and `headShakeActive` remain unchanged
- **THEN** the hook retains the same `FacialExpressionState` object reference and does not schedule an extra React state update

#### Scenario: Discrete expression transition emits updated state
- **WHEN** a frame causes `sentenceType`, `tone`, or `headShakeActive` to change (or transitions between `null` and non-null)
- **THEN** the hook emits the new `FacialExpressionState` (or `null`) to trigger a UI update

# Spec Delta

## MODIFIED Requirements

### Requirement: Static Facial Expression Types
The system SHALL define and export pure TypeScript domain types in `frontend/src/tracking/facialExpressions.ts` without any React or external ML dependency: `SentenceType` (`'statement' | 'question' | 'negation'`), `EmotionalTone` (`'neutral' | 'positive' | 'urgent'`), `StaticBlendshapeScores` (`question`, `positive`, `urgent` numbers in `[0, 1]`), and `FacialExpressionState` (combining `sentenceType`, `tone`, `scores`, `headShakeActive`, and a `confidence` number in `[0, 1]`).

#### Scenario: Core types are framework-independent
- **WHEN** a tracking or classification module imports types and functions from `frontend/src/tracking/facialExpressions.ts`
- **THEN** the module loads and executes in a pure TypeScript/Node/Vitest environment without importing React or instantiating any ML model

## ADDED Requirements

### Requirement: Stateful Facial State Classification
The system SHALL provide a stateful classifier that takes one tracking frame (or `null`) per video frame and returns a combined `FacialExpressionState`, or `null` when no face is present. It SHALL combine the static blendshape scores and the lateral head-shake detection without running any additional ML model.

#### Scenario: Face present yields a state
- **WHEN** a frame with face landmarks and blendshapes is processed
- **THEN** the classifier returns a `FacialExpressionState` whose `scores` are the smoothed static scores in `[0, 1]` and whose `headShakeActive` reflects the head-shake detection

#### Scenario: Neutral face yields a neutral statement
- **WHEN** frames with a neutral resting face are processed
- **THEN** the classifier returns `sentenceType: 'statement'` and `tone: 'neutral'`

### Requirement: Facial Cue Hysteresis
The system SHALL activate a facial cue (question, positive, urgent) only after its smoothed score stays at or above an enter threshold for a minimum enter time, and SHALL deactivate it only after the score stays below a lower exit threshold for a minimum exit time. Enter and exit times SHALL be measured from frame timestamps, not frame counts.

#### Scenario: Single-frame spike is ignored
- **WHEN** a cue's raw score jumps to maximum for one frame between neutral frames
- **THEN** the cue does not become active and the returned state does not change

#### Scenario: Brief mouthing flash is ignored
- **WHEN** mouth-driven cues (smile or frown) appear for less than the enter time, as during silent mouthing
- **THEN** neither `positive` nor `urgent` tone becomes active

#### Scenario: Sustained cue activates
- **WHEN** a cue's raw score stays high for longer than its enter time
- **THEN** the cue becomes active

#### Scenario: Active cue survives a brief dip
- **WHEN** an active cue's score drops below the exit threshold for less than the exit time and then recovers
- **THEN** the cue stays active throughout

#### Scenario: Frame rate independence
- **WHEN** the same sustained cue is fed at 30 FPS and at 15 FPS for the same duration
- **THEN** the cue activates after about the same elapsed time in both cases

### Requirement: Negation From Head Shake
The system SHALL report `sentenceType: 'negation'` exactly while the head-shake detection reports active, without adding a further entry delay.

#### Scenario: Head shake yields negation
- **WHEN** the head-shake detection becomes active
- **THEN** the classifier reports `sentenceType: 'negation'` on that same frame

#### Scenario: Negation ends with the head-shake hold
- **WHEN** the head-shake detection becomes inactive after its hold
- **THEN** the classifier no longer reports `negation`

### Requirement: Sentence Type and Tone Precedence
The system SHALL choose `sentenceType` by precedence negation over question over statement. While a question or negation is active, the system SHALL NOT report `tone: 'urgent'`. With no active sentence cue, if both positive and urgent are active, the tone with the higher smoothed score SHALL win.

#### Scenario: Negation overrides question
- **WHEN** the question cue and the head shake are both active
- **THEN** the classifier reports `sentenceType: 'negation'`

#### Scenario: Question overrides statement
- **WHEN** the question cue is active and no head shake is active
- **THEN** the classifier reports `sentenceType: 'question'`

#### Scenario: Urgent suppressed during question
- **WHEN** the urgent cue and the question cue are both active
- **THEN** the classifier reports `sentenceType: 'question'` and a tone other than `urgent`

#### Scenario: Urgent suppressed during negation
- **WHEN** the urgent cue and the head shake are both active
- **THEN** the classifier reports `sentenceType: 'negation'` and a tone other than `urgent`

#### Scenario: Urgent statement
- **WHEN** the urgent cue is active and neither question nor head shake is active
- **THEN** the classifier reports `sentenceType: 'statement'` and `tone: 'urgent'`

### Requirement: Classification Confidence
The system SHALL report a `confidence` in `[0, 1]` for the state's deciding cue: the head-shake evidence for negation, the smoothed question score for a question, and otherwise the smoothed score of the active tone, or the inverse of the strongest smoothed score for a neutral statement.

#### Scenario: Confidence stays in range
- **WHEN** any sequence of frames is processed
- **THEN** every returned state has a finite `confidence` in `[0, 1]`

#### Scenario: Stronger question yields higher confidence
- **WHEN** two sustained questions with different eyebrow-raise strengths are classified
- **THEN** the stronger raise yields the higher `confidence`

### Requirement: Facial State Reset on Face Loss
The system SHALL return `null` and discard all smoothing, hysteresis and head-shake history on any frame that is `null` or has no face landmarks or no blendshapes. It SHALL also discard all history when the consumer requests a reset. Frames before a reset SHALL NOT affect later states.

#### Scenario: Face disappears
- **WHEN** a frame without a face arrives while a question is active
- **THEN** the classifier returns `null` on that frame

#### Scenario: Face returns without carry-over
- **WHEN** the face reappears after a face-loss frame
- **THEN** no cue is active until it satisfies its enter time again from frames after the face returned

#### Scenario: Explicit reset
- **WHEN** the consumer requests a reset while a cue is active
- **THEN** the next frame starts from a neutral statement with no carried-over cue

### Requirement: Facial State Classification Cost
The system SHALL classify each frame in under 0.5 ms on average on a typical desktop CPU, excluding the landmark model inference.

#### Scenario: Per-frame cost budget
- **WHEN** a long sequence of synthetic face frames is classified in the unit test environment
- **THEN** the average time per frame is below 0.5 ms

# facial-expression Specification

## Purpose

Detects grammatical non-manual markers and affective cues of the signer from on-device face landmarks and MediaPipe blendshapes, so translations can reflect questions, negation and emotional tone. Provides normalized expression scores and shared state types for real-time translation and UI feedback.

## Requirements

### Requirement: Lateral Head Shake Detection
The system SHALL detect a lateral head shake from per-frame face landmarks using a yaw measure normalized by the distance between the outer eye corners. A shake SHALL be detected when, within a sliding window of about 0.8 to 1.0 seconds, the yaw peak-to-peak amplitude exceeds a minimum threshold and the yaw direction reverses at least 2 times.

#### Scenario: Head shaken side to side
- **WHEN** the signer turns the head left and right repeatedly at about 2 to 4 Hz with clear amplitude for about one second
- **THEN** the detector reports the head shake as active

#### Scenario: Detection output exposes evidence
- **WHEN** a frame with face landmarks is processed
- **THEN** the detector reports, besides the active state, the current yaw peak-to-peak amplitude and the number of direction reversals in the window

### Requirement: Head Shake False-Positive Rejection
The system SHALL NOT report a head shake for a steady head, slow one-directional head turns, sideways body or head translation without rotation, changes in distance to the camera, or vertical head nods.

#### Scenario: Steady head
- **WHEN** the signer keeps the head still while landmark positions jitter slightly
- **THEN** the detector does not report a head shake

#### Scenario: Slow drift
- **WHEN** the signer slowly turns the head in one direction over the window
- **THEN** the detector does not report a head shake

#### Scenario: Body sway
- **WHEN** the whole face moves left and right in the image without the head rotating
- **THEN** the detector does not report a head shake

#### Scenario: Distance change
- **WHEN** the signer moves toward or away from the camera
- **THEN** the detector does not report a head shake

#### Scenario: Vertical nod
- **WHEN** the signer nods the head up and down repeatedly
- **THEN** the detector does not report a head shake

### Requirement: Head Shake Active Hold
After a head shake is detected, the system SHALL keep reporting it as active for a hold period of about 0.5 seconds and SHALL report it inactive once the hold has elapsed and no new shake is detected.

#### Scenario: Hold after shake ends
- **WHEN** a head shake was detected and the head then stays still
- **THEN** the detector reports the shake as active until about 0.5 seconds after detection and inactive afterwards

### Requirement: Head Shake Reset on Tracking Loss
The system SHALL discard all head-shake history and report inactive when face landmarks are missing or incomplete, when the time between consecutive frames exceeds a gap limit, or when frame timestamps do not increase. Frames before such an event SHALL NOT contribute to a later detection.

#### Scenario: Face disappears
- **WHEN** a frame arrives without face landmarks during or after head movement
- **THEN** the detector reports inactive and later detections use only frames after the face reappears

#### Scenario: Timestamp gap
- **WHEN** the time between two consecutive frames exceeds the gap limit
- **THEN** the detector discards its history and does not combine frames from before and after the gap

#### Scenario: Explicit reset
- **WHEN** the consumer requests a reset
- **THEN** the detector discards all history and reports inactive

### Requirement: Static Facial Expression Types
The system SHALL define and export pure TypeScript domain types in `frontend/src/tracking/facialExpressions.ts` without any React or external ML dependency: `SentenceType` (`'statement' | 'question' | 'negation'`), `EmotionalTone` (`'neutral' | 'positive' | 'urgent'`), `StaticBlendshapeScores` (`question`, `positive`, `urgent` numbers in `[0, 1]`), and `FacialExpressionState` (combining `sentenceType`, `tone`, `scores`, `headShakeActive`, and a `confidence` number in `[0, 1]`).

#### Scenario: Core types are framework-independent
- **WHEN** a tracking or classification module imports types and functions from `frontend/src/tracking/facialExpressions.ts`
- **THEN** the module loads and executes in a pure TypeScript/Node/Vitest environment without importing React or instantiating any ML model

### Requirement: Mirror-Invariant Symmetric Blendshape Lookup
The system SHALL compute bilateral facial blendshape signals by averaging anatomical `*Left` and `*Right` category pairs as `(left + right) / 2` so that horizontally mirrored camera feeds produce identical scores, and SHALL treat missing or non-finite blendshape categories as `0` without throwing an error.

#### Scenario: Swapping left and right blendshape values yields identical scores
- **WHEN** a tracking frame has asymmetric left and right blendshape scores (for example `mouthSmileLeft: 0.9, mouthSmileRight: 0.3`) and a mirrored frame swaps those left and right values (`mouthSmileLeft: 0.3, mouthSmileRight: 0.9`)
- **THEN** the static scorer produces identical `question`, `positive`, and `urgent` scores for both frames

#### Scenario: Missing blendshape categories default to zero
- **WHEN** a tracking frame contains a non-empty subset of blendshapes where some expected categories or one side of a left/right pair are absent
- **THEN** the static scorer treats each missing category as `0`, returns finite normalized scores in `[0, 1]`, and does not throw

### Requirement: Per-Frame Static Blendshape Expression Scoring
The system SHALL compute normalized `[0, 1]` static scores for `question`, `positive`, and `urgent` from a single `TrackingFrame`'s MediaPipe facial blendshapes:
- `question`: weighted `browInnerUp` and averaged `browOuterUpLeft`/`browOuterUpRight` plus an `eyeWideLeft`/`eyeWideRight` boost, gated down by averaged `browDownLeft`/`browDownRight`
- `positive`: averaged `mouthSmileLeft`/`mouthSmileRight` coupled with averaged `eyeSquintLeft`/`eyeSquintRight` and `cheekSquintLeft`/`cheekSquintRight` to favor genuine Duchenne smiles over mouth-only movement
- `urgent`: the stronger of furrowed tension (averaged `browDownLeft`/`browDownRight` reinforced by `noseSneerLeft`/`noseSneerRight` and `eyeSquintLeft`/`eyeSquintRight`) and distress tension (`browInnerUp` paired with averaged `mouthFrownLeft`/`mouthFrownRight`)

#### Scenario: Raised eyebrows produce a strong question score
- **WHEN** a tracking frame has high `browInnerUp` and `browOuterUpLeft`/`browOuterUpRight` with low `browDownLeft`/`browDownRight` and low `mouthFrownLeft`/`mouthFrownRight`
- **THEN** `question` scores strongly above neutral baseline while `positive` and `urgent` remain low

#### Scenario: Furrowed brows suppress question score
- **WHEN** a tracking frame has elevated `browDownLeft`/`browDownRight` alongside `browInnerUp`
- **THEN** the `browDown` gate reduces `question` substantially compared to the same eyebrow raise with zero `browDown`

#### Scenario: Warm Duchenne smile scores higher than mouth-only movement
- **WHEN** one tracking frame has high `mouthSmileLeft`/`mouthSmileRight` together with `eyeSquintLeft`/`eyeSquintRight` and `cheekSquintLeft`/`cheekSquintRight`, and a second frame has the same `mouthSmile` values with zero squint
- **THEN** the Duchenne smile frame yields a substantially higher `positive` score than the mouth-only frame, while `question` and `urgent` remain low

#### Scenario: Eye squint alone does not trigger positive score
- **WHEN** a tracking frame has high `eyeSquintLeft`/`eyeSquintRight` and `cheekSquintLeft`/`cheekSquintRight` with zero `mouthSmileLeft`/`mouthSmileRight`
- **THEN** `positive` scores `0`

#### Scenario: Furrowed brow tension produces a strong urgent score
- **WHEN** a tracking frame has high `browDownLeft`/`browDownRight` with elevated `noseSneerLeft`/`noseSneerRight` and `eyeSquintLeft`/`eyeSquintRight`
- **THEN** `urgent` scores strongly above neutral baseline while `question` and `positive` remain low

#### Scenario: Distress expression produces a strong urgent score
- **WHEN** a tracking frame has high `browInnerUp` paired with high `mouthFrownLeft`/`mouthFrownRight`
- **THEN** `urgent` scores strongly above neutral baseline

#### Scenario: Neutral baseline keeps all scores low
- **WHEN** a tracking frame contains low neutral resting blendshape values across all categories
- **THEN** `question`, `positive`, and `urgent` all remain near zero within `[0, 1]`

### Requirement: Null Return on Missing Face or Blendshapes
The system SHALL return `null` from the static blendshape scorer whenever the input frame is `null`, `frame.face` is empty, or `frame.blendshapes` is empty.

#### Scenario: Null frame returns null
- **WHEN** `null` is passed to the static blendshape scorer
- **THEN** the scorer returns `null`

#### Scenario: Empty face landmarks returns null
- **WHEN** a tracking frame has an empty `face` array
- **THEN** the scorer returns `null`

#### Scenario: Empty blendshapes returns null
- **WHEN** a tracking frame has face landmarks but an empty `blendshapes` array
- **THEN** the scorer returns `null`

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

### Requirement: Live Facial Expression Readout Panel Presentation
The system SHALL present the live facial expression readout as two clearly labeled entries — `Grammar` (`Statement`, `Question`, `Negation`) and `Tone` (`Neutral`, `Positive`, `Urgent`) — exposing live state updates accessibly via `aria-live="polite"` and falling back to `Not detected` when the expression state is `null`.

#### Scenario: Detected state renders Grammar and Tone labels accessibly
- **WHEN** a non-null `FacialExpressionState` is passed to the readout panel
- **THEN** the panel displays the mapped `Grammar` and `Tone` labels with `aria-live="polite"` and avoids unnecessary re-renders when only continuous scores change

#### Scenario: Null state renders Not detected fallback
- **WHEN** `null` is passed to the readout panel
- **THEN** both `Grammar` and `Tone` entries display `Not detected` with `aria-live="polite"`

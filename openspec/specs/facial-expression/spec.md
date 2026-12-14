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
The system SHALL define and export pure TypeScript domain types in `frontend/src/tracking/facialExpressions.ts` without any React or external ML dependency: `SentenceType` (`'statement' | 'question' | 'negation'`), `EmotionalTone` (`'neutral' | 'positive' | 'urgent'`), `StaticBlendshapeScores` (`question`, `positive`, `urgent` numbers in `[0, 1]`), and `FacialExpressionState` (combining `sentenceType`, `tone`, `scores`, and `headShakeActive`).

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

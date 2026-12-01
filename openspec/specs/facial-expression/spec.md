# facial-expression Specification

## Purpose

Detects grammatical non-manual markers and affective cues of the signer from on-device face landmarks and blendshapes, so translations can reflect questions, negation and emotional tone.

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

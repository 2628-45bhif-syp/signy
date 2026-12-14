# Spec Delta

## ADDED Requirements

### Requirement: Live Facial Expression and Emotion Panel Readout
The system SHALL display a live facial expression and emotion readout panel directly below the live camera view showing the active grammatical non-manual state (`Statement`, `Question`, or `Negation`) and emotional tone (`Neutral`, `Positive`, or `Urgent`) derived on-device from MediaPipe facial blendshapes and face landmarks, SHALL display `Not detected` for both readouts whenever no face is visible or tracking is inactive, and SHALL continue updating in real time even when the skeleton overlay is hidden.

#### Scenario: Live facial expression and tone displayed when face is visible
- **WHEN** tracking produces consecutive video frames containing a visible signer's face and blendshapes expressing a sustained grammatical cue or emotional tone
- **THEN** the readout panel below the live camera updates in real time to display the active `Grammar` (`Statement`, `Question`, or `Negation`) and `Tone` (`Neutral`, `Positive`, or `Urgent`) states

#### Scenario: No face visible or tracking inactive displays Not detected
- **WHEN** no tracking frame has been produced yet, tracking stops, or a frame contains no face landmarks or blendshapes
- **THEN** both the `Grammar` and `Tone` entries in the facial expression panel display `Not detected` without retaining stale values

#### Scenario: Facial expression panel continues updating when skeleton overlay is hidden
- **WHEN** the user toggles the skeleton overlay off while the live camera stream is active
- **THEN** the skeleton overlay canvas is hidden while the facial expression and emotion panel below the camera continues updating from incoming frames

## MODIFIED Requirements

### Requirement: Frame Processing Budget Under 33 ms
The system SHALL benchmark single-frame landmark tracking and rendering across 640x480 video input — measuring MediaPipe inference, result mapping, head and hand coordinate extraction, facial expression state classification, and skeleton overlay drawing — and SHALL complete application frame processing (result mapping, coordinate extraction, facial state classification, and skeleton overlay rendering) with a 95th-percentile (`p95`) duration strictly below 33 ms per frame (30 FPS) after initial model warm-up.

#### Scenario: Pipeline benchmark against 640x480 sign video frames
- **WHEN** a sequence of 640x480 video frames containing a visible signer is processed through the full tracking pipeline after warm-up frames
- **THEN** each pipeline stage (inference, result mapping with coordinate selection and facial state classification, and canvas overlay drawing) is measured, facial expression state classification produces non-null states for frames with detected face and blendshapes, and the 95th-percentile frame processing duration of mapping and rendering (`appProcessing.p95`) is strictly less than 33 ms

#### Scenario: Stage-by-stage timing breakdown
- **WHEN** the frame processing performance benchmark runs
- **THEN** the benchmark records and outputs separate timing metrics (including minimum, average, median, 95th-percentile, and maximum duration in milliseconds, plus `< 33 ms` pass/warn status) for landmark inference, result mapping/coordinate extraction/facial state classification, skeleton canvas rendering, combined application processing, and total per-frame execution

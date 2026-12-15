/opsx:explore

# Issue #37 - Combine facial cues into hysteresis-smoothed state classifier

## Your Task

### Task Type (Branch Prefix)

feat - New feature or capability

### Description

Create a stateful pure-TypeScript classifier (frontend/src/tracking/facialStateClassifier.ts, e.g. createFacialStateClassifier()) that combines static blendshape scores (#32) and lateral head-shake detection (#36) into a flicker-free FacialExpressionState | null ({ sentenceType, tone, confidence }).

Apply EMA smoothing and consecutive-frame entry/exit hysteresis (~4–6 frames to enter, lower threshold to exit) to suppress 30 FPS jitter and silent German mouthing flashes. Enforce clear precedence (negation > question > statement; suppress urgent conflict during active question/negation) and reset immediately to null when no face is present. Keep per-frame cost < 0.5 ms with zero extra ML models.

### Definition of Done

    createFacialStateClassifier() implemented in frontend/src/tracking/facialStateClassifier.ts uniting static blendshape scores ([TASK] Score static facial blendshapes for question, positive, and urgent cues #32) and head-shake state ([TASK] Detect lateral head shake from face landmarks using 2D yaw proxy #36)
    Hysteresis/debounce prevents single-frame spikes and mouthing glitches from flickering states
    Precedence rules and face-loss reset to null verified by unit tests in frontend/src/tracking/facialStateClassifier.test.ts
    Tested and executable on dev (feat/37-facial-state-classifier)
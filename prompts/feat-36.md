/opsx:explore

# Issue #36 - Detect head shake

## Overview

Detect lateral head shake from face landmarks using 2D yaw proxy.  

## Your Task

First, explain to me how you will achieve that and what preexisting features you will use, how you'll make sure that if other body parts will be tracked, your implementation won't break that and what technologies you'll use. 


Here is the user story and acceptance criteria (both in german):

User Story

Create a stateful, zero-allocation sliding-window head-shake detector (frontend/src/tracking/headShake.ts) using face landmarks (face[1] nose tip, face[33]/face[263] outer eyes, face[10] forehead, face[152] chin), because HolisticLandmarkerResult does not expose facialTransformationMatrixes.  

Compute a translation- and distance-invariant 2D yaw proxy ((face[1].x - eyeMidX) / eyeSpan) over a fixed ring buffer (~0.8–1.0 s window keyed by timestampMs) with EMA smoothing. Trigger lateral head shake when peak-to-peak yaw amplitude and slope sign reversals (>= 2–3) exceed thresholds while vertical pitch does not dominate. Include a short active hold cooldown (~0.5 s) and full reset() when face landmarks vanish or timestamps gap.  

Definition of Done

    Sliding-window head-shake detector implemented in frontend/src/tracking/headShake.ts with update(frame) and reset()
    Translation-/distance-invariant 2D yaw proxy rejects steady head, slow drift, body sway, and vertical head nods
    Unit tests in frontend/src/tracking/headShake.test.ts cover lateral oscillation detection, false-positive rejection, cooldown decay, and face-loss reset
    Tested and executable on dev (feat/36-head-shake-detector)
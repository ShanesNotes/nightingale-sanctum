# Nightingale Sanctum
<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Local python3 server.py, WebGL2 with Three.js and GLSL, plain browser modules. No public deployment.

## Users

Shane inspecting the Rust build, clinicians rehearsing an orthostatic question on a simulated patient, and developers studying the pilot's learned beliefs.

## Product Purpose

Compare a measured replay with alternative recorded maneuvers, inspect a fault down to the failing beat and trace a modeled connection back to its implementation.

## Capabilities and Constraints

Replay synthetic fixtures. Preserve the boundary between State, Observation, Chart and Belief. Keep unresolved channels and solver limitations visible. No real patient care, clinical claims, or modifications to the engine.

## Evidence on Hand

The Rust topology and local tracker, the GP04 and GP19 artifacts, and the two clinical workspace recordings. Different runs have independent clocks. The product comparison of paired histories is exploratory.

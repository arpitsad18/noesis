# Hold the Beam and archive integration

Review branch `integration/act-one-duel` against `main` at `29d12bf`. Tested code commit `02ad8795e39835103a87a6949ed7992bc23c7880`. The following commit adds this log only.

The candidate starts at `feature/act-one-playable` (`2f0c0f0`). Local merge `1811617` includes PR #2 (`7a2d029`) with its scoring, decoys, spoken wagers and start-over protections. The prologue buttons were the only merge conflict. PR #2 remains separate and open. This candidate already includes both histories.

## Changes to try

- Home offers separate resumes. Act I replays the seed and inputs from `noesis.reel.v1`, including an armed flash. Restart explicitly abandons that reel. Entering the archive resumes existing progress. Replacing it from Room Zero or Start Over requires confirmation. Erase Local Mind also clears the active reel.
- Held keys cannot advance repeatedly. Enter uses the focused button, focus survives redraws, and short, slow or diagonal drags are ignored. A double image signals a bluff over the last bolt. One decoy per hall prevents a second miss from closing every exit.
- The opening wager is a seeded guess. Only cleared doors count in halls 01 and 06. The HUD and notes expose the check and digest before the return. Hall 06 waits for verification, with an unsealed fallback after four seconds or Web Crypto failure. Resume recomputes the check. The ending exposes the exact hash input. Local checks establish digest agreement only.
- Classic points stand alone. L/R balance measures marginal entropy alongside tap hit rate. Forecast stats exclude retrospective tap results. Empty values display a dash, silent minus spoken is descriptive, and 0.250 Brier is the constant 50% baseline.

## Verification

- Node 24.22.3 ran `npm test` with 47/47 passing. All source and test JS passed `node --check`. CSS braces balanced and `git diff --check` passed.
- `node --test tests/reel.test.js` uses the same 2,000 seeds per strategy across all five modifiers. Random won 726, avoiding all lenses 897, following all 56, favoring center 0, flashing each available lens 344, and following doubles while avoiding singles 1,236. The cue gained 16.95 percentage points over blanket avoidance. This measures bot play. First-time human comprehension still needs playtesting.
- Headless Chromium through the actual local entry point at 1280×720 and 375×812 touch emulation. Reel 100000 won via LCRLLC and lost via CLC on both. Checked taps, four swipe directions, short and diagonal drags, held keys, focus, native Enter, reduced motion, restart and erase cancellation/confirmation, Glass Box, memory fallback and refresh. Reviewed screenshots with no horizontal overflow at those sizes.
- Created a round-two save through the original main entry point, transferred it to the local candidate origin and resumed the same encounter after Act I. A full 12-round duel awarded 12 points with 11 verified envelopes. Alternating taps showed 1 bit and 13/14 hits.
- Independently recomputed SHA-256 from the displayed input. Checked a blocked Hall 06 step, reload and successful exit with an unchanged digest. Delayed, rejected, unavailable, stalled and mismatched digests all behaved as labeled.
- Direct Google Fonts requests raised Chromium certificate errors in this environment. Final checks served the same fonts from a local test cache and recorded zero page or console errors. No physical device, audio, Safari or production validation. Blocked storage only lasts for the tab. Future changes to seeded rules may need a reel migration.

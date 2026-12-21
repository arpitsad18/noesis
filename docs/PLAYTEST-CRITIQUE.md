# NOESIS: Cycle I playtest critique

**Decision:** Build a shorter, story-first opening around one observable prediction. Keep the full seven-archetype lab as a separate mode. This is a proposal, not an implementation.

## What to keep

- The ivory-paper interface, serif headings, and moving ink geometry give the game a distinctive archival identity.
- The paid peek in The Two Vessels gives information a real cost. The Five-Round Ledger makes repeated choices matter by letting the counterpart respond.
- The strongest reveal was the mirror pair: I took 920 guaranteed in the gain frame and chose the gamble when the same ending balances were framed as a loss. The two choices made a stronger case than a personality label.

## P0 — Fix misleading claims

- **Rename “Entropy Rate” to “Left/right balance”** everywhere the statistic is the marginal entropy of the two button counts. An alternating 14-move test showed 1.00 bits/move while the machine correctly predicted 13/14. Show predictive hits and alternation separately; never equate equal counts with randomness.
  - Acceptance: an alternating fixture and a block of seven lefts then seven rights have equal marginal balance, but the display reports different sequence behavior. Verify both the encounter and the dossier.
- **Separate game score from forecast quality.** The tested dossier declared a model win at 7–4 while reporting Brier 0.260 against 0.250 for assigning 50% to every binary forecast. A ledger win does not imply beating that baseline; show forecast count, baseline, and small-sample limitations.
  - Acceptance: a score win paired with Brier 0.260 can render “won the ledger” and “did not beat the 50/50 baseline” together, with neither contradicting the other.
- **Label synthetic consensus.** The Witnessed Room says 74% of 200 archived readers picked a seal. Cite real data if it exists; otherwise disclose that the social proof is fictional in the debrief. Frame trait estimates as tendencies in this run, not validated psychological measurements.

## P1 — Ship one story-first opening

1. Start on a consequential choice. Keep the archival atmosphere, but move the proof explanation behind a small “Prediction sealed” control. Show just enough text to act.
2. Bring the same decision structure back in a different setting with equivalent payoffs. Remove the spoiler that the same math will return. Show both choices together afterward, including when they agree. Say when the response changed; don’t claim a single comparison proves why.
3. Have NOESIS make one explicit forecast based on prior evidence. Let a correct forecast or a miss change the next scene. In the debrief, show the forecast, the observed choice, and what the game has learned or still doubts. Replace the announced control swap with a fair challenge rather than instructing the player what to notice.
4. Put two or three concrete receipts, including a miss where there is one, above the archetype label and chart. Keep the full methods, uncertainty, and proof details in the Glass Box.

**Playtest gate:** Can a first-time player point to the moment the game responded to their specific decisions without quoting a trait score? Try both matching and diverging choices; repeat on mobile before calling it ready. Prioritize this over adding more instruments.

## Handoff log

- Reviewed deployed commit `93c5d05` on desktop Chrome. Completed Cycle I, inspected the final dossier and Glass Box, and opened Cycle II.
- Findings above are from that run, including the deterministic alternating-input check. Mobile layout, audio, full Cycle II, and export/erase behavior were not tested.
- This PR changes documentation only. No runtime tests were run; no gameplay code or production deployment was changed.

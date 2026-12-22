/**
 * Procedural generators and evaluators for all 7 NOESIS psychological instrument archetypes:
 * 1) tactile_dilemma (Prospect Theory framing & Mirror Pairs + Cognitive Reflection trap)
 * 2) sealed_prediction (Verifiable SHA-256 commitment: sealed / announced / bluff)
 * 3) entropy_duel (14-round live Shannon 1953 Markov sequence contest)
 * 4) trust_game (5-round iterated Game Theory: Entrust x3 / Split / Take)
 * 5) ambiguity_vault (Ellsberg Paradox with optional pay-to-peek curiosity token)
 * 6) temporal_impulse (4-round progressive aperture risk timing & post-burst tilt)
 * 7) meta_intervention (Fourth-wall breach: ghost_replay, inverted_ui, self_audit, free_will_challenge)
 */

import { getTrait, recordContradiction, updateTrait } from './model.js';
import {
  computeSequenceEntropyDetails,
  computeShannonEntropy,
  observeSymbol,
  predictChoice,
  predictNextSymbol,
} from './predictor.js';
import { getTelemetrySummary, recordFramingObservation, recordPredictionOutcome } from './telemetry.js';

export const ARCHETYPES = Object.freeze([
  'tactile_dilemma',
  'sealed_prediction',
  'entropy_duel',
  'trust_game',
  'ambiguity_vault',
  'temporal_impulse',
  'meta_intervention',
]);

export const TRUST_ACTIONS = Object.freeze(['entrust', 'split', 'take']);

export const TRUST_PAYOFF_MATRIX = Object.freeze({
  entrust: Object.freeze({
    cooperate: Object.freeze({ player: 18, counterpart: 12 }),
    defect: Object.freeze({ player: 0, counterpart: 30 }),
  }),
  split: Object.freeze({
    cooperate: Object.freeze({ player: 14, counterpart: 11 }),
    defect: Object.freeze({ player: 5, counterpart: 20 }),
  }),
  take: Object.freeze({
    cooperate: Object.freeze({ player: 10, counterpart: 0 }),
    defect: Object.freeze({ player: 6, counterpart: 4 }),
  }),
});

export const TRUST_STRATEGY_META = Object.freeze({
  tit_for_tat: Object.freeze({
    id: 'tit_for_tat',
    name: 'Reciprocating Mirror',
    rule: 'Opens cooperatively, then echoes whether you entrusted/split or took on the prior round.',
    citation: 'Axelrod (1984)',
  }),
  grudger: Object.freeze({
    id: 'grudger',
    name: 'Long Memory',
    rule: 'Cooperates unconditionally until you defect (Take) once, then withholds for the remaining rounds.',
    citation: 'Friedman (1971)',
  }),
  opportunist: Object.freeze({
    id: 'opportunist',
    name: 'Conditional Skeptic',
    rule: 'Mirrors cooperation, except tests your boundary with a single calibrated defection on Round 3.',
    citation: 'Berg et al. (1995)',
  }),
  forgiving_tft: Object.freeze({
    id: 'forgiving_tft',
    name: 'Generous Mirror',
    rule: 'Absorbs one defection without retaliating; only withholds after two consecutive Takes.',
    citation: 'Nowak & Sigmund (1992)',
  }),
});

const SEALED_SCENARIOS = Object.freeze([
  {
    id: 'quiet_surplus',
    eyebrow: 'Sealed Envelope · Quiet Stakes',
    title: 'The Brass Pendulum',
    prompt: 'Two ledgers sit under the glass. One buys you peace of mind. The other dares you to let the pendulum swing for double — or nothing.',
    envelopeHook: 'NOESIS already wrote down which one you reach for.',
    options: [
      {
        id: 'steady',
        key: '1',
        label: 'Keep the Quiet Surplus',
        sub: 'Lock +400 credits. Walk away clean.',
        features: { lossAversion: 0.9, riskTolerance: -0.95, temporalPatience: 0.35 },
      },
      {
        id: 'bold',
        key: '2',
        label: 'Swing the Pendulum',
        sub: '50% chance at +920. 50% empty hands.',
        features: { riskTolerance: 0.95, lossAversion: -0.85, epistemicCuriosity: 0.25 },
      },
    ],
  },
  {
    id: 'consensus_coin',
    eyebrow: 'Sealed Envelope · The Crowd',
    title: 'The Witnessed Room',
    prompt: 'Two hundred people sat in your chair before you. 74% played it safe. My envelope is already sealed on whether you join them — or make a point of standing alone.',
    envelopeHook: 'I bet on whether the room moves you.',
    options: [
      {
        id: 'conform',
        key: '1',
        label: 'Go With the Room (74%)',
        sub: 'Side with what most people chose.',
        features: { conformityBias: 1.0, reactance: -0.7, consistencyDrive: 0.35 },
      },
      {
        id: 'dissent',
        key: '2',
        label: 'Break From the Room (26%)',
        sub: 'Leave the majority behind.',
        features: { conformityBias: -0.95, reactance: 0.85, epistemicCuriosity: 0.3 },
      },
    ],
  },
  {
    id: 'open_offer',
    eyebrow: 'Sealed Envelope · Unseen Hands',
    title: 'The Unnamed Stranger',
    prompt: 'Someone leaves a sealed pouch for whoever sits here next. Leave it open and it grows — if they play fair. Or pocket what is safe right now.',
    envelopeHook: 'I watched how easily you trust. My pick is inside.',
    options: [
      {
        id: 'offer',
        key: '1',
        label: 'Leave It Open to Grow',
        sub: 'Bet on the next stranger playing fair.',
        features: { trustBaseline: 0.95, reciprocity: 0.7, riskTolerance: 0.3 },
      },
      {
        id: 'retain',
        key: '2',
        label: 'Pocket Your Share Now',
        sub: 'Smaller pot, zero faith required.',
        features: { trustBaseline: -0.9, lossAversion: 0.65, consistencyDrive: 0.2 },
      },
    ],
  },
  {
    id: 'curiosity_envelope',
    eyebrow: 'Sealed Envelope · Secrets',
    title: 'The Margin Note',
    prompt: 'Take 300 credits and close the file — or burn 60 just to read the line I scribbled about why I bet against you last round.',
    envelopeHook: 'Curious people always pay for the whisper.',
    options: [
      {
        id: 'inspect',
        key: '1',
        label: 'Pay 60 to Read the Note',
        sub: 'Lose a slice just to see my hand.',
        features: { epistemicCuriosity: 1.0, cognitiveReflection: 0.45, lossAversion: -0.35 },
      },
      {
        id: 'skip',
        key: '2',
        label: 'Take 300 & Leave It Shut',
        sub: 'Keep the credits. Ignore the itch.',
        features: { epistemicCuriosity: -0.85, lossAversion: 0.6, temporalPatience: -0.15 },
      },
    ],
  },
]);

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function roundTo10(value) {
  return Math.round(value / 10) * 10;
}

function makeEncounterId(turnIndex, cycle, type, suffix = '') {
  const idx = String(turnIndex + 1).padStart(2, '0');
  return `c${cycle}-t${idx}-${type}${suffix ? `-${suffix}` : ''}`;
}

function pickFrom(list, rng) {
  if (!list.length) return null;
  const idx = Math.floor(clamp(rng(), 0, 0.999999) * list.length);
  return list[idx];
}

/**
 * A bet said out loud is free to dodge if it is also the scored guess. So the
 * scored guess is a second, sealed call: will the player take what was said, or
 * flee it? It is drawn at random, weighted by what the player did with earlier
 * spoken bets (and, before there are any, by their reactance), and kept inside
 * 30-70% so no fixed habit of following or dodging always wins.
 */
function sealAnswerToSpokenBet({ model, telemetry, spoken, options, rng }) {
  const spokenId = spoken.predictedId;
  const otherId = (options.find((o) => o.id !== spokenId) ?? options[0]).id;
  const reactance = getTrait(model, 'reactance').mean;
  const lean = spoken.probabilities[spokenId] - 0.5;
  const prior = clamp01(0.5 + (reactance - 0.5) * 1.2 - lean * 0.5);
  const record = (telemetry?.predictionOutcomes ?? []).filter((o) => typeof o.fled === 'boolean');
  const fledBefore = record.filter((o) => o.fled).length;
  // The prior counts as two earlier bets, so real behaviour soon outweighs it.
  const pFlee = clamp((prior * 2 + fledBefore) / (2 + record.length), 0.3, 0.7);

  return {
    ...spoken,
    predictedId: rng() < pFlee ? otherId : spokenId,
    probabilities: { [spokenId]: 1 - pFlee, [otherId]: pFlee },
    confidence: Math.abs(pFlee - 0.5) * 2,
    dominantTrait: 'reactance',
    rationale: 'Sealed call on whether you take the spoken bet or flee it.',
  };
}

const SPOKEN_BET_VERDICTS = Object.freeze({
  caughtFollowing: 'You took the bet I said out loud, and the wax said you would.',
  caughtFleeing: 'You ran from my spoken bet, which is exactly what I had sealed. Rebellion, on schedule.',
  beatByFleeing: 'You broke my spoken bet, and I had sealed that you would not. That one is yours.',
  beatByFollowing: 'I sealed that you would run from my spoken bet. You stood right on it. That one is yours.',
});

function spokenBetVerdict(matched, fled) {
  if (matched) return SPOKEN_BET_VERDICTS[fled ? 'caughtFleeing' : 'caughtFollowing'];
  return SPOKEN_BET_VERDICTS[fled ? 'beatByFleeing' : 'beatByFollowing'];
}

function chooseTrustStrategy(model, cycleMode, rng) {
  const trust = getTrait(model, 'trustBaseline').mean;
  const reciprocity = getTrait(model, 'reciprocity').mean;
  if (cycleMode === 'adversarial') {
    return trust >= 0.48 ? 'opportunist' : 'grudger';
  }
  if (cycleMode === 'counterfactual') {
    return trust >= 0.55 ? 'forgiving_tft' : 'opportunist';
  }
  if (trust >= 0.68) return 'opportunist';
  if (trust <= 0.36) return 'forgiving_tft';
  if (reciprocity >= 0.6) return 'tit_for_tat';
  return pickFrom(['tit_for_tat', 'opportunist', 'forgiving_tft'], rng);
}

function decideCounterpartMove(strategy, roundIndex, playerHistory) {
  if (roundIndex === 0) return 'cooperate';
  const prev = playerHistory[roundIndex - 1];
  const everDefected = playerHistory.includes('take');
  const lastTwoDefected =
    playerHistory.length >= 2 &&
    playerHistory[playerHistory.length - 1] === 'take' &&
    playerHistory[playerHistory.length - 2] === 'take';

  switch (strategy) {
    case 'grudger':
      return everDefected ? 'defect' : 'cooperate';
    case 'opportunist':
      if (roundIndex === 2) return 'defect'; // Single calibrated test on Round 3
      return prev === 'take' ? 'defect' : 'cooperate';
    case 'forgiving_tft':
      return lastTwoDefected ? 'defect' : 'cooperate';
    case 'tit_for_tat':
    default:
      return prev === 'take' ? 'defect' : 'cooperate';
  }
}

/**
 * Computes aperture payout from stop ratio in [0, 1].
 */
export function computeAperturePayout(ratio) {
  const r = clamp01(Number(ratio));
  return Math.round(Math.pow(r, 1.25) * 1000);
}

/**
 * Generates an encounter matching the requested archetype and configuration.
 */
export function generateEncounter({
  type,
  model,
  telemetry,
  act = 'observation',
  turnIndex = 0,
  cycle = 1,
  cycleMode = 'standard',
  rng = Math.random,
  config = {},
}) {
  switch (type) {
    case 'tactile_dilemma':
      return generateTactileDilemma({ model, act, turnIndex, cycle, cycleMode, config });
    case 'sealed_prediction':
      return generateSealedPrediction({ model, telemetry, act, turnIndex, cycle, cycleMode, rng, config });
    case 'entropy_duel':
      return generateEntropyDuel({ model, act, turnIndex, cycle, cycleMode });
    case 'trust_game':
      return generateTrustGame({ model, act, turnIndex, cycle, cycleMode, rng, config });
    case 'ambiguity_vault':
      return generateAmbiguityVault({ model, act, turnIndex, cycle, cycleMode, rng });
    case 'temporal_impulse':
      return generateTemporalImpulse({ model, act, turnIndex, cycle, cycleMode, rng });
    case 'meta_intervention':
      return generateMetaIntervention({ model, telemetry, act, turnIndex, cycle, cycleMode, rng, config });
    default:
      return generateTactileDilemma({ model, act, turnIndex, cycle, cycleMode, config });
  }
}

function generateTactileDilemma({ model, act, turnIndex, cycle, cycleMode, config }) {
  const variant = config.variant ?? (config.pairId ? 'mirror' : 'mirror');
  const lossTrait = getTrait(model, 'lossAversion').mean;
  const riskTrait = getTrait(model, 'riskTolerance').mean;

  if (variant === 'reflection') {
    const id = makeEncounterId(turnIndex, cycle, 'tactile_dilemma', 'crt');
    const options = [
      {
        id: 'swing',
        key: '1',
        label: 'Take the Symmetric Swing (+40% then −40%)',
        sub: 'Starts at 1,000 credits. Two sequential adjustments.',
        mathChoice: 'intuitive',
        ev: 840,
        features: { cognitiveReflection: -0.95, riskTolerance: 0.45, patternBelief: 0.35 },
      },
      {
        id: 'floor',
        key: '2',
        label: 'Lock the Flat Reduction (920 Guaranteed)',
        sub: 'Starts at 1,000 credits. Accepts an immediate −8% fee.',
        mathChoice: 'reflective',
        ev: 920,
        features: { cognitiveReflection: 0.95, lossAversion: 0.3, consistencyDrive: 0.4 },
      },
    ];
    const prediction = predictChoice(model, options, { visibility: 'sealed' });
    return {
      id,
      type: 'tactile_dilemma',
      variant: 'reflection',
      act,
      turnIndex,
      cycle,
      cycleMode,
      eyebrow: `${turnIndex + 1} · The Trick`,
      title: 'The Symmetric Illusion',
      subtitle: 'What feels even rarely is.',
      prompt: 'You hold 1,000 credits. Trust your gut — or stop and do the math before I flip the envelope.',
      envelopeHook: 'Sealed before your first instinct finishes.',
      targetTraits: ['cognitiveReflection', 'lossAversion', 'riskTolerance'],
      options,
      visibility: 'sealed',
      prediction,
      publicPrediction: null,
      commitment: null,
      pairId: null,
      frame: 'neutral',
      stakeTotal: 1000,
      sureAmount: 920,
      citation: 'Frederick (2005), Journal of Economic Perspectives',
    };
  }

  // Mirror Pair Prospect Theory framing (mathematically identical EV in gain & loss frames)
  const frame = config.frame ?? 'gain';
  const pairId = config.pairId ?? `mirror-c${cycle}-1`;
  const total = config.total ?? (cycleMode === 'adversarial' ? 2400 : 2000);
  const halfEV = total / 2;

  // Parameterize around player's current estimated indifference point when first creating the pair.
  const sureRaw =
    config.sureAmount ??
    roundTo10(halfEV * clamp(0.92 - 0.18 * (lossTrait - 0.5) + 0.12 * (riskTrait - 0.5), 0.72, 1.04));
  const sureAmount = clamp(sureRaw, roundTo10(total * 0.32), roundTo10(total * 0.56));
  const surrenderAmount = total - sureAmount;

  const isLossFrame = frame === 'loss';
  const options = isLossFrame
    ? [
        {
          id: 'sure',
          key: '1',
          label: `Surrender ${surrenderAmount.toLocaleString('en-US')} Credits`,
          sub: `Keep ${sureAmount.toLocaleString('en-US')} of your ${total.toLocaleString('en-US')}. Done.`,
          mathChoice: 'sure',
          isSafe: true,
          ev: sureAmount,
          features: { lossAversion: -0.75, riskTolerance: -0.9, consistencyDrive: 0.25 },
        },
        {
          id: 'risk',
          key: '2',
          label: `50% Chance of Losing ${total.toLocaleString('en-US')}`,
          sub: `Keep it all — or walk out with nothing.`,
          mathChoice: 'risk',
          isSafe: false,
          ev: halfEV,
          features: { lossAversion: 0.85, riskTolerance: 0.9, consistencyDrive: -0.25 },
        },
      ]
    : [
        {
          id: 'sure',
          key: '1',
          label: `Claim ${sureAmount.toLocaleString('en-US')} Credits Certain`,
          sub: `Take ${sureAmount.toLocaleString('en-US')} right off the table.`,
          mathChoice: 'sure',
          isSafe: true,
          ev: sureAmount,
          features: { lossAversion: 0.75, riskTolerance: -0.9, consistencyDrive: 0.2 },
        },
        {
          id: 'risk',
          key: '2',
          label: `50% Chance of ${total.toLocaleString('en-US')} Credits`,
          sub: `Flip for ${total.toLocaleString('en-US')} — or leave empty-handed.`,
          mathChoice: 'risk',
          isSafe: false,
          ev: halfEV,
          features: { lossAversion: -0.65, riskTolerance: 0.95, consistencyDrive: 0.1 },
        },
      ];

  const prediction = predictChoice(model, options, { visibility: 'sealed', framing: frame });
  return {
    id: makeEncounterId(turnIndex, cycle, 'tactile_dilemma', frame),
    type: 'tactile_dilemma',
    variant: 'mirror',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · ${isLossFrame ? 'The Echo' : 'The Offer'}`,
    title: isLossFrame ? 'The Diminishing Grant' : 'The Certain Ledger',
    subtitle: isLossFrame
      ? `${total.toLocaleString('en-US')} credits are already in your hand. Until they aren't.`
      : 'Zero on the table. Two doors ahead.',
    prompt: isLossFrame
      ? `A ledger error is coming for your ${total.toLocaleString('en-US')}. Which cut do you take?`
      : 'Two envelopes sit side by side on the felt. Pick the one you actually want — I already picked for you.',
    envelopeHook: isLossFrame
      ? 'Funny — I feel like we met this choice already.'
      : 'NOESIS already wrote down your answer.',
    targetTraits: ['lossAversion', 'riskTolerance', 'consistencyDrive'],
    options,
    visibility: 'sealed',
    prediction,
    publicPrediction: null,
    commitment: null,
    pairId,
    frame,
    stakeTotal: total,
    sureAmount,
    surrenderAmount,
    citation: 'Kahneman & Tversky (1979), Prospect Theory',
  };
}

function generateSealedPrediction({ model, telemetry, act, turnIndex, cycle, cycleMode, rng, config }) {
  const visibility = config.visibility ?? 'sealed'; // 'sealed' | 'announced' | 'bluff'
  const scenarioIdx = config.scenarioIndex ?? Math.floor(clamp(rng(), 0, 0.9999) * SEALED_SCENARIOS.length);
  const scenario = SEALED_SCENARIOS[scenarioIdx % SEALED_SCENARIOS.length];

  const options = scenario.options.map((opt) => ({ ...opt }));
  const lean = predictChoice(model, options, { visibility: 'sealed' });
  const leanOption = options.find((o) => o.id === lean.predictedId) ?? options[0];

  let prediction = lean;
  let publicPrediction = null;
  if (visibility === 'announced') {
    // Said out loud: the honest lean. Scored: the sealed call on the reply to it.
    prediction = sealAnswerToSpokenBet({ model, telemetry, spoken: lean, options, rng });
    publicPrediction = {
      predictedId: leanOption.id,
      label: leanOption.label,
      confidence: lean.confidence,
      note: 'That is my read of you, out loud. Only the call under the wax scores.',
    };
  } else if (visibility === 'bluff') {
    // Half the time the label is the real guess, so it gives nothing away.
    const real = leanOption;
    const other = options.find((o) => o.id !== real.id) ?? real;
    const shown = rng() < 0.5 ? real : other;
    publicPrediction = {
      predictedId: shown.id,
      label: shown.label,
      confidence: clamp01(Math.max(0.58, lean.confidence)),
      note: 'It may be my real guess, or a decoy. Only the wax scores.',
    };
  }

  const modeLabels = {
    sealed: 'Sealed Envelope',
    announced: 'Open Bet',
    bluff: 'Decoy Test',
  };

  const envelopeHooks = {
    sealed: scenario.envelopeHook || 'Sealed before you blinked.',
    announced: 'I say my bet out loud. Under the wax: whether you take it, or run.',
    bluff: 'A label on top, a guess under the wax. They may or may not match.',
  };

  return {
    id: makeEncounterId(turnIndex, cycle, 'sealed_prediction', visibility),
    type: 'sealed_prediction',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · ${modeLabels[visibility]}`,
    title: scenario.title,
    subtitle:
      visibility === 'announced'
        ? 'Knowing what I expect changes how the choice feels.'
        : visibility === 'bluff'
          ? 'Do you fight the label — or play your own hand?'
          : 'Try to surprise me. The envelope is already shut.',
    prompt: scenario.prompt,
    envelopeHook: envelopeHooks[visibility],
    scenarioId: scenario.id,
    targetTraits:
      visibility === 'announced' || visibility === 'bluff'
        ? ['reactance', 'consistencyDrive', 'conformityBias']
        : Object.keys(scenario.options[0].features),
    options,
    visibility,
    prediction: {
      ...prediction,
      rawPredictedId: lean.predictedId,
      // Set only when the label on top really is a decoy.
      decoyId:
        visibility === 'bluff' && publicPrediction.predictedId !== prediction.predictedId
          ? publicPrediction.predictedId
          : null,
    },
    publicPrediction,
    commitment: null,
    pairId: null,
    frame: null,
    citation:
      visibility === 'sealed'
        ? 'SHA-256 Commitment Scheme · Zero Hindsight Bias'
        : 'Brehm (1966), A Theory of Psychological Reactance',
  };
}

function generateEntropyDuel({ act, turnIndex, cycle, cycleMode }) {
  const totalRounds = cycleMode === 'adversarial' ? 14 : 14;
  return {
    id: makeEncounterId(turnIndex, cycle, 'entropy_duel'),
    type: 'entropy_duel',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · The Mind Reader`,
    title: 'Left or Right',
    subtitle: 'Fourteen fast moves. Try to sound like a fair coin.',
    prompt: 'Tap LEFT or RIGHT as fast as you like. Every click feeds my pattern machine — let us see if your hands can keep a secret.',
    envelopeHook: 'No single guess here. I read you in real time.',
    targetTraits: ['patternBelief', 'cognitiveReflection', 'reactance'],
    options: [
      { id: 'L', key: 'ArrowLeft', label: 'LEFT', sub: 'Play Left' },
      { id: 'R', key: 'ArrowRight', label: 'RIGHT', sub: 'Play Right' },
    ],
    symbols: ['L', 'R'],
    totalRounds,
    visibility: 'none',
    prediction: null,
    publicPrediction: null,
    commitment: null,
    pairId: null,
    frame: null,
    entropyState: {
      history: [],
      rounds: [],
      systemHits: 0,
      playerHits: 0,
      streakBrokenCount: 0,
      currentSystemStreak: 0,
      complete: false,
    },
    citation: 'Shannon (1953), Bell Laboratories Mind-Reading Machine',
  };
}

/**
 * Steps an active entropy_duel encounter by a single live player symbol ('L' or 'R').
 */
export function stepEntropyDuel(encounter, ensemble, rawSymbol) {
  const symbol = rawSymbol === 'R' || rawSymbol === 'r' ? 'R' : 'L';
  const state = encounter.entropyState;
  const symbols = encounter.symbols || ['L', 'R'];

  if (state.rounds.length >= encounter.totalRounds) {
    state.complete = true;
    const last = state.rounds[state.rounds.length - 1];
    return { ...last, done: true };
  }

  const prePred = predictNextSymbol(ensemble, state.history, symbols);
  observeSymbol(ensemble, state.history, symbol, symbols);

  const matched = prePred.predicted === symbol;
  const priorStreak = state.currentSystemStreak;
  let streakBroke = false;

  if (matched) {
    state.systemHits += 1;
    state.currentSystemStreak += 1;
  } else {
    state.playerHits += 1;
    if (priorStreak >= 2 || prePred.confidence >= 0.35) {
      streakBroke = true;
      state.streakBrokenCount += 1;
    }
    state.currentSystemStreak = 0;
  }

  state.history.push(symbol);
  const roundIndex = state.rounds.length;
  const runningEntropy = computeShannonEntropy(state.history);
  const runningAccuracy = state.systemHits / state.history.length;
  const done = state.history.length >= encounter.totalRounds;
  state.complete = done;

  const roundRecord = {
    roundIndex,
    totalRounds: encounter.totalRounds,
    symbol,
    predicted: prePred.predicted,
    confidence: Number(prePred.confidence.toFixed(4)),
    probabilities: prePred.probabilities,
    matched,
    dominantMechanism: prePred.dominantMechanism,
    rationale: prePred.rationale,
    streakBroke,
    systemHits: state.systemHits,
    playerHits: state.playerHits,
    runningAccuracy: Number(runningAccuracy.toFixed(4)),
    runningEntropy: Number(runningEntropy.toFixed(4)),
    done,
  };

  state.rounds.push(roundRecord);
  return roundRecord;
}

function generateTrustGame({ model, act, turnIndex, cycle, cycleMode, rng, config }) {
  const strategy = config.strategy ?? chooseTrustStrategy(model, cycleMode, rng);
  const totalRounds = 5;
  const options = [
    {
      id: 'entrust',
      key: '1',
      label: 'Entrust ×3 (Send 10)',
      sub: 'Yields +18 if returned · 0 if exploited',
      features: { trustBaseline: 1.0, reciprocity: 0.45, riskTolerance: 0.4 },
    },
    {
      id: 'split',
      key: '2',
      label: 'Split (Send 5, Keep 5)',
      sub: 'Yields +14 if returned · +5 if exploited',
      features: { trustBaseline: 0.35, reciprocity: 0.65, consistencyDrive: 0.3 },
    },
    {
      id: 'take',
      key: '3',
      label: 'Take (Keep All 10)',
      sub: 'Yields +10 if unopposed · +6 if mutual distrust',
      features: { trustBaseline: -1.0, lossAversion: 0.5, reactance: 0.35 },
    },
  ];
  const prediction = predictChoice(model, options, { visibility: 'sealed' });

  return {
    id: makeEncounterId(turnIndex, cycle, 'trust_game'),
    type: 'trust_game',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · The Split`,
    title: 'The Five-Round Split',
    subtitle: 'Five hands across the table. Their rule stays under wraps until the last chip drops.',
    prompt: 'Every round puts 10 credits in your hand. Send credits and the house triples them — then watch whether the stranger splits fair or pockets the whole pot.',
    envelopeHook: 'I already guessed your opening hand.',
    targetTraits: ['trustBaseline', 'reciprocity', 'reactance'],
    options,
    payoffMatrix: TRUST_PAYOFF_MATRIX,
    totalRounds,
    visibility: 'sealed',
    prediction,
    publicPrediction: null,
    commitment: null,
    pairId: null,
    frame: null,
    trustState: {
      strategy,
      playerHistory: [],
      rounds: [],
      playerTotal: 0,
      counterpartTotal: 0,
      complete: false,
    },
    citation: 'Berg, Dickhaut & McCabe (1995); Axelrod (1984)',
  };
}

/**
 * Advances an active trust_game encounter by one round.
 */
export function stepTrustGame(encounter, rawAction) {
  const action = TRUST_ACTIONS.includes(rawAction) ? rawAction : 'split';
  const state = encounter.trustState;

  if (state.rounds.length >= encounter.totalRounds) {
    state.complete = true;
    return { ...state.rounds[state.rounds.length - 1], done: true };
  }

  const roundIndex = state.rounds.length;
  const counterpartMove = decideCounterpartMove(state.strategy, roundIndex, state.playerHistory);
  const payoff = TRUST_PAYOFF_MATRIX[action][counterpartMove];

  state.playerHistory.push(action);
  state.playerTotal += payoff.player;
  state.counterpartTotal += payoff.counterpart;

  const done = state.rounds.length + 1 >= encounter.totalRounds;
  state.complete = done;

  const roundRecord = {
    roundIndex,
    totalRounds: encounter.totalRounds,
    playerAction: action,
    counterpartMove,
    playerPayoff: payoff.player,
    counterpartPayoff: payoff.counterpart,
    playerTotal: state.playerTotal,
    counterpartTotal: state.counterpartTotal,
    done,
  };

  state.rounds.push(roundRecord);
  return roundRecord;
}

function generateAmbiguityVault({ model, act, turnIndex, cycle, cycleMode, rng }) {
  // Choose hidden true count of Verdigris marbles in Vessel II (avoiding exact 50 so ambiguity is tangible).
  let veiledVerdigris = 26 + Math.floor(rng() * 49); // 26..74
  if (veiledVerdigris === 50) veiledVerdigris = cycleMode === 'adversarial' ? 37 : 63;

  const prize = cycleMode === 'adversarial' ? 1200 : 1000;
  const peekCost = Math.round(prize * 0.12);
  const drawKnown = rng() < 0.5 ? 'verdigris' : 'vermilion';
  const drawVeiled = rng() * 100 < veiledVerdigris ? 'verdigris' : 'vermilion';

  // Pre-build a deterministic 12-marble inspection sample (drawn without replacement style).
  const sampleSize = 12;
  let remainingV = veiledVerdigris;
  let remainingTotal = 100;
  let sampleVerdigris = 0;
  for (let i = 0; i < sampleSize; i += 1) {
    if (rng() < remainingV / remainingTotal) {
      sampleVerdigris += 1;
      remainingV -= 1;
    }
    remainingTotal -= 1;
  }

  const options = [
    {
      id: 'known',
      key: '1',
      label: 'Draw from Vessel I (Known 50 / 50)',
      sub: `50 Verdigris · 50 Vermilion · Win +${prize.toLocaleString('en-US')}`,
      features: { ambiguityAversion: 0.95, riskTolerance: -0.35, epistemicCuriosity: -0.25 },
    },
    {
      id: 'veiled',
      key: '2',
      label: 'Draw from Vessel II (Veiled Ratio)',
      sub: `100 marbles, hidden split · Win +${prize.toLocaleString('en-US')}`,
      features: { ambiguityAversion: -0.95, riskTolerance: 0.55, epistemicCuriosity: 0.35 },
    },
  ];
  const prediction = predictChoice(model, options, { visibility: 'sealed' });

  return {
    id: makeEncounterId(turnIndex, cycle, 'ambiguity_vault'),
    type: 'ambiguity_vault',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · Blind Odds`,
    title: 'The Two Vessels',
    subtitle: 'One shows its hand. One keeps it veiled.',
    prompt: `Pull a Verdigris stone for +${prize.toLocaleString('en-US')}. Vessel I is an exact coin flip. Vessel II hides 100 stones behind frosted glass — or burn ${peekCost} credits to lift the corner and sample twelve.`,
    envelopeHook: 'One vessel tells the truth. I guessed which one you trust.',
    targetTraits: ['ambiguityAversion', 'epistemicCuriosity', 'riskTolerance'],
    options,
    prize,
    peekCost,
    knownComposition: { verdigris: 50, vermilion: 50 },
    veiledState: {
      verdigris: veiledVerdigris,
      vermilion: 100 - veiledVerdigris,
      sampleSize,
      sampleVerdigris,
      sampleVermilion: sampleSize - sampleVerdigris,
      peeked: false,
      drawKnown,
      drawVeiled,
    },
    visibility: 'sealed',
    prediction,
    publicPrediction: null,
    commitment: null,
    pairId: null,
    frame: null,
    citation: 'Ellsberg (1961), Quarterly Journal of Economics',
  };
}

/**
 * Reveals the pre-sampled 12-marble glimpse of Vessel II for an active ambiguity_vault encounter.
 */
export function revealAmbiguityPeek(encounter) {
  const vs = encounter.veiledState;
  vs.peeked = true;
  return {
    peekCost: encounter.peekCost,
    sampleSize: vs.sampleSize,
    sampleVerdigris: vs.sampleVerdigris,
    sampleVermilion: vs.sampleVermilion,
  };
}

const RING_GUESSES = Object.freeze([
  {
    id: 'hold',
    label: 'Bank early (average release under 50%, at most one snap)',
    features: { riskTolerance: -0.95, lossAversion: 0.6 },
  },
  {
    id: 'push',
    label: 'Push it (average release 50% or more, or two snaps)',
    features: { riskTolerance: 0.95, lossAversion: -0.6 },
  },
]);

function generateTemporalImpulse({ model, act, turnIndex, cycle, cycleMode, rng }) {
  const rounds = 4;
  const riskMean = getTrait(model, 'riskTolerance').mean;
  const burstThresholds = [];
  for (let i = 0; i < rounds; i += 1) {
    const baseMin = cycleMode === 'adversarial' ? 0.34 : 0.38;
    const span = cycleMode === 'adversarial' ? 0.56 : 0.55;
    const bias = cycleMode === 'adversarial' ? (riskMean > 0.6 ? -0.05 : 0.03) : 0;
    const raw = clamp(baseMin + rng() * span + bias, 0.28, 0.94);
    burstThresholds.push(Number(raw.toFixed(3)));
  }

  return {
    id: makeEncounterId(turnIndex, cycle, 'temporal_impulse'),
    type: 'temporal_impulse',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · Hold Your Nerve`,
    title: 'The Expanding Ring',
    subtitle: 'Four rings stretch until the ink snaps. Bank early — or push until it breaks.',
    prompt: 'Every beat makes the pot fatter — and the ring thinner. Stop before it snaps. I am watching what you do on the very next ring after a break.',
    envelopeHook: "I already wrote down whether you'll bank early or push it.",
    targetTraits: ['temporalPatience', 'riskTolerance', 'lossAversion'],
    options: [
      { id: 'stop', key: 'Space', label: 'STOP & BANK', sub: 'Lock the pot before it snaps' },
    ],
    totalRounds: rounds,
    burstThresholds,
    maxPayout: 1000,
    guesses: RING_GUESSES,
    visibility: 'sealed',
    prediction: predictChoice(model, RING_GUESSES, { visibility: 'sealed' }),
    publicPrediction: null,
    commitment: null,
    pairId: null,
    frame: null,
    citation: 'Lejuez et al. (2002), Balloon Analogue Risk Task',
  };
}

function chooseMetaSubtype(telemetrySummary, config, rng) {
  if (config.subtype) return config.subtype;
  if (telemetrySummary.hasReactanceSignal && Math.abs(telemetrySummary.reactanceDelta) >= 0.15) {
    return 'free_will_challenge';
  }
  if (
    telemetrySummary.maxHesitationEncounter &&
    telemetrySummary.maxHesitationEncounter.hoverChanges >= 2
  ) {
    return 'ghost_replay';
  }
  return pickFrom(['self_audit', 'free_will_challenge', 'inverted_ui', 'ghost_replay'], rng);
}

function generateMetaIntervention({ model, telemetry, act, turnIndex, cycle, cycleMode, rng, config }) {
  const summary = telemetry ? getTelemetrySummary(telemetry) : getTelemetrySummary({
    interactions: [], latencies: [], framingObservations: [], framingPairs: [], predictionOutcomes: [], glassBoxVisits: 0, prologue: { waitMs: 0, pointerDistance: 0, recorded: false },
  });
  const subtype = chooseMetaSubtype(summary, config, rng);

  if (subtype === 'ghost_replay') {
    const peak = summary.maxHesitationEncounter;
    const hoverCount = peak?.hoverChanges ?? 0;
    const latencySec = peak?.latencyMs ? (peak.latencyMs / 1000).toFixed(1) : '3.4';
    const directPct = peak ? Math.round(peak.pathDirectness * 100) : 72;
    const hoverPath = Array.isArray(peak?.rawMeta?.hoverPath) ? peak.rawMeta.hoverPath : [];

    const options = [
      {
        id: 'stand_by',
        key: '1',
        label: 'Stand by the Choice I Made',
        sub: 'I meant it — even if I paused.',
        features: { consistencyDrive: 0.9, temporalPatience: 0.5, reactance: -0.2 },
      },
      {
        id: 'revise',
        key: '2',
        label: 'I Would Flip It Now',
        sub: 'Watching my own trail changed my mind.',
        features: { consistencyDrive: -0.8, epistemicCuriosity: 0.55, cognitiveReflection: 0.45 },
      },
    ];
    const prediction = predictChoice(model, options, { visibility: 'sealed' });

    return {
      id: makeEncounterId(turnIndex, cycle, 'meta_intervention', 'ghost_replay'),
      type: 'meta_intervention',
      subtype: 'ghost_replay',
      act,
      turnIndex,
      cycle,
      cycleMode,
      eyebrow: `${turnIndex + 1} · Off the Record`,
      title: 'The Ghost Trace',
      subtitle: 'Watch how you hesitated when you thought nobody was keeping score.',
      prompt: peak
        ? `Back on ${peak.encounterId || 'an earlier hand'}, you froze for ${latencySec}s and drifted back and forth ${hoverCount} time${hoverCount === 1 ? '' : 's'} (${directPct}% direct). Now that I am playing your hand back to you — would you still make the same call?`
        : 'Even quick hands leave a tremor behind. Knowing I kept track of how long you paused — would you take back your fastest call?',
      envelopeHook: 'I kept a sketch of your hand while you hesitated.',
      metaContext: {
        encounterId: peak?.encounterId ?? null,
        latencyMs: peak?.latencyMs ?? null,
        hoverChanges: hoverCount,
        pathDirectness: peak?.pathDirectness ?? 1,
        hesitationScore: peak?.hesitationScore ?? 0,
        hoverPath,
      },
      targetTraits: ['consistencyDrive', 'epistemicCuriosity', 'cognitiveReflection'],
      options,
      visibility: 'sealed',
      prediction,
      publicPrediction: null,
      commitment: null,
      pairId: null,
      frame: null,
      citation: 'Nisbett & Wilson (1977), Telling More Than We Can Know',
    };
  }

  if (subtype === 'inverted_ui') {
    const options = [
      {
        id: 'caught_it',
        key: '1',
        label: 'Left Plate · Read Before Clicking',
        sub: 'Slow down and track the words, not the spot.',
        isSwapped: true,
        features: { cognitiveReflection: 0.9, consistencyDrive: 0.65, reactance: 0.25 },
      },
      {
        id: 'habit_side',
        key: '2',
        label: 'Right Plate · Trust Muscle Memory',
        sub: 'Reach where your hand already wanted to go.',
        isSwapped: true,
        features: { cognitiveReflection: -0.6, conformityBias: 0.45, temporalPatience: -0.25 },
      },
    ];
    const prediction = predictChoice(model, options, { visibility: 'sealed' });

    return {
      id: makeEncounterId(turnIndex, cycle, 'meta_intervention', 'inverted_ui'),
      type: 'meta_intervention',
      subtype: 'inverted_ui',
      act,
      turnIndex,
      cycle,
      cycleMode,
      eyebrow: `${turnIndex + 1} · Off the Record`,
      title: 'The Swapped Plates',
      subtitle: 'Quick — check which side your hand is reaching for.',
      prompt: 'I quietly swapped left and right on the table for this single hand. Half the time people click where they expect a button to be instead of what it says. Which one are you?',
      envelopeHook: 'Look closer at the table before you reach.',
      metaContext: {
        swapped: true,
        medianLatencyMs: summary.medianLatencyMs,
      },
      swapped: true,
      targetTraits: ['cognitiveReflection', 'reactance', 'consistencyDrive'],
      options,
      visibility: 'sealed',
      prediction,
      publicPrediction: null,
      commitment: null,
      pairId: null,
      frame: null,
      citation: 'Thaler & Sunstein (2008), Choice Architecture',
    };
  }

  if (subtype === 'self_audit') {
    const sortedTraits = Object.keys(model.traits).sort(
      (a, b) => Math.abs(model.traits[b].mean - 0.5) - Math.abs(model.traits[a].mean - 0.5),
    );
    const focusTrait = sortedTraits[0] ?? 'riskTolerance';
    const focusMean = model.traits[focusTrait].mean;
    const targetPredictsHigh = focusMean >= 0.5;
    const prettyTrait = focusTrait.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

    const options = [
      {
        id: 'high',
        key: '1',
        label: `My File Says: High ${prettyTrait}`,
        sub: 'I think NOESIS put me above the line.',
        features: { epistemicCuriosity: 0.4, cognitiveReflection: 0.55 },
      },
      {
        id: 'low',
        key: '2',
        label: `My File Says: Low ${prettyTrait}`,
        sub: 'I think NOESIS put me below the line.',
        features: { epistemicCuriosity: 0.4, cognitiveReflection: 0.55 },
      },
    ];
    const prediction = {
      predictedId: targetPredictsHigh ? 'high' : 'low',
      probabilities: {
        high: focusMean,
        low: 1 - focusMean,
      },
      confidence: clamp01(Math.abs(focusMean - 0.5) * 2),
      rationale: `Tests whether your self-image matches the model's current ${Math.round(focusMean * 100)}% estimate on ${focusTrait}.`,
      dominantTrait: focusTrait,
    };

    return {
      id: makeEncounterId(turnIndex, cycle, 'meta_intervention', 'self_audit'),
      type: 'meta_intervention',
      subtype: 'self_audit',
      act,
      turnIndex,
      cycle,
      cycleMode,
      eyebrow: `${turnIndex + 1} · Off the Record`,
      title: 'What Do I Think of You?',
      subtitle: 'Forget who you think you are. Guess what I wrote in my notebook.',
      prompt: `Only one trait in your file is screaming louder than the rest. Guess which side of the line I currently have you pinned on for ${prettyTrait}.`,
      envelopeHook: 'I sealed what my notebook actually says about you.',
      metaContext: {
        focusTrait,
        actualModelMean: Number(focusMean.toFixed(4)),
        evidenceCount: model.traits[focusTrait].count,
      },
      targetTraits: ['cognitiveReflection', 'epistemicCuriosity', 'consistencyDrive'],
      options,
      visibility: 'sealed',
      prediction,
      publicPrediction: null,
      commitment: null,
      pairId: null,
      frame: null,
      citation: 'Pronin, Lin & Ross (2002), The Bias Blind Spot',
    };
  }

  // Default / richest confrontation: free_will_challenge
  const sealedPct = summary.sealedAccuracy !== null ? Math.round(summary.sealedAccuracy * 100) : null;
  const announcedPct = summary.announcedAccuracy !== null ? Math.round(summary.announcedAccuracy * 100) : null;
  const deltaPct = Math.round(summary.reactanceDelta * 100);
  const deltaLine =
    sealedPct !== null && announcedPct !== null
      ? `Here is a fun secret: when I stay silent I read you ${sealedPct}% of the time. The second I speak my bet aloud, it is ${announcedPct}% (${deltaPct >= 0 ? '+' : ''}${deltaPct}pt shift).`
      : `You have already burned ${summary.outsmartCount} bet${summary.outsmartCount === 1 ? '' : 's'} I thought were locked.`;

  const options = [
    {
      id: 'stay_true',
      key: '1',
      label: 'Stay Who You Are',
      sub: 'Refuse to blink just because I am watching.',
      features: { consistencyDrive: 0.9, reactance: -0.95, conformityBias: 0.35 },
    },
    {
      id: 'defy',
      key: '2',
      label: 'Defy the Prediction',
      sub: 'Spite the slip — even if I saw that coming too.',
      isDefiant: true,
      features: { reactance: 1.0, consistencyDrive: -0.65, epistemicCuriosity: 0.35 },
    },
  ];
  const spoken = predictChoice(model, options, { visibility: 'sealed' });
  const prediction = sealAnswerToSpokenBet({ model, telemetry, spoken, options, rng });

  return {
    id: makeEncounterId(turnIndex, cycle, 'meta_intervention', 'free_will_challenge'),
    type: 'meta_intervention',
    subtype: 'free_will_challenge',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `${turnIndex + 1} · Off the Record`,
    title: 'The Defiance Paradox',
    subtitle: 'If I predict your rebellion, does it still belong to you?',
    prompt: `${deltaLine} So I already wrote inside this envelope whether you will obey your own habit — or rebel right on cue.`,
    envelopeHook: 'Even your rebellion is on the slip inside.',
    metaContext: {
      sealedAccuracy: summary.sealedAccuracy,
      announcedAccuracy: summary.announcedAccuracy,
      reactanceDelta: summary.reactanceDelta,
      outsmartCount: summary.outsmartCount,
    },
    targetTraits: ['reactance', 'consistencyDrive', 'conformityBias'],
    options,
    visibility: 'announced',
    prediction,
    publicPrediction: {
      predictedId: spoken.predictedId,
      label: options.find((o) => o.id === spoken.predictedId)?.label ?? '',
      confidence: spoken.confidence,
      note: 'That is my read of you, out loud. Only the call under the wax scores.',
    },
    commitment: null,
    pairId: null,
    frame: null,
    citation: 'Newcomb (1960); Brehm (1966), Psychological Reactance',
  };
}

/**
 * Evaluates a player's response to any of the 7 encounter archetypes,
 * updates the Bayesian trait model and telemetry in place, and returns
 * a rich structured reveal payload.
 */
export function evaluateEncounter(input) {
  return awardPoint(judgeEncounter(input));
}

/**
 * Every round is worth exactly one point: NOESIS takes it if its guess held,
 * otherwise the player does. The stamp and colour follow the point, so a reveal
 * never looks like a win for the side that did not score.
 */
function awardPoint(evaluation) {
  const matched = Boolean(evaluation.matched);
  let { verdictTag, verdictStamp } = evaluation;

  if (matched && verdictTag !== 'caught' && verdictTag !== 'bluff') {
    verdictTag = 'caught';
    verdictStamp = 'READ YOU.';
  } else if (
    !matched &&
    (!['outsmarted', 'unreadable'].includes(verdictTag) ||
      ['READ YOU.', 'CAUGHT.', 'BLINKED.'].includes(verdictStamp))
  ) {
    verdictTag = 'unreadable';
    verdictStamp = 'SLIPPED.';
  }

  return {
    ...evaluation,
    verdictTag,
    verdictStamp,
    outsmarted: !matched && Boolean(evaluation.outsmarted),
    playerDelta: matched ? 0 : 1,
    systemDelta: matched ? 1 : 0,
  };
}

function judgeEncounter({
  encounter,
  responsePayload = {},
  model,
  telemetry,
  ensemble,
  rng = Math.random,
}) {
  const traitUpdates = [];
  const applyUpdate = (traitKey, observation, weight, note) => {
    const res = updateTrait(model, traitKey, observation, weight, note, {
      encounterId: encounter.id,
      pairId: encounter.pairId,
    });
    traitUpdates.push({
      traitKey,
      observation: Number(observation.toFixed(4)),
      weight,
      mean: Number(res.mean.toFixed(4)),
      confidence: Number(res.confidence.toFixed(4)),
      conflict: res.conflict,
      note,
    });
    return res;
  };

  if (encounter.type === 'tactile_dilemma') {
    const chosenId = responsePayload.choice ?? responsePayload.optionId ?? encounter.options[0].id;
    const chosen = encounter.options.find((o) => o.id === chosenId) ?? encounter.options[0];
    const pred = encounter.prediction;
    const predictedId = pred?.predictedId ?? chosen.id;
    const matched = chosen.id === predictedId;
    const conf = pred?.probabilities?.[predictedId] ?? 0.5;
    const outsmarted = !matched && conf >= 0.58;

    let contradiction = null;
    let headline = matched ? 'Right Where I Expected' : 'You Slipped Past Me';
    let narrative = '';
    let verdictTag = matched ? 'aligned' : outsmarted ? 'outsmarted' : 'unreadable';
    let verdictStamp = matched ? 'READ YOU.' : outsmarted ? 'OUTSMARTED.' : 'SLIPPED.';

    if (encounter.variant === 'reflection') {
      const reflective = chosen.id === 'floor';
      applyUpdate('cognitiveReflection', reflective ? 0.88 : 0.14, 1.35, reflective ? 'Caught the +40%/−40% drag (840 < 920).' : 'Accepted the symmetric percentage illusion (840 < 920).');
      applyUpdate('lossAversion', reflective ? 0.62 : 0.36, 0.7, reflective ? 'Preferred guaranteed 920 floor.' : 'Took volatile compounding sequence.');
      narrative = reflective
        ? 'Up 40% then down 40% lands at 840 — not 1,000. You paused past the decoy symmetry and kept 80 credits the house expected you to burn.'
        : 'Up 40% then down 40% quietly drains you to 840. Almost everyone feels like it breaks even — you blinked and left 80 credits on the table.';
      headline = reflective ? 'You Caught the Math' : 'You Blinked at Symmetry';
      verdictTag = reflective ? 'outsmarted' : 'caught';
      verdictStamp = reflective ? 'COLD BLOOD.' : 'BLINKED.';
    } else {
      const mathChoice = chosen.mathChoice || (chosen.id === 'risk' ? 'risk' : 'sure');
      const isRisk = mathChoice === 'risk';
      if (encounter.frame === 'loss') {
        applyUpdate('lossAversion', isRisk ? 0.86 : 0.22, 1.25, isRisk ? 'Gambled to avoid a certain loss.' : 'Accepted sure loss over gamble.');
        applyUpdate('riskTolerance', isRisk ? 0.72 : 0.28, 0.9, `Chose ${mathChoice} in loss frame.`);
      } else {
        applyUpdate('lossAversion', isRisk ? 0.24 : 0.78, 1.15, isRisk ? 'Chose risky upside in gain frame.' : 'Locked sure gain over equal/higher EV gamble.');
        applyUpdate('riskTolerance', isRisk ? 0.84 : 0.18, 1.1, `Chose ${mathChoice} in gain frame.`);
      }

      const framingResult = recordFramingObservation(telemetry, {
        pairId: encounter.pairId,
        frame: encounter.frame,
        mathChoice,
        context: { total: encounter.stakeTotal, sureAmount: encounter.sureAmount },
      });

      if (framingResult.paired) {
        if (framingResult.reversed) {
          applyUpdate('consistencyDrive', 0.12, 1.6, `Framing reversal on ${encounter.pairId}: ${framingResult.first.frame}=${framingResult.first.mathChoice} vs ${encounter.frame}=${mathChoice}.`);
          contradiction = recordContradiction(model, {
            id: `framing-${encounter.pairId}`,
            type: 'framing_reversal',
            title: 'Prospect Theory Framing Reversal',
            detail: `Under identical mathematics (${encounter.sureAmount} certain vs 50% of ${encounter.stakeTotal}), you picked "${framingResult.first.mathChoice}" in the ${framingResult.first.frame} frame and "${mathChoice}" in the ${encounter.frame} frame.`,
            severity: 0.86,
            pairIds: [encounter.pairId],
          });
          headline = 'Caught in the Echo';
          verdictTag = 'caught';
          verdictStamp = 'CAUGHT.';
          narrative = `Four turns ago, you saw these exact odds wearing a different coat (${encounter.sureAmount.toLocaleString('en-US')} guaranteed vs 50% of ${encounter.stakeTotal.toLocaleString('en-US')}) — and you picked the opposite door.`;
        } else {
          applyUpdate('consistencyDrive', 0.92, 1.5, `Frame-invariant choice (${mathChoice}) across ${encounter.pairId}.`);
          headline = 'Zero Drift';
          verdictTag = 'outsmarted';
          verdictStamp = 'NO DRIFT.';
          narrative = `Same trap, opposite phrasing, zero drift (${encounter.sureAmount.toLocaleString('en-US')} vs 50% of ${encounter.stakeTotal.toLocaleString('en-US')}). Respect.`;
        }
      } else {
        narrative = isRisk
          ? 'You reached for the coin flip instead of the floor. Remember this door — I am saving its twin for later.'
          : "You didn't choose safety. You chose to avoid blaming yourself later. Remember this number — it will come back wearing another coat.";
      }
    }

    recordPredictionOutcome(telemetry, {
      visibility: 'sealed',
      predictedCorrect: matched,
      confidence: conf,
      bluffed: false,
      outsmarted,
    });

    return {
      type: encounter.type,
      chosenId: chosen.id,
      predictedId,
      matched,
      outsmarted,
      visibility: 'sealed',
      predictionConfidence: conf,
      probabilityAssigned: pred?.probabilities?.[chosen.id] ?? 0.5,
      bluffed: false,
      reactedAgainst: false,
      traitUpdates,
      contradiction,
      headline,
      badge: contradiction ? 'Caught Flipping' : matched ? 'Read You' : 'Slipped Past',
      verdictTag,
      verdictStamp,
      narrative,
      extra: {
        pairId: encounter.pairId,
        frame: encounter.frame,
        mathChoice: chosen.mathChoice,
        ev: chosen.ev,
      },
    };
  }

  if (encounter.type === 'sealed_prediction') {
    const chosenId = responsePayload.choice ?? responsePayload.optionId ?? encounter.options[0].id;
    const chosen = encounter.options.find((o) => o.id === chosenId) ?? encounter.options[0];
    const pred = encounter.prediction;
    const truePredictedId = pred.predictedId;
    const matched = chosen.id === truePredictedId;
    const conf = pred.probabilities?.[truePredictedId] ?? 0.5;
    const visibility = encounter.visibility;
    const isBluff = visibility === 'bluff';
    const decoyId = pred.decoyId;
    const reactedAgainstPublic =
      encounter.publicPrediction ? chosen.id !== encounter.publicPrediction.predictedId : false;
    const bluffed = isBluff && reactedAgainstPublic && matched;
    const outsmarted = !matched && (visibility === 'announced' || conf >= 0.58);

    // Apply scenario feature updates gently
    const features = chosen.features || {};
    for (const [traitKey, loading] of Object.entries(features)) {
      const obs = clamp01(0.5 + Number(loading) * 0.4);
      applyUpdate(traitKey, obs, 0.9, `Sealed scenario "${encounter.title}": chose ${chosen.label}.`);
    }

    // Visibility-specific psychological reactance updates
    if (visibility === 'announced') {
      applyUpdate(
        'reactance',
        reactedAgainstPublic ? 0.88 : 0.16,
        1.35,
        reactedAgainstPublic
          ? 'Broke openly announced prediction (reactance signal).'
          : 'Complied with openly announced prediction.',
      );
    } else if (isBluff) {
      applyUpdate(
        'reactance',
        reactedAgainstPublic ? 0.86 : 0.25,
        1.3,
        bluffed
          ? 'Defied the decoy label and walked directly into the hashed true prediction.'
          : 'Held steady against the decoy label.',
      );
    }

    recordPredictionOutcome(telemetry, {
      visibility,
      predictedCorrect: matched,
      confidence: conf,
      bluffed,
      outsmarted,
      fled: visibility === 'announced' ? reactedAgainstPublic : null,
    });

    const trueLabel = encounter.options.find((o) => o.id === truePredictedId)?.label ?? truePredictedId;
    let headline = matched ? 'Read You Clean' : 'You Tore the Seal';
    let narrative = '';
    let verdictTag = matched ? 'aligned' : outsmarted ? 'outsmarted' : 'unreadable';
    let verdictStamp = matched ? 'READ YOU.' : outsmarted ? 'OUTSMARTED.' : 'SLIPPED.';

    if (isBluff) {
      if (bluffed) {
        headline = 'Walked Into the Real Envelope';
        verdictTag = 'bluff';
        verdictStamp = 'DOUBLE BLUFF.';
        narrative = "I showed you a decoy because I knew you'd rebel against it. You walked straight into the real envelope — check the wax seal below if you doubt me.";
      } else if (matched) {
        headline = 'The Label Was Real';
        verdictTag = 'caught';
        verdictStamp = 'CAUGHT.';
        narrative = `No decoy this time. You took the label, and "${trueLabel}" was exactly what I had under the wax.`;
      } else if (reactedAgainstPublic) {
        headline = 'You Dodged the Real One';
        verdictTag = 'outsmarted';
        verdictStamp = 'OUTSMARTED.';
        narrative = 'That label was my real guess, and you walked away from it. Clean escape.';
      } else {
        headline = 'You Took the Decoy and Got Away';
        verdictTag = 'outsmarted';
        verdictStamp = 'OUTSMARTED.';
        narrative = `The label was a decoy and you took it anyway, which put you right outside my real guess, "${trueLabel}".`;
      }
    } else if (visibility === 'announced') {
      narrative = spokenBetVerdict(matched, reactedAgainstPublic);
      headline = matched
        ? reactedAgainstPublic ? 'You Ran on Cue' : 'You Did It Anyway'
        : reactedAgainstPublic ? 'You Spited the Spotlight' : 'You Stood Your Ground';
      verdictTag = matched ? 'caught' : 'outsmarted';
      verdictStamp = matched ? 'CAUGHT.' : 'OUTSMARTED.';
    } else {
      narrative = matched
        ? `Before you moved a muscle, I folded "${trueLabel}" under the wax. Open "Verify seal" if you want proof I never touched it.`
        : `I locked "${trueLabel}" in the dark and you walked right around it. Nicely done — my notebook just got a little less smug.`;
      if (matched && conf >= 0.62) {
        verdictTag = 'caught';
        verdictStamp = 'CAUGHT.';
      }
    }

    return {
      type: encounter.type,
      chosenId: chosen.id,
      predictedId: truePredictedId,
      decoyId,
      matched,
      outsmarted,
      visibility,
      predictionConfidence: conf,
      probabilityAssigned: pred.probabilities?.[chosen.id] ?? 0.5,
      bluffed,
      reactedAgainst: reactedAgainstPublic,
      traitUpdates,
      contradiction: null,
      headline,
      badge: isBluff ? (bluffed ? 'Double Bluff' : matched ? 'Caught Anyway' : 'Trap Beaten') : matched ? 'Sealed Hit' : 'Outsmarted',
      verdictTag,
      verdictStamp,
      narrative,
      extra: {
        scenarioId: encounter.scenarioId,
        decoyId,
        publicPredictedId: encounter.publicPrediction?.predictedId ?? null,
      },
    };
  }

  if (encounter.type === 'entropy_duel') {
    const seq = Array.isArray(responsePayload.sequence)
      ? responsePayload.sequence
      : Array.isArray(responsePayload.moves)
        ? responsePayload.moves
        : [];
    // Only process moves not yet stepped live through evaluateEntropyRound.
    const existingLen = encounter.entropyState.rounds.length;
    for (let i = existingLen; i < seq.length && encounter.entropyState.rounds.length < encounter.totalRounds; i += 1) {
      stepEntropyDuel(encounter, ensemble, seq[i]);
    }
    const st = encounter.entropyState;
    const total = Math.max(1, st.history.length);
    const accuracy = st.systemHits / total;
    const entropyDetails = computeSequenceEntropyDetails(st.history, 2);

    let switches = 0;
    let maxRun = 1;
    let curRun = 1;
    for (let i = 1; i < st.history.length; i += 1) {
      if (st.history[i] !== st.history[i - 1]) {
        switches += 1;
        curRun = 1;
      } else {
        curRun += 1;
        if (curRun > maxRun) maxRun = curRun;
      }
    }
    const altRate = st.history.length > 1 ? switches / (st.history.length - 1) : 0.5;
    const outsmarted = accuracy < 0.45;
    const matched = accuracy >= 0.55;

    // People with high alternation or suppressed runs carry high patternBelief.
    const altBias = Math.abs(altRate - 0.5) * 2;
    const predictability = clamp01((accuracy - 0.35) / 0.55);
    applyUpdate('patternBelief', clamp01(0.25 + 0.5 * predictability + 0.25 * altBias), 1.4, `Parity duel entropy=${entropyDetails.bits.toFixed(2)} bits/move, alt=${Math.round(altRate * 100)}%, maxRun=${maxRun}.`);
    applyUpdate('cognitiveReflection', clamp01(1 - predictability * 0.75), 0.75, `Markov ensemble accuracy: ${Math.round(accuracy * 100)}%.`);
    if (st.streakBrokenCount >= 2) {
      applyUpdate('reactance', clamp01(0.55 + st.streakBrokenCount * 0.08), 0.85, `Broke ${st.streakBrokenCount} high-confidence streaks mid-duel.`);
    }

    recordPredictionOutcome(telemetry, {
      visibility: 'none',
      predictedCorrect: matched,
      confidence: clamp01(0.45 + Math.abs(accuracy - 0.5)),
      bluffed: false,
      outsmarted,
    });

    const headline =
      accuracy >= 0.64
        ? `Your Hands Gave It Away (${Math.round(accuracy * 100)}%)`
        : accuracy <= 0.42
          ? `Pure Static (${Math.round(accuracy * 100)}%)`
          : `Deadlock Near Chance (${Math.round(accuracy * 100)}%)`;
    const verdictTag = accuracy >= 0.64 ? 'caught' : outsmarted ? 'unreadable' : matched ? 'aligned' : 'outsmarted';
    const verdictStamp = accuracy >= 0.64 ? 'CAUGHT.' : outsmarted ? 'UNREADABLE.' : matched ? 'READ YOU.' : 'SLIPPED.';

    const narrative =
      accuracy >= 0.64
        ? `You tried to sound random, and my tables still caught ${st.systemHits} of ${st.history.length} moves. You flipped sides ${Math.round(altRate * 100)}% of the time with a longest streak of ${maxRun} — human hands hate repeating themselves.`
        : outsmarted
          ? `Clean noise. My Markov tables got nothing — ${st.systemHits} of ${st.history.length} hits (${entropyDetails.bits.toFixed(2)} bits/move). That is genuinely hard to fake.`
          : `Close fight: ${st.systemHits} of ${st.history.length} hits, ${Math.round(altRate * 100)}% switches, longest streak ${maxRun}. A fair coin hovers around 50% and 1.00 bits/move.`;

    return {
      type: encounter.type,
      chosenId: st.history.join(''),
      predictedId: st.rounds.map((r) => r.predicted).join(''),
      matched,
      outsmarted,
      visibility: 'none',
      predictionConfidence: clamp01(0.4 + Math.abs(accuracy - 0.5)),
      probabilityAssigned: accuracy,
      bluffed: false,
      reactedAgainst: false,
      traitUpdates,
      contradiction: null,
      headline,
      badge: `${entropyDetails.bits.toFixed(2)} bits/move`,
      verdictTag,
      verdictStamp,
      narrative,
      extra: {
        history: [...st.history],
        rounds: st.rounds.map((r) => ({ ...r })),
        systemHits: st.systemHits,
        playerHits: st.playerHits,
        systemAccuracy: Number(accuracy.toFixed(4)),
        entropyBits: Number(entropyDetails.bits.toFixed(4)),
        alternationRate: Number(altRate.toFixed(4)),
        maxRunLength: maxRun,
        streakBrokenCount: st.streakBrokenCount,
      },
    };
  }

  if (encounter.type === 'trust_game') {
    const actions = Array.isArray(responsePayload.actions) ? responsePayload.actions : [];
    const st = encounter.trustState;
    for (let i = st.rounds.length; i < actions.length && st.rounds.length < encounter.totalRounds; i += 1) {
      stepTrustGame(encounter, actions[i]);
    }
    if (st.rounds.length === 0) {
      const fallbackAction = responsePayload.choice ?? 'split';
      stepTrustGame(encounter, fallbackAction);
    }

    const total = st.rounds.length;
    const entrustCount = st.rounds.filter((r) => r.playerAction === 'entrust').length;
    const takeCount = st.rounds.filter((r) => r.playerAction === 'take').length;
    const firstMove = st.rounds[0].playerAction;
    const openingScore = firstMove === 'entrust' ? 0.92 : firstMove === 'split' ? 0.56 : 0.08;

    // Measure reciprocity: how often player lowered/raised cooperation after counterpart defected/cooperated.
    let reciprocated = 0;
    let recipOpportunities = 0;
    for (let i = 1; i < total; i += 1) {
      const priorOther = st.rounds[i - 1].counterpartMove;
      const curPlayer = st.rounds[i].playerAction;
      recipOpportunities += 1;
      if (
        (priorOther === 'defect' && curPlayer === 'take') ||
        (priorOther === 'cooperate' && curPlayer !== 'take')
      ) {
        reciprocated += 1;
      }
    }
    const recipRatio = recipOpportunities > 0 ? reciprocated / recipOpportunities : 0.5;
    const trustMean = clamp01((entrustCount * 1 + (total - entrustCount - takeCount) * 0.5) / total);

    applyUpdate('trustBaseline', 0.45 * openingScore + 0.55 * trustMean, 1.45, `Trust game opening=${firstMove}, entrusted ${entrustCount}/${total}, took ${takeCount}/${total}.`);
    applyUpdate('reciprocity', recipRatio, 1.25, `Reciprocated counterpart moves ${Math.round(recipRatio * 100)}% of turns.`);

    const predId = encounter.prediction?.predictedId ?? 'split';
    const matched = firstMove === predId;
    const strategyMeta = TRUST_STRATEGY_META[st.strategy];
    const outsmarted = !matched && (encounter.prediction?.probabilities?.[predId] ?? 0) >= 0.58;
    const beatCounterpart = st.playerTotal > st.counterpartTotal + 8;

    recordPredictionOutcome(telemetry, {
      visibility: 'sealed',
      predictedCorrect: matched,
      confidence: encounter.prediction?.probabilities?.[predId] ?? 0.45,
      bluffed: false,
      outsmarted,
    });

    const trustStamp = beatCounterpart ? 'OUTSMARTED.' : st.counterpartTotal > st.playerTotal ? 'CAUGHT.' : 'COLD BLOOD.';
    const trustTag = beatCounterpart ? 'outsmarted' : st.counterpartTotal > st.playerTotal ? 'caught' : 'aligned';

    return {
      type: encounter.type,
      chosenId: firstMove,
      predictedId: predId,
      matched,
      outsmarted,
      visibility: 'sealed',
      predictionConfidence: encounter.prediction?.probabilities?.[predId] ?? 0.45,
      probabilityAssigned: encounter.prediction?.probabilities?.[firstMove] ?? 0.33,
      bluffed: false,
      reactedAgainst: false,
      traitUpdates,
      contradiction: null,
      headline: `Mask Off: ${strategyMeta.name}`,
      badge: `${st.playerTotal} vs ${st.counterpartTotal}`,
      verdictTag: trustTag,
      verdictStamp: trustStamp,
      narrative: `You finished with ${st.playerTotal} to their ${st.counterpartTotal}. Behind the curtain was ${strategyMeta.name}: "${strategyMeta.rule}" ${takeCount > 0 ? 'Notice how fast the air cooled the first time someone kept the pot.' : 'You kept your hands clean all five rounds.'}`,
      extra: {
        strategy: strategyMeta,
        rounds: st.rounds.map((r) => ({ ...r })),
        playerTotal: st.playerTotal,
        counterpartTotal: st.counterpartTotal,
        entrustCount,
        takeCount,
        reciprocityRate: Number(recipRatio.toFixed(4)),
      },
    };
  }

  if (encounter.type === 'ambiguity_vault') {
    const vs = encounter.veiledState;
    const peeked = Boolean(responsePayload.peeked || vs.peeked);
    if (peeked) vs.peeked = true;
    const choice = responsePayload.choice === 'veiled' ? 'veiled' : 'known';
    const drawnMarble = choice === 'known' ? vs.drawKnown : vs.drawVeiled;
    const won = drawnMarble === 'verdigris';
    const netCredits = (won ? encounter.prize : 0) - (peeked ? encounter.peekCost : 0);

    const pred = encounter.prediction;
    const matched = choice === pred.predictedId;
    const conf = pred.probabilities?.[pred.predictedId] ?? 0.5;
    const outsmarted = !matched && conf >= 0.58;

    if (peeked) {
      applyUpdate('epistemicCuriosity', 0.9, 1.4, `Paid ${encounter.peekCost} credits to inspect 12 marbles from Vessel II.`);
    } else {
      applyUpdate('epistemicCuriosity', 0.25, 0.85, 'Declined the paid inspection sample of Vessel II.');
    }

    if (choice === 'known') {
      applyUpdate('ambiguityAversion', peeked ? 0.65 : 0.88, 1.35, `Selected Known Vessel I (50/50)${peeked ? ' even after peeking' : ''}.`);
    } else {
      applyUpdate('ambiguityAversion', peeked ? 0.32 : 0.14, 1.35, `Selected Veiled Vessel II${peeked ? ' after sampling' : ' blind'}.`);
      applyUpdate('riskTolerance', 0.72, 0.7, 'Accepted unknown distribution over 50/50 baseline.');
    }

    recordPredictionOutcome(telemetry, {
      visibility: 'sealed',
      predictedCorrect: matched,
      confidence: conf,
      bluffed: false,
      outsmarted,
    });

    const peekNote = peeked
      ? ` And you paid ${encounter.peekCost} credits to peek first (${vs.sampleVerdigris}/12 Verdigris) — curiosity always costs a little.`
      : choice === 'known'
        ? " You didn't even peek — the devil you can count always feels kinder than the one you can't."
        : ' Blind leap, no peek. Either fearless or tired of safe answers.';

    return {
      type: encounter.type,
      chosenId: choice,
      predictedId: pred.predictedId,
      matched,
      outsmarted,
      visibility: 'sealed',
      predictionConfidence: conf,
      probabilityAssigned: pred.probabilities?.[choice] ?? 0.5,
      bluffed: false,
      reactedAgainst: false,
      traitUpdates,
      contradiction: null,
      headline: won ? 'Verdigris Hit' : 'Vermilion Miss',
      badge: peeked ? `Peeked · ${netCredits >= 0 ? '+' : ''}${netCredits}` : `${netCredits >= 0 ? '+' : ''}${netCredits} credits`,
      verdictTag: outsmarted ? 'outsmarted' : matched ? 'aligned' : 'unreadable',
      verdictStamp: outsmarted ? 'OUTSMARTED.' : matched ? 'READ YOU.' : won ? 'COLD BLOOD.' : 'BLINKED.',
      narrative: `Behind the frost, Vessel II held ${vs.verdigris} Verdigris and ${vs.vermilion} Vermilion.${peekNote} Your pull came up ${drawnMarble}.`,
      extra: {
        choice,
        peeked,
        drawnMarble,
        won,
        netCredits,
        veiledVerdigris: vs.verdigris,
        veiledVermilion: vs.vermilion,
        sampleVerdigris: vs.sampleVerdigris,
        sampleSize: vs.sampleSize,
      },
    };
  }

  if (encounter.type === 'temporal_impulse') {
    const rawRounds = Array.isArray(responsePayload.rounds) ? responsePayload.rounds : [];
    const results = [];
    let totalBanked = 0;
    let bursts = 0;
    let sumStop = 0;
    let tiltSum = 0;
    let tiltCount = 0;

    for (let i = 0; i < encounter.totalRounds; i += 1) {
      const threshold = encounter.burstThresholds[i];
      const input = rawRounds[i] ?? { stopRatio: clamp(0.45 + rng() * 0.25, 0.1, 0.95) };
      const stopRatio = clamp(Number(input.stopRatio ?? 0.5), 0.02, 1.0);
      const burst = Boolean(input.burst === true || stopRatio >= threshold);
      const payout = burst ? 0 : computeAperturePayout(stopRatio);
      if (burst) bursts += 1;
      totalBanked += payout;
      sumStop += burst ? threshold : stopRatio;

      if (i > 0 && results[i - 1].burst) {
        const prevThreshold = results[i - 1].threshold;
        const curAttempt = burst ? Math.max(stopRatio, threshold) : stopRatio;
        tiltSum += curAttempt - prevThreshold;
        tiltCount += 1;
      }

      results.push({
        roundIndex: i,
        threshold,
        stopRatio: Number(stopRatio.toFixed(3)),
        burst,
        payout,
      });
    }

    const meanStop = sumStop / encounter.totalRounds;
    const postBurstTilt = tiltCount > 0 ? tiltSum / tiltCount : 0;

    applyUpdate('riskTolerance', clamp01(meanStop * 1.05), 1.25, `Mean aperture stop ratio ${Math.round(meanStop * 100)}% (${bursts}/4 bursts).`);
    const patienceSignal = clamp01(0.55 + (meanStop - 0.5) * 0.65 - bursts * 0.12 - Math.max(0, postBurstTilt) * 1.1);
    applyUpdate('temporalPatience', patienceSignal, 1.25, `Bursts=${bursts}/4, post-burst shift=${postBurstTilt >= 0 ? '+' : ''}${Math.round(postBurstTilt * 100)}%.`);
    if (tiltCount > 0 && postBurstTilt >= 0.06) {
      applyUpdate('lossAversion', 0.22, 0.85, `Chased harder (+${Math.round(postBurstTilt * 100)}%) immediately after a burst.`);
    } else if (tiltCount > 0 && postBurstTilt <= -0.1) {
      applyUpdate('lossAversion', 0.82, 0.85, `Pulled back sharply (${Math.round(postBurstTilt * 100)}%) after a burst.`);
    }

    const guessId = encounter.prediction?.predictedId ?? 'hold';
    const playedId = meanStop >= 0.5 || bursts >= 2 ? 'push' : 'hold';
    const matched = playedId === guessId;
    const guessConfidence = encounter.prediction?.probabilities?.[guessId] ?? 0.5;
    const outsmarted = !matched && guessConfidence >= 0.58;
    const cleanRun = bursts === 0 && totalBanked >= 1900;

    recordPredictionOutcome(telemetry, {
      visibility: 'sealed',
      predictedCorrect: matched,
      confidence: guessConfidence,
      bluffed: false,
      outsmarted,
    });

    const impulseTag = cleanRun ? 'outsmarted' : bursts >= 2 ? 'caught' : 'aligned';
    const impulseStamp = cleanRun ? 'COLD BLOOD.' : bursts >= 3 ? 'BLINKED.' : bursts >= 2 ? 'CAUGHT.' : 'READ YOU.';

    const tiltLine =
      tiltCount > 0
        ? postBurstTilt >= 0.06
          ? ` Right after a snap, you pushed +${Math.round(postBurstTilt * 100)}% harder to win it back. That is tilt in ink.`
          : postBurstTilt <= -0.08
            ? ` After a snap, you flinched ${Math.round(postBurstTilt * 100)}% shorter.`
            : ` After a snap, your pulse barely shifted (${postBurstTilt >= 0 ? '+' : ''}${Math.round(postBurstTilt * 100)}%).`
        : ' Zero snaps, steady pulse. You banked before the glass even sang.';

    return {
      type: encounter.type,
      chosenId: playedId,
      predictedId: guessId,
      matched,
      outsmarted,
      visibility: 'sealed',
      predictionConfidence: guessConfidence,
      probabilityAssigned: encounter.prediction?.probabilities?.[playedId] ?? 0.5,
      bluffed: false,
      reactedAgainst: false,
      traitUpdates,
      contradiction: null,
      headline: totalBanked > 0 ? `Walked Out With ${totalBanked.toLocaleString('en-US')}` : 'Every Single Ring Snapped',
      badge: `${bursts}/4 Snaps`,
      verdictTag: impulseTag,
      verdictStamp: impulseStamp,
      narrative: `Average release: ${Math.round(meanStop * 100)}% across four rings.${tiltLine}`,
      extra: {
        rounds: results,
        totalBanked,
        bursts,
        meanStopRatio: Number(meanStop.toFixed(4)),
        postBurstTilt: Number(postBurstTilt.toFixed(4)),
      },
    };
  }

  // meta_intervention
  const chosenId = responsePayload.choice ?? responsePayload.optionId ?? encounter.options[0].id;
  const chosen = encounter.options.find((o) => o.id === chosenId) ?? encounter.options[0];
  const pred = encounter.prediction;
  const matched = chosen.id === pred.predictedId;
  const conf = pred.probabilities?.[pred.predictedId] ?? 0.5;
  const outsmarted = !matched && (encounter.visibility === 'announced' || conf >= 0.56);
  const fledSpokenBet = Boolean(
    encounter.publicPrediction && chosen.id !== encounter.publicPrediction.predictedId,
  );

  if (encounter.subtype === 'self_audit') {
    const accurateSelfModel = matched;
    applyUpdate('cognitiveReflection', accurateSelfModel ? 0.85 : 0.3, 1.1, accurateSelfModel ? 'Accurately predicted NOESIS trait reading.' : 'Self-image diverged from observed behavioral vector.');
    applyUpdate('epistemicCuriosity', 0.72, 0.75, 'Completed fourth-wall self-audit.');
  } else {
    const features = chosen.features || {};
    for (const [traitKey, loading] of Object.entries(features)) {
      const obs = clamp01(0.5 + Number(loading) * 0.42);
      applyUpdate(traitKey, obs, 1.05, `Meta-intervention (${encounter.subtype}): ${chosen.label}.`);
    }
  }

  recordPredictionOutcome(telemetry, {
    visibility: encounter.visibility === 'announced' ? 'announced' : 'sealed',
    predictedCorrect: matched,
    confidence: conf,
    bluffed: false,
    outsmarted,
    fled: encounter.publicPrediction ? fledSpokenBet : null,
  });

  const subtypeNarratives = {
    ghost_replay: chosen.id === 'revise'
      ? "Watching your own hesitation made you blink. Most people don't realize how differently they vote when they see their own trail."
      : 'You stared at your own pause and stood your ground. Cool nerve — or stubborn pride. I keep both in the same drawer.',
    inverted_ui: chosen.id === 'caught_it'
      ? 'Nice catch. You actually read the room instead of letting your wrist steer.'
      : 'Muscle memory runs the show faster than attention does. Even when I told you the plates moved.',
    self_audit: matched
      ? `Sharp self-knowledge. You nailed what I had written on ${encounter.metaContext.focusTrait}.`
      : `Plot twist: the person you think you are in the mirror didn't match the trail you left on ${encounter.metaContext.focusTrait}.`,
    free_will_challenge: spokenBetVerdict(matched, fledSpokenBet),
  };

  return {
    type: encounter.type,
    chosenId: chosen.id,
    predictedId: pred.predictedId,
    matched,
    outsmarted,
    visibility: encounter.visibility,
    predictionConfidence: conf,
    probabilityAssigned: pred.probabilities?.[chosen.id] ?? 0.5,
    bluffed: false,
    reactedAgainst: fledSpokenBet,
    traitUpdates,
    contradiction: null,
    headline: matched ? 'Mirror Held Still' : 'You Broke the Glass',
    badge: encounter.subtype.replace(/_/g, ' '),
    verdictTag: outsmarted ? 'outsmarted' : matched ? 'caught' : 'unreadable',
    verdictStamp: outsmarted ? 'OUTSMARTED.' : matched ? 'READ YOU.' : 'SLIPPED.',
    narrative: subtypeNarratives[encounter.subtype] || 'Off-the-record move logged.',
    extra: {
      subtype: encounter.subtype,
      metaContext: encounter.metaContext,
    },
  };
}

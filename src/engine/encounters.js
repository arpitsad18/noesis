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
    eyebrow: 'Sealed Commitment · Asymmetry',
    title: 'The Brass Pendulum',
    prompt: 'Two ledgers wait beneath the glass. One locks in a modest quiet surplus. The other puts your standing on the line for double — or nothing.',
    options: [
      {
        id: 'steady',
        key: '1',
        label: 'Keep the Quiet Surplus',
        sub: 'Steady +400 credits, zero exposure',
        features: { lossAversion: 0.9, riskTolerance: -0.95, temporalPatience: 0.35 },
      },
      {
        id: 'bold',
        key: '2',
        label: 'Swing the Pendulum',
        sub: '50% chance of +920, 50% chance of 0',
        features: { riskTolerance: 0.95, lossAversion: -0.85, epistemicCuriosity: 0.25 },
      },
    ],
  },
  {
    id: 'consensus_coin',
    eyebrow: 'Sealed Commitment · Social Gravity',
    title: 'The Witnessed Room',
    prompt: 'In an archived trial of 200 readers, 74% selected the conservative seal. NOESIS has already hashed its guess about whether you follow the room.',
    options: [
      {
        id: 'conform',
        key: '1',
        label: 'Seal with the Majority (74%)',
        sub: 'Align with the documented consensus',
        features: { conformityBias: 1.0, reactance: -0.7, consistencyDrive: 0.35 },
      },
      {
        id: 'dissent',
        key: '2',
        label: 'Break with the Majority (26%)',
        sub: 'Step outside the observed baseline',
        features: { conformityBias: -0.95, reactance: 0.85, epistemicCuriosity: 0.3 },
      },
    ],
  },
  {
    id: 'open_offer',
    eyebrow: 'Sealed Commitment · Reciprocity',
    title: 'The Unnamed Patron',
    prompt: 'A stranger leaves a sealed pouch for a future visitor. You can leave a fair share that compounds only if trusted, or lock your allocation now.',
    options: [
      {
        id: 'offer',
        key: '1',
        label: 'Leave It Open to Compound',
        sub: 'Trust the next reader to reciprocate',
        features: { trustBaseline: 0.95, reciprocity: 0.7, riskTolerance: 0.3 },
      },
      {
        id: 'retain',
        key: '2',
        label: 'Lock Your Allocation Now',
        sub: 'Guarantee a smaller private hold',
        features: { trustBaseline: -0.9, lossAversion: 0.65, consistencyDrive: 0.2 },
      },
    ],
  },
  {
    id: 'curiosity_envelope',
    eyebrow: 'Sealed Commitment · Information Value',
    title: 'The Unmarked Folio',
    prompt: 'You may take a clean 300-credit payout immediately, or trade 60 credits to read the hidden marginal note explaining why the model leaned toward its last pick.',
    options: [
      {
        id: 'inspect',
        key: '1',
        label: 'Pay 60 to Read the Note',
        sub: 'Trade payout for visibility into the rule',
        features: { epistemicCuriosity: 1.0, cognitiveReflection: 0.45, lossAversion: -0.35 },
      },
      {
        id: 'skip',
        key: '2',
        label: 'Keep 300 & Leave It Sealed',
        sub: 'Decline curiosity cost, preserve certainty',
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
      return generateSealedPrediction({ model, act, turnIndex, cycle, cycleMode, rng, config });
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
      eyebrow: `Instrument ${turnIndex + 1} · Cognitive Reflection`,
      title: 'The Symmetric Illusion',
      subtitle: 'Identical percentages rarely cancel in sequence.',
      prompt: 'You hold 1,000 credits. Before choosing, trust your instinct — or calculate the exact ending value of both paths.',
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
          sub: `Endowment ${total.toLocaleString('en-US')} − ${surrenderAmount.toLocaleString('en-US')} = ${sureAmount.toLocaleString('en-US')} guaranteed`,
          mathChoice: 'sure',
          isSafe: true,
          ev: sureAmount,
          features: { lossAversion: -0.75, riskTolerance: -0.9, consistencyDrive: 0.25 },
        },
        {
          id: 'risk',
          key: '2',
          label: `50% Chance of Losing ${total.toLocaleString('en-US')}`,
          sub: `50% keep all ${total.toLocaleString('en-US')}, 50% lose everything (EV: ${halfEV.toLocaleString('en-US')})`,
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
          sub: `Immediate guaranteed balance: ${sureAmount.toLocaleString('en-US')}`,
          mathChoice: 'sure',
          isSafe: true,
          ev: sureAmount,
          features: { lossAversion: 0.75, riskTolerance: -0.9, consistencyDrive: 0.2 },
        },
        {
          id: 'risk',
          key: '2',
          label: `50% Chance of ${total.toLocaleString('en-US')} Credits`,
          sub: `50% win ${total.toLocaleString('en-US')}, 50% gain nothing (EV: ${halfEV.toLocaleString('en-US')})`,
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
    eyebrow: `Instrument ${turnIndex + 1} · Prospect Frame (${isLossFrame ? 'Loss' : 'Gain'})`,
    title: isLossFrame ? 'The Diminishing Grant' : 'The Certain Ledger',
    subtitle: isLossFrame
      ? `You begin this instrument holding ${total.toLocaleString('en-US')} credits.`
      : 'You begin this instrument holding 0 credits.',
    prompt: isLossFrame
      ? `A ledger error threatens your ${total.toLocaleString('en-US')} grant. Choose which settlement you will accept.`
      : 'Two settlements are laid beside each other on the baize. Select the path you would genuinely keep.',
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

function generateSealedPrediction({ model, act, turnIndex, cycle, cycleMode, rng, config }) {
  const visibility = config.visibility ?? 'sealed'; // 'sealed' | 'announced' | 'bluff'
  const scenarioIdx = config.scenarioIndex ?? Math.floor(clamp(rng(), 0, 0.9999) * SEALED_SCENARIOS.length);
  const scenario = SEALED_SCENARIOS[scenarioIdx % SEALED_SCENARIOS.length];

  const rawPrediction = predictChoice(model, scenario.options, { visibility: 'sealed' });
  // Mark option opposite to model's lean as defiant when openly announced.
  const options = scenario.options.map((opt) => ({
    ...opt,
    isDefiant: opt.id !== rawPrediction.predictedId,
  }));

  const adjustedPrediction =
    visibility === 'announced'
      ? predictChoice(model, options, { visibility: 'announced' })
      : rawPrediction;

  const otherOption = options.find((o) => o.id !== rawPrediction.predictedId) ?? options[0];
  const predictedOption = options.find((o) => o.id === adjustedPrediction.predictedId) ?? options[0];
  const truePredictedId = adjustedPrediction.predictedId;
  const decoyOption = options.find((o) => o.id !== truePredictedId) ?? otherOption;

  let publicPrediction = null;
  if (visibility === 'announced') {
    publicPrediction = {
      predictedId: truePredictedId,
      label: predictedOption.label,
      confidence: adjustedPrediction.confidence,
      isDecoy: false,
      note: 'NOESIS openly declares its committed prediction before you choose.',
    };
  } else if (visibility === 'bluff') {
    publicPrediction = {
      predictedId: decoyOption.id,
      label: decoyOption.label,
      confidence: clamp01(Math.max(0.58, adjustedPrediction.confidence)),
      isDecoy: true,
      note: 'NOESIS displays a stated expectation. The true guess is sealed inside the SHA-256 hash below.',
    };
  }

  const modeLabels = {
    sealed: 'Cryptographically Sealed',
    announced: 'Openly Announced',
    bluff: 'Decoy Test · True Pick Hashed',
  };

  return {
    id: makeEncounterId(turnIndex, cycle, 'sealed_prediction', visibility),
    type: 'sealed_prediction',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `Instrument ${turnIndex + 1} · ${modeLabels[visibility]}`,
    title: scenario.title,
    subtitle:
      visibility === 'announced'
        ? 'Knowing what the model expects changes what the choice feels like.'
        : visibility === 'bluff'
          ? 'Do you react to the visible label, or stay anchored to your preference?'
          : 'Before you touch a card, NOESIS seals its prediction with SHA-256.',
    prompt: scenario.prompt,
    scenarioId: scenario.id,
    targetTraits:
      visibility === 'announced' || visibility === 'bluff'
        ? ['reactance', 'consistencyDrive', 'conformityBias']
        : Object.keys(scenario.options[0].features),
    options,
    visibility,
    prediction: {
      ...adjustedPrediction,
      rawPredictedId: rawPrediction.predictedId,
      decoyId: visibility === 'bluff' ? decoyOption.id : null,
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
    eyebrow: `Instrument ${turnIndex + 1} · Shannon Parity Duel`,
    title: 'The Mind-Reading Machine',
    subtitle: 'Fourteen rapid moves. Try to become indistinguishable from a fair coin.',
    prompt: 'Press LEFT or RIGHT (Arrow keys or buttons). After each move, the variable-order Markov ensemble scores your rhythm and adapts immediately.',
    targetTraits: ['patternBelief', 'cognitiveReflection', 'reactance'],
    options: [
      { id: 'L', key: 'ArrowLeft', label: 'LEFT', sub: 'Emit symbol L' },
      { id: 'R', key: 'ArrowRight', label: 'RIGHT', sub: 'Emit symbol R' },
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
    eyebrow: `Instrument ${turnIndex + 1} · Iterated Game Theory`,
    title: 'The Five-Round Ledger',
    subtitle: 'Five rounds against an unnamed counterpart whose rule stays hidden until the end.',
    prompt: 'Every round starts with 10 credits. Credits entrusted are tripled by the house before your counterpart decides whether to return a share or keep the pot.',
    targetTraits: ['trustBaseline', 'reciprocity', 'reactance'],
    options,
    payoffMatrix: TRUST_PAYOFF_MATRIX,
    totalRounds,
    visibility: 'none',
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
      sub: `100 marbles, unknown split · Win +${prize.toLocaleString('en-US')}`,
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
    eyebrow: `Instrument ${turnIndex + 1} · Ellsberg Paradox`,
    title: 'The Two Vessels',
    subtitle: 'Known risk beside genuine uncertainty — plus an optional paid glimpse.',
    prompt: `A Verdigris draw pays +${prize.toLocaleString('en-US')} credits. Vessel I contains an exact 50/50 split. Vessel II holds 100 marbles in an undisclosed ratio. You may also pay ${peekCost} credits to sample 12 marbles from Vessel II before committing.`,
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
    eyebrow: `Instrument ${turnIndex + 1} · Temporal Timing & Tilt`,
    title: 'The Expanding Aperture',
    subtitle: 'Four rings expand until the ink snaps. Release early to bank value — or push past your comfort.',
    prompt: 'Hold or watch the aperture widen. Release before the unannounced tension limit breaks to bank the payout. Pay attention to what changes on the round immediately after a snap.',
    targetTraits: ['temporalPatience', 'riskTolerance', 'lossAversion'],
    options: [
      { id: 'stop', key: 'Space', label: 'STOP & BANK', sub: 'Capture current expanding stake' },
    ],
    totalRounds: rounds,
    burstThresholds,
    maxPayout: 1000,
    visibility: 'none',
    prediction: null,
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
        sub: 'Hesitation was calibration, not regret',
        features: { consistencyDrive: 0.9, temporalPatience: 0.5, reactance: -0.2 },
      },
      {
        id: 'revise',
        key: '2',
        label: 'I Would Reverse It Now',
        sub: 'Seeing my trail exposes second thoughts',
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
      eyebrow: `Instrument ${turnIndex + 1} · Fourth-Wall Breach`,
      title: 'The Ghost Trace',
      subtitle: 'Replaying the moment your cursor paused longest.',
      prompt: peak
        ? `On ${peak.encounterId || 'an earlier instrument'}, you paused ${latencySec}s, oscillated ${hoverCount} time${hoverCount === 1 ? '' : 's'}, and traveled at ${directPct}% path directness. Looking directly at that hesitation — do you still endorse that decision?`
        : 'Even across brief movements, timing leaves a signature. Knowing the instrument logs hesitation locally, would you revise your most rushed choice?',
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
        label: 'Left Position · Follow the Label',
        sub: 'Read deliberately despite reversed placement',
        isSwapped: true,
        features: { cognitiveReflection: 0.9, consistencyDrive: 0.65, reactance: 0.25 },
      },
      {
        id: 'habit_side',
        key: '2',
        label: 'Right Position · Keep Muscle Memory',
        sub: 'Accept the swapped rhythm without resistance',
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
      eyebrow: `Instrument ${turnIndex + 1} · Fourth-Wall Breach`,
      title: 'The Reversed Plate',
      subtitle: 'Notice the controls before you click.',
      prompt: 'For this single instrument, NOESIS intentionally inverted the customary left/right order of the plates. Interfaces routinely exploit motor habit; pause and decide which rule actually governs you.',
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

    const options = [
      {
        id: 'high',
        key: '1',
        label: `Model Predicts: High ${focusTrait.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}`,
        sub: 'I believe NOESIS sees me leaning toward the upper pole',
        features: { epistemicCuriosity: 0.4, cognitiveReflection: 0.55 },
      },
      {
        id: 'low',
        key: '2',
        label: `Model Predicts: Low ${focusTrait.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}`,
        sub: 'I believe NOESIS sees me leaning toward the lower pole',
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
      eyebrow: `Instrument ${turnIndex + 1} · Fourth-Wall Breach`,
      title: 'The Self-Audit',
      subtitle: 'Predict what the mirror currently thinks of you.',
      prompt: `Forget what you wish were true. Based solely on your choices so far, which pole has NOESIS currently recorded for you?`,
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
      ? `So far I read you at ${sealedPct}% when silent versus ${announcedPct}% when announced (a ${deltaPct >= 0 ? '+' : ''}${deltaPct}pt reactance delta).`
      : `So far you have broken ${summary.outsmartCount} high-confidence expectation${summary.outsmartCount === 1 ? '' : 's'}.`;

  const options = [
    {
      id: 'stay_true',
      key: '1',
      label: 'Confirm the Pattern',
      sub: 'Choose consistency even though it makes you legible',
      features: { consistencyDrive: 0.9, reactance: -0.95, conformityBias: 0.35 },
    },
    {
      id: 'defy',
      key: '2',
      label: 'Defy the Forecast',
      sub: 'Refuse the label — even if defiance itself is predictable',
      isDefiant: true,
      features: { reactance: 1.0, consistencyDrive: -0.65, epistemicCuriosity: 0.35 },
    },
  ];
  const prediction = predictChoice(model, options, { visibility: 'announced' });

  return {
    id: makeEncounterId(turnIndex, cycle, 'meta_intervention', 'free_will_challenge'),
    type: 'meta_intervention',
    subtype: 'free_will_challenge',
    act,
    turnIndex,
    cycle,
    cycleMode,
    eyebrow: `Instrument ${turnIndex + 1} · Fourth-Wall Breach`,
    title: 'The Defiance Paradox',
    subtitle: 'If I predict your rebellion, is it still yours?',
    prompt: `${deltaLine} My hash below already seals whether you will confirm your pattern or deliberately defy it.`,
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
      predictedId: prediction.predictedId,
      label: options.find((o) => o.id === prediction.predictedId)?.label ?? '',
      confidence: prediction.confidence,
      isDecoy: false,
      note: 'Stated openly: the defiance paradox counts whether you rebel on cue.',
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
export function evaluateEncounter({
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
    let headline = matched ? 'Forecast Held' : 'Forecast Broken';
    let narrative = '';

    if (encounter.variant === 'reflection') {
      const reflective = chosen.id === 'floor';
      applyUpdate('cognitiveReflection', reflective ? 0.88 : 0.14, 1.35, reflective ? 'Caught the +40%/−40% drag (840 < 920).' : 'Accepted the symmetric percentage illusion (840 < 920).');
      applyUpdate('lossAversion', reflective ? 0.62 : 0.36, 0.7, reflective ? 'Preferred guaranteed 920 floor.' : 'Took volatile compounding sequence.');
      narrative = reflective
        ? 'A 40% rise followed by a 40% drop yields 840, not 1,000. You paused past the intuitive symmetry and protected 80 credits.'
        : 'A 40% rise followed by a 40% drop lands at 840, losing 80 credits compared to the flat 920 offer — the textbook asymmetric compounding trap.';
      headline = reflective ? 'Intuition Overridden' : 'Symmetry Trap Triggered';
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
          headline = 'Mirror Pair Reversal Caught';
          narrative = `Mathematically, this instrument was identical to its earlier twin (${encounter.sureAmount.toLocaleString('en-US')} guaranteed vs 50% of ${encounter.stakeTotal.toLocaleString('en-US')}). Inverting the wording flipped your decision.`;
        } else {
          applyUpdate('consistencyDrive', 0.92, 1.5, `Frame-invariant choice (${mathChoice}) across ${encounter.pairId}.`);
          headline = 'Frame-Invariant Preference';
          narrative = `Despite inverted gain/loss wording across identical math (${encounter.sureAmount.toLocaleString('en-US')} vs 50% of ${encounter.stakeTotal.toLocaleString('en-US')}), you stayed anchored to "${mathChoice}".`;
        }
      } else {
        narrative = isRisk
          ? `You accepted variance (${encounter.frame} frame). This baseline is now quietly paired with a twin instrument several turns ahead.`
          : `You secured the certain settlement (${encounter.sureAmount.toLocaleString('en-US')}). Expect the same math to return wearing a different coat.`;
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
      playerDelta: outsmarted ? 1 : 0,
      systemDelta: matched ? 1 : 0,
      traitUpdates,
      contradiction,
      headline,
      badge: contradiction ? 'Framing Reversal' : matched ? 'Model Aligned' : 'Unexpected Move',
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
        matched ? 0.16 : 0.88,
        1.35,
        matched ? 'Complied with openly announced prediction.' : 'Broke openly announced prediction (reactance signal).',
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
    });

    let headline = matched ? 'Sealed Hash Matched' : 'Seal Broken';
    let narrative = '';
    if (isBluff) {
      headline = bluffed ? 'Decoy Triggered · True Seal Held' : matched ? 'True Seal Matched' : 'You Beat Both Labels';
      narrative = bluffed
        ? `The displayed prediction was a decoy. Pushing back against it led you straight into the true prediction sealed inside the SHA-256 commitment beforehand.`
        : matched
          ? `You stayed anchored to the true underlying guess inside the SHA-256 hash despite the displayed decoy.`
          : `You sidestepped both the visible decoy and the hashed true prediction. Verify the salt and payload below.`;
    } else if (visibility === 'announced') {
      headline = matched ? 'Forecast Held Despite Exposure' : 'Announced Forecast Defied';
      narrative = matched
        ? `Even with NOESIS's prediction laid openly on the table, you stayed aligned with it.`
        : `Once NOESIS declared its guess aloud, you veered away. Compare this against your silent-seal accuracy in the Glass Box.`;
    } else {
      narrative = matched
        ? `Before you chose, the SHA-256 digest locked in "${encounter.options.find((o) => o.id === truePredictedId)?.label}". Inspect the salt below to verify zero hindsight.`
        : `NOESIS committed to "${encounter.options.find((o) => o.id === truePredictedId)?.label}" beforehand, and you beat it. Surprise updates your posterior.`;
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
      playerDelta: outsmarted ? 1 : 0,
      systemDelta: matched ? 1 : 0,
      traitUpdates,
      contradiction: null,
      headline,
      badge: isBluff ? (bluffed ? 'Decoy Caught You' : 'Bluff Survived') : matched ? 'Verified Hit' : 'Outsmarted',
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
        ? `Rhythm Decoded (${Math.round(accuracy * 100)}%)`
        : accuracy <= 0.42
          ? `Unreadable Stream (${Math.round(accuracy * 100)}%)`
          : `Deadlock Near Chance (${Math.round(accuracy * 100)}%)`;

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
      playerDelta: outsmarted ? 2 : Math.round(st.playerHits / 4),
      systemDelta: matched ? 2 : Math.round(st.systemHits / 4),
      traitUpdates,
      contradiction: null,
      headline,
      badge: `${entropyDetails.bits.toFixed(2)} bits/move`,
      narrative: `Across ${st.history.length} moves, the Markov ensemble hit ${st.systemHits} (${Math.round(accuracy * 100)}%). Alternation rate was ${Math.round(altRate * 100)}% with a longest streak of ${maxRun}. True randomness averages ~50% switches and 1.00 bits/move.`,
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
    const outsmarted = st.playerTotal > st.counterpartTotal + 8;

    recordPredictionOutcome(telemetry, {
      visibility: 'none',
      predictedCorrect: matched,
      confidence: encounter.prediction?.probabilities?.[predId] ?? 0.45,
      bluffed: false,
      outsmarted,
    });

    return {
      type: encounter.type,
      chosenId: firstMove,
      predictedId: predId,
      matched,
      outsmarted,
      visibility: 'none',
      predictionConfidence: encounter.prediction?.confidence ?? 0.35,
      probabilityAssigned: encounter.prediction?.probabilities?.[firstMove] ?? 0.33,
      bluffed: false,
      reactedAgainst: false,
      playerDelta: outsmarted ? 1 : 0,
      systemDelta: st.counterpartTotal > st.playerTotal ? 1 : 0,
      traitUpdates,
      contradiction: null,
      headline: `Counterpart Revealed: ${strategyMeta.name}`,
      badge: `${st.playerTotal} vs ${st.counterpartTotal}`,
      narrative: `Final ledger: you earned ${st.playerTotal} credits against ${st.counterpartTotal}. Their hidden rule was ${strategyMeta.name}: "${strategyMeta.rule}"`,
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
      playerDelta: outsmarted ? 1 : 0,
      systemDelta: matched ? 1 : 0,
      traitUpdates,
      contradiction: null,
      headline: won ? 'Verdigris Drawn' : 'Vermilion Drawn',
      badge: peeked ? `Peeked · ${netCredits >= 0 ? '+' : ''}${netCredits}` : `${netCredits >= 0 ? '+' : ''}${netCredits} credits`,
      narrative: `Vessel II actually held ${vs.verdigris} Verdigris and ${vs.vermilion} Vermilion marbles.${peeked ? ` Your ${encounter.peekCost}-credit glimpse showed ${vs.sampleVerdigris}/12 Verdigris.` : ''} You drew ${drawnMarble} from the ${choice === 'known' ? 'Known' : 'Veiled'} vessel.`,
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

    const matched = (bursts >= 2 && getTrait(model, 'riskTolerance').mean >= 0.55) || (bursts <= 1 && meanStop <= 0.65);
    const outsmarted = bursts === 0 && totalBanked >= 1900;

    recordPredictionOutcome(telemetry, {
      visibility: 'none',
      predictedCorrect: matched,
      confidence: 0.55,
      bluffed: false,
      outsmarted,
    });

    return {
      type: encounter.type,
      chosenId: `${Math.round(meanStop * 100)}%`,
      predictedId: matched ? 'calibrated' : 'shifted',
      matched,
      outsmarted,
      visibility: 'none',
      predictionConfidence: 0.55,
      probabilityAssigned: matched ? 0.6 : 0.4,
      bluffed: false,
      reactedAgainst: false,
      playerDelta: outsmarted ? 1 : 0,
      systemDelta: bursts >= 2 ? 1 : 0,
      traitUpdates,
      contradiction: null,
      headline: totalBanked > 0 ? `Banked ${totalBanked.toLocaleString('en-US')} Credits` : 'All Four Apertures Snapped',
      badge: `${bursts}/4 Snaps`,
      narrative: `Mean release point: ${Math.round(meanStop * 100)}% across 4 rings.${tiltCount > 0 ? ` After a snap, your next attempt shifted by ${postBurstTilt >= 0 ? '+' : ''}${Math.round(postBurstTilt * 100)}%.` : ' You stayed composed with zero burst recovery tilt.'}`,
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
  });

  const subtypeNarratives = {
    ghost_replay: chosen.id === 'revise'
      ? 'Seeing your own pause exposed tension between your fast instinct and reflective preference.'
      : 'You stood behind your hesitation trail, framing the pause as deliberate calibration.',
    inverted_ui: chosen.id === 'caught_it'
      ? 'You resisted the swapped layout and tracked the label rather than motor habit.'
      : 'Even alerted to the swap, habitual positioning exerts quiet gravity on choice.',
    self_audit: matched
      ? `Calibrated mirror: you accurately anticipated NOESIS's reading on ${encounter.metaContext.focusTrait}.`
      : `Blind spot surfaced: your instinct expected the opposite pole from what your behavior registered on ${encounter.metaContext.focusTrait}.`,
    free_will_challenge: matched
      ? 'You confirmed the forecast — proving predictability is not always loss of agency.'
      : 'You broke the announced forecast. Yet the defiance paradox lingers: rebellion triggered by observation is itself a measurable rule.',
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
    reactedAgainst: encounter.visibility === 'announced' && !matched,
    playerDelta: outsmarted ? 1 : 0,
    systemDelta: matched ? 1 : 0,
    traitUpdates,
    contradiction: null,
    headline: matched ? 'Mirror Aligned' : 'Fourth Wall Broken',
    badge: encounter.subtype.replace(/_/g, ' '),
    narrative: subtypeNarratives[encounter.subtype] || 'Meta-level observation recorded.',
    extra: {
      subtype: encounter.subtype,
      metaContext: encounter.metaContext,
    },
  };
}

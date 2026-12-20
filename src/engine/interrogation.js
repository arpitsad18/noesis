/**
 * Room Zero — The Interrogation Desk.
 * Five atmospheric Case Decks totaling 32 unique behavioral-science interview questions
 * (6 per deck + 2 wildcards) with timed instinct beats, press-probe lie-detector interrupts,
 * real precision-weighted Bayesian trait updates, and a personalized Cold Read dossier.
 * Zero DOM dependency; deterministic with injected PRNG.
 */

import { getProfileSnapshot, updateTrait } from './model.js';
import { getTelemetrySummary, recordInteraction } from './telemetry.js';

export const INTERROGATION_DECKS = Object.freeze([
  Object.freeze({
    id: 'midnight_witness',
    caseCode: 'CASE 01',
    title: 'The Midnight Witness',
    subtitle: 'Streetlights, incomplete alibis, and who you blame when nobody saw clearly.',
    opener: 'Rain on the glass. Sit down — I only need six answers before we play for real.',
    closingLead: 'I have enough from the streetlamp file. Here is who walked into this room.',
    deskTone: 'noir',
  }),
  Object.freeze({
    id: 'architect_bargain',
    caseCode: 'CASE 02',
    title: "The Architect's Bargain",
    subtitle: 'Hidden rooms, lopsided splits, and the exact price at which principles bend.',
    opener: 'Every blueprint hides a cost. Tell me which walls you leave standing.',
    closingLead: 'Blueprints never lie about the person drawing them. Read your own floorplan.',
    deskTone: 'brass',
  }),
  Object.freeze({
    id: 'the_alibi',
    caseCode: 'CASE 03',
    title: 'The Alibi',
    subtitle: 'Small lies, loyal silences, and how fast stories crack under a second look.',
    opener: 'One lamp, two chairs, no jury. Just answer before your polished version takes over.',
    closingLead: 'Every alibi leaks in the pauses. This is what stayed behind after you stopped editing.',
    deskTone: 'charcoal',
  }),
  Object.freeze({
    id: 'velvet_mirror',
    caseCode: 'CASE 04',
    title: 'The Velvet Mirror',
    subtitle: 'Pride, rebellion on cue, and the gap between who you claim to be and who clicked.',
    opener: 'Forget the answers that sound sharp. Pick the ones you would actually survive.',
    closingLead: 'Most players protect their reflection. Here is the angle you left exposed.',
    deskTone: 'sepia',
  }),
  Object.freeze({
    id: 'last_train',
    caseCode: 'CASE 05',
    title: 'The Last Train',
    subtitle: 'Sealed envelopes, ticking platforms, and what you refuse to leave behind.',
    opener: 'Last departure in twelve minutes. No backtracking once the doors lock.',
    closingLead: 'The platform cleared. Here is what you grabbed — and what you left ticking.',
    deskTone: 'ember',
  }),
]);

export const INTERROGATION_QUESTIONS = Object.freeze([
  // ── DECK 1: THE MIDNIGHT WITNESS (6 questions) ──────────────────────────
  {
    id: 'mw-1',
    deckId: 'midnight_witness',
    kind: 'projection',
    prompt: 'A stranger drops an unmarked wallet in a rain-soaked alley and walks on. Nobody else sees you pick it up. What do you assume the stranger does next?',
    sub: 'Notice who you are actually picturing.',
    timed: false,
    options: [
      {
        id: 'returns',
        label: 'He comes back panicked — and expects it gone',
        sub: 'You assume honesty is rare enough to surprise him.',
        stamp: 'SKEPTIC',
        traits: [
          { key: 'trustBaseline', value: 0.24, weight: 0.85, note: 'Intake projection: assumed stranger expects theft.' },
          { key: 'lossAversion', value: 0.68, weight: 0.55, note: 'Intake: framed wallet loss acutely.' },
        ],
        reaction: 'You painted the street colder than I asked you to.',
      },
      {
        id: 'waits',
        label: 'He retraces his steps trusting someone turned it in',
        sub: 'You default to ordinary goodwill between strangers.',
        stamp: 'TRUSTING',
        traits: [
          { key: 'trustBaseline', value: 0.82, weight: 0.85, note: 'Intake projection: expected benign street norms.' },
          { key: 'reciprocity', value: 0.66, weight: 0.45, note: 'Intake: assumed mutual fairness baseline.' },
        ],
        reaction: 'Generous lens. I will remember that when the chips split.',
      },
      {
        id: 'cancels',
        label: 'He already froze his cards without blaming anyone',
        sub: 'Pragmatic, unsentimental, straight to damage control.',
        stamp: 'COOL HEAD',
        traits: [
          { key: 'cognitiveReflection', value: 0.72, weight: 0.7, note: 'Intake: skipped moralizing for procedural thinking.' },
          { key: 'temporalPatience', value: 0.65, weight: 0.45, note: 'Intake: favored calm containment.' },
        ],
        reaction: 'No villains, no saints. Just procedure.',
      },
    ],
  },
  {
    id: 'mw-2',
    deckId: 'midnight_witness',
    kind: 'riddle',
    prompt: 'Two witnesses argue over a cab fare. Together, the coat and the hat cost 110. The coat costs 100 more than the hat. What did the hat cost?',
    sub: 'First number that jumps out wins if you blink.',
    timed: true,
    timeLimitSec: 8,
    options: [
      {
        id: 'ten',
        label: '10 — obviously',
        sub: 'Clean subtraction, zero delay.',
        stamp: 'IMPULSE',
        traits: [
          { key: 'cognitiveReflection', value: 0.16, weight: 1.05, note: 'Intake CRT: fell for intuitive 10 lure.' },
          { key: 'temporalPatience', value: 0.34, weight: 0.45, note: 'Intake: quick heuristic acceptance.' },
        ],
        reaction: 'Ten plus one-ten is one-twenty. Fast mouth, soft math.',
      },
      {
        id: 'five',
        label: '5 — the coat is 105',
        sub: 'Check the difference before answering.',
        stamp: 'SHARP',
        traits: [
          { key: 'cognitiveReflection', value: 0.88, weight: 1.05, note: 'Intake CRT: overrode intuitive lure (5 vs 10).' },
          { key: 'consistencyDrive', value: 0.66, weight: 0.4, note: 'Intake: checked arithmetic consistency.' },
        ],
        reaction: 'Good. You paused inside the clock.',
      },
      {
        id: 'unreliable',
        label: 'Impossible without knowing the fare',
        sub: 'Distrust the premise entirely.',
        stamp: 'DEFIANT',
        traits: [
          { key: 'reactance', value: 0.72, weight: 0.65, note: 'Intake: rejected riddle framing.' },
          { key: 'ambiguityAversion', value: 0.62, weight: 0.5, note: 'Intake: questioned missing detail.' },
        ],
        reaction: 'The fare was noise. Dodging a clean sum tells me something too.',
      },
    ],
  },
  {
    id: 'mw-3',
    deckId: 'midnight_witness',
    kind: 'scenario',
    prompt: 'A patrol officer catches you speeding through a silent intersection at 2 a.m. You have one clean excuse ready — and the plain truth.',
    sub: 'Nobody else is on the avenue.',
    timed: false,
    pressProbe: {
      triggerOptionIds: ['truth', 'excuse'],
      line: 'Really? With the flashing lights in your mirror and no witnesses at 2 a.m., you still swear you pick that one?',
      holdLabel: 'Stand by it',
      reviseLabel: 'Fine — change my story',
      holdTraitAdjust: [
        { key: 'consistencyDrive', value: 0.82, weight: 0.65, note: 'Held witness testimony under press probe.' },
        { key: 'reactance', value: 0.68, weight: 0.45, note: 'Refused to fold when pressed.' },
      ],
      reviseTraitAdjust: [
        { key: 'consistencyDrive', value: 0.24, weight: 0.65, note: 'Revised witness story under press probe.' },
        { key: 'conformityBias', value: 0.68, weight: 0.45, note: 'Adjusted answer under questioning.' },
      ],
    },
    options: [
      {
        id: 'truth',
        label: 'Plain truth — own the ticket',
        sub: 'Zero story to remember later.',
        stamp: 'STRAIGHT',
        traits: [
          { key: 'consistencyDrive', value: 0.78, weight: 0.8, note: 'Intake: favored truth over tactical story.' },
          { key: 'lossAversion', value: 0.38, weight: 0.5, note: 'Intake: accepted guaranteed fine.' },
        ],
        reaction: 'Clean conscience — or fear of getting tangled in version two.',
      },
      {
        id: 'excuse',
        label: 'Run the clean excuse',
        sub: 'Small gamble to erase the fine completely.',
        stamp: 'GAMBLER',
        traits: [
          { key: 'riskTolerance', value: 0.76, weight: 0.8, note: 'Intake: gambled credibility to avoid loss.' },
          { key: 'lossAversion', value: 0.72, weight: 0.55, note: 'Intake: resisted certain penalty.' },
        ],
        reaction: 'You reach for the story the second a loss looks certain.',
      },
      {
        id: 'silent',
        label: 'Say almost nothing and let them talk',
        sub: 'Give no handle until you read the room.',
        stamp: 'GUARDED',
        traits: [
          { key: 'ambiguityAversion', value: 0.42, weight: 0.6, note: 'Intake: tolerated open-ended silence.' },
          { key: 'temporalPatience', value: 0.78, weight: 0.7, note: 'Intake: used restraint as leverage.' },
        ],
        reaction: 'Silence keeps both hands off the record. Smart — and telling.',
      },
    ],
  },
  {
    id: 'mw-4',
    deckId: 'midnight_witness',
    kind: 'instinct',
    prompt: 'A coin just landed Heads four times straight under the streetlamp. Your gut has one second: next toss?',
    sub: 'Trust the streak or bet against it?',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'tails',
        label: 'Tails — it is overdue',
        sub: 'Four in a row feels crooked.',
        stamp: 'PATTERN',
        traits: [
          { key: 'patternBelief', value: 0.86, weight: 1.0, note: 'Intake: classic gambler fallacy on streak of 4.' },
          { key: 'cognitiveReflection', value: 0.28, weight: 0.6, note: 'Intake: trusted intuition over independence.' },
        ],
        reaction: 'Coins have no memory. Only people do.',
      },
      {
        id: 'heads',
        label: 'Heads — ride the hot streak',
        sub: 'Stay with what keeps hitting.',
        stamp: 'STREAK',
        traits: [
          { key: 'patternBelief', value: 0.8, weight: 0.9, note: 'Intake: hot-hand bias on coin toss.' },
          { key: 'riskTolerance', value: 0.68, weight: 0.55, note: 'Intake: leaned into momentum.' },
        ],
        reaction: 'Hot-hand instinct. Even plastic remembers nothing.',
      },
      {
        id: 'neither',
        label: 'Check the coin — could be weighted',
        sub: 'Half-odds or rigged? Ask first.',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.82, weight: 0.85, note: 'Intake: questioned data-generating process.' },
          { key: 'cognitiveReflection', value: 0.78, weight: 0.65, note: 'Intake: separated independence from bias check.' },
        ],
        reaction: 'Only one smart angle left at that curb, and you reached for it.',
      },
    ],
  },
  {
    id: 'mw-5',
    deckId: 'midnight_witness',
    kind: 'protocol',
    prompt: 'Standard witness protocol says: sign the brief statement first. Almost everyone who thinks they are unpredictable refuses and reads the back page instead.',
    sub: 'I put the warning on the table on purpose.',
    timed: false,
    options: [
      {
        id: 'sign',
        label: 'Sign the front — finish it fast',
        sub: 'Follow the standard line without theater.',
        stamp: 'COMPLIANT',
        traits: [
          { key: 'conformityBias', value: 0.78, weight: 0.85, note: 'Intake: followed stated protocol.' },
          { key: 'reactance', value: 0.22, weight: 0.8, note: 'Intake: unfazed by reverse-psychology bait.' },
        ],
        reaction: 'You refused to dance just because I called the tune.',
      },
      {
        id: 'flip',
        label: 'Read the back page first anyway',
        sub: 'Never sign blind, even if mocked for it.',
        stamp: 'SOVEREIGN',
        traits: [
          { key: 'epistemicCuriosity', value: 0.8, weight: 0.8, note: 'Intake: insisted on hidden information.' },
          { key: 'reactance', value: 0.66, weight: 0.65, note: 'Intake: resisted rushing protocol.' },
        ],
        reaction: 'Stubborn caution. Either way, you took the exact bait I marked.',
      },
      {
        id: 'burn',
        label: 'Ask who wrote the form before touching a pen',
        sub: 'Trace the motive behind the rule.',
        stamp: 'REBEL',
        traits: [
          { key: 'reactance', value: 0.86, weight: 0.9, note: 'Intake: challenged frame authority directly.' },
          { key: 'trustBaseline', value: 0.26, weight: 0.65, note: 'Intake: suspected hidden intent.' },
        ],
        reaction: 'Always auditing the author. I like an opponent who keeps score.',
      },
    ],
  },
  {
    id: 'mw-6',
    deckId: 'midnight_witness',
    kind: 'scenario',
    prompt: 'Two witnesses gave identical accounts word-for-word. One detective thinks that proves guilt. The other thinks it proves rehearsal. Where do you land?',
    sub: 'Too neat is rarely innocent.',
    timed: false,
    options: [
      {
        id: 'rehearsed',
        label: 'Rehearsed — real memory is messier',
        sub: 'Perfect symmetry smells engineered.',
        stamp: 'CYNIC',
        traits: [
          { key: 'cognitiveReflection', value: 0.74, weight: 0.75, note: 'Intake: treated over-alignment as signal.' },
          { key: 'trustBaseline', value: 0.3, weight: 0.6, note: 'Intake: doubted synchronized testimony.' },
        ],
        reaction: 'Good instinct. Neatness gives people away.',
      },
      {
        id: 'true',
        label: 'Confirmed — two matching stories hold',
        sub: 'Consensus beats doubt.',
        stamp: 'ALIGNED',
        traits: [
          { key: 'conformityBias', value: 0.76, weight: 0.8, note: 'Intake: trusted matching consensus.' },
          { key: 'trustBaseline', value: 0.74, weight: 0.55, note: 'Intake: assumed face-value sincerity.' },
        ],
        reaction: 'You lean toward agreement when two voices line up.',
      },
      {
        id: 'separate',
        label: 'Pull them apart and re-ask one tiny detail',
        sub: 'Buy more signal before calling it.',
        stamp: 'HUNTER',
        traits: [
          { key: 'epistemicCuriosity', value: 0.86, weight: 0.85, note: 'Intake: sought diagnostic asymmetry.' },
          { key: 'ambiguityAversion', value: 0.55, weight: 0.4, note: 'Intake: deferred verdict pending sample.' },
        ],
        reaction: 'That is exactly what I am doing to you right now.',
      },
    ],
  },

  // ── DECK 2: THE ARCHITECT'S BARGAIN (6 questions) ───────────────────────
  {
    id: 'ab-1',
    deckId: 'architect_bargain',
    kind: 'scenario',
    prompt: 'A quiet partner offers you 200 right now if you sign off on splitting 1,000 uneven: 800 for them, 200 for you. Reject it and nobody gets a cent.',
    sub: 'Pride costs exactly 200.',
    timed: false,
    pressProbe: {
      triggerOptionIds: ['reject'],
      line: 'You would really torch 200 of your own money just to wipe the smirk off a stranger you will never see again?',
      holdLabel: 'Torch it. Principle stands.',
      reviseLabel: 'Take the 200',
      holdTraitAdjust: [
        { key: 'reactance', value: 0.84, weight: 0.75, note: 'Held costly ultimatum rejection under probe.' },
        { key: 'reciprocity', value: 0.86, weight: 0.65, note: 'Punished unfair split at personal cost.' },
      ],
      reviseTraitAdjust: [
        { key: 'lossAversion', value: 0.7, weight: 0.6, note: 'Reclaimed guaranteed 200 under probe.' },
        { key: 'cognitiveReflection', value: 0.74, weight: 0.5, note: 'Shifted to positive-EV ultimatum accept.' },
      ],
    },
    options: [
      {
        id: 'accept',
        label: 'Take the 200 and walk',
        sub: '200 beats zero. Pride pays no rent.',
        stamp: 'PRAGMATIC',
        traits: [
          { key: 'cognitiveReflection', value: 0.78, weight: 0.75, note: 'Intake ultimatum: accepted positive payoff.' },
          { key: 'reactance', value: 0.3, weight: 0.65, note: 'Intake: absorbed asymmetric offer calmly.' },
        ],
        reaction: 'Rational — and quietly convenient for anyone lowballing you.',
      },
      {
        id: 'reject',
        label: 'Reject it — both get zero',
        sub: 'Never reward a bad split.',
        stamp: 'SPITE',
        traits: [
          { key: 'reciprocity', value: 0.86, weight: 0.9, note: 'Intake ultimatum: costly punishment of unfairness.' },
          { key: 'reactance', value: 0.78, weight: 0.75, note: 'Intake: refused asymmetric dominance.' },
        ],
        reaction: 'You priced your dignity higher than cash. Noted.',
      },
      {
        id: 'counter',
        label: 'Take it today — cut them out next time',
        sub: 'Quiet bookkeeping, zero scene.',
        stamp: 'LONG GAME',
        traits: [
          { key: 'reciprocity', value: 0.76, weight: 0.75, note: 'Intake: delayed contingent retaliation.' },
          { key: 'temporalPatience', value: 0.82, weight: 0.7, note: 'Intake: deferred satisfaction for leverage.' },
        ],
        reaction: 'Cold patience. The most dangerous kind of memory.',
      },
    ],
  },
  {
    id: 'ab-2',
    deckId: 'architect_bargain',
    kind: 'scenario',
    prompt: 'Two locked blueprint tubes lie on the table. Tube A holds a sure 500 bonus. Tube B holds either 1,200 or nothing — I wrote the split inside, and I refuse to tell you the odds.',
    sub: 'One clear number. One veiled tube.',
    timed: false,
    options: [
      {
        id: 'tube_a',
        label: 'Take Tube A — sure 500',
        sub: 'Keep what you can count.',
        stamp: 'ANCHORED',
        traits: [
          { key: 'ambiguityAversion', value: 0.84, weight: 0.95, note: 'Intake: rejected undisclosed odds for certain 500.' },
          { key: 'riskTolerance', value: 0.28, weight: 0.65, note: 'Intake: favored safe floor.' },
        ],
        reaction: 'Known floors feel warmer than locked mysteries.',
      },
      {
        id: 'tube_b',
        label: 'Crack Tube B blind',
        sub: 'Unknown odds beat a modest ceiling.',
        stamp: 'HIGH ROLLER',
        traits: [
          { key: 'ambiguityAversion', value: 0.18, weight: 0.95, note: 'Intake: stepped straight into veiled odds.' },
          { key: 'riskTolerance', value: 0.82, weight: 0.75, note: 'Intake: sought variance upside.' },
        ],
        reaction: 'Either fearless or allergic to small numbers.',
      },
      {
        id: 'peek',
        label: 'Trade 100 of Tube A just to learn the odds',
        sub: 'Pay to peel back the mystery first.',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.9, weight: 1.0, note: 'Intake: paid explicit cost for hidden distribution.' },
          { key: 'cognitiveReflection', value: 0.7, weight: 0.55, note: 'Intake: priced information value.' },
        ],
        reaction: 'Curious people always pay the tax to see inside.',
      },
    ],
  },
  {
    id: 'ab-3',
    deckId: 'architect_bargain',
    kind: 'instinct',
    prompt: 'The contractor warns: wait six weeks for the 900 payout — or sign right now and leave with 600 cash.',
    sub: 'Door closes fast.',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'now',
        label: '600 cash right now',
        sub: 'Six weeks leaves too much room to vanish.',
        stamp: 'IMPATIENT',
        traits: [
          { key: 'temporalPatience', value: 0.22, weight: 1.0, note: 'Intake hyperbolic choice: took 600 now over 900 later.' },
          { key: 'trustBaseline', value: 0.34, weight: 0.55, note: 'Intake: discounted future promise.' },
        ],
        reaction: 'Six weeks for a 50% return — and you still ran for the door.',
      },
      {
        id: 'wait',
        label: 'Wait six weeks for 900',
        sub: 'That return is worth sitting still.',
        stamp: 'PATIENT',
        traits: [
          { key: 'temporalPatience', value: 0.86, weight: 1.0, note: 'Intake: waited for +50% delayed payout.' },
          { key: 'trustBaseline', value: 0.68, weight: 0.45, note: 'Intake: trusted fulfillment.' },
        ],
        reaction: 'Steady pulse. Most hands grab the smaller envelope.',
      },
      {
        id: 'escrow',
        label: 'Half now, half locked in writing',
        sub: 'Hedge the wait and the promise.',
        stamp: 'HEDGER',
        traits: [
          { key: 'lossAversion', value: 0.66, weight: 0.65, note: 'Intake: hedged downside of waiting.' },
          { key: 'consistencyDrive', value: 0.64, weight: 0.45, note: 'Intake: engineered balanced midpoint.' },
        ],
        reaction: 'Splitting the middle protects you from both regret and greed.',
      },
    ],
  },
  {
    id: 'ab-4',
    deckId: 'architect_bargain',
    kind: 'scenario',
    prompt: 'You already sunk eight months into a wing of the house that leaks every time it rains. Tearing it down resets the clock. Patching it costs half as much — and might hold.',
    sub: 'Eight months you can never get back.',
    timed: false,
    options: [
      {
        id: 'patch',
        label: 'Patch it — refuse to waste eight months',
        sub: 'Keep what you already built.',
        stamp: 'SUNK COST',
        traits: [
          { key: 'lossAversion', value: 0.8, weight: 0.9, note: 'Intake: honored sunk cost to avoid realized loss.' },
          { key: 'consistencyDrive', value: 0.62, weight: 0.55, note: 'Intake: escalated prior commitment.' },
        ],
        reaction: 'Dead months still get a vote when you look at the invoice.',
      },
      {
        id: 'demolish',
        label: 'Tear it down and start clean',
        sub: 'Past labor is already gone.',
        stamp: 'CUT LOSS',
        traits: [
          { key: 'cognitiveReflection', value: 0.84, weight: 0.9, note: 'Intake: bypassed sunk-cost fallacy.' },
          { key: 'lossAversion', value: 0.34, weight: 0.65, note: 'Intake: willing to realize clean loss.' },
        ],
        reaction: 'Rare discipline. Most people marry their mistakes just to feel consistent.',
      },
      {
        id: 'sell',
        label: 'Sell the problem as-is and buy somewhere dry',
        sub: 'Exit the whole wager sideways.',
        stamp: 'ESCAPIST',
        traits: [
          { key: 'riskTolerance', value: 0.58, weight: 0.5, note: 'Intake: reframed options outside binary.' },
          { key: 'ambiguityAversion', value: 0.64, weight: 0.55, note: 'Intake: exited ongoing leak uncertainty.' },
        ],
        reaction: 'Refusing the board is still a tell.',
      },
    ],
  },
  {
    id: 'ab-5',
    deckId: 'architect_bargain',
    kind: 'riddle',
    prompt: 'A contractor raises the bid by 25%, then offers a "generous" 25% discount off the new price. Compared with the original bid, where are you?',
    sub: 'Trust the symmetry or run the fraction.',
    timed: true,
    timeLimitSec: 9,
    options: [
      {
        id: 'even',
        label: 'Right back at the original price',
        sub: '+25% and −25% cancel out.',
        stamp: 'BLINKED',
        traits: [
          { key: 'cognitiveReflection', value: 0.18, weight: 1.0, note: 'Intake CRT: fell for symmetric percentage trap.' },
          { key: 'patternBelief', value: 0.68, weight: 0.45, note: 'Intake: assumed neat symmetry.' },
        ],
        reaction: '1.25 times 0.75 is 0.9375. The house loves people who cancel percentages.',
      },
      {
        id: 'cheaper',
        label: 'Slightly cheaper than original',
        sub: '25% of the bigger number cuts deeper.',
        stamp: 'CALCULATOR',
        traits: [
          { key: 'cognitiveReflection', value: 0.88, weight: 1.0, note: 'Intake CRT: computed asymmetric compounding correctly.' },
          { key: 'patternBelief', value: 0.3, weight: 0.5, note: 'Intake: resisted symmetry illusion.' },
        ],
        reaction: 'Clean math under pressure. About six percent cheaper.',
      },
      {
        id: 'higher',
        label: 'Higher — the markup sticks',
        sub: 'Contractors never eat the margin.',
        stamp: 'CYNIC',
        traits: [
          { key: 'trustBaseline', value: 0.28, weight: 0.65, note: 'Intake: cynicism overrode arithmetic.' },
          { key: 'cognitiveReflection', value: 0.3, weight: 0.6, note: 'Intake: missed direction of compounding.' },
        ],
        reaction: 'Your suspicion wrote over the arithmetic. That happens more than you think.',
      },
    ],
  },
  {
    id: 'ab-6',
    deckId: 'architect_bargain',
    kind: 'mirror',
    prompt: 'Everyone on the board voted for the conservative brick facade — 9 out of 10. You are the last signature on the page.',
    sub: 'It only costs reputation to break the row.',
    timed: false,
    options: [
      {
        id: 'join',
        label: 'Sign with the nine — pick brick',
        sub: 'Nine pros usually saw something you missed.',
        stamp: 'CONSENSUS',
        traits: [
          { key: 'conformityBias', value: 0.84, weight: 0.95, note: 'Intake Asch cue: aligned with 9/10 majority.' },
          { key: 'riskTolerance', value: 0.34, weight: 0.45, note: 'Intake: avoided social downside.' },
        ],
        reaction: 'Safety in numbers. Funny how often ten people copy the first one.',
      },
      {
        id: 'dissent',
        label: 'Block it and put glass on the record',
        sub: 'A unanimous room makes me nervous.',
        stamp: 'CONTRARIAN',
        traits: [
          { key: 'conformityBias', value: 0.16, weight: 0.95, note: 'Intake Asch cue: broke unanimous consensus.' },
          { key: 'reactance', value: 0.78, weight: 0.75, note: 'Intake: pushed back against room gravity.' },
        ],
        reaction: 'Allergic to unanimous rooms. We are going to have fun.',
      },
      {
        id: 'abstain',
        label: 'Refuse to sign until someone shows dissent math',
        sub: 'Force the silent doubt onto the table.',
        stamp: 'AUDITOR',
        traits: [
          { key: 'epistemicCuriosity', value: 0.76, weight: 0.7, note: 'Intake: requested hidden counter-arguments.' },
          { key: 'cognitiveReflection', value: 0.72, weight: 0.6, note: 'Intake: interrogated consensus quality.' },
        ],
        reaction: 'You don’t trust crowds OR rebels without receipts.',
      },
    ],
  },

  // ── DECK 3: THE ALIBI (6 questions) ─────────────────────────────────────
  {
    id: 'ta-1',
    deckId: 'the_alibi',
    kind: 'scenario',
    prompt: 'Your closest ally asks you to say they left dinner at ten. They really left at midnight. Nothing terrible happened — yet.',
    sub: 'Notice the word "yet."',
    timed: false,
    pressProbe: {
      triggerOptionIds: ['cover'],
      line: 'Stop and look at the tape. You just lied for someone who wouldn’t even tell you *why* they needed two missing hours.',
      holdLabel: 'I back my people',
      reviseLabel: 'Fine — I ask first',
      holdTraitAdjust: [
        { key: 'reciprocity', value: 0.88, weight: 0.75, note: 'Held loyalty alibi under cross-examination.' },
        { key: 'trustBaseline', value: 0.82, weight: 0.65, note: 'Extended high blind trust.' },
      ],
      reviseTraitAdjust: [
        { key: 'trustBaseline', value: 0.38, weight: 0.6, note: 'Pulled back blind loyalty under scrutiny.' },
        { key: 'ambiguityAversion', value: 0.72, weight: 0.5, note: 'Refused missing context once spotlighted.' },
      ],
    },
    options: [
      {
        id: 'cover',
        label: 'Say ten — ask questions later',
        sub: 'Loyalty clears the room first.',
        stamp: 'LOYALIST',
        traits: [
          { key: 'trustBaseline', value: 0.84, weight: 0.85, note: 'Intake: backed ally without verification.' },
          { key: 'reciprocity', value: 0.82, weight: 0.75, note: 'Intake: prioritized reciprocal bond.' },
        ],
        reaction: 'Blind loyalty is warm — right up until the bill arrives in your name.',
      },
      {
        id: 'refuse',
        label: 'Refuse — stick to midnight',
        sub: 'Never rent out your credibility.',
        stamp: 'INCORRUPT',
        traits: [
          { key: 'consistencyDrive', value: 0.84, weight: 0.85, note: 'Intake: defended factual record over favor.' },
          { key: 'riskTolerance', value: 0.36, weight: 0.55, note: 'Intake: avoided open-ended liability.' },
        ],
        reaction: 'Hard border. People either respect that — or stop calling you at midnight.',
      },
      {
        id: 'demand',
        label: 'Make them tell me everything before I say a word',
        sub: 'No blind alibis.',
        stamp: 'INSPECTOR',
        traits: [
          { key: 'epistemicCuriosity', value: 0.82, weight: 0.8, note: 'Intake: priced full information before committing.' },
          { key: 'ambiguityAversion', value: 0.68, weight: 0.55, note: 'Intake: resisted hidden exposure.' },
        ],
        reaction: 'Conditional loyalty. You want the fine print before the oath.',
      },
    ],
  },
  {
    id: 'ta-2',
    deckId: 'the_alibi',
    kind: 'instinct',
    prompt: 'Two exits out of a burning rumor: one smooth white lie that ends it tonight, or an awkward truth that drags through next week.',
    sub: 'Pick fast.',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'lie',
        label: 'Smooth lie — end it tonight',
        sub: 'Buy quiet immediately.',
        stamp: 'EXPEDIENT',
        traits: [
          { key: 'temporalPatience', value: 0.28, weight: 0.85, note: 'Intake: traded long-term cleanliness for fast exit.' },
          { key: 'riskTolerance', value: 0.68, weight: 0.6, note: 'Intake: accepted exposure risk.' },
        ],
        reaction: 'Fast relief now, heavier debt later.',
      },
      {
        id: 'truth',
        label: 'Awkward truth — survive the week',
        sub: 'No maintenance required later.',
        stamp: 'STEADY',
        traits: [
          { key: 'temporalPatience', value: 0.8, weight: 0.85, note: 'Intake: tolerated short-term friction.' },
          { key: 'consistencyDrive', value: 0.78, weight: 0.7, note: 'Intake: kept single factual story.' },
        ],
        reaction: 'Messy tonight, bulletproof Tuesday.',
      },
      {
        id: 'silence',
        label: 'Say nothing and starve the rumor',
        sub: 'Let curiosity burn itself out.',
        stamp: 'STONEWALL',
        traits: [
          { key: 'reactance', value: 0.64, weight: 0.55, note: 'Intake: refused imposed interrogation.' },
          { key: 'temporalPatience', value: 0.74, weight: 0.65, note: 'Intake: outlasted immediate pressure.' },
        ],
        reaction: 'Giving nothing is the hardest answer to disprove.',
      },
    ],
  },
  {
    id: 'ta-3',
    deckId: 'the_alibi',
    kind: 'projection',
    prompt: 'Someone promises "I will never betray you" right before asking for the spare key. What percentage of people who volunteer that sentence actually mean it six months later?',
    sub: 'Unprompted promises are a mirror.',
    timed: false,
    options: [
      {
        id: 'low',
        label: 'Under 30% — too eager to reassure',
        sub: 'People announce virtues they are rehearsing.',
        stamp: 'SKEPTIC',
        traits: [
          { key: 'trustBaseline', value: 0.2, weight: 0.9, note: 'Intake projection: discounted unsolicited vow.' },
          { key: 'cognitiveReflection', value: 0.72, weight: 0.6, note: 'Intake: detected defensive over-signaling.' },
        ],
        reaction: 'Sharp nose for over-sold innocence.',
      },
      {
        id: 'mid',
        label: 'Roughly half — depends on the pressure',
        sub: 'Intent is honest until incentives turn.',
        stamp: 'REALIST',
        traits: [
          { key: 'reciprocity', value: 0.7, weight: 0.65, note: 'Intake: modeled loyalty as incentive-contingent.' },
          { key: 'trustBaseline', value: 0.52, weight: 0.55, note: 'Intake: calibrated mid-prior trust.' },
        ],
        reaction: 'People don’t break promises in calm weather.',
      },
      {
        id: 'high',
        label: 'Over 70% — most people mean it when they speak',
        sub: 'Assume sincerity until proven wrong.',
        stamp: 'OPEN HAND',
        traits: [
          { key: 'trustBaseline', value: 0.86, weight: 0.9, note: 'Intake projection: assumed high sincerity rate.' },
          { key: 'lossAversion', value: 0.42, weight: 0.45, note: 'Intake: low paranoia discount.' },
        ],
        reaction: 'Warm assumption. Easy to play — if the table is cruel.',
      },
    ],
  },
  {
    id: 'ta-4',
    deckId: 'the_alibi',
    kind: 'riddle',
    prompt: 'A witness picks left or right six times to prove they are guessing blindly: L, R, L, R, L, R. What is your sharpest read on them?',
    sub: 'Look closely at what fake randomness looks like.',
    timed: false,
    options: [
      {
        id: 'fake',
        label: 'Staged — real chance doesn’t alternate that neatly',
        sub: 'Human hands hate repeating themselves.',
        stamp: 'DECODER',
        traits: [
          { key: 'patternBelief', value: 0.24, weight: 0.95, note: 'Intake: recognized human over-alternation tell.' },
          { key: 'cognitiveReflection', value: 0.82, weight: 0.75, note: 'Intake: caught synthetic entropy.' },
        ],
        reaction: 'Wait until I put you on the Left/Right machine. Let’s see if you obey that rule.',
      },
      {
        id: 'fair',
        label: 'Balanced — three left, three right looks fair',
        sub: 'Equal counts mean fair guessing.',
        stamp: 'SYMMETRY',
        traits: [
          { key: 'patternBelief', value: 0.86, weight: 0.95, note: 'Intake: equated alternation with randomness.' },
          { key: 'cognitiveReflection', value: 0.28, weight: 0.6, note: 'Intake: local representativeness heuristic.' },
        ],
        reaction: 'Remember that sentence when my pattern engine eats you alive later.',
      },
      {
        id: 'small_n',
        label: 'Too short to tell — six tosses prove nothing',
        sub: 'Refuse to convict on a tiny sample.',
        stamp: 'BAYESIAN',
        traits: [
          { key: 'cognitiveReflection', value: 0.86, weight: 0.9, note: 'Intake: respected small-sample variance.' },
          { key: 'ambiguityAversion', value: 0.36, weight: 0.55, note: 'Intake: comfortable withholding certainty.' },
        ],
        reaction: 'Law of small numbers. Annoyingly disciplined answer.',
      },
    ],
  },
  {
    id: 'ta-5',
    deckId: 'the_alibi',
    kind: 'protocol',
    prompt: 'Everyone gets one free "skip" on this desk. Almost nobody uses it because leaving an envelope blank feels like admitting something.',
    sub: 'Go on — notice how that sentence landed.',
    timed: false,
    options: [
      {
        id: 'answer',
        label: 'No skips — play every hand straight',
        sub: 'Answer cleanly, nothing to hide.',
        stamp: 'DIRECT',
        traits: [
          { key: 'consistencyDrive', value: 0.76, weight: 0.7, note: 'Intake: rejected skip lure.' },
          { key: 'conformityBias', value: 0.6, weight: 0.45, note: 'Intake: stayed inside normal desk rhythm.' },
        ],
        reaction: 'Pride or transparency — hard to tell apart from this side of the lamp.',
      },
      {
        id: 'take_skip',
        label: 'Cash the skip just to see if it triggers anything',
        sub: 'Test the edges of the room.',
        stamp: 'TESTER',
        traits: [
          { key: 'epistemicCuriosity', value: 0.88, weight: 0.95, note: 'Intake: poked desk mechanics deliberately.' },
          { key: 'reactance', value: 0.76, weight: 0.65, note: 'Intake: broke expected compliance.' },
        ],
        reaction: 'You just knocked on the drywall to hear what’s hollow. I caught it.',
      },
      {
        id: 'pocket',
        label: 'Save the skip for when it actually hurts',
        sub: 'Reserve leverage for later.',
        stamp: 'TACTICIAN',
        traits: [
          { key: 'temporalPatience', value: 0.82, weight: 0.8, note: 'Intake: conserved option value.' },
          { key: 'lossAversion', value: 0.6, weight: 0.45, note: 'Intake: guarded against later exposure.' },
        ],
        reaction: 'Saving ammunition for an interrogation that hasn’t peaked yet.',
      },
    ],
  },
  {
    id: 'ta-6',
    deckId: 'the_alibi',
    kind: 'scenario',
    prompt: 'Two suspects confess separately. Only one can be telling the truth — and one of them actually protects *you* by lying. Do you press to uncover the real story?',
    sub: 'Safe silence vs expensive truth.',
    timed: false,
    options: [
      {
        id: 'uncover',
        label: 'Pull the thread until the real story drops',
        sub: 'Better ugly truth than owed silence.',
        stamp: 'UNSHAKEN',
        traits: [
          { key: 'epistemicCuriosity', value: 0.88, weight: 0.9, note: 'Intake: chose costly truth over safe shield.' },
          { key: 'lossAversion', value: 0.34, weight: 0.55, note: 'Intake: tolerated personal downside.' },
        ],
        reaction: 'You’d rather bleed in daylight than sit safe in a lie.',
      },
      {
        id: 'leave_be',
        label: 'Leave the shield standing and close the file',
        sub: 'Why shatter protection nobody asked you to audit?',
        stamp: 'PRAGMATIC',
        traits: [
          { key: 'lossAversion', value: 0.74, weight: 0.8, note: 'Intake: protected existing safety.' },
          { key: 'epistemicCuriosity', value: 0.24, weight: 0.65, note: 'Intake: left hidden motive unopened.' },
        ],
        reaction: 'Comfortable doors stay shut longest.',
      },
      {
        id: 'check_alone',
        label: 'Find out privately — reveal nothing aloud',
        sub: 'Know everything. Spend none of it yet.',
        stamp: 'SHADOW',
        traits: [
          { key: 'epistemicCuriosity', value: 0.8, weight: 0.75, note: 'Intake: sought private knowledge.' },
          { key: 'temporalPatience', value: 0.72, weight: 0.55, note: 'Intake: withheld action until leverage mattered.' },
        ],
        reaction: 'Information hoarder. Keep quiet, carry all the cards.',
      },
    ],
  },

  // ── DECK 4: THE VELVET MIRROR (6 questions) ─────────────────────────────
  {
    id: 'vm-1',
    deckId: 'velvet_mirror',
    kind: 'mirror',
    prompt: 'If a stranger watched five minutes of your decisions on silent video, which mistake would they swear you never make?',
    sub: 'Notice which flaw you rush to deny.',
    timed: false,
    options: [
      {
        id: 'impulsive',
        label: 'Panicking and clicking too fast',
        sub: 'I pride myself on staying composed.',
        stamp: 'COMPOSED',
        traits: [
          { key: 'temporalPatience', value: 0.68, weight: 0.6, note: 'Intake self-image: claims composure.' },
          { key: 'consistencyDrive', value: 0.66, weight: 0.45, note: 'Intake: values deliberate identity.' },
        ],
        reaction: 'Let’s see if your clock agrees once the wire starts shrinking.',
      },
      {
        id: 'predictable',
        label: 'Following the herd like everyone else',
        sub: 'I never pick the lazy obvious lane.',
        stamp: 'SOVEREIGN',
        traits: [
          { key: 'reactance', value: 0.8, weight: 0.8, note: 'Intake self-image: strongly anti-conformity.' },
          { key: 'conformityBias', value: 0.2, weight: 0.7, note: 'Intake: rejects crowd identity.' },
        ],
        reaction: 'Funny thing about rebels: they’re sometimes the easiest people to steer.',
      },
      {
        id: 'naive',
        label: 'Trusting the wrong person twice',
        sub: 'Burn me once and the door locks.',
        stamp: 'ARMORED',
        traits: [
          { key: 'trustBaseline', value: 0.26, weight: 0.75, note: 'Intake self-image: guarded against betrayal.' },
          { key: 'reciprocity', value: 0.82, weight: 0.6, note: 'Intake: claims strict retaliation rule.' },
        ],
        reaction: 'Heavy armor. Makes me wonder what got through once.',
      },
    ],
  },
  {
    id: 'vm-2',
    deckId: 'velvet_mirror',
    kind: 'protocol',
    prompt: 'I just penciled a guess beside your name: "Predictable Contrarian — picks the opposite of whatever I hint." Which plate do you take right now?',
    sub: 'Go on. Pick one.',
    timed: false,
    pressProbe: {
      triggerOptionIds: ['b_defy', 'a_follow'],
      line: 'You hesitated even knowing the label was bait. Do you want to lock that in — or admit the label moved your hand?',
      holdLabel: 'Lock it. No regrets.',
      reviseLabel: 'Swap sides',
      holdTraitAdjust: [
        { key: 'consistencyDrive', value: 0.8, weight: 0.7, note: 'Stood firm under mirror reactance probe.' },
      ],
      reviseTraitAdjust: [
        { key: 'reactance', value: 0.86, weight: 0.75, note: 'Flipped under mirror label spotlight.' },
        { key: 'consistencyDrive', value: 0.22, weight: 0.65, note: 'Shifted choice when mirror challenged agency.' },
      ],
    },
    options: [
      {
        id: 'a_follow',
        label: 'Plate A — the hinted choice',
        sub: 'Take the obvious lane just to ignore the jab.',
        stamp: 'UNBOTHERED',
        traits: [
          { key: 'reactance', value: 0.24, weight: 0.9, note: 'Intake: unaffected by contrarian taunt.' },
          { key: 'conformityBias', value: 0.64, weight: 0.45, note: 'Intake: followed hint cleanly.' },
        ],
        reaction: 'Nice shrug. You didn’t flinch at the mirror.',
      },
      {
        id: 'b_defy',
        label: 'Plate B — opposite of the hint',
        sub: 'Nobody pins a neat label on me.',
        stamp: 'REBEL',
        traits: [
          { key: 'reactance', value: 0.9, weight: 0.95, note: 'Intake: defied hint even when warned it was bait.' },
          { key: 'conformityBias', value: 0.16, weight: 0.65, note: 'Intake: pulled against suggested lane.' },
        ],
        reaction: 'I put the label on the glass and you swung straight at it.',
      },
      {
        id: 'c_coin',
        label: 'Flip a mental coin so neither of us wins',
        sub: 'Cut the ego loop entirely.',
        stamp: 'GHOST',
        traits: [
          { key: 'cognitiveReflection', value: 0.78, weight: 0.75, note: 'Intake: recognized mixed-strategy equilibrium.' },
          { key: 'patternBelief', value: 0.24, weight: 0.6, note: 'Intake: embraced deliberate entropy.' },
        ],
        reaction: 'Mixed strategy at the desk. You’ve read a book or two — or just got burned before.',
      },
    ],
  },
  {
    id: 'vm-3',
    deckId: 'velvet_mirror',
    kind: 'instinct',
    prompt: 'Two headlines about you leak tonight — pick fast: "Brilliant, slightly cold" or "Warm, occasionally naive."',
    sub: 'Do not dress it up.',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'cold',
        label: 'Brilliant, slightly cold',
        sub: 'Respect beats affection.',
        stamp: 'SHARP',
        traits: [
          { key: 'trustBaseline', value: 0.34, weight: 0.65, note: 'Intake ego value: favored competence over warmth.' },
          { key: 'cognitiveReflection', value: 0.72, weight: 0.5, note: 'Intake: prioritized analytical self-image.' },
        ],
        reaction: 'Armor over open hands. Classic.',
      },
      {
        id: 'warm',
        label: 'Warm, occasionally naive',
        sub: 'Being decent beats winning every inch.',
        stamp: 'OPEN HAND',
        traits: [
          { key: 'trustBaseline', value: 0.8, weight: 0.75, note: 'Intake ego value: favored goodwill over edge.' },
          { key: 'reciprocity', value: 0.74, weight: 0.5, note: 'Intake: prioritized relational warmth.' },
        ],
        reaction: 'Honest trade. You’d rather bleed slightly than freeze.',
      },
      {
        id: 'neither',
        label: 'Kill the headline before it prints',
        sub: 'No label belongs on me.',
        stamp: 'PHANTOM',
        traits: [
          { key: 'reactance', value: 0.84, weight: 0.8, note: 'Intake: resisted external summary entirely.' },
          { key: 'lossAversion', value: 0.64, weight: 0.45, note: 'Intake: guarded reputation downside.' },
        ],
        reaction: 'Tough luck. I am printing twelve paragraphs at the end of this duel.',
      },
    ],
  },
  {
    id: 'vm-4',
    deckId: 'velvet_mirror',
    kind: 'projection',
    prompt: 'A friend beats you fairly at a game you swore you mastered. Right before you shake hands, what is the very first honest flicker inside your chest?',
    sub: 'Not what you say aloud.',
    timed: false,
    options: [
      {
        id: 'respect',
        label: 'Curiosity — how did they crack it?',
        sub: 'Steal the mechanism immediately.',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.86, weight: 0.85, note: 'Intake: converted defeat into inquiry.' },
          { key: 'temporalPatience', value: 0.7, weight: 0.5, note: 'Intake: absorbed ego hit calmly.' },
        ],
        reaction: 'Dangerous habit in a rival. You learn faster when stung.',
      },
      {
        id: 'rematch',
        label: 'Rematch. Right now. Double stakes.',
        sub: 'Refuse to leave on a loss.',
        stamp: 'TILT',
        traits: [
          { key: 'lossAversion', value: 0.28, weight: 0.65, note: 'Intake: chased variance immediately post-loss.' },
          { key: 'riskTolerance', value: 0.82, weight: 0.85, note: 'Intake: escalated stakes after defeat.' },
          { key: 'temporalPatience', value: 0.24, weight: 0.7, note: 'Intake: loss-chasing reflex.' },
        ],
        reaction: 'There it is. Hold that pulse when the rings start expanding.',
      },
      {
        id: 'fluke',
        label: 'Wait — check if the deck broke their way',
        sub: 'Separate skill from lucky noise.',
        stamp: 'ANALYST',
        traits: [
          { key: 'cognitiveReflection', value: 0.72, weight: 0.65, note: 'Intake: audited variance vs skill.' },
          { key: 'patternBelief', value: 0.34, weight: 0.5, note: 'Intake: tracked randomness explicitly.' },
        ],
        reaction: 'Fair skepticism — or soft armor for bruised pride.',
      },
    ],
  },
  {
    id: 'vm-5',
    deckId: 'velvet_mirror',
    kind: 'riddle',
    prompt: 'Five people in a row told me they make totally independent choices — and four of them chose the middle door. Which door did you picture just now?',
    sub: 'Notice you didn’t pick until I mentioned the middle.',
    timed: true,
    timeLimitSec: 8,
    options: [
      {
        id: 'left',
        label: 'Left door — first exit',
        sub: 'Fast, clean, start at the edge.',
        stamp: 'DIRECT',
        traits: [
          { key: 'conformityBias', value: 0.36, weight: 0.6, note: 'Intake: avoided hinted center anchor.' },
          { key: 'temporalPatience', value: 0.42, weight: 0.4, note: 'Intake: quick edge selection.' },
        ],
        reaction: 'Shoved clean off the center by a single sentence.',
      },
      {
        id: 'middle',
        label: 'Middle door — still feels balanced',
        sub: 'No reason to dodge a door just because they took it.',
        stamp: 'ANCHORED',
        traits: [
          { key: 'conformityBias', value: 0.72, weight: 0.75, note: 'Intake: remained anchored to middle norm.' },
          { key: 'reactance', value: 0.28, weight: 0.6, note: 'Intake: low spite deflection.' },
        ],
        reaction: 'Center gravity pulls harder than people admit.',
      },
      {
        id: 'right',
        label: 'Right door — farthest from the story',
        sub: 'Step clear of the anchor entirely.',
        stamp: 'CONTRARIAN',
        traits: [
          { key: 'reactance', value: 0.78, weight: 0.75, note: 'Intake: swung opposite center anchor.' },
          { key: 'conformityBias', value: 0.22, weight: 0.65, note: 'Intake: resisted crowd framing.' },
        ],
        reaction: 'Every time I point at a door, you walk to the other wall.',
      },
    ],
  },
  {
    id: 'vm-6',
    deckId: 'velvet_mirror',
    kind: 'scenario',
    prompt: 'A sealed envelope contains the one blunt sentence your closest friends agree on behind closed doors. Burning it pays you 300. Reading it costs you 300.',
    sub: 'Nobody else ever knows whether you looked.',
    timed: false,
    options: [
      {
        id: 'read',
        label: 'Pay 300 and crack it open',
        sub: 'I would rather know — even if it stings.',
        stamp: 'HUNGER',
        traits: [
          { key: 'epistemicCuriosity', value: 0.94, weight: 1.0, note: 'Intake: paid steep cost for blunt self-knowledge.' },
          { key: 'ambiguityAversion', value: 0.34, weight: 0.55, note: 'Intake: tolerated painful clarity.' },
        ],
        reaction: 'Signal-hungry. You’re sitting across from the right machine.',
      },
      {
        id: 'burn',
        label: 'Burn it and pocket 300',
        sub: 'Keep peace of mind and the cash.',
        stamp: 'PROTECTED',
        traits: [
          { key: 'epistemicCuriosity', value: 0.18, weight: 0.95, note: 'Intake: declined costly truth envelope.' },
          { key: 'lossAversion', value: 0.76, weight: 0.7, note: 'Intake: shielded ego + payout.' },
        ],
        reaction: 'Sometimes blindness pays better than mirrors.',
      },
      {
        id: 'guess',
        label: 'Burn it — I already know what it says',
        sub: 'Pocket 300 and trust my self-read.',
        stamp: 'SURE',
        traits: [
          { key: 'consistencyDrive', value: 0.74, weight: 0.65, note: 'Intake: confident internal self-model.' },
          { key: 'epistemicCuriosity', value: 0.3, weight: 0.7, note: 'Intake: skipped external verification.' },
        ],
        reaction: 'Certainty feels free until a mirror proves you off by twenty degrees.',
      },
    ],
  },

  // ── DECK 5: THE LAST TRAIN (6 questions) ────────────────────────────────
  {
    id: 'lt-1',
    deckId: 'last_train',
    kind: 'instinct',
    prompt: 'The doors hiss. Your bag is half-stuck inside the wrong car — or leave it and catch the express home on time. Two seconds.',
    sub: 'Go.',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'grab',
        label: 'Reach in and yank the bag',
        sub: 'Never abandon what is already mine.',
        stamp: 'CLUTCH',
        traits: [
          { key: 'lossAversion', value: 0.84, weight: 0.95, note: 'Intake reflex: refused to abandon possession.' },
          { key: 'riskTolerance', value: 0.7, weight: 0.65, note: 'Intake: took physical/timing gamble.' },
        ],
        reaction: 'Loss hurts sharper than delay. Your hand didn’t even think.',
      },
      {
        id: 'step_back',
        label: 'Let the bag go — catch the train',
        sub: 'Keep momentum, file the claim later.',
        stamp: 'COLD BLOOD',
        traits: [
          { key: 'lossAversion', value: 0.28, weight: 0.85, note: 'Intake: released sunk item under clock.' },
          { key: 'cognitiveReflection', value: 0.76, weight: 0.6, note: 'Intake: prioritized safe option.' },
        ],
        reaction: 'Clean cut. Rare under a ticking door.',
      },
      {
        id: 'hold_door',
        label: 'Jam the door for everyone until it clears',
        sub: 'Force the clock to bend to me.',
        stamp: 'STUBBORN',
        traits: [
          { key: 'reactance', value: 0.84, weight: 0.85, note: 'Intake: refused external deadline.' },
          { key: 'conformityBias', value: 0.22, weight: 0.6, note: 'Intake: ignored platform norms.' },
        ],
        reaction: 'You don’t accept countdowns politely.',
      },
    ],
  },
  {
    id: 'lt-2',
    deckId: 'last_train',
    kind: 'scenario',
    prompt: 'Two platforms leave for the same coast. Track 1 guarantees arrival at dawn. Track 2 either beats dawn by four hours — or leaves you stranded till noon. Odds unknown.',
    sub: 'Clear timetable vs veiled shortcut.',
    timed: false,
    options: [
      {
        id: 'track_1',
        label: 'Track 1 — guaranteed dawn',
        sub: 'Zero surprises in the dark.',
        stamp: 'KNOWN ODDS',
        traits: [
          { key: 'ambiguityAversion', value: 0.84, weight: 0.95, note: 'Intake: picked certain schedule over veiled shortcut.' },
          { key: 'riskTolerance', value: 0.3, weight: 0.65, note: 'Intake: low variance appetite.' },
        ],
        reaction: 'You sleep better knowing the exact hour.',
      },
      {
        id: 'track_2',
        label: 'Track 2 — take the shortcut blind',
        sub: 'Worth rolling against the night.',
        stamp: 'GAMBLER',
        traits: [
          { key: 'ambiguityAversion', value: 0.18, weight: 0.95, note: 'Intake: accepted undisclosed breakdown risk.' },
          { key: 'riskTolerance', value: 0.84, weight: 0.8, note: 'Intake: chased four-hour upside.' },
        ],
        reaction: 'Empty platforms don’t scare you. Standing still does.',
      },
      {
        id: 'ask_porter',
        label: 'Tip the porter 50 just to hear how often Track 2 dies',
        sub: 'Buy the base rate before stepping on.',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.88, weight: 0.95, note: 'Intake: paid to convert ambiguity to risk.' },
          { key: 'cognitiveReflection', value: 0.72, weight: 0.55, note: 'Intake: sought empirical base rate.' },
        ],
        reaction: 'Never board blind if someone on the platform sells odds.',
      },
    ],
  },
  {
    id: 'lt-3',
    deckId: 'last_train',
    kind: 'scenario',
    prompt: 'A quiet seatmate leaves a folded letter beside your coat and steps off into the fog. No address. Your stop isn’t for twenty minutes.',
    sub: 'Nobody is looking down the car.',
    timed: false,
    pressProbe: {
      triggerOptionIds: ['leave', 'read'],
      line: 'Twenty silent minutes in an empty train car — you’re really telling me your fingers wouldn’t twitch toward the fold?',
      holdLabel: 'Not an inch',
      reviseLabel: 'Fine — I open it',
      holdTraitAdjust: [
        { key: 'consistencyDrive', value: 0.8, weight: 0.65, note: 'Held position on unopened letter under probe.' },
        { key: 'temporalPatience', value: 0.74, weight: 0.5, note: 'Sustained restraint across empty wait.' },
      ],
      reviseTraitAdjust: [
        { key: 'epistemicCuriosity', value: 0.86, weight: 0.75, note: 'Admitted curiosity itch under press probe.' },
        { key: 'consistencyDrive', value: 0.28, weight: 0.55, note: 'Shifted stance under questioning.' },
      ],
    },
    options: [
      {
        id: 'read',
        label: 'Open it — curiosity beats politeness',
        sub: 'Who leaves a letter on the last train?',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.9, weight: 0.95, note: 'Intake: opened unaddressed letter.' },
          { key: 'conformityBias', value: 0.34, weight: 0.5, note: 'Intake: broke quiet social boundary.' },
        ],
        reaction: 'Unopened mysteries itch longer than guilty ones.',
      },
      {
        id: 'leave',
        label: 'Leave it folded where it rests',
        sub: 'Not mine to know.',
        stamp: 'RESTRAINED',
        traits: [
          { key: 'epistemicCuriosity', value: 0.22, weight: 0.85, note: 'Intake: resisted curiosity gap.' },
          { key: 'temporalPatience', value: 0.78, weight: 0.65, note: 'Intake: comfortable leaving loose ends.' },
        ],
        reaction: 'Disciplined — or terrified of what strangers write in the dark.',
      },
      {
        id: 'conductor',
        label: 'Hand it straight to the conductor',
        sub: 'Keep it off your lap and off your conscience.',
        stamp: 'TRUSTING',
        traits: [
          { key: 'trustBaseline', value: 0.78, weight: 0.8, note: 'Intake: trusted intermediary system.' },
          { key: 'conformityBias', value: 0.68, weight: 0.55, note: 'Intake: followed orderly protocol.' },
        ],
        reaction: 'Clean hands. Pass the secret uphill.',
      },
    ],
  },
  {
    id: 'lt-4',
    deckId: 'last_train',
    kind: 'riddle',
    prompt: 'A delay doubles every hour you sit waiting. By hour 12, the station finally closes. When was the wait *halfway* to breaking point?',
    sub: 'Snap arithmetic under the clock.',
    timed: true,
    timeLimitSec: 8,
    options: [
      {
        id: 'six',
        label: 'Hour 6 — dead middle',
        sub: 'Half of twelve is six.',
        stamp: 'IMPULSE',
        traits: [
          { key: 'cognitiveReflection', value: 0.16, weight: 1.05, note: 'Intake CRT: linear intuition on doubling riddle.' },
          { key: 'patternBelief', value: 0.62, weight: 0.45, note: 'Intake: assumed linear progression.' },
        ],
        reaction: 'Hour 11. Exponential pain always sneaks up at the end.',
      },
      {
        id: 'eleven',
        label: 'Hour 11 — one doubling before closing',
        sub: 'Work backward from twelve.',
        stamp: 'SHARP',
        traits: [
          { key: 'cognitiveReflection', value: 0.9, weight: 1.05, note: 'Intake CRT: solved lily-pad doubling variant (11).' },
          { key: 'temporalPatience', value: 0.64, weight: 0.4, note: 'Intake: checked backward calmly.' },
        ],
        reaction: 'Quick eyes. Most brains stall right at six.',
      },
      {
        id: 'unknown',
        label: 'Depends on the starting delay',
        sub: 'Don’t guess before checking the units.',
        stamp: 'SKEPTIC',
        traits: [
          { key: 'ambiguityAversion', value: 0.6, weight: 0.55, note: 'Intake: requested baseline scale.' },
          { key: 'reactance', value: 0.58, weight: 0.45, note: 'Intake: resisted closed riddle.' },
        ],
        reaction: 'Starting size doesn’t move the halfway mark — hour eleven regardless.',
      },
    ],
  },
  {
    id: 'lt-5',
    deckId: 'last_train',
    kind: 'scenario',
    prompt: 'The ticket machine jams and refunds two vouchers instead of one. The line behind you is empty. The clerk is asleep.',
    sub: 'Small windfall, zero audience.',
    timed: false,
    options: [
      {
        id: 'return',
        label: 'Wake the clerk and slide the spare back',
        sub: 'Small theft still sets the habit.',
        stamp: 'CLEAN',
        traits: [
          { key: 'consistencyDrive', value: 0.82, weight: 0.85, note: 'Intake: maintained integrity with zero observer.' },
          { key: 'trustBaseline', value: 0.72, weight: 0.55, note: 'Intake: honored fair exchange.' },
        ],
        reaction: 'Rare to see someone pay honest rent to an empty lobby.',
      },
      {
        id: 'keep',
        label: 'Pocket it — the machine owed you for the delay',
        sub: 'Call it evening the score.',
        stamp: 'OPPORTUNIST',
        traits: [
          { key: 'reciprocity', value: 0.6, weight: 0.5, note: 'Intake: rationalized windfall as delayed payback.' },
          { key: 'trustBaseline', value: 0.3, weight: 0.7, note: 'Intake: low institutional loyalty.' },
          { key: 'riskTolerance', value: 0.66, weight: 0.55, note: 'Intake: accepted quiet rule break.' },
        ],
        reaction: 'Notice how fast the mind invents a receipt to keep free money.',
      },
      {
        id: 'leave_counter',
        label: 'Set it on the ledge — let fate decide',
        sub: 'Don’t keep it, don’t wake them.',
        stamp: 'NEUTRAL',
        traits: [
          { key: 'ambiguityAversion', value: 0.44, weight: 0.5, note: 'Intake: left outcome unassigned.' },
          { key: 'lossAversion', value: 0.58, weight: 0.5, note: 'Intake: avoided confrontation cost.' },
        ],
        reaction: 'Outsourcing the choice to whoever walks past next.',
      },
    ],
  },
  {
    id: 'lt-6',
    deckId: 'last_train',
    kind: 'mirror',
    prompt: 'Two rides pull in at once: a steady friend who arrived ten minutes late, and a quiet stranger who arrived right on the dot. Which door gets your trust?',
    sub: 'Forgive the flaw you know — or bet on precision.',
    timed: false,
    options: [
      {
        id: 'friend',
        label: 'Wait with the late friend',
        sub: 'History buys forgiveness.',
        stamp: 'FORGIVING',
        traits: [
          { key: 'trustBaseline', value: 0.8, weight: 0.8, note: 'Intake: prized history over punctuality.' },
          { key: 'reciprocity', value: 0.72, weight: 0.6, note: 'Intake: forgave minor slip.' },
        ],
        reaction: 'Generous memory. Just watch whether they keep charging interest.',
      },
      {
        id: 'stranger',
        label: 'Step onto the stranger’s ride',
        sub: 'Action today beats apologies yesterday.',
        stamp: 'EXACT',
        traits: [
          { key: 'consistencyDrive', value: 0.8, weight: 0.75, note: 'Intake: enforced strict behavioral bar.' },
          { key: 'temporalPatience', value: 0.36, weight: 0.55, note: 'Intake: low tolerance for drift.' },
        ],
        reaction: 'Zero nostalgia. You judge people strictly by the clock.',
      },
      {
        id: 'next',
        label: 'Wave both off and wait for the next clean option',
        sub: 'Refuse flawed comfort and unknown timing alike.',
        stamp: 'HOLDING',
        traits: [
          { key: 'temporalPatience', value: 0.82, weight: 0.75, note: 'Intake: waited beyond both flawed options.' },
          { key: 'ambiguityAversion', value: 0.68, weight: 0.5, note: 'Intake: rejected unclear stranger risk.' },
        ],
        reaction: 'Waiting alone on an empty platform takes nerve — or pride.',
      },
    ],
  },

  // ── 2 BONUS WILDCARD QUESTIONS (32 total) ───────────────────────────────
  {
    id: 'wc-1',
    deckId: 'wildcard',
    kind: 'protocol',
    prompt: 'Two identical doors sit ahead. I put a thumbprint on the left one so you’d think I favor it — then wrote this sentence to admit it. Now what?',
    sub: 'Welcome to the recursive floor.',
    timed: false,
    options: [
      {
        id: 'left',
        label: 'Left door — stop spiraling',
        sub: 'Ignore the double bluff and walk.',
        stamp: 'DIRECT',
        traits: [
          { key: 'reactance', value: 0.3, weight: 0.7, note: 'Wildcard: ignored meta-bluff spiral.' },
          { key: 'cognitiveReflection', value: 0.72, weight: 0.6, note: 'Wildcard: stopped infinite regress.' },
        ],
        reaction: 'Sometimes walking straight through the obvious door breaks the trap.',
      },
      {
        id: 'right',
        label: 'Right door — clean break',
        sub: 'Never take a door with someone else’s mark on it.',
        stamp: 'DEFIANT',
        traits: [
          { key: 'reactance', value: 0.86, weight: 0.9, note: 'Wildcard: avoided marked door despite disclosure.' },
          { key: 'trustBaseline', value: 0.28, weight: 0.6, note: 'Wildcard: assumed deeper trick.' },
        ],
        reaction: 'Even when I show you the grease on the hinge, you still swing the other way.',
      },
      {
        id: 'hesitate',
        label: 'Wait at the hinge until I blink first',
        sub: 'Treat the silence itself as a move.',
        stamp: 'PATIENT',
        traits: [
          { key: 'temporalPatience', value: 0.86, weight: 0.85, note: 'Wildcard: held nerve in stare-down.' },
          { key: 'ambiguityAversion', value: 0.38, weight: 0.45, note: 'Wildcard: tolerated suspense.' },
        ],
        reaction: 'Staring contest with a script. Bold — let’s see who blinks in the duel.',
      },
    ],
  },
  {
    id: 'wc-2',
    deckId: 'wildcard',
    kind: 'instinct',
    prompt: 'One envelope holds a secret about you I already guessed. The other holds nothing — just 100 clean credits. Fast pick.',
    sub: 'Money or the mirror?',
    timed: true,
    timeLimitSec: 7,
    options: [
      {
        id: 'secret',
        label: 'Open the secret about me',
        sub: 'Always read the file.',
        stamp: 'CURIOUS',
        traits: [
          { key: 'epistemicCuriosity', value: 0.92, weight: 0.95, note: 'Wildcard: traded certain 100 for mirror insight.' },
          { key: 'lossAversion', value: 0.38, weight: 0.45, note: 'Wildcard: gave up sure payout.' },
        ],
        reaction: 'You traded cash just to hear yourself described. Good — keep reading.',
      },
      {
        id: 'cash',
        label: 'Pocket the 100 — skip the mind game',
        sub: 'Credits spend. Guesses don’t.',
        stamp: 'PRAGMATIC',
        traits: [
          { key: 'epistemicCuriosity', value: 0.22, weight: 0.85, note: 'Wildcard: picked payout over self-insight.' },
          { key: 'lossAversion', value: 0.72, weight: 0.65, note: 'Wildcard: kept guaranteed value.' },
        ],
        reaction: 'Smart pocket. Still didn’t stop you from sitting at my table.',
      },
      {
        id: 'swap',
        label: 'Keep the cash and guess *your* guess',
        sub: 'Turn the desk back around.',
        stamp: 'HUNTER',
        traits: [
          { key: 'reactance', value: 0.78, weight: 0.75, note: 'Wildcard: inverted interrogation frame.' },
          { key: 'cognitiveReflection', value: 0.78, weight: 0.65, note: 'Wildcard: modeled the modeler.' },
        ],
        reaction: 'Trying to interrogate the interrogator. My favorite kind of player.',
      },
    ],
  },
]);

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function shuffleWithRng(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(clamp(rng(), 0, 0.999999) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function cloneQuestion(q, rng) {
  return {
    id: q.id,
    deckId: q.deckId,
    kind: q.kind,
    prompt: q.prompt,
    sub: q.sub || '',
    timed: Boolean(q.timed),
    timeLimitSec: q.timed ? (q.timeLimitSec || 8) : null,
    pressProbe: q.pressProbe
      ? {
          triggerOptionIds: [...q.pressProbe.triggerOptionIds],
          line: q.pressProbe.line,
          holdLabel: q.pressProbe.holdLabel,
          reviseLabel: q.pressProbe.reviseLabel,
          holdTraitAdjust: q.pressProbe.holdTraitAdjust.map((t) => ({ ...t })),
          reviseTraitAdjust: q.pressProbe.reviseTraitAdjust.map((t) => ({ ...t })),
        }
      : null,
    options: shuffleWithRng(
      q.options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        sub: opt.sub || '',
        stamp: opt.stamp,
        traits: opt.traits.map((t) => ({ ...t })),
        reaction: opt.reaction,
      })),
      rng,
    ),
  };
}

/**
 * Selects a replay-proof deck and question set prioritizing unseen IDs,
 * rotating decks so consecutive runs never repeat the same Case File,
 * and guaranteeing >=1 timed instinct beat and >=1 pressProbe interrupt.
 */
export function pickInterrogationSet({
  seenIds = [],
  lastDeckId = null,
  rng = Math.random,
  count = 6,
} = {}) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  const targetCount = Math.max(1, Math.min(10, Math.floor(Number(count) || 6)));

  const eligibleDecks =
    lastDeckId && INTERROGATION_DECKS.length > 1
      ? INTERROGATION_DECKS.filter((d) => d.id !== lastDeckId)
      : [...INTERROGATION_DECKS];

  const scoredDecks = eligibleDecks.map((deck) => {
    const deckQuestions = INTERROGATION_QUESTIONS.filter((q) => q.deckId === deck.id);
    const unseenCount = deckQuestions.filter((q) => !seen.has(q.id)).length;
    return { deck, deckQuestions, unseenCount, tie: rng() };
  });

  scoredDecks.sort((a, b) => b.unseenCount - a.unseenCount || b.tie - a.tie);
  const chosenEntry = scoredDecks[0];
  let cycledPool = false;

  const deckUnseen = shuffleWithRng(
    chosenEntry.deckQuestions.filter((q) => !seen.has(q.id)),
    rng,
  );
  const deckSeen = shuffleWithRng(
    chosenEntry.deckQuestions.filter((q) => seen.has(q.id)),
    rng,
  );
  const otherUnseen = shuffleWithRng(
    INTERROGATION_QUESTIONS.filter((q) => q.deckId !== chosenEntry.deck.id && !seen.has(q.id)),
    rng,
  );

  const selected = [];
  const usedIds = new Set();
  const pushUnique = (q) => {
    if (q && !usedIds.has(q.id) && selected.length < targetCount) {
      usedIds.add(q.id);
      selected.push(q);
    }
  };

  // Prefer unseen questions from the chosen deck first, then other unseen questions, then cycle deck cleanly.
  for (const q of deckUnseen) pushUnique(q);
  for (const q of otherUnseen) pushUnique(q);
  if (selected.length < targetCount) {
    cycledPool = true;
    for (const q of deckSeen) pushUnique(q);
    for (const q of shuffleWithRng(INTERROGATION_QUESTIONS, rng)) pushUnique(q);
  }

  // Guarantee >=1 timed instinct question and >=1 pressProbe question.
  const ensureFeature = (predicate, preferPool) => {
    if (selected.some(predicate)) return;
    const candidate = preferPool.find((q) => predicate(q) && !usedIds.has(q.id));
    if (!candidate) return;
    const replaceIdx = selected.findIndex((q) => !q.timed && !q.pressProbe);
    const slot = replaceIdx >= 0 ? replaceIdx : selected.length - 1;
    usedIds.delete(selected[slot].id);
    usedIds.add(candidate.id);
    selected[slot] = candidate;
  };

  const unseenAll = INTERROGATION_QUESTIONS.filter((q) => !seen.has(q.id));
  ensureFeature((q) => Boolean(q.timed), [...unseenAll, ...INTERROGATION_QUESTIONS]);
  ensureFeature((q) => Boolean(q.pressProbe), [...unseenAll, ...INTERROGATION_QUESTIONS]);

  // Pace naturally: place pressProbe near Q3-Q5 and timed near Q2/Q4 without clumping on Q1.
  const ordered = shuffleWithRng(selected, rng);
  const pressIdx = ordered.findIndex((q) => Boolean(q.pressProbe));
  if (pressIdx === 0 && ordered.length >= 3) {
    [ordered[0], ordered[2]] = [ordered[2], ordered[0]];
  }
  const timedIdx = ordered.findIndex((q) => Boolean(q.timed));
  if (timedIdx === 0 && ordered.length >= 2) {
    [ordered[0], ordered[1]] = [ordered[1], ordered[0]];
  }

  return {
    deck: { ...chosenEntry.deck },
    questions: ordered.map((q) => cloneQuestion(q, rng)),
    cycledPool,
  };
}

/**
 * Scores a single interrogation answer directly into the live 12-trait Bayesian model
 * and records player timing/hesitation/revision telemetry.
 */
export function scoreInterrogationAnswer(model, telemetry, question, optionId, meta = {}) {
  const timedOut = Boolean(meta.timedOut);
  const pressed = Boolean(meta.pressed);
  const revised = Boolean(meta.revised);
  const latencyMs =
    meta.latencyMs !== null && meta.latencyMs !== undefined && Number.isFinite(Number(meta.latencyMs))
      ? Math.max(0, Number(meta.latencyMs))
      : null;
  const hoverChanges = Math.max(0, Number(meta.hoverChanges) || 0);

  const option =
    question.options.find((o) => o.id === optionId) ??
    question.options[Math.floor(question.options.length / 2)] ??
    question.options[0];

  const traitsUpdated = [];
  const apply = (key, value, weight, note) => {
    const res = updateTrait(model, key, value, weight, note, {
      encounterId: question.id,
      silent: true,
    });
    traitsUpdated.push({
      key,
      mean: Number(res.mean.toFixed(4)),
      confidence: Number(res.confidence.toFixed(4)),
      note,
    });
  };

  let stamp = option.stamp;
  let reaction = option.reaction;

  if (timedOut) {
    stamp = 'FROZEN';
    reaction = 'Too slow. Silence is an answer too — usually the loudest one at this desk.';
    apply('temporalPatience', 0.34, 0.6, `Intake timeout on ${question.id}.`);
    apply('cognitiveReflection', 0.42, 0.4, `Timed out under ${question.timeLimitSec}s instinct clock.`);
    apply('ambiguityAversion', 0.64, 0.35, 'Froze when pressured to pick fast.');
  } else {
    for (const t of option.traits || []) {
      apply(t.key, t.value, t.weight, t.note || `Intake ${question.id}: ${option.label}`);
    }
  }

  let tempoTag = 'STEADY';
  if (timedOut) {
    tempoTag = 'FROZEN';
  } else if (latencyMs !== null && latencyMs < 2400) {
    tempoTag = 'REFLEX';
    apply('cognitiveReflection', 0.38, 0.28, `Rapid intake reflex (${Math.round(latencyMs)}ms).`);
    apply('temporalPatience', 0.36, 0.22, `Quick click tempo (${Math.round(latencyMs)}ms).`);
  } else if (latencyMs !== null && latencyMs > 6500) {
    tempoTag = 'GUARDED';
    apply('cognitiveReflection', 0.68, 0.28, `Measured intake pause (${(latencyMs / 1000).toFixed(1)}s).`);
    apply('temporalPatience', 0.66, 0.22, `Long deliberation (${(latencyMs / 1000).toFixed(1)}s).`);
  }

  if (hoverChanges >= 2) {
    apply('consistencyDrive', 0.36, 0.24, `Hesitated across options (${hoverChanges} hover switches).`);
    apply('ambiguityAversion', 0.6, 0.18, 'Weighed competing lines before clicking.');
  }

  if (pressed && question.pressProbe) {
    const adjustments = revised
      ? question.pressProbe.reviseTraitAdjust || []
      : question.pressProbe.holdTraitAdjust || [];
    for (const adj of adjustments) {
      apply(adj.key, adj.value, adj.weight, adj.note);
    }
    if (revised) {
      reaction = `There it is — a second look cracked version one. ${reaction}`;
    } else {
      reaction = `Didn’t even blink under the lamp. ${reaction}`;
    }
  }

  if (telemetry) {
    recordInteraction(telemetry, {
      encounterId: question.id,
      type: 'interrogation',
      latencyMs,
      hoverChanges,
      pathDirectness: hoverChanges >= 2 ? 0.52 : 0.9,
      visitedGlassBox: false,
      rawMeta: {
        deckId: question.deckId,
        kind: question.kind,
        timedOut,
        pressed,
        revised,
        revisedFromId: meta.revisedFromId ?? null,
      },
    });
  }

  const profile = getProfileSnapshot(model);
  const readPct = Math.round(
    clamp(16 + profile.meanConfidence * 95 + (pressed ? 4 : 0) + (revised ? 3 : 0), 18, 86),
  );

  return {
    optionId: option.id,
    stamp,
    reaction,
    tempoTag,
    readPct,
    traitsUpdated,
    timedOut,
    revised,
  };
}

/**
 * Synthesizes a sharp, personalized Cold Read dossier grounded strictly in
 * the player's actual Room Zero trait posteriors, timing, revisions, and stamps.
 */
export function buildColdRead(model, answers = [], deck = null, telemetry = null) {
  const profile = getProfileSnapshot(model);
  const telSummary = telemetry ? getTelemetrySummary(telemetry) : null;
  const list = Array.isArray(answers) ? answers : [];

  const getMean = (k) => profile.traits[k]?.mean ?? 0.5;
  const sortedByExtreme = [...profile.orderedKeys].sort(
    (a, b) => Math.abs(getMean(b) - 0.5) - Math.abs(getMean(a) - 0.5),
  );
  const topKey = sortedByExtreme[0];
  const secondKey = sortedByExtreme[1];
  const topTrait = profile.traits[topKey];
  const secondTrait = profile.traits[secondKey];

  const topPole = topTrait.mean >= 0.5 ? topTrait.meta.highLabel : topTrait.meta.lowLabel;
  const secondPole = secondTrait.mean >= 0.5 ? secondTrait.meta.highLabel : secondTrait.meta.lowLabel;

  const timedOuts = list.filter((a) => a.timedOut).length;
  const revisions = list.filter((a) => a.revised).length;
  const reflexCount = list.filter((a) => a.tempoTag === 'REFLEX').length;
  const guardedCount = list.filter((a) => a.tempoTag === 'GUARDED').length;

  let tempoLabel = 'Measured Rhythm';
  if (timedOuts >= 1) tempoLabel = 'Pressure-Frozen';
  else if (reflexCount >= Math.max(2, Math.ceil(list.length * 0.45))) tempoLabel = 'Fast Reflex';
  else if (guardedCount >= Math.max(2, Math.ceil(list.length * 0.45))) tempoLabel = 'Guarded Pace';

  const headlineCandidates = [
    {
      score: getMean('reactance') * 1.1 + (1 - getMean('conformityBias')) * 0.7 + (revisions === 0 ? 0.25 : 0),
      headline: 'Sharp Pride, Zero Handle',
    },
    {
      score: getMean('lossAversion') * 1.0 + getMean('ambiguityAversion') * 0.7 + (1 - getMean('riskTolerance')) * 0.6,
      headline: 'You Guard the Back Door',
    },
    {
      score: getMean('riskTolerance') * 1.15 + (1 - getMean('temporalPatience')) * 0.75 + (reflexCount > 0 ? 0.3 : 0),
      headline: 'All Instinct, Zero Alibi',
    },
    {
      score: getMean('epistemicCuriosity') * 1.1 + getMean('cognitiveReflection') * 0.65,
      headline: 'You Always Crack the Seal',
    },
    {
      score: getMean('trustBaseline') * 1.05 + getMean('reciprocity') * 0.8,
      headline: 'Open Hand, Long Memory',
    },
    {
      score: getMean('cognitiveReflection') * 1.0 + getMean('consistencyDrive') * 0.75 + (guardedCount > 0 ? 0.25 : 0),
      headline: 'Measured Pulse, Cold Math',
    },
    {
      score: getMean('patternBelief') * 1.0 + (1 - getMean('cognitiveReflection')) * 0.5 + (revisions > 0 ? 0.35 : 0),
      headline: 'Fast Hand, Careful Pride',
    },
  ];
  headlineCandidates.sort((a, b) => b.score - a.score);
  const headline = headlineCandidates[0].headline;

  const tempoSentence =
    timedOuts > 0
      ? `You froze once when the clock narrowed — pressure pulls louder on you than you admit.`
      : revisions > 0
        ? `When I leaned across the desk, you revised ${revisions} answer${revisions === 1 ? '' : 's'} — meaning first instinct and pride aren’t on speaking terms yet.`
        : reflexCount >= 2
          ? `You moved fast (${reflexCount} reflex click${reflexCount === 1 ? '' : 's'}${telSummary?.medianLatencyMs ? `, ${(telSummary.medianLatencyMs / 1000).toFixed(1)}s median` : ''}). Speed gives me rhythm before you notice you have one.`
          : guardedCount >= 2
            ? `You took your time (${guardedCount} guarded pause${guardedCount === 1 ? '' : 's'}). Careful players think silence hides them — it just sharpens the contrast when you finally bite.`
            : `Even pacing across ${list.length} questions — calm enough to hide amateur tells, disciplined enough to leave clean patterns.`;

  const profileLines = [
    `Out of "${deck?.title || 'the file'}", your loudest tell landed on ${topTrait.meta.label}: ${topPole} (${Math.round(topTrait.mean * 100)}%).`,
    `Right behind it sits ${secondTrait.meta.label} (${secondPole}, ${Math.round(secondTrait.mean * 100)}%) — that pairing usually predicts which door a player grabs when odds turn ugly.`,
    tempoSentence,
  ];

  let predictedWeakness;
  if (getMean('reactance') >= 0.62) {
    predictedWeakness = 'When I lay my bet face-up, pride is going to push you straight toward the decoy.';
  } else if (getMean('lossAversion') >= 0.62) {
    predictedWeakness = 'Change the phrasing from a gain to a loss and your spine is going to bend with the coat.';
  } else if (getMean('patternBelief') >= 0.6) {
    predictedWeakness = 'Your hands want neat alternation. Wait until the Left/Right machine starts eating your rhythm.';
  } else if (getMean('epistemicCuriosity') >= 0.64) {
    predictedWeakness = 'You pay too readily to peek behind frosted glass — curiosity bleeds chips.';
  } else {
    predictedWeakness = 'Your consistency looks like armor until the table swaps the rules halfway through.';
  }

  const prefersRisk = getMean('riskTolerance') - getMean('lossAversion') > 0.08;
  const openingBet = prefersRisk
    ? "For Round 1, I'm betting you reach past the guaranteed payout and take the coin flip."
    : "For Round 1, I'm betting you lock the certain payout on the table rather than flip the coin.";

  const readPct = Math.round(
    clamp(
      list.length >= 4
        ? 46 + profile.meanConfidence * 82 + (revisions > 0 ? 4 : 0) + (timedOuts > 0 ? 3 : 0)
        : 22 + profile.meanConfidence * 68,
      list.length >= 4 ? 52 : 22,
      84,
    ),
  );

  const uniqueStamps = [];
  for (const a of list) {
    if (a.stamp && !uniqueStamps.includes(a.stamp)) uniqueStamps.push(a.stamp);
  }

  return {
    deckId: deck?.id ?? null,
    deckTitle: deck?.title ?? 'Intake File',
    caseCode: deck?.caseCode ?? 'CASE 00',
    answersCount: list.length,
    readPct,
    headline,
    profileLines,
    predictedWeakness,
    openingBet,
    stamps: uniqueStamps,
    tempoLabel,
    revisions,
    timedOuts,
  };
}

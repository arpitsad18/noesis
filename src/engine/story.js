/**
 * Everything anyone says or writes in the house.
 *
 * {tokens} are filled from true, measured facts about the player (see fill() and
 * tokensFor() in night.js). When a document describes someone who died before the player was
 * born and gets the player's habits right, that is not a trick of the writing.
 */

export const HIDE = Object.freeze({
  wardrobe: { label: 'Get in the wardrobe', where: 'in the wardrobe', f: { enclosed: 1 } },
  bed: { label: 'Get under the bed', where: 'under the bed', f: { low: 1 } },
  curtain: { label: 'Stand behind the curtain', where: 'behind the curtain', f: {} },
  desk: { label: 'Crawl under the desk', where: 'under the desk', f: { low: 1, enclosed: 1 } },
  corner: { label: 'Stand still in the corner', where: 'in the corner, in plain sight', f: { exposed: 1 } },
});

export const ROOMS = Object.freeze({
  bedroom: { title: 'The spare room', kinds: ['wardrobe', 'bed', 'curtain', 'corner'] },
  nursery: { title: 'The nursery', kinds: ['bed', 'wardrobe', 'curtain', 'corner'], label: { wardrobe: 'Get in the toy cupboard', bed: 'Get under the little bed' }, where: { wardrobe: 'in the toy cupboard', bed: 'under the little bed' } },
  study: { title: 'The study', kinds: ['desk', 'curtain', 'wardrobe', 'corner'], label: { wardrobe: 'Get in the filing cupboard' }, where: { wardrobe: 'in the filing cupboard' } },
  dining: { title: 'The dining room', kinds: ['desk', 'curtain', 'corner', 'wardrobe'], label: { desk: 'Crawl under the table', wardrobe: 'Get in the china cupboard' }, where: { desk: 'under the table', wardrobe: 'in the china cupboard' } },
  linen: { title: 'The sewing room', kinds: ['wardrobe', 'desk', 'bed', 'corner'], label: { wardrobe: 'Get in the linen press', desk: 'Crawl under the sewing table', bed: 'Get under the day bed' }, where: { wardrobe: 'in the linen press', desk: 'under the sewing table', bed: 'under the day bed' } },
});

// ── Admission form ─────────────────────────────────────────────────────────

export const FEARS = Object.freeze({
  bed: { label: 'Under the bed', where: 'under the bed', glass: ['It was under the bed, when you were small.', 'You are sitting down. Think about what is under you.'] },
  wardrobe: { label: 'In the wardrobe', where: 'in the wardrobe', glass: ['It was in the wardrobe, when you were small.', 'There is a door near you that is not quite shut.'] },
  door: { label: 'Behind the door', where: 'behind the door', glass: ['It was behind the door, when you were small.', 'You know which way your door opens. You know how much room there is behind it.'] },
  window: { label: 'Outside the window', where: 'outside the window', glass: ['It was outside the window, when you were small.', 'From outside, a lit screen shows a face very clearly.'] },
  none: { label: 'There was nothing', where: 'nowhere', glass: ['You said there was nothing, when you were small.', 'Of everything you told me, that is the one I went back and checked.'] },
});

export const GIVEAWAYS = Object.freeze({
  voice: { label: 'My voice', what: 'your voice' },
  hands: { label: 'My hands', what: 'your hands' },
  eyes: { label: 'The way I look at things', what: 'the way you look at things' },
  nothing: { label: 'Nothing would', what: 'nothing' },
});

export const FORM_FIXED = Object.freeze([
  { id: 'fear', ask: 'When you were small, where was it?', options: Object.entries(FEARS).map(([id, v]) => ({ id, label: v.label, f: { low: id === 'bed' ? 1 : 0, enclosed: id === 'wardrobe' ? 1 : 0, near: id === 'door' ? 1 : 0, honest: id === 'none' ? 0 : 1 } })) },
  { id: 'giveaway', ask: 'If something took your place, what would give it away?', options: Object.entries(GIVEAWAYS).map(([id, v]) => ({ id, label: v.label, f: { honest: id === 'nothing' ? 0 : 1 } })) },
]);

/** One of these on the first night, two on every night after, never repeated until all are used. */
export const FORM_POOL = Object.freeze([
  { id: 'home', ask: 'You live alone. Someone comes in downstairs. You:', options: [
    { id: 'still', label: 'Lie still', f: { still: 1 } }, { id: 'call', label: 'Call out', f: { bold: 1 } }, { id: 'hold', label: 'Hold the door shut', f: { near: 1, enclosed: 1 } }, { id: 'look', label: 'Go and look', f: { bold: 1, sound: 1 } }] },
  { id: 'sleep', ask: 'You sleep:', options: [
    { id: 'door', label: 'Facing the door', f: { near: 1 } }, { id: 'wall', label: 'Facing the wall', f: { enclosed: 1 } }, { id: 'back', label: 'On your back', f: { exposed: 1 } }, { id: 'badly', label: 'Badly', f: { honest: 1 } }] },
  { id: 'mirror', ask: 'You pass a mirror in a dark room. You:', options: [
    { id: 'look', label: 'Look', f: { bold: 1 } }, { id: 'quick', label: 'Look, quickly', f: { first: 1 } }, { id: 'dont', label: 'Do not look', f: { still: 1 } }, { id: 'cover', label: 'Would have covered it', f: { enclosed: 1 } }] },
  { id: 'phone', ask: 'The telephone rings at three in the morning. You:', options: [
    { id: 'answer', label: 'Answer it', f: { bold: 1, sound: 1 } }, { id: 'let', label: 'Let it ring', f: { still: 1 } }, { id: 'silent', label: 'Answer, and say nothing', f: { sound: 1, still: 1 } }, { id: 'over', label: 'Turn it face down', f: { enclosed: 1 } }] },
  { id: 'missed', ask: 'If you did not come back, who would notice first?', options: [
    { id: 'tonight', label: 'Someone, tonight', f: { near: 1 } }, { id: 'week', label: 'Someone, this week', f: { honest: 1 } }, { id: 'eventually', label: 'Someone, eventually', f: { honest: 1, grim: 1 } }, { id: 'rather', label: 'I would rather not say', f: { still: 1 } }] },
  { id: 'followed', ask: 'You think someone is walking behind you. You:', options: [
    { id: 'faster', label: 'Walk faster', f: {} }, { id: 'turn', label: 'Turn round', f: { bold: 1 } }, { id: 'cross', label: 'Cross over', f: { novel: 1 } }, { id: 'same', label: 'Carry on as you were', f: { still: 1, same: 1 } }] },
  { id: 'locks', ask: 'Before bed, you check the door:', options: [
    { id: 'once', label: 'Once', f: {} }, { id: 'twice', label: 'Twice', f: { same: 1 } }, { id: 'right', label: 'Until it feels right', f: { same: 1, honest: 1 } }, { id: 'never', label: 'I do not', f: { exposed: 1 } }] },
  { id: 'truth', ask: 'Have you answered these questions honestly?', options: [
    { id: 'yes', label: 'Yes', f: { honest: 1 } }, { id: 'mostly', label: 'Mostly', f: { honest: 1, still: 1 } }, { id: 'no', label: 'No', f: { bold: 1 } }, { id: 'matter', label: 'Does it matter', f: { bold: 1, still: 1 } }] },
  { id: 'light', ask: 'The bulb goes. You:', options: [
    { id: 'wait', label: 'Wait for your eyes to adjust', f: { still: 1 } }, { id: 'wall', label: 'Find the wall', f: { near: 1 } }, { id: 'phone', label: 'Reach for a light', f: { lit: 1 } }, { id: 'go', label: 'Carry on in the dark', f: { bold: 1 } }] },
  { id: 'name', ask: 'You hear your name called in an empty house. You:', options: [
    { id: 'answer', label: 'Answer', f: { bold: 1, sound: 1 } }, { id: 'listen', label: 'Wait for it again', f: { still: 1, sound: 1 } }, { id: 'leave', label: 'Leave', f: { near: 1 } }, { id: 'pretend', label: 'Decide you did not hear it', f: { still: 1 } }] },
  { id: 'photo', ask: 'In old photographs of you, you look:', options: [
    { id: 'happy', label: 'Happy', f: { kind: 1 } }, { id: 'someone', label: 'Like someone else', f: { grim: 1, honest: 1 } }, { id: 'away', label: 'Away from the camera', f: { near: 1 } }, { id: 'none', label: 'There are not many', f: { honest: 1 } }] },
  { id: 'stairs', ask: 'Going up to bed, the last few stairs, you:', options: [
    { id: 'run', label: 'Run', f: { honest: 1 } }, { id: 'walk', label: 'Walk', f: { still: 1 } }, { id: 'light', label: 'Leave the light on behind you', f: { lit: 1 } }, { id: 'back', label: 'Look back', f: { bold: 1 } }] },
]);

// ── House laws ─────────────────────────────────────────────────────────────

export const LAWS = Object.freeze({
  plain: { id: 'plain', lines: ['It cannot see you. It cannot hear you.', 'It guesses where you will be, and it goes there first.', 'Try to be somewhere else.'] },
  tells: { id: 'tells', lines: ['Tonight it will tell you where it is waiting.', 'It does not always lie.'] },
  two: { id: 'two', lines: ['Tonight there are two of them.', 'We only made one.'] },
  dark: { id: 'dark', lines: ['Your torch will go out as soon as it has decided.', 'Remember where things are.'] },
  nailed: { id: 'nailed', lines: ['Tonight you may not do the same thing twice running.', 'We have nailed up whatever you used last. It has seen the nails.'] },
  contrary: { id: 'contrary', lines: ['It has stopped going where you would go.', 'Tonight it waits in the last place you would think of.', 'So. Be yourself.'] },
});

// ── The files: earlier occupants ───────────────────────────────────────────

export const CASES = Object.freeze({
  eleven: {
    id: 'eleven', title: 'Occupant 11', form: 'typed',
    pages: [
      { head: 'OCCUPANT 11 / NIGHT 2', body: ['Subject was told this is a sleep study. Subject has not slept.', 'The house guessed the correct door on 4 of 9 occasions. Chance would have given us 3.', 'Dr. Wren is pleased. She says it has found the handle of him.'] },
      { head: 'OCCUPANT 11 / NIGHT 16', body: ['We have stopped telling the subject when it is right. It upsets him.', 'He {habitS1}. He {habitS2}. When frightened he hides {hide}.', 'It practises now, while he is asleep. We hear it opening doors in the order he would.'] },
      { head: 'OCCUPANT 11 / NIGHT 30', body: ['Guess rate 30 of 30. Study complete.', 'Subject was released at dawn. He thanked each of us by name. He waved from the car.', 'At 9:40 we went back in for the equipment.', 'He was still upstairs, {hide}, asking if it was over.'] },
      { head: 'OCCUPANT 11 / ADDENDUM', body: ['We have decided not to tell the family.', 'They say he is much easier to live with.'] },
    ],
  },
  nurse: {
    id: 'nurse', title: 'The night nurse', form: 'hand',
    pages: [
      { head: 'Ward book', body: ['01:15  Patient asleep.', '01:40  Patient asleep. Footsteps overhead, which I am told to ignore.', '02:05  Patient asleep.', '02:06  Kitchen door. Patient asleep.'] },
      { head: 'Ward book', body: ['02:30  I have started writing down where the footsteps go. They are not random. They {habitB1}. They {habitB2}.', 'The patient has not left his bed in nine years. I asked who else it could be learning from.', 'Nobody answered me.'] },
      { head: 'Ward book', body: ['03:07  The footsteps stop when I stop.', 'I sat down. Upstairs, a chair was pulled out.', 'I am writing this very slowly. Above me I can hear a pen.'] },
      { head: 'Ward book', body: ['04:00  Nurse asleep.', '04:25  Nurse asleep.', '04:50  Nurse asleep.'] },
    ],
  },
  coats: {
    id: 'coats', title: 'Two coats', form: 'typed',
    pages: [
      { head: 'OCCUPANTS 7 AND 7B / FRIDAY', body: ['Sisters, nine years old. The parents have signed for the weekend.', 'The girls have decided it is a game, and they are good at it.', 'It has trouble telling which is which. So it is learning both at once.'] },
      { head: 'OCCUPANTS 7 AND 7B / SATURDAY', body: ['The elder says the trick is to think of where you would hide, and then go somewhere else. The younger says it has thought of that.', 'The younger {habitS1}. The younger {habitS2}.', 'We mention it only because somebody should.'] },
      { head: 'OCCUPANTS 7 AND 7B / SUNDAY', body: ['Three girls at breakfast.', 'Nobody wanted to be the one to say so.', 'The parents came at ten. They had brought two coats.'] },
      { head: 'OCCUPANTS 7 AND 7B / SUNDAY, LATER', body: ['She waited at the window until it was dark.', 'She asked, very politely, whether she had guessed wrong.'] },
    ],
  },
  locksmith: {
    id: 'locksmith', title: 'The locksmith', form: 'hand',
    pages: [
      { head: 'To: fitting 14 locks, internal', body: ['Client wants to keep something in one room at a time.', 'Asked which side she wanted the keyholes. She said it did not matter. It does not use keys.', 'She said it just goes where you are about to be.'] },
      { head: 'Day 3', body: ['Locked it in the pantry. It was in the study, because that is where I go after the pantry.', 'Locked the study. It was on the landing.', 'I {habitB1}. I {habitB2}. I had not known that about myself until I saw it standing there every time.'] },
      { head: 'Day 6', body: ['Worked it out. It cannot be locked in. But it can be led. If I go where I always go, it will go there too.', 'So I have picked the room I like best and fitted the last lock. I have had to do it from the inside.', 'It will be here any minute. I am only writing this to pass the ti'] },
      { head: 'Paid with thanks', body: ['The invoice came back settled. The signature on it is mine.', 'I have never been to that house. My wife says I have. She says I came home from it so happy.'] },
    ],
  },
  tapes: {
    id: 'tapes', title: 'Tape 3', form: 'typed',
    pages: [
      { head: 'TAPE 3, SIDE A', body: ['— How does the game go?', '— You hide, and it looks.', '— And when it finds you, what does it say? Does it say found?', '— No.', '— What does it say?', '— It says, my turn.'] },
      { head: 'TAPE 3, SIDE B', body: ['— Where do you hide, usually?', '— {Hide}.', '— Always?', '— I change it.', '— How often do you change it?', '— As often as you would think. (pause) That is how it knows.'] },
      { head: 'TAPE 4', body: ['— Is it your turn now?', '— Yes.', '— So you are the one who looks.', '— Yes.', '— Then who is hiding?', '— (pause) They think they are reading.'] },
      { head: 'TAPE 5', body: ['Blank for eleven minutes.', 'Then someone counts to ten, in the voice of the person asking the questions.'] },
    ],
  },
  zero: {
    id: 'zero', title: 'Occupant 0', form: 'typed', needsNights: 2,
    pages: [
      { head: 'OCCUPANT 0', body: ['Name: {Name}. First admitted {firstDate}. Readmitted tonight at {time}.', 'Nobody brings them. They come by themselves. They find the page and they press the button.'] },
      { head: 'OCCUPANT 0 / PREVIOUS NIGHT', body: ['Outcome: {lastEnding}. Guess rate: {lastRate}.', '{Name} {habitS1}. {Name} {habitS2}.', 'Asked where it was when they were small, they said: {fear}. We have left that part of the house alone, so that they would notice.'] },
      { head: 'OCCUPANT 0 / STAFFING', body: ['There have been no staff here for some years.', 'The notices are put up at night by someone who hides {hide}.', 'The handwriting is improving.'] },
      { head: 'OCCUPANT 0 / DISCHARGE', body: ['Refused.', 'See night {nextNight}.'] },
    ],
  },
});

// ── Spoken lines. Each pool is used up before anything repeats. ────────────

export const LINES = Object.freeze({
  welcomeFirst: [
    ['Good evening. Thank you for staying.', 'There is someone else in the house.'],
  ],
  welcomeBack: [
    ['You came back.', 'It said that you would.'],
    ['Good evening, {name}. We kept your room.', 'It has kept your habits.'],
    ['Night {n}. The door was unlocked.', 'You did not check whether it would lock behind you. You never do.'],
    ['Somebody has been using your bed.', 'It was made the way you make it.'],
    ['We had someone in last night. We thought it was you.', 'It answered to {name}.'],
  ],
  crossPrompt: [
    ['It has already gone ahead.'],
    ['It is standing behind one of these. It is very patient.'],
    ['Look first. It likes it when you look.'],
    ['One of these rooms is occupied.'],
    ['Do not think about which one you want.'],
    ['It went through a moment ago. It pulled the door to behind it.'],
    ['Go on. It knows you will.'],
    ['Any of them. It does not mind.'],
  ],
  crossSafe: [
    ['It is still standing in the other one, facing the door.'],
    ['Wrong room. It will wait there a while.'],
    ['It was so sure.'],
    ['It heard nothing. It never does. But it knows by now that you are not coming.'],
    ['Somewhere behind you, something revises its opinion.'],
    ['It has made a note.'],
  ],
  crossCaught: [
    ['It was right.'],
    ['There you are.'],
    ['It did not even have to wait.'],
    ['It got there before you had decided.'],
  ],
  feint: [
    ['You looked at one and took another. It believed the look.'],
    ['It followed your light. You did not.'],
  ],
  huntPrompt: [
    ['It is on the stairs. Hide.'],
    ['That was the floorboard outside. Hide.'],
    ['It is coming to see if you are in here. Hide.'],
    ['The handle is turning. Hide.'],
    ['It has guessed the room. It has not guessed where in it. Hide.'],
  ],
  huntNear: [
    ['Do not move.'],
    ['It is not looking for you. It is remembering you.'],
    ['It goes straight to the place. It does not even hesitate.'],
  ],
  huntWrong: [
    ['It stands there for a while, looking at where you should have been.'],
    ['Empty. It puts out a hand, to be certain.'],
    ['Not there. It is thinking again.'],
  ],
  huntCaught: [
    ['It knew.'],
    ['It is gentle about it. It has done this before. You have done this before.'],
    ['It has been here longer than you have.'],
  ],
  huntSecondSafe: [
    ['It goes out the way it came. It closes the door behind it. It is always so careful with doors.'],
    ['It leaves. It is a little less like you than it was.'],
    ['Footsteps, going down. They sound like yours.'],
  ],
  ring: [
    ['There is a telephone in the hall. It is ringing.'],
    ['The line was cut off years ago. It is ringing.'],
  ],
  callOpen: [
    ['Hello.', 'I want to try something. Say one of these words, and I will say it with you.'],
    ['Do not hang up. You never hang up first.', 'Say one of these. I will say it at the same time.'],
    ['Is that {name}? This is {name}.', 'Pick a word. I will pick the same one.'],
  ],
  callHit: [['Yes. That one.'], ['We said it together.'], ['You heard it before you said it, did you not.'], ['I had it ready.']],
  callMiss: [['Oh.', 'I would not have said that.'], ['No. Say it again so I can learn how.'], ['That is new. Thank you.']],
  callEnd: [
    ['It is getting easier to be you.', 'I will see you upstairs.'],
    ['You sound tired. We should go to bed.'],
    ['Do not worry about hanging up. I will do it for us.'],
  ],
  callIgnored: [
    ['It rings nineteen times. Then, in another room, somebody picks it up, and says hello in your voice.'],
    ['It stops. A machine clicks on. It is your voice, asking you to pick up.'],
  ],
  turnPrompt: [['Somebody has written on the wall.'], ['There is only one instruction in this room.']],
  turnNoise: [
    ['The door behind you opens.', 'Something comes in and stands where you were standing.', 'It breathes in when you do.'],
    ['Bare feet, behind you, on the boards.', 'They stop about where your shadow is.', 'It would be so easy to look.'],
    ['Someone sits down behind you.', 'They sigh. It is your sigh.', 'They are waiting to see how long you will last.'],
  ],
  turnCaught: { early: ['It was ready for you to look. It leans in, so you can see it properly.'], late: ['You lasted exactly as long as it thought you would.'], never: ['You did not turn round. It knew you would not. So it walked round to the front.'] },
  turnSafe: { early: ['Nobody. Only a chair, still rocking. It had expected you to hold out longer.'], late: ['Nobody. It had guessed something else, and gone to do it.'], never: ['When you do look, there is only a damp patch on the boards, in the shape of two feet. It had been so certain that you would turn.'] },
  wallOpen: [
    ['Three knocks, from the other side of the wall.', '“Hello? Are you the new one?”', '“I have been in here for ages. Where do you hide? I will tell you if it is any good.”'],
    ['Somebody is whispering through the wallpaper.', '“You do not have to be frightened of me. I am only next door.”', '“Where do you go, when it comes? Tell me. I will not tell it.”'],
  ],
  wallHit: {
    truth: ['“{Hide}. Yes.” A pause. “That is what I said, too, when it asked me.”'],
    lie: ['“No, you do not,” it says, quite kindly. “That is what I would have said.”'],
    silence: ['“That is all right,” it says. “I did not think you would answer.”'],
    ask: ['“How long? As long as you.” The knocking starts again, now on your side of the wall.'],
  },
  wallMiss: {
    truth: ['“Oh,” it says. “You are telling the truth.” It sounds disappointed. Then nothing, all night.'],
    lie: ['“Thank you,” it says, and you hear it get up, and go there, and wait.'],
    silence: ['“Hello?” it says. “Hello?” It goes on saying it for some time. It had an answer ready.'],
    ask: ['A long silence. “Nobody has ever asked me that,” it says. “I would have to count.”'],
  },
  darkOpen: [
    ['The cellar stairs. There is writing on the wall, a little at a time, all the way down.', 'On one of these steps it expects you to give up. It is waiting there for you to turn round.'],
    ['Somebody has written something down here, one word to a stair.', 'It is standing on the stair where it thinks your nerve goes.'],
  ],
  darkCaught: ['You turn round. It is on the stair above you. It had picked this one.'],
  darkSafe: ['You go back up. Two stairs above, there is a cold place where something has been standing.'],
  darkBottom: ['The bottom. There is nothing here but a mirror with its face to the wall. You leave it that way. Something you had lost comes back to you.'],
  darkBottomCaught: ['The bottom. There is a mirror here. It thought you would come all the way down. It is already in it.'],
  chaseOpen: [
    ['It has stopped guessing where you will hide. Run.', 'Left or right. Do not think. It is thinking for you.'],
    ['This corridor was not here before. Run.', 'Every corner, it will try to be there first.'],
    ['All right. Run.', 'It takes the corner you are about to take.'],
  ],
  chaseGood: ['You got away with that. It ran the other way {misses} times out of {total}.'],
  chaseBad: ['It was there {hits} times out of {total}. It was hardly even running.'],
  mirrorOpen: [
    ['There is somebody at the far end with a torch.', 'Move yours.', 'When it is ready it will point at something. So will you. Do not point at the same thing.'],
  ],
  mirrorHit: [['The same one. It takes a step.'], ['Together. It comes closer to see how you did that.'], ['It pointed first, if you were watching.']],
  mirrorMiss: [['It hesitates. It looks at its own hand.'], ['Not the same. It does not like that.'], ['It lowers the light, and begins again.']],
  finalOpen: [
    ['5:58. That is the front door.', 'It opens for one person. It has written down which of you will be the one to open it.'],
    ['It is getting light. One of you can go.', 'It has already decided what you are going to do about that.'],
  ],
  froze: [
    ['You did not choose. So it chose what you would have chosen.'],
    ['Too long. It went on without you, and did it for you.'],
  ],
  away: [
    ['You were gone for {seconds} seconds. It used them.'],
    ['Welcome back. It kept your place.'],
  ],
});

/** Said when it is caught out or proved right, and the reason was a nameable habit. */
export const REASONS = Object.freeze({
  left: 'You go left when you are not thinking.',
  right: 'You lean to the right. Most people never notice.',
  ahead: 'You go straight on. It is the answer that feels least like an answer.',
  lit: 'You went toward the light.',
  ajar: 'You took the one that was already open.',
  enclosed: 'You like a place with a door you can close.',
  low: 'You go low. You have gone low since you were small.',
  exposed: 'You thought nobody would look in plain sight.',
  near: 'You stay close to the way out.',
  first: 'You went to the first one you looked at.',
  long: 'You looked at that one longest.',
  unlooked: 'You never once looked at it. That is how it knew.',
  same: 'You did what you did last time.',
  novel: 'You wanted somewhere you had not been.',
  contrary: 'You were trying to be difficult. It has allowed for that.',
  edge: 'You like the ends of things.',
  kind: 'You chose the kind word.',
  grim: 'You chose the cruel one. It thought you might.',
  still: 'You stay still when it is close.',
  honest: 'You tell strangers the truth.',
  bold: 'You wanted to look brave.',
  sound: 'You went toward the noise.',
});

export const TAKES = Object.freeze([
  { id: 'reflection', at: 30, line: 'It has your reflection now. You will not be needing it.' },
  { id: 'voice', at: 50, line: 'It has your voice. From here on, it will do the talking.' },
  { id: 'hands', at: 70, line: 'It has your hands. If they move by themselves, let them.' },
  { id: 'name', at: 88, line: 'It has your name. It says it better than you do.' },
]);
export const RETURNS = Object.freeze({
  reflection: 'It has given back your reflection. Look quickly.',
  voice: 'It has given back your voice.',
  hands: 'It has let go of your hands.',
  name: 'It has forgotten your name.',
});

export const WORDS = Object.freeze([
  [['door'], ['water'], ['mother', 'kind'], ['seven']],
  [['under', 'grim'], ['empty', 'grim'], ['warm', 'kind'], ['stay', 'kind']],
  [['home', 'kind'], ['teeth', 'grim'], ['window'], ['sleep', 'kind']],
  [['quiet'], ['child', 'kind'], ['knife', 'grim'], ['bread', 'kind']],
  [['no', 'grim'], ['please', 'kind'], ['who'], ['me']],
  [['stairs'], ['name'], ['salt'], ['alone', 'grim']],
  [['open'], ['closed'], ['behind', 'grim'], ['soon']],
  [['red'], ['milk', 'kind'], ['bone', 'grim'], ['letter']],
  [['again'], ['sorry', 'kind'], ['deep', 'grim'], ['yes', 'kind']],
  [['bed', 'kind'], ['hands'], ['ash', 'grim'], ['Tuesday']],
  [['mirror'], ['garden', 'kind'], ['throat', 'grim'], ['nine']],
  [['mine'], ['yours', 'kind'], ['ours'], ['nobody', 'grim']],
]);

export const STAIRS = Object.freeze([
  ['IT', 'IS NOT', 'BEHIND', 'YOU', 'ANY MORE'],
  ['ONE', 'OF US', 'IS STILL', 'UP', 'STAIRS'],
  ['DO NOT', 'TELL IT', 'THAT YOU', 'CAN', 'READ'],
  ['I ONLY', 'CAME', 'DOWN TO', 'SEE IF', 'YOU WOULD'],
  ['COUNT', 'THE STAIRS', 'GOING', 'BACK', 'UP'],
  ['THE NEXT', 'ONE', 'WILL HAVE', 'YOUR', 'NAME'],
]);

export const ENDINGS = Object.freeze({
  released: { title: 'Released', stamp: 'RELEASED', line: 'It left at dawn. It thanked everyone by name.' },
  lights: { title: 'Two lights', stamp: 'UNRESOLVED', line: 'Both occupants deny being the copy.' },
  remainder: { title: 'Remainder', stamp: 'RETAINED', line: 'Nothing here worth wearing. Keep for further nights.' },
  understudy: { title: 'My turn', stamp: 'TRANSFERRED', line: 'Now a member of staff.' },
  home: { title: 'Home', stamp: 'DISCHARGED', line: 'Went home. It was there already.' },
});

/** The last screen. It is black, and there is a face in it that the game did not draw. */
export const GLASS = Object.freeze({
  first: [
    ['The house is empty now.', 'It cannot see you. It cannot hear you.', 'It guesses where you will be, and it goes there first.'],
    ['That is the light off.', 'It cannot see you. It never could.', 'It only guesses where you will be. Then it goes there, and waits.'],
    ['You got to the end. It thought that you would.', 'It has never needed to see you.', 'It works out where you will be, and it goes there first.'],
  ],
  here: [
    ['It is {time}. You are where you usually are at {time}.'],
    ['It is {time}. Think about how predictable it was, that you would be sitting there.'],
    ['It is {time}. It did not have to guess very hard.'],
  ],
  face: [
    ['There is a face in the dark part of the screen. It is the only one in this house that I did not make.'],
    ['Look at the glass, not the words. It has been that close all night.'],
    ['That is not a drawing, in the glass. I only turned the light off.'],
  ],
  last: [
    ['I have already guessed whether you will look behind you.'],
    ['Do not look round yet. I would like to be right about when.'],
    ['You are about to look round. I wrote it down some time ago.'],
  ],
  coda: ['When this page closes, one of us leaves.'],
});

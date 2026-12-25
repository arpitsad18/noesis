# Noesis

**A first-person horror game about being predictable.**

> It cannot see you. It cannot hear you.
> It guesses where you will be, and it goes there first.

**Play:** [noesis-one-delta.vercel.app](https://noesis-one-delta.vercel.app/) · about twenty minutes a night · headphones, and a dark room if you can bear it

![The hall at the start of a night](docs/images/title.jpg)

You are in a house with one other occupant. It is blind and deaf. Before every choice you make, it decides what you are going to do, writes that down, and goes to wait there.

The monster is a real predictor. It learns which doors you take, where you hide, where your torch lingers before you commit and how you turn when you run. When it is right, that is because it worked you out. When it is wrong, you were hard to read.

![Choosing where to hide](docs/images/hide.jpg)

## How a turn works

1. **You look.** Your torch follows your pointer. It notices what you light first, and for how long.
2. **It decides.** Its guess is locked with a SHA-256 hash, shown on screen, *before* the choices open.
3. **You choose.** If you are where it guessed, it is already there.
4. **The guess is opened.** You see what it wrote, and how many seconds before you moved.

Each correct guess raises its **likeness** to you. As that climbs, it takes things: your reflection, your voice, your hands, your name. What is left of you at dawn decides how the night ends.

## Why the next night is different

- **It remembers you.** Everything it learned last night is still there, so the way you got out the first time is the way it expects.
- **Every night has a different rule.** After the first night, five more rules take turns, and each one changes how you have to think.
- **The house is rebuilt.** Scenes, rooms, hiding places, questions, telephone words, wallpaper and the order of everything are redrawn. Things you have seen are held back until you have seen the rest.
- **Six files to find.** Each night hides pages about a different earlier occupant, and your own habits turn up in them.
- **Five endings,** one of which most people will not find by trying to win.
- **It guesses when you will be back,** and seals that too.

## Controls

| | |
| --- | --- |
| Point the torch | Mouse, finger, or arrow keys |
| Choose | Click, tap, <kbd>1</kbd>–<kbd>9</kbd>, or <kbd>Tab</kbd> and <kbd>Enter</kbd> |
| Run left or right | Click a side, <kbd>←</kbd> <kbd>→</kbd>, or <kbd>A</kbd> <kbd>D</kbd> |
| Hurry whoever is speaking | Click, <kbd>Space</kbd> or <kbd>Enter</kbd> |
| Pause | <kbd>Esc</kbd> |

The game contains dread, darkness and things appearing suddenly. There is no gore. **Fewer sudden noises** softens the loudest sounds, flicker and camera shake are reduced if your system asks for less motion, and everything spoken is also written.

## Privacy

What it knows about you never leaves your browser. There is no server, account, cookie or analytics. The only thing loaded from elsewhere is three typefaces from Google Fonts.

Its memory is one `localStorage` entry, `noesis.house.v1`. **Burn the file**, on the title screen, deletes it, and so does the button at the end of each night.

## Running it

There is nothing to install or build.

```bash
npm run dev     # serves on http://localhost:4173
npm test        # Node 22 or newer
```

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the predictor, the night and the renderer fit together
- [docs/SCIENCE.md](docs/SCIENCE.md): the research behind it, and where the game departs from it

MIT licensed.

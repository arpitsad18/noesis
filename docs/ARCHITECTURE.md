# Architecture

Noesis is a static site of plain ES modules. It has no dependencies, build step, image files or audio files: the rooms, the textures, the figure and every sound are generated in the browser.

```text
index.html            the shell: canvas, on-screen text, title, pause dialog
css/styles.css
src/
  main.js             boot, title, input, pause, one night from start to finish
  scenes.js           every scene in the house, and the look → decide → choose loop
  endings.js          the five endings, the occupant file, the last screen
  stage.js            camera, torch, clock and figures, as awaitable actions
  sound.js            everything you hear (Web Audio)
  memory.js           load, save and burn the house
  engine/             no DOM and no drawing; all of it runs in Node
    mind.js           the predictor
    markov.js         the sequence model used in the chase
    night.js          plans a night, seals and settles guesses, keeps the likeness
    story.js          all of the writing, and the lists that nights draw from
    crypto.js  rng.js
  world/
    renderer.js       WebGL2 renderer, and a blind stand-in without WebGL2
    rooms.js          builds each room and the places to hide in it
    sculpt.js         the figure, from signed distance fields (in a worker)
    figure.js  mesh.js  textures.js  math.js
  ui/                 hud.js, dom.js
tests/
```

## The predictor

`mind.js` treats a choice as a set of options with plain features: left, lit, ajar, low, enclosed, looked at first, looked at longest, same as last time. Four experts each give a probability for every option.

| Expert | What it believes |
| --- | --- |
| `taste` | You choose by what things are like. A conditional logit over the features, updated after every choice. |
| `routine` | You do what you have done before. Decayed counts for each kind of choice. |
| `contrary` | You are trying to be difficult. The inverse of `taste`. |
| `chance` | Nobody knows. |

The experts are mixed by how well each has predicted *this* player, so a feinting player strengthens `contrary` rather than defeating the model. It starts with mild assumptions about people in general and is pulled only slightly back towards them.

The chase is a fast left/right sequence, so it uses `markov.js` instead: a blend of variable-order Markov models with recency decay, in the spirit of Shannon's machine.

`reasonFor` names the feature that argued hardest for a guess, and `getHabits` returns habits only once the counts support them. Whatever the house says about you is drawn from these two functions.

## A guess

```text
decide()                       scenes.js
  look       torch dwell on each option is recorded
  seal()     read → guess → SHA-256 of { payload, salt }     hash goes on screen
  choose     options unlock; a time limit may be running
  resolve()  compare, move the likeness, learn
  reveal     the guess, and how long before the choice it was written
```

The options cannot be chosen until the hash exists. The salt and payload are kept in the night's log, and `verifyLog` recomputes every hash for the file at the end. The guess for when you will return is sealed the same way and opened on your next visit.

This proves that a guess was not changed after your choice. It is a check the page makes on itself, not one made by a third party.

**Likeness** runs from 0 to 100. A correct guess is worth more when there were more ways to be wrong, and a miss costs more when it was likely to be right, so guessing at random comes out close to level. Crossing a threshold takes something from you, and falling well below it gives it back.

If you do not choose in time, it finds you, but it learns nothing from it.

## A night

`planNight(house, { seed })` returns a list of beats. The first night is a fixed introduction. After that, the shape of the night, the rule, the file, the rooms and the questions all come from `drawUnseen`, which goes through a whole list before repeating and then holds back the most recent third.

The rules are in `LAWS`: `plain`, `tells`, `two`, `dark`, `nailed` and `contrary`.

A night is saved only when it ends. Leaving early forgets it.

## Rendering

A forward renderer with one shadow-casting torch, a second torch for whatever is carrying it, four point lights and a film pass (grain, vignette, strain). Resolution adapts to frame time. Choices are HTML buttons placed over points in the room, and there is always an equivalent list for the keyboard, screen readers and small screens.

Without WebGL2 the game still runs in full, as text and sound over darkness.

## Development

Query parameters, for development only:

| Parameter | Effect |
| --- | --- |
| `?debug` | exposes `window.noesis` |
| `?seed=7` | a fixed night |
| `?beat=hunt,wall` | only those scenes; add `final` to reach an ending |
| `?ending=home` | forces an ending: `home`, `remainder`, `lights`, `understudy`, `released` |
| `?speed=3` | runs the clock faster |
| `?scale=0.5` | fixes the render scale |

`npm test` covers the predictor (it learns habits, and does no better than chance against a coin), sealing and tampering, variety between nights, every template in the script, damaged saves, and the geometry of every hiding place.

Files are served with `must-revalidate`, because the modules are not fingerprinted and must not be mixed between versions.

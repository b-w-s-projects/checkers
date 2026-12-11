# Checkers

Classic checkers for iPhone: two players on one phone, or against the phone (beginner / easy / medium / hard /
expert). Standard American rules: jumps are required and must be finished, men move forward only, kings move one
square any direction. Session scoreboard with wins, losses, draws and rounds; first move takes turns every round.
Static HTML/CSS/JS, no build step. Scores stay in the browser's localStorage.

- `npm test` checks the rules and the computer player in `logic.js`
- `node tools/tune_levels.js` measures how hard each level is
- `npm run icons` regenerates the home-screen icons

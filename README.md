# Bryce's Chess Set

A 3D chess set for two or four players. Drag the pieces, look around the table, and play against Stockfish, robots, a friend, or Claude.

![The witch queen burns a soldier](screenshot.jpg)

**[Play it in your browser](https://mikeoverbay.github.io/Bryce-chess/)**, nothing to install.

## Install it

For Windows 11: download `Bryces-Chess-Set-Setup.exe` from the [releases](../../releases), open it and click **Install**. Everything is inside, Stockfish too. The game gets a shortcut on the desktop and a window of its own. Remove it in Settings, under Apps.

The installer has no paid signature, so Windows may warn you the first time. Click **More info**, then **Run anyway**.

## Put it on a web site

Run `python installer/web.py`, then upload the folder `dist/chess`. It needs no program on the server: Stockfish runs inside each visitor's browser, in a smaller edition (`engine/`, GPL version 3, [source](https://github.com/nmrugg/stockfish.js/tree/v19.0.2)).

## Start it from these files

You need Windows, [Python 3](https://www.python.org/downloads/) and a browser with WebGL 2 (Chrome, Edge or Firefox).

1. Get Stockfish for Windows from the [official site](https://stockfishchess.org/download/). It is too big to keep here.
2. Unzip it so the program sits at `stockfish\stockfish-windows-x86-64-universal.exe` inside this folder. If yours has another name, rename it to that. This set was built and tested with Stockfish 19.
3. Double-click `Play Chess.bat`.

The board opens at http://localhost:8792. It runs only on your own computer. Close the black window when you are done.

## Play

| To do this | Do that |
| --- | --- |
| Move a piece | Drag it, or click it and then click a square |
| Look around | Drag the table |
| Zoom | Roll the mouse wheel |
| Ask about a move | Drag an arrow with the right button. Stockfish says what it thinks |
| Get help | **Hint** shows a good move as a blue arrow |
| Take a move back | **Undo** |
| See the other side | **Turn** |
| Fill the screen | **Full screen**, or F11 |
| Change the size of the pieces | The slider. Past 130 percent the board grows too, so it does not get cramped |
| Change the uniforms | **Colours**: ten ready-made sets for each side, or any two colours you like |
| Play with plain pieces | **Wooden set** swaps in classic turned pieces that do not fight. **Living set** brings the people back |
| Skip a fight | Click anywhere, or switch them off with **Fights on** |

White and Black can each be You, Claude or Stockfish. (Claude is only offered when the game runs on your own computer.) Stockfish has five levels, from a gentle beginner to full strength. All the rules are in, including castling, en passant and choosing a piece when a pawn reaches the end. The game is saved in your browser, so you can come back to it.

## Four players

![Four teams](four.jpg)

Click **Four players**. The board has two more rows on every side. Red, Blue, Green and Gold move in that order, and each team can be you or a robot. The last one standing wins.

- When a king is taken, or a team is checkmated or cannot move, that team is out. Its pieces turn to stone and stand in the way until somebody takes them.
- A pawn becomes another piece when it reaches the far edge of the board.
- There is castling, but no en passant.
- After 50 rounds in which nobody takes anything or moves a pawn, it is a draw.

**Robot battle** hands all four teams to robots and runs everything three times as fast, so you can watch them slaughter each other. Click it again to take your seat back.

The robots have an engine of their own, because Stockfish only plays with two sides.

## The fights

The pieces are little people who walk to their squares. When one takes another, the camera moves in:

| Piece | How it fights |
| --- | --- |
| Pawn | A foot soldier with a spear |
| Knight | A lancer on horseback. He jumps over anyone in his way and runs his lance right through |
| Bishop | Swings his crook |
| Rook | Shoots the ballista on its roof |
| Queen | A witch who throws fireballs. Her victim burns up and leaves a glowing scorch mark on the board |
| King | Strikes with his sword |

Beaten pieces fade from the board after 12 seconds, and scorch marks after 13.

![The lancer](lancer.jpg)

![Green and gold against purple and silver](colours.jpg)

![The wooden set](wooden.jpg)

The version from before the fights is kept under the tag `classic`.

## Let Claude play

Set White or Black to Claude, and have a Claude session with a browser open the page. These two run in the page:

```js
chess.position()                          // the position, the moves so far and whose turn it is
await chess.move('Nf3', ply, 'Hello!')    // plays a move, with a few words to say
```

`ply` is the number of moves played so far, as `chess.position()` gives it. Each time it is Claude's turn, a line is also added to `events.log`.

Add a name to the address, such as `http://localhost:8792/?second`, to keep a second game apart from the first.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page, the buttons and the game |
| `scene.js` | The 3D board and pieces, drawn with plain WebGL 2 and no libraries. It uses deferred shading, physically based materials and four lamps with shadow maps |
| `figures.js` | The living pieces: their shapes, skeletons and movements, all built in code |
| `fights.js` | Walking, fighting, fire and sounds |
| `wooden.js` | The classic wooden pieces |
| `export.js` | Writes the living pieces as MD5 models: `node export.js folder` |
| `rules.js` | The chess rules |
| `four.html`, `four.js` | The game for four: the page, and the rules with the robots |
| `style.css` | How both pages look |
| `fish.js`, `engine/` | Stockfish inside the browser, for a plain web site |
| `installer/` | Builds the installer, `python installer/build.py`, and the web site folder, `python installer/web.py` |
| `textures/` | Photographed rock and planks |
| `server.py` | Serves the page and talks to Stockfish |
| `Play Chess.bat` | Starts it all |

The rock and wood pictures are *Castle Wall Slates* and *Medieval Wood* from [Poly Haven](https://polyhaven.com), free for any use (CC0).

Stockfish is made by the Stockfish developers and has its own licence, the GPL v3.

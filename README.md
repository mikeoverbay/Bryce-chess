# Bryce's Chess Set

A 3D chess set you play in your web browser. Drag the pieces, look around the table, and play against Stockfish, a friend, or Claude.

![The witch queen burns a soldier](screenshot.jpg)

## Start it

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
| Change the uniforms | **Colours**: ten ready-made sets for each side, or any two colours you like |
| Play with plain pieces | **Wooden set** swaps in classic turned pieces that do not fight. **Living set** brings the people back |
| Skip a fight | Click anywhere, or switch them off with **Fights on** |

White and Black can each be You, Claude or Stockfish. Stockfish has five levels, from a gentle beginner to full strength. All the rules are in, including castling, en passant and choosing a piece when a pawn reaches the end. The game is saved in your browser, so you can come back to it.

## The fights

The pieces are little people who walk to their squares. When one takes another, the camera moves in:

| Piece | How it fights |
| --- | --- |
| Pawn | A foot soldier with a spear |
| Knight | A lancer on horseback. He jumps over anyone in his way and runs his lance right through |
| Bishop | Swings his crook |
| Castle | Shoots the ballista on its roof |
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
| `textures/` | Photographed rock and planks |
| `server.py` | Serves the page and talks to Stockfish |
| `Play Chess.bat` | Starts it all |

The rock and wood pictures are *Castle Wall Slates* and *Medieval Wood* from [Poly Haven](https://polyhaven.com), free for any use (CC0).

Stockfish is made by the Stockfish developers and has its own licence, the GPL v3.

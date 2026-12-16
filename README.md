# Breakroom Blast

An original online bomber-style arena game for team game days. Everyone opens the same link in a browser, joins a room and plays as a pixel-art version of themselves. All art, maps, sounds and music here are original or synthesised by the scripts in `tools/`.

- 8-player classic mode (17 x 13) and 16-player mode (25 x 19) with a shrinking zone
- Five stages, power-ups, curses, punch glove, ghosts that lob bombs from the sideline
- CPU players fill empty seats
- Scoreboard the host can reset

## Run it

Needs Node 20 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000 (set `PORT` to change it). Create a room and share the room code; anyone who can reach your machine can join.

```bash
npm test
```

runs 140 bot-only matches as a smoke test.

## Make it your own team

This repo ships with only the robot character (used by CPU players). Without team characters, players get the plain built-in look.

1. Put one photo per person in `public/team/`, named after them (`Sam.jpg`, `Priya Patel.png`). Only the first name is shown in the game.
2. Get a [PixelLab](https://www.pixellab.ai) API key, copy `.env.example` to `.env` and paste the key in.
3. Generate the art (Python 3 with `pip install pillow`). Each step skips what already exists, so it is safe to re-run:

   ```bash
   python3 tools/pixellab.py portrait
   python3 tools/pixellab.py body
   python3 tools/pixellab.py rotate
   python3 tools/pixellab.py walk
   python3 tools/pixellab.py fetch
   python3 tools/build_sprites.py
   ```

   Add names after a step to do only those people. Results land in `art/<name>/` and the packed sprites in `public/chars/<name>/` (thumbnail, walk sheet, ghost).

`.gitignore` keeps `public/team/`, `art/` and every character except the robot out of git, so photos and likenesses of real people are not published by accident. Ask your team before changing that.

Sounds and music are made by `tools/synth_sounds.py` and `tools/synth_music.py` (the music script needs `numpy`).

## Host it

Rooms live in memory, so run exactly one instance. With [Fly.io](https://fly.io):

```bash
cp fly.example.toml fly.toml
fly launch --no-deploy --copy-config
fly deploy --ha=false
```

Pick your own app name in `fly.toml`. Note that `.dockerignore` leaves `public/team` out of the deployed image, so the live site serves the pixel characters but never the photos.

## Where things are

| File | What it does |
| --- | --- |
| `game.js` | Rules and simulation: boards, bombs, items, stages, shrinking zone |
| `bot.js` | CPU players |
| `server.js` | Web server, rooms, WebSocket messages |
| `public/client.js` | Drawing, input, menus, sound |
| `test/sim.js` | Bot-only match simulator |
| `tools/` | Art, sound and music generators |

Tuning numbers (fuse time, zone timing, item odds) are in `CFG` and `SIZES` near the top of `game.js`.

## License

MIT. See [LICENSE](LICENSE).

# Code Quiz Party

A code quiz you can play alone or with friends in a room. One HTML file, no build step, no framework, no server of its own: the page talks straight to Supabase over HTTPS.

<!-- Screenshots: drop two images in a folder (for example docs/) and uncomment this block.
![The setup screen](docs/setup.png)
![The end of a round in a room](docs/room.png)
-->

## What it is

Pick the languages and the parts of them you want to train, pick how many questions and how long you get for each, and play. Questions start easy and get harder as the game goes on. In a room, everyone gets the same questions in the same order and the scoreboard updates while you play.

130 questions across 10 topics: Python, JavaScript, Java, C++, C, SQL, HTML & CSS, Arduino, ESP32 and CS theory. Eight kinds of question: predict the output, functions, libraries, concepts, data structures, algorithms, microcontrollers and binary.

## Features

**Playing**
- Choose languages, parts of the language, 5/10/15 questions, and 10s / 20s / 30s / 1 min / no timer per question.
- Every question has a difficulty from 1 to 5, worked out from its code and wording, and a game is ordered easy to hard.
- 100 points for a right answer plus up to 100 more for speed.
- 2 hearts: two wrong answers and you are out of that game.
- One 50:50 per game, and a surrender button behind a "tap again" guard.

**Progress**
- XP, coins and levels, with ranks from Rookie to Legend.
- 12 badges, and a shelf of bronze, silver, gold and diamond medals.
- Energy: 20 to start, 2 per game, 2 back every 30 minutes.
- "Fix your mistakes" after a game: retype the code for the ones you missed, +15 XP each.
- Progress is saved in the browser's localStorage, so it is per device and per browser.

**In a room**
- Host a room and share a 5-character code, join with a code, or hit Quick match to find a public room.
- Ready-up lobby, then the host starts the game for everyone.
- Live scoreboard, hearts and answered markers for every player.
- Chat with a few quick reactions, and a "play again" at the end: the host can start the next round straight away, guests can vote for one.
- Only the round's winner gets a medal card. Everyone else sees where they finished.

**Small things**
- Light and dark theme, following the system until you pick one.
- Music and sound effects, with a mute and an effects-only mode.
- Honours `prefers-reduced-motion`.

## How the multiplayer works

Three tables in Supabase, and no realtime channels anywhere.

- `players` has one row per player per room, keyed by `(room_code, uid)`. Each client refreshes its own row every 2 seconds, and reads the whole room's rows in the same tick. A row that has not been refreshed for 60 seconds is ignored when rendering, and pruned by the database.
- `rooms` has one row per room. The host is the only writer of its `state` jsonb column, which holds the question list, the current question, the phase (lobby, question, reveal, end), the timer length and a version number. Every host write bumps the version, and a guest keeps whichever version is newest.
- `messages` is the room chat. A client inserts its own message and polls for rows newer than the last timestamp it rendered.

A player's answer lives in their own row, so the host works out who has answered from the same poll it already does, and moves everyone to the reveal when the room is done.

The poll is one upsert plus one room read plus one chat read, every 2 seconds while idle and every 1 second while a question is on screen, so the next question never arrives late. A round number in the game state lets every client reset its own round state when the host starts another round.

Leaving a room marks your row stale instead of deleting it, because the key in the page is not allowed to delete anything. Everything stale is cleaned up by the database (see `supabase.sql`).

## Why HTTPS polling instead of websockets

Because the websocket kept dying. On the network this was built on, the Supabase Realtime socket would open, look healthy for a few seconds, and then stop delivering messages, and a reconnect watchdog did not save it. Ordinary HTTPS requests do not fail that way: every read and write is a normal `fetch` that either returns or fails loudly, and a failed poll just tries again 2 seconds later. Nothing in the middle can quietly keep the connection open while dropping the traffic.

The cost is latency. State reaches the other players in about a second rather than instantly, and a room costs a few small queries every couple of seconds. For a quiz where a question lasts 10 to 30 seconds that is invisible, and it buys a transport that works on hostile wifi, on mobile data, behind a school proxy, and in a tab that has been in the background. The whole transport is the last section of `index.html`, so swapping it back to Realtime is a contained change: the tables and the state shape stay the same.

## Running it yourself

**0. Get the files.**

```bash
git clone https://github.com/YoussofSalma/holovex-code-quiz.git
```

**1. A Supabase project.** Create one, then open SQL Editor, New query, paste all of `supabase.sql` and Run. It creates the three tables, the indexes, the row level security policies, three triggers and a cleanup function, and it is safe to run more than once.

**2. Point the page at it.** In `index.html`, near the bottom of the multiplayer section, set:

```js
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_KEY = 'sb_publishable_...';   // Project Settings > API > publishable key
```

The publishable key is designed to sit in a page like this. It is not a secret, and the policies in `supabase.sql` are what protect the data.

**3. Serve it.** It is one static file, so anywhere that serves HTTPS will do: Cloudflare Workers static assets or Pages, GitHub Pages, Netlify. To check it locally, run `python3 -m http.server` in the folder and open the localhost address it prints.

**4. Optional: automatic cleanup.** `supabase.sql` section 9 schedules `cqp_cleanup()` every minute with pg_cron, if your project has it. Without it nothing breaks: stale rows are ignored when rendering, and you can run `select public.cqp_cleanup();` in the SQL editor whenever you want to tidy up.

## Security, and what it cannot do

The page ships a publishable key, so treat the key as public. There are no logins, which means the database cannot tell one player from another: any client can write to any player row in any room. That is a real limit, not a detail.

What `supabase.sql` does guarantee:

- **Nothing can be deleted** with the key in the page. No delete privileges, no delete policies. A stranger cannot wipe the project.
- **Chat is append-only.** No update or delete on `messages`.
- **Rows cannot change identity.** A trigger stops a player row moving to another room or changing its `uid`, and stops a room changing its code.
- **Values have a shape.** Room codes, names, scores, hearts and chat length are all bounded by the policies, so nobody can fill the table with megabyte rows or absurd scores.
- **Everything stale is pruned** by the database, not by the browser.

What it does not: anyone with the URL can read any room's chat and scoreboard, can vandalise a live room's scores or game state, and can create junk rooms. Rooms are disposable, so the worst case is an annoying evening rather than lost data. Do not type anything private into room chat.

XP, levels, coins and badges live in localStorage and are not verified anywhere. They are for fun, not for ranking.

If you want real rules, add Supabase Auth with anonymous sign-ins, call `signInAnonymously()` once on load, and check `auth.uid()` in the policies. Section 11 at the end of `supabase.sql` sketches it.

## Files

```
index.html     the whole game: markup, styles, questions, game logic, multiplayer
supabase.sql   tables, indexes, policies, triggers, cleanup
```

## Licence

MIT. See `LICENSE`.

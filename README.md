# Meme Brawl
An original browser 2D versus fighter in vanilla JS canvas, set in the Inu Verse. It stars original parody mascots (our own names and pixel art, with no real token names, tickers or logos) plus President Inu. See RESEARCH.md for the roster sources and IP notes.

- Play: https://meme-brawl.vercel.app (the legacy URL https://meme-kombat-mu.vercel.app still serves the same build)
- Modes: Arcade (6 rivals + boss Lord Rugsworth), Versus 2P on one keyboard, **Online 1v1** (quick match, ranked quick match, private room code/link), Practice Ladder vs CPU (local Elo, never counts for prizes), Skin Shop + Wallet.
- Keys: P1 uses WASD to move, F/G to punch (light/heavy), V/B to kick (light/heavy). P2 uses the arrows with K/L/,/. for the same. P pauses (offline only), M mutes, Esc goes back. Phones: on-screen D-pad + LP/HP/LK/HK in landscape.
- Specials (facing right): D,DF,F+P fires a projectile. B,F+K is a rush. D,D+P is a rising launcher. Super is D,DF,F+K with a full meter. Throw is F+HP up close.
- After winning the match: PUNCHLINE TIME. Enter D,D+HK within 3 s for the fighter's cartoon punchline (no gore).

## Online 1v1
- Matchmaking + signaling: kibble-pay `/api/pvp` (Vercel function + Upstash Redis). Quick match pairs the next two players in the casual or ranked queue; a private room gives a 6-character code and a share link `https://meme-brawl.vercel.app/?room=CODE`.
- Transport: WebRTC data channel (STUN only). If a direct connection is not up within 7 s, both sides fall back to the HTTP relay through the same endpoint. `?relay=1` forces the relay.
- Netcode: deterministic fixed-tick (60 Hz) lockstep (`src/netcode.js`). Input delay is 4 ticks (~67 ms) on WebRTC. On the relay it is set from a measured ping round-trip (6 to 36 ticks). Each player's inputs are scheduled ahead and the simulation only advances when both inputs for a tick are known. An FNV state checksum is exchanged every 60 ticks, and a mismatch voids the match ("NO CONTEST").
- Disconnects: if the opponent goes silent for 10 s (or closes the tab), the remaining player wins by forfeit. Forfeits are not ranked.
- Ranked: both players must be signed in with their wallet (kibble-pay SIWS). Each client reports the deterministic result (winner, rounds, HP, ticks, final checksum). The server records the win only when both reports agree. It also checks that the match was not faster than real time, that the two wallets are distinct, and it allows at most 3 ranked results per wallet pair per day, plus the per-wallet score limits. Verified ranked PvP wins post server-side to the `meme-brawl` prize board (`/api/game`). Wins against the computer never count: the API refuses client-submitted `meme-brawl` scores.
- **No wagering of any kind.** There is no betting, no stakes, no entry fees and no spectator betting. Prize pools are funded from shop revenue and paid by rank (see Prize Rules).

## $KIBBLE
The game uses the real kibble-pay SDK by default (loaded from https://kibble-pay.vercel.app via `inu-games.js`). $KIBBLE is live (CA `4VE9sy4fEMJdZ6i7MkYPbnqDJd2oqzJQmg44WJ3opump`): shop purchases are real and signed in Phantom. Catalog ids are `meme-brawl:gold` (2,500,000) and `meme-brawl:neon` (1,500,000). **Demo mode (fake balance) only runs with `?demo=1`**, clearly labelled. The footer links Terms and Prize Rules.

## Tests
- `npm test`: combat logic, netcode determinism (two simulated peers over a laggy, jittery link), and the rename audit (fails on any banned franchise term or real-token brand string).
- `npm run e2e`: single-player Playwright run (desktop + iPhone 13 landscape).
- `npm run e2e:touch` (also part of `npm run e2e`): Phase 1 touch e2e at 844x390, 750x342 and 667x375 with real touch events. One-tap special buttons (SHOT, OVER, RISE, RUSH, SLIDE, SUPER) hidden outside fights, laid out clear of the stick/attacks/HUD, each producing its special from one tap (both facings), SUPER gated on a full bag meter, stick held while tapping, settings switch (`mb.tsp`).
- `npm run e2e:online`: two browser contexts play real online matches. Scenarios: a desktop private room over WebRTC, a desktop ranked quick match with two SIWS-signed wallets (verified win reaches the prize board), an iPhone 13 landscape touch match over the relay, and disconnect to forfeit. It runs the kibble-pay dev server (`/workspace/kibble-pay/scripts/dev-server.mjs`, in-memory store) unless `KIBBLE=<url>` is set. Screenshots go to `proof/online-*.png` and results to `proof/e2e-online-results.json`.

The GitHub repo (`Nagesy7/meme-kombat`) and the box folder keep the legacy working slug so the Vercel project link and other tooling keep working; the product name is Meme Brawl everywhere.

## Touch controls (phone landscape)
Left: a floating stick (8-way, never a D-pad). Right: JUMP and LP / HP / LK / HK on an arc. Just left of those: six **one-tap special buttons** (SHOT, OVER, RISE = punch specials; RUSH, SLIDE, SUPER = kick specials). A tap plays the same stick motion plus a light button a keyboard player would type (`src/touchspecials.js`), mirrored for the fighter's facing, through the normal pad, so the sim, CPU, online lockstep (8-bit encode) and replays are unchanged and the rules version stays 3. SUPER needs a full bag meter. Settings: CONTROLLER + SETTINGS has a "TOUCH SPECIAL BUTTONS" switch (saved as `mb.tsp`, default on).

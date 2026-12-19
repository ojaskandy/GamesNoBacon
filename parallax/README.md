# Parallax

Run `npm ci` once, then `npm start`. Open [localhost:4783](http://localhost:4783/) in Chrome with hardware acceleration on. The game builds automatically, works offline after installation and needs no account. Use **Settings → Low** if motion feels sluggish.

## Motion Lab

Run `npm run studio` and open the localhost link it prints. The independent build includes the camera models, an articulated avatar and three exercises. It opens in a camera-free demo. [First-person Range](http://localhost:4896/studio.html?view=eyes&lab=range) is a good starting point. The game server also exposes [Motion Lab](http://localhost:4783/studio.html) after a regular build.

1. Select **Start camera**. Face the screen with your head and both shoes visible. Stand still for a second. The ring on the mirror marks your firing wrist.
2. **Walk in place** for three alternating steps. Increase your cadence to run. Plant both feet to stop. Shift sideways to dodge. Turn your shoulders while walking to steer.
3. Choose **Corner** or **Low wall** above the mirror. Lean to peek or bend your knees to duck. The camera follows your head. Hold **Z** in first person for a closer view.
4. Use **1**, **2** and **3** for Follow, First person and Orbit. Drag or scroll in Follow to orbit. Press **R** to recenter, **H** for help and **F** for fullscreen. **Stop camera** releases the stream.

### Exercises

- **Range** uses your right hand by default. Switch hands with **J** or the hand selector. Show an open palm just below shoulder height, in front of your chest. Wait for **Armed**. Move your wrist until the target ring turns green. Pinch thumb and index finger or close your fist. Hold to repeat and open to stop. Your other hand can support the front of the trainer. Keep your hands empty. Space fires a single shot while aiming. In the demo, click a disc to try it.
- **Palm blast** charges when you spread your fingers in front of your chest. Close your fist for one blast. Open wide to recharge. If fingers disappear, face your open palm toward the camera for half a second.
- **Flight** starts when both arms reach out sideways at shoulder height. Leave space on each side. Lean to bank, raise your wrists to climb and lower your arms to land. Each lap has three gates.

The preview shows measured landmarks, the processed frame rate in Hz and the capture-to-result delay in ms. The camera estimates depth, head direction and hidden joints. Gaze within the eyes is unavailable. Display interpolation adds a small delay. The gait and finger detectors read the original captures. A gap over 285 ms stops input. After a longer absence or multiple people, stand still to recenter. The video stays on your device.

Run `node tests/studio.browser.mjs` against the independent build on port 4896. For the optional model replay, set `STUDIO_SQUATS` to a local Y4M of the squat fixture from the camera QA suite, padded to keep both shoes in frame. Automated tests use a simulated camera.

## Start with the camera

1. Select **Parallax → Camera setup** in Play Arcade. With the source server running, use [Aphelion camera practice](http://localhost:4783/?arena=cape&mode=solo&setup=1).
2. Choose the hand you want to aim with. Select **Enable camera** and allow video. Sit or stand facing the screen with your head and shoulders in view. Relax your arms for one second.
3. Raise your aiming hand to shoulder height. Move your wrist toward the ring. Show your open palm, touch your thumb to your index finger to fire, then separate them to stop.
4. Lean a little toward the screen to walk. Lean farther to run. Sit upright to stop. If the camera sees your knees, you can also step in place. Keep facing the screen. Reach past the mirror brackets with your aiming wrist to turn and bring it back to stop.
5. Select **Start match** when ready. For a hands-free start, lower your free hand in view, then hold it on the opposite shoulder.

Press **L** to recalibrate and **V** to bring back your mirror. If tracking drops during a solo match, the clock and bots pause while you recover. Multiplayer continues. Video processing runs on the device. In the lobby, select **Practice with camera** to try the lesson before exploring or joining a match.

## Play your first match

Pick an arena and **Solo vs bots**. Click the arena name to switch between San Francisco, Seattle, UW Quad and Aphelion. Choose **Ember** to attack or **Tide** to defend. Start with **Play with keyboard** or **Start with camera**. Choose **Practice with camera** for an untimed warm-up. The two targets start banking after two tags. Each miss lowers their speed. The match begins when you select **Start match** or use the hands-free start.

Watch the radar as the round starts. Ember can rush one side, split up or fake a push and turn back. Tide varies how many players cover each site and how long they hold the middle. After losing a linked site, Tide may send extra defenders there. Both teams skip the last two planned lane splits, including across rematches. Sightings, injuries and player choices can still change where the bots go.

Everyone starts with **200 HP**. Each hit deals at most 50 damage. Players get at least 1.5 seconds to respond from full health, even in crossfire. After five seconds without a hit, players regain 25 HP per second. Bots stay wounded. The elimination recap counts hits taken since you were last at full health.

Buy during the first 15 seconds. Vector and armor together cost 2,950 of your initial 3,200 credits. Follow A or B on the radar. Ember holds the link command at either site for three seconds, then protects the upload. Tide holds the same command at the active device for four seconds to disconnect it. The first team to five rounds wins.

### Camera

Allow video at localhost. Sit or stand facing the screen with your head and shoulders visible. Knees and relaxed hands can stay out of frame. Center yourself with arms relaxed for about a second. Use a well-lit room and give your hands space to move in front of your body. Adjust your distance if the guide cannot find your shoulders.

The table assumes you aim with your right hand. If you choose your left, reverse the hands.

| Action | Gesture |
| --- | --- |
| Move | Lean forward to walk, farther to run, back to retreat and sideways to turn. Return upright to stop. With both knees in view, step in place to walk. |
| Switch walking styles | Press T for hand controls. Raise your left hand to walk or above your eyes to run. Lower it to stop. Shift sideways to strafe. Press T again to return to lean controls. |
| Aim and tag | Raise your right hand near your shoulder. Use small movements within the mirror brackets to aim. Reach past them to keep turning. Pull back quickly to stop. Show an open hand, then pinch thumb and index finger. Release and pinch again for single tags. |
| Focus, reload or swap | Show an open left hand on the left, then hold a pinch at your lower chest to focus, at chest height to reload or above your eyes to switch equipment. Rest it at your desk to disengage. |
| Follow your body | In a live solo round or Explore, wave your open free hand side to side above eye level to switch views. Focus to see through your sights. In the buy phase the same wave greets the squad. |
| Jump or crouch | Dip and rise promptly to jump. Stay lowered to crouch. |
| Buy a kit | During the buy phase, hold your left hand on your right shoulder for 1.2 seconds. The offer shows equipment and cost. |
| Link or unlink | Lower your left hand in view, then hold it on your right shoulder at the site. |

**J** swaps aiming hands. **G** toggles eye assist. Briefly look at the center of the screen after calibration. When both eyes are clear, looking in the same direction as a turn can make that turn faster. Your hand initiates the movement. **P** toggles steady aim, which slows small corrections over a visible bot in solo matches. **V** toggles the mirrored view. **H** opens hints. **L** starts a fresh player lock. After a brief interruption, return to the center and relax your arms for one second to resume automatically. If someone crosses your position or you leave for more than three seconds, press **L** to recalibrate. The lock uses body position, proportions and continuity. It cannot authenticate identity. **Use keyboard** releases the camera. Press **Esc** during a round to change input methods without giving up your seat or purchases.

### Keyboard and mouse

Click to capture the pointer. Move with **WASD**, look with the mouse or arrow keys, tag with left click or **F** and focus with right click. **B** buys gear, **1/2** switch equipment, **R** reloads and **E** links. Hold **Shift** to walk quietly or **C** to crouch. **Space** jumps. Press **Y** in live solo rounds or Explore to change views. Hold **Tab** for scores. **Esc** opens the match menu. Solo play pauses, LAN play continues.

### Private LAN

Stop the local server and run `npm run lan` on one Mac. Open localhost on that Mac. Friends on the same private network use the printed local address. Choose **Private LAN** and the same arena on all devices. The first player sets the map and bot level. Bots fill empty seats. New arrivals during live play enter at the next buy phase. Plain HTTP guest addresses use keyboard and mouse.

For a co-op story, use **Explore → Explore together** on the LAN host. Share the full link from inside the game. The [guest helper](../launcher/guest/HOW%20TO%20PLAY.txt) runs a local client on another Apple Silicon Mac so each player can use a camera. A direct Wi-Fi link works for keyboard play. Each world holds up to four explorers. Progress belongs to that group until the last player leaves. Solo saves are independent.

## Find the power stations

Follow the lightning bolt on the radar. Stand by the panel and hold **E** or your free hand on the opposite shoulder for 1.2 seconds. Only one charge is available per round. Either team can use the field for 20 seconds.

- **Aphelion** has the Hull Rail lift by the west stairs. Jump on the cyan pad and move west in the air to land on the upper catwalk.
- **Seattle** has the Relay capacitor outside the club near B. Activation fills your reserves and opens the Arcade passage for the rest of the round. Reload inside the pink field for double speed.

- **San Francisco** has shore power at the substation and **UW Quad** has a pavilion generator. Both restore reserves and speed up reloads in the charged field.

## Explore

Choose **Explore**. Walk up to each recorder or point and shoot. Your wrist and the trail point toward the next turn, including stairs. The camera starts in follow view. Wave your free hand above your eyes or press **Y** to switch between views. Focus to look down the sights. Hold the free hand on your opposite shoulder, or hold **E**, to board a scenic ride. Repeat the gesture to return early. After finding all 16 recordings in a solo world, return to the start to race your best time.

| World | Places to look for | Ride |
| --- | --- | --- |
| [UW Quad](http://localhost:4783/?mode=explore&arena=quad) | Cherry walk, Suzzallo reading room, glasshouse canopy and rowing docks | Petal drift |
| [Seattle](http://localhost:4783/?mode=explore&arena=ridge) | Waterfront carousel, market, western pier and Kobe Terrace | Monorail |
| [San Francisco](http://localhost:4783/?mode=explore&arena=bay) | Ferry decks, Signal House and the Lombard switchbacks | Seaplane |
| [Aphelion](http://localhost:4783/?mode=explore&arena=cape) | Tern shuttle, airlocks and forward observatory | Kestrel flyby |

The layouts are original playable interpretations of each setting. The festival campus and city neighborhoods are fictional.

**Free roam** opens [Port Meridian](http://localhost:4783/roam.html). Walk straight to Iri to begin. Use **E** to talk, **1/2** to answer, **M** for the chart and **J** for the journal. Shift runs in this mode. **C** recalibrates the camera. Progress saves in this browser, and starting over requires confirmation.

## Local data and checks

The browser runs the bundled MediaPipe pose, hand and eye tracking in local workers. It neither records nor uploads camera frames. The host receives conventional match input. Shared exploration exchanges in-world scout positions, orientations, activity and recovery flags. Body landmarks remain on each Mac. Preferences, discovery flags and Free roam saves stay in local browser storage. LAN reconnect tokens use session storage.

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. With the local server running, `npm run test:browser` checks the four tactical arenas and `node tests/game.browser.mjs` checks Free roam. `node tests/lan.browser.mjs` opens two clients against an isolated loopback host. Run browser checks one at a time.

Optional model integration checks use Chrome’s fake camera and FFmpeg. Run `TACTICAL=1 node tests/fixture.browser.mjs`, then omit the variable for Free roam. The test downloads a checksum-pinned, public Google MediaPipe sample once. It never opens the physical camera. Normal play requires no downloads. MediaPipe and font notices ship beside their files.

The game uses the team's own local tactical simulation and original arenas, characters, spacecraft and audio. Rendering research included the [Afterlight developer notes](https://developers.openai.com/blog/building-afterlight-with-astra), [Black Rain creator post](https://x.com/TokenGremlin/status/2131546330287784256), [Three.js environment filtering](https://threejs.org/docs/pages/PMREMGenerator.html) and [planar reflection documentation](https://threejs.org/docs/pages/Reflector.html).

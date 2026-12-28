# Changelog

## 0.20.4 — 2026-12-27

### Fixed

- In Safari on iPhone, tap Full screen or double-tap the middle of the picture to open the native video player. If the browser blocks fullscreen, the player expands to fill the tab.
- On phones, the main playback controls stay within reach around screen cutouts and the home indicator, even in landscape.
- In Multiview, expand one game with its sound and return to the same lineup. Compact layout buttons leave more room for the games.

## 0.20.3 — 2026-12-20

### Changed

- Web Search shows what’s on and what starts in the next hour. Browse by category or find programs that run 30 minutes or less.
- Selecting an upcoming show or game on Home opens that airing directly.

### Fixed

- Web Search keeps separate matchups and replays distinct, labels episodes, and clears old results as you type.
- Recording controls check the selected station and airing. Conflicts open Schedule, and failed recording changes show an error in the program details.

## 0.20.2 — 2026-12-19

### Changed

- Home fits small guide pictures and full-width backdrops to the screen. Programs without a picture get a design based on the event, series, episode or station. No image service is required.
- The server reuses a series picture across episodes and can keep showing a recent copy if the guide provider is unavailable.
- XMLTV program pictures can include backdrops, posters and stills. Large artwork can reach 1920 pixels wide.

### Fixed

- Web Home checks the current program and score preference before showing a channel preview.
- The optional movie and series lookup skips ambiguous matches. Hide scores recognizes more languages in recording categories.
- Web Home keeps simultaneous games with different game IDs apart and shows a live game once when two stations start coverage at different times.

## 0.20.1 — 2026-12-19

### Fixed

- Schedule and Activity tell you when an update fails, keep the last results and let you try again. An unavailable recording link takes you back to Recordings.
- Sports explains when a team change fails. Search and Backups let you retry without leaving the page.
- On the web, search for a channel with a single digit. Recordings and playback show hours for long programs.

### Changed

- For You leads with the teams when the guide supplies a matchup. Sports labels the button for recording one game.
- On phones, the Library, Storage and cleanup controls have larger touch targets. Settings counts the tuners in each box, excludes retired devices and shows how many channels appear in the guide when that differs from the lineup.

## 0.20.0 — 2026-12-19

### Fixed

- Whole-Home Sync checks fresh playback times from every participating screen before saying they are in sync. Older screens can still watch, with their timing shown as unavailable. A late screen can ask for one bounded adjustment when both screens have enough video buffered.
- Setup distinguishes a missing signal reading from poor reception. You can check the antenna again without repeating setup.
- The web guide shows one Live badge per program. Watch side by side opens multiview. Watch together links playback controls.

### Added

- See which screen is playing separately and choose Sync screens from the web player. A personal pause or rewind stays local.
- Pick a day and time on the phone guide. When a channel has no listing, an administrator can open its guide match from the program sheet.
- Connect another screen from the last step of setup and give this browser a room name.

## 0.19.6 — 2026-11-23

### Fixed

- Server: a screen that keeps failing to line up can no longer drag its room away from live. Each time such a screen gave up it asked the room back to itself, and an Apple TV that tried every five minutes took its room 90 seconds behind the house's other TV over one evening. A room now follows a screen no further than 22.5 seconds behind real time.
- Web: the guide no longer shows its floating Now button for the first minute or so of every half-hour, when the guide is already on now and the button went nowhere.

### Changed

- Server: each sync report in the log carries the first eight characters of the screen's id, so two screens with the same name can be told apart.

## 0.19.5 — 2026-11-22

### Fixed

- Server: a converted channel no longer smears when the picture gets busy. A channel the server converts for a device (a 1080i or 720p MPEG-2 station on an Apple TV, iPhone, or browser) had one fixed rate, 14 Mb/s for 1080i, so a crowd shot or a wide shot of the field in motion got a third of what it takes and lost the grass, faces, and jersey names, while a quiet shot got more than it could show. On a GPU whose driver can spend by need (Intel's can; the server checks at startup) the full-size picture now does: a busy picture takes up to 42 Mb/s and a quiet one about 12. A game takes more data while play is on (about 20 Mb/s where it took 14) and less in the breaks (about 6). Measured on a 1080i football game against the same frames kept whole, the crowd shots went from 34 dB to 37 and the quiet ones stayed at 45. A recording converted before this is converted again the next time it plays. Sizes chosen to save data (720p and smaller), multiview tiles, Adaptive quality, and other encoders keep their rates. `BROADWAVE_PEAK=0` keeps the old fixed rate, for a home network that can't carry the busy pictures.

## 0.19.4 — 2026-11-16

### Fixed

- Server: a finished sound check no longer leaves its process listed for the next start to stop, which could have stopped an unrelated process that later got the same number.

## 0.19.3 — 2026-11-15

### Fixed

- Server: an ATSC 3.0 channel with two languages no longer plays the wrong one as its main sound after its station fixes its labels. While the channel plays, the server compares both tracks with the station's regular broadcast, and the one that sounds like its main plays as the main sound. It checks again when a new program starts and when the station changes back. It takes a tuner for this only when two are free and nothing is recording or about to, and hands it back at once when a viewer or recording needs it. With no clear answer, the last choice stays. Activity says when the main sound changed. On 2026-11-15 a game played its Spanish commentary as the main sound, because a swap set two weeks earlier for a station that had its labels the wrong way round stayed on after the station fixed them.
- Server: a recording of a channel with two languages plays the one that was the main sound while it recorded, not whichever the file lists first. Recordings from before keep playing as they did.
- Server: `soundSwapped` set on `PATCH /api/v1/channels/{id}` changes the sound of a channel that is playing at once, instead of on the next watch.

### Added

- API: `/channels` says when a channel's main sound was last settled and how (`soundCheckedAt`, `soundCheckedBy`: `twin` or `hand`).
- Diagnostics: `soundChecks` says, for each ATSC 3.0 channel playing, what its sound check is doing or why it is waiting (no free tuner, one language, no regular broadcast), and the server log says the same when it changes.

## 0.19.2 — 2026-11-15

### Added

- Unraid: Broadwave is in Community Applications. Search for it in the Apps tab.

### Fixed

- Web: Windows High Contrast shows the chosen tab, chip, and choice, progress bars, the guide's boxes, and the on-air line.
- Web: a phone says when the server can't be reached, above the tab bar.
- Web: a phone on its side keeps the guide's controls on one row and a shorter tab bar.
- Web: type sizes follow the browser's font size on a phone and a desktop too.
- Web: in a TV browser narrower than 1280 px every tab fits without scrolling.

## 0.19.1 — 2026-11-15

### Added

- Web: Sound delay (Settings › Playback). A screen whose sound comes through a soundbar or receiver and lands late can play up to 300 ms ahead of the room, so every room hears the same moment. It is kept on the device and never moves the other screens.

### Fixed

- Server: a channel that never shows a picture (a sound-only service) no longer uses up its frequency's still sweep tunes for the day. Before, every channel on that frequency, the station's main one included, had no still for about 15 hours a day. Programs that start on the quarter hour no longer do the same, and no frequency is swept more than twice an hour.
- Server: web captions stay on time after a reception gap leaves the live window. The playlist now counts breaks that have left it (`EXT-X-DISCONTINUITY-SEQUENCE`).
- Server: a channel showing a slate that changes every second or few no longer marks a break in the playlist at every picture.
- Server: a playlist request that lands as an encode restarts no longer gives the new encode's first segment the old one's date.
- Server: a game recorded from up to two minutes after its listed start still gets a poster from before the score is on screen.
- Install script: an update keeps the old container's user. A server that ran as root used to come back as your user and then fail to record into the show folders it had made. The script also names any other folder the old container mounted that the new one doesn't.
- Server: an encode that crashes and restarts keeps the same dates on the same broadcast frames. A restarted encode with no other encode of the channel beside it was dated about 4 s off, and lined-up screens paused or landed apart.
- Server: when 1 to 10 s of the broadcast go missing (a reception loss), the segment ends where its pictures end and the playlist marks a break, with the dates still on the broadcast clock. The segment's length used to cover the hole while its parts did not, and a tuner silence of 5 to 10 s was counted twice.
- Server: a segment first listed while still open keeps the broadcast clock when it closes.
- Web: a page that can't load because the server went away says so and keeps the tab bar, then loads by itself when the server is back. The whole app used to go blank and stay blank.
- Web: in a TV browser that reports 960 or 1280 px wide, the tabs no longer sit on top of each other, and the 10-foot type scales with the width.
- Web: keyboard focus shows in Windows High Contrast.
- Web: installed on an iPhone or iPad, pages no longer sit under the status bar or the notch.
- Web: on a 320 px phone, a long channel name in the guide is cut instead of running under the title, a long title on Home stops at three lines, the multiview bar wraps, Settings labels no longer break mid-word, and Setup's address field and the tuner settings stay inside their cards. A phone on its side shows two guide rows instead of one.
- Web: a recording with no picture shows its channel number instead of an empty box.

## 0.19.0 — 2026-11-15

### Added

- Install: one command installs Broadwave on a Linux Docker host, and running it again updates it (`scripts/install.sh`). It checks Docker, the time zone, your user, graphics, and the port, holds off while a tuner is in use or a recording is near, and puts the old container back when a new one doesn't start. `--dry-run` shows each command first.
- Unraid: the template is ready for Community Applications, with graphics as its own optional entry.
- Server: a recording's poster comes at full width (`/media/poster/{id}?w=1280` or `1920`). A game whose score is hidden gets a picture from around its listed start instead of one that may show the scoreboard.
- Server: `/frames` says when a channel's still is from the program before the one on now (`earlier`), so an app doesn't show it as this program's picture.

### Fixed

- Server: screens on different pictures of one channel stay together through a long game. The dates on a copied picture and an encoded one crept apart by about 40 ms an hour, enough to hear between rooms by the end of a game.
- Server: a channel that stays tuned for more than an hour no longer steps its dates onto the wall clock once an hour, which made lined-up screens pause or jump.
- Server: stills of SD channels have the picture's shape. They came back at the stored size, too tall.
- Server: the channels a viewer is likely to open have a fresh still: a game, a live show, or a new episode on now first, then favorites, then each station's main channel, and again shortly after a new program starts. A recording on one tuner box no longer stops stills on another, a channel just watched keeps its still for 45 minutes, and both halves of a paired channel share one still.
- Server: a still grabbed on a fade or a slate no longer replaces the picture before it.

## 0.18.2 — 2026-11-14

### Fixed

- Server: a recording's poster is a picture from the show. It was the frame 2 s in, which on a recording that starts in a break was often an ad's flat end card, so the card showed one blank colour. The poster is now the first of a few frames 10% to 60% through (out of known breaks) that has a scene in it, a recording with only flat frames gets no poster until it is looked at again, and posters made before are made again once.
- Server: a staging server closes, as interrupted, a recording the last run left in progress, as a normal start always did, and Stop closes a recording nothing is writing instead of answering ok and leaving it. Such a recording could be neither stopped nor deleted. Its file is kept as it is.

## 0.18.1 — 2026-11-14

### Fixed

- Server: the next show on a channel that is already recording starts on time as its own recording. The next episode in the last one's padding, the show after a game that ran long, or the next airing after a late retry of the last one was taken for the recording already on and never recorded without a buffer. Pressing Record on a show already recording, by a pass or for a different length, moves its end instead of making a second file.
- Server: after a restart, two shows of one title cut on one channel (a game that ran long and the game after it) are both resumed.
- Web: with two recordings on a channel, the guide, the player, and Home show and stop the one for the program on screen.
- Server: an ATSC 3.0 recording whose file stops taking writes (a full disk, a share that went away) fails at once and lets its tuner go, so it is tried again. It used to stay recording, hold the tuner, and end complete with nothing written. A failed last flush to a share fails it too.
- Server: playlists no longer stall while a recording starts or ends on a slow share. A recording that can't start is marked failed even when the screen that asked has gone.
- Server: going back before a resume point no longer answers "not ready" for good when a fill encode stalls or keeps dying. A stalled one is replaced while the player waits, and three deaths in a row give up with "not found".
- Server: What's on now (`GET /api/v1/now`) opens on a device paired with Watch access.
- Server: the pairing rate limit forgets addresses once their window passes.
- Server: an ATSC 3.0 channel whose sound can't be copied starts its next encode with the sound converted, instead of failing once on every tune.
- Server: a reopen the tuner doesn't answer says "the tuner didn't answer in 5 s", once per silence, instead of "context canceled" on every try.

## 0.18.0 — 2026-11-07

### Added

- Server: a skipped airing can be taken back (`POST /api/v1/schedule/unskip`), and recording it again by any route takes the skip back.
- Server: a scheduled recording that can't start says so. Upcoming shows that it's waiting for a tuner and why, Activity notes it once, and an airing that never got a tuner leaves a failed recording that says what happened. The retry keeps going for the whole airing, and past the start only takes a free tuner, never one a viewer is using.
- Server: `GET /api/v1/channels/{id}/reception` answers on a paired device with Watch access, so a TV with that access can recover from a stall by itself.
- Apple TV, iPhone, and iPad: refused recordings, favorites, and channel changes show the server's own words. A stopped channel names itself and puts Try again under the remote. Diagnostics tell "nothing wrong" apart from "couldn't check". A bad link says so and leaves what's playing alone.
- Apple TV: Hidden channels in Settings brings back a channel someone hid. Recording rules can be stopped, and single airings skipped, from Upcoming. A game card can record every game for a team. First run explains an empty guide, an incompatible server, and a server with no tuner, and setup fits the screen.
- Apple TV: hold Select to go back to the last channel, a channel you rest on in the guide starts faster, Start over is one press after tuning in late, game alerts show over the player, and leaving a paused or rewound channel asks first.

### Changed

- Server: playing a recording no longer makes a whole copy of it. The copy stops about 30 seconds after the last request and carries on when a viewer comes back, and old copies are cleared after a day or when they take too much space. A recording the GPU can't start plays on the processor.
- Server: the plan counts tuners by frequency, so channels sharing a frequency no longer show as conflicts. Upcoming no longer promises an airing that's already on and won't start, and stops saying waiting once the airing ends.
- Server: sync reports no longer fill the log at Info; a summary is kept.
- Apple TV: leaving the Live Guide stops a channel that was playing in it. Opening a recording ends the channel, and Back returns to the card it came from. Back, focus, and multiview land where a viewer expects throughout the guide, recordings, and setup. Settings use sentence case, Reduce Motion calms the TV's motion, and Playback details speak plainly.

### Fixed

- Server: going back before the point a recording was resumed from plays the picture. It was black and silent until the resume point.
- Server: a recording goes in the season folder the show already has (`Season 2` and `Season 02` are the same season), and deleting a recording stops its break scan and removes the folder it emptied.
- Server: a resumed recording starts on a whole picture.

## 0.17.2 — 2026-11-01

### Added

- Server: a channel whose station labels its two languages the wrong way round can be set to swap them (`soundSwapped` on `PATCH /api/v1/channels/{id}`). Its second-language track then plays as the main sound on every screen, and both tracks carry the language they really are. One ATSC 3.0 station sent its Spanish commentary as English and its English as Spanish.

## 0.17.1 — 2026-11-01

### Added

- Server: DVB-T, T2, and C tuners (Europe, Australia) get a guide from the broadcast with no internet, as antenna tuners in North America already do. The listing scan tunes them again and reads each multiplex's own listings: titles, descriptions, and categories, for the channels on it and the ones it lists for other multiplexes. A downloaded guide still comes first.

### Fixed

- Apple TV, iPhone, and iPad: an ATSC 3.0 channel's tile shares its 1.0 twin's station color, so it reads as one of that station's channels.
- Apple TV, iPhone, and iPad: a picture that stops on an HDHomeRun emulator says to check that its app is running, not that a tuner is on.

- Server: listings from the broadcast keep arriving while a channel stays tuned. They stopped once a tune had sent about 256 KB of them, and a read that split a packet in two lost the guide packets around it.
- Web: live TV paused from picture in picture, a media key, headphones, or the system's controls stays paused. Whole-Home Sync played it again within a quarter second; such a pause now lets sync go for the visit, as the player's own Pause does, and play, skip back, and skip ahead from those places work the same as the player's buttons.
- Web: two quick Forward 30 presses in a recording land where the second one says; the spots they saved could arrive out of order.
- Web: a seek in a recording from media keys, the lock screen, or the browser's own controls plays from that spot, instead of sliding to where the current encode starts.
- Web: "New … found" and game notices sit under the update and time zone notices instead of covering their words.
- Web: moving a recording rule up or down no longer snaps the rows back for a moment, losing the focused button, when another change to the schedule arrives while the new order is being saved.
- Server: an HEVC channel at 25 or 50 Hz (DVB-T2) keeps its own clock. Its small pictures played at 29.97.
- Server: a 25 or 50 Hz channel plays at its own rate from its first tune, the adaptive ladder included. That tune ran at 59.94, and the ladder kept it until it restarted.
- Server: an HLS playlist channel at 25 or 50 Hz (most IPTV outside North America) keeps its own clock. Its rate is read beside the first picture and kept for the next tune; it played at 59.94.
- Diagnostics: an HDHomeRun emulator (Threadfin, xTeVe, Dispatcharr) shows its tuner count and how many this server has open, and says it reports no tuner status. It was missing from Tuners, or listed as a tuner that did not answer, and alone it showed a status error.
- Player: a picture that stops on an HDHomeRun emulator no longer says the tuner did not answer while the emulator is up. When the emulator is down, it says to check that its app is running, not that a tuner is on.
- Server: a picture that moved to the processor after its GPU encode failed stays there for the rest of the tune. A later change to the picture (film, sound, frame rate) restarted it on the GPU that had just failed, and a change that needed nothing restarted it anyway.

## 0.17.0 — 2026-10-31

### Added

- Server: HDHomeRun emulators play. Threadfin, xTeVe, Antennas, ErsatzTV, and Dispatcharr have no tuner status, so every watch failed with "This tuner did not answer". Their channels now open from the lineup, as many at once as the emulator lists tuners, and a slow emulator never holds up other screens.
- Server: 25 and 50 Hz broadcasts (Europe, Australia, DVB, most IPTV) keep their own clock. The frame rate is read from the picture and kept per channel; full pictures play at 50 and small ones at 25, where they were stretched to 59.94 and repeated every fifth picture. A multiview of 50 Hz channels runs at 50.
- Apple TV: Page Up and Page Down (the Control Center remote's channel buttons, and TV remotes through HDMI) move the guide a screen of channels, and the remote's Guide button opens the guide.
- Apple TV: the guide's day menu jumps 2 hours later, to tonight, and to the coming days at the same time of day, and the time ruler names the day when it isn't today.
- iPhone and iPad: a Now button brings the guide back to the current time.

### Changed

- Apple TV, iPhone, and iPad: every channel in the guide has a tile: its logo on a plate that suits it, or its name on its station's color when there is no logo. Program cells are words only; the small pictures that showed on some programs and not others are gone, and program art sits in the guide's header. Cells use larger type on Apple TV, and a program on now is shaded the same on every channel, with the category shown as a thin bar.
- Apple TV: the focused program or channel turns light with dark words, so it reads from across the room.
- Apple TV: Up and Down keep the time you are on, landing on whatever airs then on the next channel instead of jumping to the nearest show's start. Holding Down speeds up after a moment.
- Apple TV: Left on the first show on screen goes back half an hour at a time until the guide is on now, then to the channel column.
- Apple TV: Back in the guide comes to now on the channel you are on first, then to the first channel, then to the tab bar.
- Apple TV: the station index groups a lineup numbered without dots (cable, DVB, playlists) into blocks of numbers or letters, so a thousand channels are a short list.
- Server: the listing scan tunes antenna tuners only. It held a playlist's stream, often the provider's only one, and cable and DVB tuners, for 40 seconds a channel.
- Server: a source that won't open says what to check (the address and port, the path, or the folder's permissions) instead of "Something went wrong".
- Setup outside North America no longer looks for ABC, CBS, FOX, and NBC.

### Fixed

- Apple TV, iPhone, and iPad: channel logos show. They never loaded in the guide's channel column or header.
- Server: a cable or DVB tuner's first tune no longer waits out a 4-second ceiling; the probe only recognised an ATSC lock.
- Server: failover takes the same station on another tuner, not any channel with the same number on another source.
- Server: an XMLTV guide in Latin-1 or Windows-1252 loads, and a programme listed in several languages keeps its main title.
- Server: a tuner address can be pasted as a link, with a path (Dispatcharr's /hdhr), or as an IPv6 address.
- Server: playlist channel names keep their commas, and a playlist starting with a byte order mark keeps its guide link.
- Web: opening Broadwave behind a reverse proxy at a path (example.com/broadwave) says it needs a name of its own instead of showing a blank page.
- iPhone, iPad, and Apple TV: a server address typed as a bare IPv6 address connects.
- Apple TV: the guide's now time shows in the ruler for the first minutes of each half hour.

## 0.16.4 — 2026-10-31

### Fixed

- Server: deleting a recording while it plays stops its playback first. The playback kept running on the deleted file, and on an Unraid user share the open file left the show's empty folders behind, where Plex or Jellyfin could see them.

## 0.16.3 — 2026-10-30

### Added

- Apple TV: a station index in the guide. Left from the channel column lists every channel number once (2.1 CBS, 4.1 NBC, 7.1 ABC, …); the guide follows as you move down it, and Select lands on that station. A hundred channels no longer take a hundred presses.

### Changed

- Apple TV: pages stay put while you move along the tab bar, and Down lands on each page's first item: For You's Watch, the first game on Sports, Open the guide on an empty Recordings.
- Apple TV: Sports says "No games today" in its title line, and the note about how far listings reach sits under the games.
- Apple TV: notices about a new tuner, server, or screen stay on the phone and web, where they are set up, instead of covering the TV's tab bar.
- Server: the log keeps to news. The line each tune wrote about its picture's scan type is a debug line; it was most of the log on a server whose guide pictures refresh in the background.

### Fixed

- Apple TV: changing channel with Up or Down shows the new picture, not the playback bar. A screen alone on a channel paused a moment to line up with nobody, and the player brought its whole bar up for the pause. Screens sharing a channel still line up.
- Apple TV: Up from a show on the guide's first row reaches the Now and channel menus, then the tab bar. It stayed on the row.
- Apple TV: the tab bar no longer stops at Sports; Sports pulled the remote into its first game as the bar passed it.
- Apple TV: holding Select on a show that is on now opens its details; it also started the channel over them.
- Apple TV: game cards on For You show both teams.
- Web on a TV: the search field opens with its focus ring every time; now and then it had focus and no ring.
- Apple TV: the guide stays on whole rows after a show's details close.
- Server: the guide scan tunes a station that is off the air once, not once for each of its channels, and logs it as information rather than an error.
- Server: the background refresh of the guide's pictures finishes its pass. It kept trying a tuner that was retired or had stopped answering, never finished, and so tuned the lineup round and round all day. Channels carried by two tuners are refreshed once.
- Server: `/server` counts the tuners that answer and are not retired, as the recording plan does; a retired tuner made apps think there were more.
- Server: Bonjour advertises the house network's addresses only, under the server's own name. It also listed Docker's and virtual machines' bridge addresses under the machine's name, and a TV could try one of those first.
- Server: a new screen, tuner, or server in the house is announced once. Every restart forgot the house, and a TV whose id changes came back as new each time.

## 0.16.2 — 2026-10-29

### Changed

- Web: the guide names a station by its call sign without the feed suffix ("KRVTDT1", "WRVT-DT", and "KRVT-HD" read "KRVT"), in a wider channel column, and Now starts the grid at the current half-hour.
- Web: Home is called For You, as on Apple TV.
- Web: a show's sheet sits above the phone tab bar and is solid. The channel's star sits by the channel, Record a time is offered where the guide lists nothing, and First aired reads as a date.
- Web: the player's icon buttons show their names on hover and keyboard focus, the bar ends at Live when you're live, and a screen alone on a channel says Sync on instead of Syncing.
- Web: Schedule's activity shows recordings; guide updates and devices found are behind a button.
- Sync: a channel one screen is watching lines up 0.5 s behind it instead of 2.5 s, so an Apple TV or iPhone starts a channel without a 2.5 s pause. With two or more screens the room keeps 2.5 s.

### Fixed

- Web: a tuner that has stopped answering can be removed from the notice on Home.
- Sports: a show visiting a place ("Collection at Historical Society, City, ST") is no longer listed as a game with two teams to follow; a show on two channels at once is one row; long names stay inside the game card.

## 0.16.1 — 2026-10-25

### Fixed

- Live TV no longer switches to a channel's second-language sound (Spanish commentary on a game, for example): the server always plays the main track it picked, by its stream number, not the first sound ffmpeg happens to list.

## 0.16.0 — 2026-10-25

### Added

- Apple TV: a new guide. The top shows the show you're on in large: a live picture of the channel, the title, episode, description, time left, badges (NEW, LIVE, HD, 4K, 5.1, CC, 3.0), the score for a game, and what's next. After Back from the player, the channel keeps playing in that picture.
- Apple TV and iPhone/iPad: record a channel at a set time, once or on chosen days.
- Apple TV and iPhone/iPad: Search lists matching channels first; typing 5.1 or a network finds the channel even without listings.
- Apple TV and iPhone/iPad: Record can be undone for a few seconds, and Stop asks first.
- Search: a Channels row comes first when you type a channel number ("5.1", "5-1"), a name, a call sign, or a network ("pbs"), even before the guide has listings. It shows what is on now; choosing it starts watching. The guide's search field also finds a channel by "4-1", by its ATSC 3.0 twin's number, or by its network.
- Server: channels name more networks from the name they broadcast ("FOX 5", "NBC4", "PBS", "UNIVSN", "TELEMUN") and from listings, including PBS, CW, MyNetworkTV, ION, Univision, Telemundo, UniMás, and in Canada CBC, Radio-Canada, CTV, CTV 2, Global, Citytv, TVO, Télé-Québec, TVA, and Noovo, so voice and search find them anywhere.
- Server: `/server` reports the server's time zone, whether it is a real zone, its UTC offset, and its country (from `TZ`, or `BROADWAVE_COUNTRY=US|CA`).
- Web: an admin sees one line when the server's time zone is mistyped, missing, or hours away from the browser's, with the `TZ` to set.
- Sports: women's college basketball, FCS football, Liga MX, and IndyCar scores; college boards ask for every Division I game, not only ranked ones.
- Server: timed recordings. Record a channel from a start time for a set number of minutes, once on a date or on the weekdays you pick, whether or not the guide lists anything then. They plan with the other recordings: tuner conflicts, priority, padding, retries, resume after a restart, keep and limit rules, and Skip all apply.
- Server: times stay on the server's clock across daylight saving changes; a 10:00 PM recording stays at 10:00 PM. A time the spring change skips starts an hour later.
- Server: when the guide later lists a show at that time, the recording takes its title and details; a name you gave it wins.
- API: `POST /passes` with `kind: "manual"`, `channelId`, `timeStart`, `duration`, and `date` or `days`; the same fields in `PATCH /passes/{id}` and `POST /passes/preview`. Planned items carry `manual`, and `POST /schedule/skip` takes `passId` to skip one time.
- Web: Record a time on the Schedule page, and from a channel's sheet in the guide (tap a channel with no listings to open it): channel, date or days, start, length (30 min to 2 hours, or custom), with the plan and conflicts shown before you save.
- Restoring a backup brings back channel favorites, names, and hidden channels, recordings, paired devices, and followed teams, not only settings and passes. Recordings that moved are followed, and recordings in the folder that the backup didn't have are added.
- Recordings found in the recordings folder (with the .json the server writes beside each) can be added back to the catalog: `POST /api/v1/recordings/import`.
- Releases include ready-to-run server downloads for Linux (x86 and ARM), macOS, and Windows, with checksums. Without Docker, install ffmpeg 6.1 or newer.
- Install notes for Synology, QNAP, TrueNAS SCALE, and Raspberry Pi; the Compose file starts on machines without Intel or AMD graphics (hardware transcoding is one uncommented line).
- The update notice says how to update this server (Unraid, Docker, or the download).
- Web: setup's Ready step offers to get listings when none loaded: sign in to Schedules Direct and pick your lineup by ZIP or postal code (US and Canada), or paste an XMLTV link. It says what each is, loads the listings right away, and says plainly why when one does not work.
- Web: Settings › Guide lists where listings come from, when each last loaded, and its last error, and picks a Schedules Direct lineup by ZIP or postal code instead of a typed lineup id.
- Web: the Ready step shows the server's time zone, and how to set `TZ` when it is not the zone you are in.
- Web: Settings › Recording and storage › Find recordings in the folder adds recordings already in the recordings folder back to the list, and says how many it found.
- Web: the Pair screen tells an owner who is locked out how to get back in (`BROADWAVE_RESET_SIGNIN=1`), with a link to the steps.
- Docs: a short Set up a server page, for people who installed an app first.
- Server: idle tuners keep a recent picture of every channel for the guide. One tuner at a time tunes each frequency nobody is on (favorites first, then guide order, 20 s apart), grabs every channel on it, and lets go at once. It runs only while nothing on that tuner is watched, recorded, or warm, no recording starts within 3 minutes, and the tuner reports two free; a watch, recording, or guess stops it before it tunes. Settings › Playback › Fresh channel pictures (or `BROADWAVE_STILL_SWEEP=0`) turns it off. `/frames` marks these stills `sweep: true` and lists them for 45 minutes.
- API: listings carry `cc` (closed captions), `video` (sd, hd, uhd), and `audio` (mono, stereo, surround) when the guide says so: from XMLTV and SiliconDust (`<video><quality>`, `<audio><stereo>`, teletext `<subtitles>`), Schedules Direct's per-airing video and audio properties, and the broadcast guide's caption service. In `/airings` (also `?fields=grid`) and `/now`.
- API: `/channels` carries what the last tune read: `captions` (the stream names a caption service), `audio` (the main sound's layout), and `signal` (quality and strength in percent, and when).

### Changed

- Apple TV and iPhone/iPad: the guide moves much faster (a press answers in about 25 ms on Apple TV; iPad scrolling no longer stutters), and opening the app reaches the guide sooner.
- Apple TV: changing channel no longer brings up the control bar, shows the new channel at once, and channel up and down are kept ready, so they start in about a second.
- Apple TV: Back in the guide first returns to now; the first screen offers the demo and a link to set up a server.
- Setup stars Canada's main networks too, and says it couldn't tell which channels are ABC, CBS, FOX, or NBC instead of saying the lineup has none.
- Web: Tonight and the day buttons start at 7 PM in the Central and Mountain time zones (8 PM elsewhere).
- Recording a sports show that isn't matched to a live score keeps going 30 minutes (basketball, hockey, soccer), an hour (football, baseball), or 90 minutes (golf, racing, tennis) past the listing; talk shows end on time.
- Free channels: Samsung TV Plus asks for Canada's channels on a server in Canada.
- Web: the Schedule page calls passes "Recording rules", and each one says what it is: Series, One time, Timed, or Games. One-time recordings show their channel, so two of the same show tell apart.
- Web: a recording that is running shows once in Coming up, not again as the airing it is recording.
- Server: guide sources are combined channel by channel. The most detailed source keeps the hours they share, and a longer source fills the days after a shorter one ends, so a Schedules Direct or XMLTV guide's two weeks are no longer cut to SiliconDust's two days.
- Server: Schedules Direct listings carry descriptions, episode titles, season and episode, genres, original air dates, new, live, premiere, and finale, ratings, and cast, plus channel logos and networks. New-only passes, sports detection, and favorites work for them. Antenna lineups match channels by their broadcast number.
- Server: each guide source keeps its own schedule. Schedules Direct and XMLTV links load once a day and right after their settings change, and a source that fails waits longer each time (30 minutes, up to 6 hours) instead of retrying every half hour forever. The one-hour limit on Refresh now applies only to SiliconDust.
- Web: a recording shows Play and Delete; Mark watched, Keep forever, Download, Rename file, and Add as a channel (was Make channel, now with a line on what it does) are under the ⋯ button.
- Web: Add free channels is now Free streaming channels (FastChannels), says FastChannels is a separate app, and says it is looking while it looks.
- Web: Settings › About shows one version, the server's; the web app is part of it.
- Web: Settings › Devices says which device this browser is signed in as instead of offering to pair it again, and warns before you revoke this browser or the only admin device.
- Privacy policy: says what the secure name sends to the Wolfe Up service (the server's key, its random id, and its home network addresses; nothing you watch) and what Sign in with Cloudflare does in your own Cloudflare account. The web app's About, Check for updates, and Cloudflare card say the same in a line.
- Docs: README and Support say how to get the apps (App Store soon, the web app now) and put Sign in with Cloudflare first and Tailscale second for away from home; Away from home lists its three ways and uses the Settings section's real name; First run matches the setup screens.
- Multiview and the channel picker name every channel holding a tuner the same way, by number and name ("4.1 KBWV and 5.1 WTST are on"), instead of mixing names and numbers.
- Channel up and channel down are both ready ahead: the server keeps two guesses at the next channel instead of one (a picture on a frequency already tuned, or a tune while a tuner stays free after it). The oldest guess is the first to go, for a new guess or for a watch or recording that needs its tuner. The web player warms both.

### Fixed

- Apple TV and iPhone/iPad: banners no longer push the screen down; offline pages say they can't reach the server and offer Try again; the largest text sizes no longer cut off titles.
- Apple TV: a channel picked as the player opened sometimes never started.
- Live: a channel that sends a second keyframe partway into a group (some ATSC 3.0 HEVC stations do, every minute or so) no longer puts a short part in the middle of a low-latency segment. Apple TV, iPhone, and iPad players failed on that playlist and lost the picture.
- Multiview: the channel picker shows a channel already in the grid as on, instead of "Same tune as" another channel on its frequency.
- Server: a mistyped `TZ` (`America/Denvr`) no longer runs on UTC silently: the log warns at start and Diagnostics names it.
- Server: an ATSC 3.0 channel pairs with its 1.0 channel when the 1.0 channel is named by its brand ("FOX 5"), by a shared guide station, or by the tuner's 100-higher numbering, and never with a channel of another network.
- Guide: when two stations share a channel number (a home between two markets), each gets its own listings, matched by call sign.
- Diagnostics: "Your tuner stopped answering" no longer shows on an idle new server between two tuner checks; the guide line never lists more channels than the guide has; a tuner another device holds no longer reads "· ·".
- Search (web, iPhone, iPad, Apple TV): results rank by where the words are: the show's title, then the episode title, the channel's name or call sign, people, and category. Whole words beat word starts. Shows that only mention the words in their description are left out when anything matches better, and infomercials and shopping sink unless their title is what you typed. A channel number ("4.1" or "4-1") finds that channel and its ATSC 3.0 twin, not 41.1.
- Diagnostics: a recordings folder that isn't mounted or can't be written shows under Fix these.
- A recordings folder on a drive or share that isn't mounted is no longer made again on the boot disk: recording stops with "The recordings folder isn't there. Is the drive mounted?" The server leaves a `.broadwave-recordings` file in the folder to tell it apart from an empty mount point; keep it there.
- A recordings folder the server can't write to says "check PUID/PGID or the mount" instead of reporting a full disk.
- API: `POST /api/v1/recordings` with `minutes` records that many minutes from now, even over a longer listing. Without `minutes` it still records the whole show.
- A recording that resumes after a restart stops at its planned end, and shows one note about the restart.
- Playing a recording without captions no longer logs an error.
- Server: setup never stops because the guide did not load, and a Refresh where every source failed says why instead of answering with a server error.
- Server: XMLTV times without a space before the offset, or without seconds, are read. A link that gives no programs is reported ("The XMLTV link gave no programs") instead of quietly leaving the guide empty.
- Server: the guide keeps refreshing when the tuner could not be reached at start (after a power cut, with `HDHR_HOST` set).
- Web: an iPad (or any touch screen) gets the regular layout, not the TV one; the TV layout is for TV browsers, or `?layout=tv`, which this browser then remembers (`?layout=auto` forgets it).
- Web: the sync pill in the player says Waiting or Syncing until it is in sync, and Sync on when this is the only screen.
- Web and server: Settings › Integrations opened at localhost shows the server's home network address for other apps, not localhost.
- Web on a TV: Up from the page reaches a notice across the top (a new release, the server's time zone), and closing it with the remote puts the ring on the page instead of nowhere.
- Web on a TV: Recordings starts the remote on the newest recording, not on the All filter above it.
- Web on a TV: a key pressed while a page is still loading keeps its place; the page no longer pulls the ring back to its first button when its list arrives.
- Web on a TV: Down from the tabs goes into the page, not to the far end of a notice above it; Up from the page reaches the notice. Closing a notice with a pointer remote also keeps the ring on the page.
- Web: a channel that is slow to start says "Almost ready" instead of "Lining up with live" unless Line up automatically is on, as on the Apple apps.
- SD channels no longer show white dashes (closed caption data) along the top of the picture on the web, AirPlay, Cast, and multiview: an encode of a picture 576 lines or shorter drops its top four rows. A picture sent as broadcast is unchanged.
- Server: a channel that was playing or warmed a moment ago and is now off the air says "This channel isn't coming in" instead of "didn't start".
- Web: a switch or choice in Settings moves the moment you press it instead of after the server answers.
- Web: a show's page puts All recordings at the start of the line, not centered.
- Multiview: opening a mosaic of channels whose tiles were still running no longer lets their tuners go and tunes them again; on a slow server that retune could find every tuner busy.

## 0.15.1 — 2026-10-21

### Added

- Server: `BROADWAVE_RESET_SIGNIN=1` (or `-reset-signin`) turns device sign-in off at start, for a server whose admin devices are all lost.
- Web: Settings › About shows whether the secure name is on, and why not when it is off.
- Releases are published on GitHub with their notes, so the update notice finds them.
- Web: press / to search from any page; on the guide it goes to the guide's search field.

### Changed

- Apple TV: Back in the player goes to the guide with the channel still playing in its corner; Back again goes to the Apple TV home screen. With nothing playing, the first Back in the guide brings back the last channel once.
- Server: a reverse proxy at a public name (Nginx Proxy Manager, SWAG, Caddy, Traefik) now works like the Cloudflare tunnel: every request through it needs a paired device. A request by a public name, or that a proxy says came from outside the home network, counts as away from home. A device at home that opens a public name needs to be paired too; the server's address and `.local` name stay open, and so does a Tailscale MagicDNS name (`.ts.net`) or Tailscale Serve used from the tailnet. Tailscale Funnel needs a paired device.

### Fixed

- Apple TV: the server list starts on your server, not on the demo; with none found it starts on Enter an address and says what to check.
- Apple TV: the guide always opens on a channel, not on the Now button.
- Apple TV: Down in the player shows one overlay at a time, and Back leaves the player in one press.
- Apple TV: Info reads clearly over bright pictures; the time header's now mark no longer covers a time; card titles take two lines instead of being cut off.
- iPhone and iPad: Recordings keeps its Unwatched, Show and Sort choices; a recording's line reads "Today, 4:10 AM · 1h 15m"; pulling on Sports updates the scores; recording from Sports confirms at the bottom of the screen.
- Apple: the Home hero says Sports only over a real game.
- Web: the guide keeps its filter (Favorites, News, Sports…) when you leave it or reload.
- Web: Tomorrow and the other day buttons in the guide land where there are listings, not on an empty evening past the end of a short guide.
- Web: recordings play at the volume and mute you last chose, like live TV.
- Web: the search field has one focus ring around the whole field and a larger icon.
- Web: the guide's "Listings through" note starts at the visible edge after you scroll instead of being cut off, and a program you have nearly scrolled past no longer covers it.
- Web: keyboard focus rings are no longer cut off on the top tabs, the guide's filter buttons, and the Settings list on the TV layout.
- Device names with an apostrophe (like the default names of Apple devices) show correctly instead of as numbers.
- Setup says when it found no tuner, and puts Add by address and the likely reasons first.
- A guide with no listings says so and points to Settings › Guide; setup, Signal and labels fit playlist sources.
- Sports: sitcoms and dramas tagged with a sport, studio shows and wrestling are no longer shown as games, and an air date is never shown as a game's title.
- A server built from source no longer shows an update notice for an older release.
- A server in a bridged Docker container no longer asks for a secure name it can't serve.
- Quieter first-start log lines; the server's own browser is listed as This computer.
- Install docs: the apps are coming to the App Store; guide length is about 2 days free (14 with a listings plan); Compose asks for your time zone and defaults to user 1000; away from home leads with Sign in with Cloudflare.

## 0.15.0 — 2026-10-19

### Added

- Sign in with Cloudflare. In Settings, Devices and away from home, sign in, pick your domain and a name, and Broadwave makes the tunnel and the address itself. Pasting a tunnel token still works under Advanced. The tunnel's secret is kept outside the catalog, so it is not in backups.
- A secure name on the home network. Each server gets its own HTTPS address with a trusted certificate, with nothing to install; the apps use it when it answers and the plain address when it doesn't. `BROADWAVE_DIRECT=0` turns it off.
- Low-latency live TV on Apple devices over the secure name: about 4 seconds behind live, and channels start in about 1.5 seconds when the frequency is already tuned.
- Apple TV: Down opens a channel strip with live pictures; Back keeps the channel playing in a corner of the guide; the transport bar shows the program's timeline; Info leads with the program; search shows results as you type; Recordings are poster shelves; Sports shows games only; Settings is a list of sections; a live Top Shelf; commercial breaks as chapters.
- iPhone and iPad: pause, back 10 s, Start over, and a timeline with a LIVE mark on live TV; controls that hide themselves; iPad controls over the picture; the guide looks ahead to Tonight and Tomorrow; tap a row to watch; search by show while you type; Settings split into this device and the server; a mini player with the picture and play/pause; haptics.
- Web: tap shows the controls on a phone and swipes change channel; Settings is split into sections with a searchable lineup; search groups by show; a 10-foot TV layout; Record series records a show on any channel it airs.
- AirPlay and Google Cast play away from home with a short-lived link.

### Changed

- Channels you just watched come back in about a second: a tuner stays tuned 90 seconds after the last viewer leaves.
- Watching through the tunnel always uses adaptive quality.
- A channel with no signal says so in about 2 seconds the second time.
- Recordings cut short by a restart keep what they have and record the rest; a recording that fails partway tries again.
- A guide refresh writes every source at once, so a failing source can't empty the guide.
- Search reaches the whole guide, with up to six airings per show.
- Only tuners seen recently count when the schedule plans recordings.

### Fixed

- Channels that list a sound track but never send it now play the picture without sound instead of not playing at all.
- Multiview's second picture starts in about 4 seconds instead of 13.
- Swiping a player panel closed no longer changes the channel.
- A tune that makes room by stopping an idle mosaic no longer closes the channel being asked for.
- Back to a page that was still starting watches again instead of waiting forever.
- Pairing codes and invites are stored with a server key that is not in backups.


## 0.14.0 — 2026-10-13

### Added

- Away from home with a Cloudflare tunnel. In Settings › Away from home, paste a Cloudflare tunnel token and the server runs the tunnel itself (cloudflared is now in the Docker image) and shows its public address. Or run cloudflared yourself and type the address. Everything that comes in through the tunnel needs a paired device, including the playlist and stream URLs. The home network works as before. The handbook's Away from home page has the steps.
- Invites for family. Settings › Away from home › Invite someone makes a code that pairs one device and lasts a week, with a link for a browser and one for iPhone and iPad. Revoke a device in Settings › Devices.
- iPhone, iPad, and Apple TV: Join a home server, with the address and an invite code. Apple TV can also show a code for the owner to approve. A device that is signed out says so and offers the code screen.

### Changed

- The iPhone, iPad, and Apple TV apps pair with a code, so device sign-in no longer locks them out. An https address keeps port 443.

## 0.13.4 — 2026-10-13

### Changed

- Apple TV: no more menu in the corner. The guide fills the screen; the icons at the end of its top row open Search, Sports, Recordings, Home, and Settings, and Back brings you back to the guide.
- The web app's words now live in string catalogs, ready for translation. English reads the same.

### Fixed

- iPad recording rows are drawn in the label color again, not the accent.

## 0.13.3 — 2026-10-12

### Added

- The web app has an Appearance setting: Dark (the default), Light, or System, and six accent colors. The player and multiview stay dark. Both are saved per device.
- Settings › Adaptive quality, off by default. When it is on, the player moves between 1080p, 720p, and 480p as the network allows, from one decode of the channel; an Apple device can also drop to sound only.
- Recordings › Storage on the web lists what the clean-up rules would remove and what they leave alone. Opening it deletes nothing.
- Settings › Favorite channels can keep recordings on starred channels out of clean-up and keep rules. It starts off.
- Record it again is offered on a damaged recording whose file is already gone, on the web and on iPhone, iPad, and Apple TV.
- The web app can be installed from the browser. When the server can't be reached it shows an offline page; live video and the API are never cached.
- A browser can cast the channel it is playing to a Google Cast TV, which plays the same moment as the other screens and keeps playing after the browser leaves. Cast appears only when the server has a Cast application id (`BROADWAVE_CAST_APP_ID`).
- Apple TV's Sports page has a labeled Watch together button.
- The handbook has an Away from home page (Tailscale) and a Common problems page, and the FAQ covers much more. The Unraid template is filled in for Community Apps.

### Changed

- A shown ATSC 3.0 channel (often numbered 100 higher, such as 104.1) sits next to its station's 1.0 channel in the guide, Channels, the antenna list, and exports. When two channels share a number, the real one comes first, then by name.
- iPad plays recordings full screen, with Close, Start over, Next, and Breaks in the top bar. Apple TV Home opens a recording full screen.
- A TV browser: OK on the picture opens the player controls at Play; arrows on the picture still change channel and seek. Arrows walk each row and list in order, reach the shelf's heading action or the mini player at the end of a row, move between a recording's buttons, reach Sort under Show, and leave a multiview at its edges. Back works on LG, Samsung, and Fire TV remotes.
- Find commercials catches breaks that cut straight from one ad to the next, two-ad breaks with one black frame between them, black frames of uneven length, and one at the very start of a recording. A repeated ad is still learned when one black frame runs longer.
- Library episodes get a show name from the file name, or from the folder above a season, Seasons, or Specials folder. Adding the folder again renames files already added.
- Looking for intros reads at most six files and about 8 GB of a library folder an hour.

### Fixed

- Clean-up and keep rules leave a recording whose file is already gone, and a pass that keeps the newest episodes no longer counts it as one of them.
- A short recording whose playhead never moved no longer counts as watched for clean-up.
- A pass's keep rule removes older episodes only when a new episode of that show is saved, not when any recording is saved.
- Record it again works on the other half of a 1.0 and 3.0 pair, and on a recording with no show title.
- A guide listing with the same name no longer hides a library show's intro; end titles are marked on the first episode checked; duplicate copies of an episode count once.
- Stopping or switching a recording, or shutting the server down, ends its picture and caption ffmpeg, which used to keep running. Resuming a recording that finishes during the seek no longer starts from the beginning.
- The web opens pairing when a playlist upload or a send to another screen is refused because this browser is signed out.
- When a long playlist asks which channels to keep, two channels with the same name are kept apart.
- A server name with accents or emoji can use all 63 characters.
- Adding free channels of an unknown kind says so instead of giving a server error.
- A live playlist with Windows line endings keeps its open segment's parts.
- "Add to other apps" never lists the same multiview twice and stops at eight.
- iPhone landscape: the player bar stays at the top, and the Channels panel no longer draws rows past its rounded corners. Multiview tile captions are white on a darker bar.

## 0.13.2 — 2026-10-11

### Changed

- Apple TV opens on the Guide with a channel already highlighted. Select plays it at once; a later program opens its details, and holding Select opens details for anything.
- Channels start right away. Lining up with the other TVs is now optional: choose Sync screens in the player, or turn on Settings › Whole-Home Sync › Line up automatically.

### Fixed

- Back from the Guide goes back to the channel you were watching instead of leaving the app.
- One press of Back leaves the player.
- Scrolling down the channel list with the remote no longer stops at the bottom of the screen.

## 0.13.1 — 2026-10-11

### Changed

- Apple TV changes channel about 6 seconds faster.

### Fixed

- An Apple TV that you paused and brought back to live rejoins the other TVs by itself.

## 0.13.0 — 2026-10-11

### Added

- iPhone and iPad have four home screen widgets, in small, medium, and large: On now, Your teams, Recording now, and Up next. On now, Your teams, and Recording now open that channel. Up next opens Recordings. Record on an airing sets it to record once, and a game keeps going until it is final. A row that is already recording, or set to record, says so. The teams widget lists your teams' games from a full day of the guide, and a game leaves when its listing ends.
- On Apple TV, with Broadwave in the top row of the home screen, the Top Shelf lists games on now, favorite channels and what they are showing, and recordings you have started and not finished. Choosing one plays it. A recording made since the app last ran still opens, a player that is already up closes first, and a slow server holds the shelf for at most 10 seconds. A picture that fails while the recording is still being prepared is tried once more and then says why. If the place you left off is not in the file yet, it plays from the start.
- On the web, Add to other apps on a multiview shares those channels with Plex, Jellyfin, and Channels as one channel. They list it from 990.1 up, named Multiview plus the channel names, with the sound channel first. The guide fills it with two-hour blocks that say what it shows. Settings › Share with other apps can remove one, and the others keep their numbers. If one of its channels is hidden or gone, that shared channel is left out.
- On the web, iPhone, iPad, and Apple TV, a note appears when a team you follow starts playing, or a game on your channels comes down to the last minutes, with Watch and Not now. It waits while the player is up and then goes away. Settings › Game alerts is your teams and close games, your teams only, or off. A game you are recording, or a recording you have not marked watched, gets no score and no close-game note. Playing it does not show the score. Neither does any game while scores are hidden. A start note never includes a score. A team you followed from a listing counts.
- Recordings on the web, iPhone, iPad, and Apple TV open on Continue watching, then each show with how many recordings it has, how many are unwatched, and how much space it uses. A show's page groups episodes by season. Sort by newest, oldest, name, or size, and show only shows, movies, or sports. Select marks several watched or unwatched, or deletes them after you confirm, including with the remote. Select all takes only what the filters show. A file already in a library folder takes its show, season, and episode from its folders and its name.
- A pass can match a title, words in a title, or a category, on chosen days and in a time of day. A window that runs past midnight counts as the night it began. On the web, Schedule edits a pass and shows the next two weeks of what it would record, skip, and push aside. Passes on iPhone, iPad, and Apple TV do the same. The Apple screen is called Passes. Drag to reorder on iPhone and iPad; on Apple TV, move a pass up or down. When two passes need the same tuner, the higher one records.
- On the web, Rename file moves a recording inside the recordings folder and takes the files beside it. A finished recording you move by hand inside that folder is found again and plays from its new place.
- The recordings folder can be any folder you name with `BROADWAVE_RECORDINGS`, or with `-recordings` outside Docker. Recordings already made stay where they are.
- On the web, iPhone, iPad, and Apple TV, a recording can be marked Keep forever. Clean-up leaves it alone, and a pass's "keep the newest" does not count it. Settings can delete recordings you have watched after a number of days and, when space runs low, delete the oldest watched ones so a new recording still fits. Both are off until you turn them on. Played to the last 15 seconds, or marked watched, counts. Stopping earlier does not, even through 90% of a long recording. Playing it again starts the clock over. One you played in the last 6 hours stays, and so does anything outside the recordings folder.
- Skip intro and Up next on a recording, on the web, iPhone, iPad, and Apple TV, once that show's intro and end titles have been picked out from its other episodes. Skip intro is offered during the intro. From the end titles, or the last 10 seconds, Up next names the next episode in the order they aired, with Play now and Not now. With Play the next episode on, it plays after 10 seconds; off, it waits.
- A recording the signal ruined offers Record it again on the web, iPhone, iPad, and Apple TV, when that episode has a name. The row says how many seconds the signal dropped, or how many times it broke up. That records the episode the next time it airs. A series pass does the same on its own, and stops after a second ruined copy. Recordings from before this change are not marked.
- On the web, live TV has Start over. While the live window still holds the start of the show on now, it jumps there, and a group moves with you. Otherwise a recording of this showing that has the start opens, and it picks up where you left off.
- On iPhone, a recording in progress and a team you follow on now show as Live Activities on the Lock Screen and in the Dynamic Island.
- On iPhone, Siri and Shortcuts can watch a channel or a team's game, record a show, say what is on, and start a multiview. Spotlight finds channels and recordings, and Control Center has a channel control.
- Move to another screen, on the web, iPhone, iPad, and Apple TV, sends the channel you are watching to another open Broadwave screen, which picks up at the same moment. Each screen can be given a name in Settings.
- A remote can press a screen's buttons: channel up and down, play and pause, and Record. The Apple Watch app is that remote for the other screens.
- Two to four channels can play as one stream, the mosaic, for AirPlay and other apps. In Apple multiview, AirPlay sends the mosaic.
- In Apple multiview, Auto moves the sound to the game that needs it, as on the web: a red zone, a power play, a lead change, or the final minutes.
- On iPad, the guide shows the picture above the grid. The apps can be driven from a keyboard.
- Shows in a library folder are read for their intros and end titles too.
- A handbook covers install, the first run, tuners, the guide, watching, multiview, recordings, sync, troubleshooting, and security. It opens in a browser with no server, and it is published with the site.
- Device sign-in, off until you turn on Settings › Devices › Require a device to sign in. While it is off, everything on your home network works as before. While it is on, each phone, TV, or browser pairs with a six-digit code that lasts 10 minutes: show a code in Settings and enter it on the new browser, or approve the code a new browser shows. Each code allows Watch, Record, or Admin. Watch plays and reads the guide. Record also adds recordings and passes. Admin also changes settings, tuners, and sources. Settings lists the paired devices with when each was last seen, and Revoke stops one. The last admin device cannot be revoked while sign-in is on. The shared playlist and guide (`/export`), the HDHomeRun port, and health checks stay open on your network, because Plex, Jellyfin, and Channels have no place for a code. The iPhone, iPad, and Apple TV apps cannot pair yet, so leave sign-in off if you use them.
- On the web, Settings › Share with other apps lists what to give Plex, Jellyfin, Emby, and Channels: the playlist, the guide, and the HDHomeRun address, each with Copy.
- On the web, a recording with captions has Captions in Options. It starts Off. The row is hidden when the file has none.
- On the web, a keyboard or a TV remote runs Home, the guide, Search, Recordings, and Settings with Tab, the arrows, Enter, and Escape, and the focus ring stays in view. A dialog keeps Tab inside it and gives focus back when it closes. Escape closes the top layer, and the arrows move through the player's Options.
- On the web, a screen reader can tell the controls apart. Play, Delete, Watch, and Record name the show they act on, and a sports Record names the matchup. The guide names a recording, a score, and a favorite. The sync pill says whether it is waiting, syncing, or off, and setup and diagnostics failures are read out.

### Changed

- The Docker image includes comskip. Find commercials and the scan after a recording use it when it is there, and comskip's own files stay out of the recordings folder. Without it, the server still finds breaks itself.
- A break is skipped on its own only when the server is sure. A less sure break still has Skip, and is not marked as a cut for other apps. On iPhone, iPad, and Apple TV, two quick jumps forward inside a break skip the rest of it, as on the web.
- The commercial scan waits until nobody is watching live TV and runs one recording at a time, or starts after three hours. A spot that plays again can mark a later break. The show, the station logo, a still picture, and black are not learned as ads.
- Find commercials stays disabled and says it is working until that scan finishes, on the web and on Apple, including if you leave and come back. Then it says how many breaks it found.
- New recordings are filed by show, the way Plex and Jellyfin read them: under TV, then the show, then a season folder when the guide has both a season and an episode number. Otherwise the file stays in the show folder, named with the date and the episode name, or the start time when it has none. Movies go under their title, with the year when the guide has it. Settings › Recording folders › All in one folder, on the web and in the Apple apps, keeps every new file in one folder. Recordings already made stay put. An emptied season or show folder is removed.
- A pass's keep and limit rules touch the recordings that pass made, not every recording with a similar name. A title pass also covers older recordings of that same title. A keep rule does not delete a file outside the recordings folder. A recording a pass starts is tied to that pass, so those rules cover it. One you played to the last 15 seconds, or through 90% of it, now counts as watched for "keep unwatched", and so does one you marked watched.
- On the web, removing a pass asks first and says the recordings it made stay. Cancel, Escape, or Back keeps the pass.
- A quiet scoreboard goes stale when the next game starts, so the next look is within about a minute instead of up to two hours. The Sports page asks once when it opens. A game that started before midnight still matches its listing, so a recording of it can keep going.
- The HDHomeRun this server acts as now calls itself an HDHR4-2US, a model that does not transcode, so Jellyfin stops asking it for one. A request for the broadcast with no transcode plays instead of being refused.
- In the shared M3U, a channel's channel-id is now the id the XMLTV guide uses, not its channel number. Channels or another app that read the old one may ask you to match channels to the guide once.
- Each channel in the HDHomeRun lineup has its own stream address. Two channels with the same number each play their own picture, and a library channel whose number is taken is left off the lineup.
- Search lists the shows whose titles match first, then the listings that mention your words.
- Live TV does less work per viewer. Playlist reloads and the channel filter take a fraction of the time and memory they did, so one server holds more screens. Opening a recording, the guide, and search are faster on a big lineup or library.
- On the web, small and faded text, the guide's past and filtered shows, chip counts, channel names, and the live pills read at 4.5:1 contrast or better. With Reduce Motion, the guide jumps instead of gliding.

### Fixed

- Updating the database no longer stops the server when something else is writing the catalog.
- On iPhone, iPad, and Apple TV, the first play of a recording resumes where you left it once the file has reached that spot. It used to start over while the playlist was still being built.
- On the web, Up next follows the order episodes aired and stops after the last one. It used to wrap from the newest back to the oldest. On iPhone, iPad, and Apple TV, Play the next episode is honored. The player used to ignore it.
- A channel that two tuners carry is recorded once. An airing that will not be recorded no longer takes a tuner from one that will. Recording one showing ranks above every pass. Following a team again keeps that pass and its rules.
- Two recordings that start together no longer write the same file.
- On iPhone, iPad, and Apple TV, the time on a recording follows when it aired, not the moment you pressed play.
- Playing, downloading, or sending a recording to another app opens a file only from the recordings folder or a library folder. A file stored somewhere else is not served. One left in the default recordings folder still opens after that folder is pointed somewhere else.
- A channel name with a quotation mark no longer cuts the line short in an M3U shared with another app.
- On a server with room for only a couple of pictures, sharing a multiview no longer comes up empty while one you just closed is still winding down.
- On iPhone, iPad, and Apple TV, a tuner found on the network that has stopped answering says it is offline, with when it was last seen, and Remove is the first control.
- A recording opens where you left off right away, including one still being recorded. It used to wait while the part before that spot was prepared. On iPhone, iPad, and Apple TV, the first play of a recording no longer stops when its playlist grows.
- A recording still being made shows how far it has gotten, and the scrubber stops at what is on disk. A long segment no longer hides the rest of the show. Forward 30 near the end of a finished recording stops at the end. Two screens opening the same recording at once both play it.
- A library channel shared with other apps starts on the recording that is on, not at the start of the block, and its guide fills two days instead of stopping after 40 airings.
- A recording that stops on its own is marked failed and lets its tuner go. Extending a recording no longer ends it early or drops its tuner. A disk that fills while recording marks it failed with the disk-full message, and a recordings folder that cannot be written refuses the recording before it takes a tuner.
- A half-hour show records again the next time it airs. A finished episode used to block the next one with the same title for an hour. An episode whose recording failed, or whose file could not be deleted, still records at its next airing, and a file that cannot be deleted stays in Recordings, and the web says it could not be deleted.
- Following or unfollowing a team, adding a playlist with a password, and changing a library channel's recordings either finish or leave things as they were. A failure halfway used to leave a team without its pass, a source sending a masked password, or a short channel.
- A playlist refresh that renumbers channels keeps every channel. Two entries with the same stream used to become one. Search shows a recording's season, episode, and where you left off.
- Find commercials on a recording that is still being made waits for the whole file. It used to mark the recording scanned after reading only part of it. Finding commercials again replaces the breaks instead of adding a second set.
- Live TV starts on a channel that sends a run of short keyframes. It used to never begin. A segment no longer plays as half a second, a frame after dropped filler is no longer marked corrupt, a segment that crosses the broadcast clock's rollover keeps its real length, and segment times no longer step ahead after a held keyframe.
- The guide's live preview keeps its tuner after its picture check finishes. A picture nobody is watching lets its tuner go after a rebuild, and an encode replaced after a break is stopped instead of running on.
- Plex and Channels can play a channel from the HDHomeRun this server acts as. They ask for it by number on paths the server did not answer. Jellyfin's check before playing no longer takes a tuner, and Plex can add the tuner. A failed tune says so. The guide carries the season and episode those apps read, and the channel logo when there is one. An IPv6 address keeps its brackets. An encrypted 3.0 channel whose station has a clear 1.0 channel plays that channel in other apps too, as it does in Broadwave.
- On the web, a live picture reloads once after a network error, and recovers once after a media error, before it says it stopped. A recording does the same. Coming back to the tab keeps Try again on screen instead of a black picture, and a late answer from a channel you left no longer mutes the next one.
- On the web, Whole-Home Sync holds better. A screen that is behind no longer jumps past what has loaded, a paused group stays paused when you come back to the tab, and a screen you left does not start playing again. The clock keeps correcting itself, and the live connection reconnects when the tab comes back. Live no longer pulls a screen away from the group while sync is on, and pausing no longer turns sync off.
- On the web, holding Space or R no longer flips play or Record over and over. Escape leaves fullscreen, and a channel number typed before docking the player is not tuned after. Closing the full player opened from a link keeps the channel playing. The scrub thumb stays where you drag it, and the tap that wakes the bar on a touch screen does not press the button under it. A picture size or zoom change reaches a player already on screen.
- On the web, a recording saves your place while it plays, not only when you leave. Start over stays at the start, and opening a recording no longer saves its lead-in as your place. Skip break waits for the breaks to load and never uses the previous recording's.
- On the web, the guide stays on the channel you were on, including on a phone in landscape and after the list gets shorter. A refresh keeps the two weeks already loaded. In a time zone offset by half an hour, the columns line up with the local half-hour. A filter scrolls to the row it keeps, and dragging channels in a filtered guide no longer reorders the ones it hides.
- On the web, a slow answer no longer puts an older list back. Recordings, channels, the schedule, your teams, tuners, free channels, multiview, and settings each keep the newest, and a guide field saves when you leave it. A failed check no longer empties tuners or free channels already found. Sports keeps its scores when the feed fails, and shows 0 for a game in progress. The search box follows Back and Forward. In multiview, Auto no longer moves the sound to a tile without any, or back and forth.
- On the web, Enter or Space on a channel name in the guide plays that channel. It used to open whichever row the guide's own cursor was on.
- On iPhone, iPad, and Apple TV, a list from a server you just left no longer lands on the new one, and two servers with similar names keep their own lineups. A removed pass, a delete, or a watched mark is not undone by a slower list. A favorite that does not save says so. Search with a semicolon finds results. If the rest of the guide fails to load, the listings already loaded stay, and a late check no longer says no signal after the picture is back.
- On iPhone, iPad, and Apple TV, finding a server is steadier. A search that failed can start again instead of staying on No server answered. A server that left the network is not brought back by a late answer, Forget stays forgotten, and the app follows a server that was renamed or moved. A group command sent while reconnecting waits for the connection instead of being lost, a server restart no longer leaves a screen following the old group, and the clock keeps correcting itself. Guide categories, matchups, and minutes left match the web.

### Security

- A page on another site can no longer open the live connection or start a stream meant for other apps. Changes from another site were already refused. The HDHomeRun this server acts as refuses a name the server was not given, as the main address does. Plex, Jellyfin, Channels, and the apps are not affected.
- Playlists, guides, artwork, scoreboards, and the update check use only http and https. Cloud metadata addresses are refused however they are written, and redirects are checked the same way. Link-local addresses are refused, except for a tuner, which gives itself one when there is no DHCP server. A stream name that points at a refused address is refused before the tune. A scoreboard key is not sent on to another host.
- A remote playlist cannot hand ffmpeg or ffprobe a file on this machine. A recording on disk, and a playlist you add by its path, still open.
- Size limits, far past real use, stop a file that never ends or a compression bomb: a playlist 128 MB and 250,000 channels, a guide 512 MB unpacked, a picture 32 megapixels, a video folder 200,000 files, 128 event connections, and 32 apps copying the broadcast at once. A recording you start runs a day at most. A broadcast with a malformed table is read safely.
- Passwords, keys, and tokens in a playlist or guide address, in any spelling, a password in an Xtream-style stream path, and the tuner's DeviceAuth stay out of the log, diagnostics, the device list, and the support bundle. A failed tuner request no longer repeats its address. Settings shows the guide address without its password, and saving keeps the stored one. A source saved before this still signs in.
- A recording's file stays inside the recordings folder, even when a channel number has a slash in it, and deleting a recording no longer follows a folder link out of it.
- A security note in the docs lists what the server refuses, what it caps, and what it leaves to your network.

## 0.12.20 — 2026-10-05

### Fixed

- A recording no longer skips past fades and scene changes. Without comskip, every short black stretch counted as a commercial break; now a break is a run of spot-length gaps.
- A channel with no signal says so in about 8 seconds instead of 17.
- Settings marks a tuner that has stopped answering as offline, with when it was last seen. A tuner added by its address keeps reading as online while it answers.
- On a Mac, or with an Intel, AMD, or NVIDIA GPU, an H.264 picture encode that fails as it starts falls back to the CPU instead of leaving the channel dark. One that dies after the picture is already going is tried once more on that GPU, and let go if it dies again. An HEVC encode is tried again on the GPU the same way, except a VAAPI start, which still tries the CPU.
- On iPhone and iPad, a recording has its scrubber, play and pause, and time again.
- On iPad, the "New … found" line no longer covers the tab bar, and a device is no longer told it found itself.
- On iPhone, the guide's filters and rows show while a channel is minimized.
- On Apple TV, Menu in multiview goes back to the channel you came from, or closes multiview if nothing was playing.
- On the web, Tab stays inside the full player and cycles its controls, and the first Tab while the controls are hidden shows them.
- On a TV browser, the player bar fades again after a button press. A focus ring used to hold it up.

## 0.12.19 — 2026-10-04

### Fixed

- On iPhone, a minimized player keeps playing in the mini player, and opening it again picks up at once instead of starting the channel over.
- On iPad, Picture in Picture that started when you left the app ends when you come back, and the picture returns to the player.
- Skipping back 10 seconds from Picture in Picture on live TV no longer freezes the picture for about 15 seconds.
- On the web, a paused live player keeps counting how far behind live it is.
- On Apple TV, a channel that starts can no longer sit on a still picture after the transport bar hides.
- On Apple TV, Up and Down change the channel again after the Channels, Stream, or Audio page was opened.
- On Apple TV, the guide no longer puts focus on a show that has already ended.
- On Apple TV, the player's Channels page opens on the channel that is playing, and channel numbers stay on one line.
- On Apple TV, Settings opens at the top.
- Closing Picture in Picture closes the player, instead of leaving a stopped mini player.

## 0.12.18 — 2026-10-04

### Fixed

- Search lists what is on now first, once per channel, and leaves out shows that have already ended and channels you hid. Shows with the search words in their title come before ones that only mention them. On the web, results follow your typing.
- An encrypted ATSC 3.0 station's shows can still be found in search, so they can be recorded from its regular broadcast.
- A link to a channel the guide doesn't show, such as the 1.0 half of a 3.0 pair, plays the channel the guide shows for it instead of an empty page.
- Channels found by a later scan take their place in the guide by number instead of sitting at the bottom.
- On the web, the mini-guide opens on the playing channel and its arrow keys move the selection you can see.
- Enter closes the player's keyboard help on the web, so a remote can close it.
- The web notice for a new device in the house goes away by itself after 12 seconds and waits until you leave the player.
- On a TV browser, the remote's focus ring stays where you can see it: Up from the mini player reaches the guide, and Back from the player lands on the channel that was playing.
- The guide's floating Now button no longer covers the grid when the guide opens at now.
- The player's keyboard shortcuts keep working after focus falls off the player.

## 0.12.17 — 2026-10-04

### Fixed

- Two tuners on one antenna no longer list every channel twice. The guide, Home, and channel up and down show each channel once, with its listings; the other tuner still carries it if the first is busy.
- Settings › Tuners and channels counts an ATSC 3.0 channel's tuner as Broadwave's while it plays, with its number of viewers. It used to look like another app holding the tuner, so multiview could count one tuner too few.
- Settings no longer says "All 4 tuners are free" on a server with 6 when 2 are off. It names the ones that don't answer.
- A multiview tile on a channel with no signal says to check the antenna, as a single channel does, and keeps saying it after the tuner is given back.
- After a server restart, a multiview with more tiles than the server has pictures for gives them back to the tiles that were playing, starting with the one with sound. A tile that had no picture could take one before.
- A recording whose file was moved or deleted outside Broadwave says the file is gone and offers only Delete. It used to offer Play, sit on Home, and show in search.

## 0.12.16 — 2026-10-04

### Fixed

- A recording, an export to another app, or a guide check on a channel with no signal no longer freezes live TV. Its tune takes about 17 seconds to fail, and every viewer's picture used to wait for it.
- A channel with no signal now says so ("isn't coming in") on tuners that answer "No Video Data", where it used to say the stream wasn't answering.
- On the web, a picture whose restart failed the same way is tried again, with a growing wait, until it plays. It used to say "Starting it again" for good.
- An iPhone, iPad, or Apple TV whose stream keeps failing at once now waits a little longer between tries instead of asking the server about 20 times a second.

### Changed

- Settings › Tuners and channels says on a tuner's or playlist's card when it is offline and when it was last seen, with Remove first. On iPhone, iPad, and Apple TV too, which can now remove a device.
- A playlist's card no longer shows an empty firmware line or Scan channels.
- A page for people installing Broadwave describes how tuners are found, paired, and removed.

## 0.12.15 — 2026-10-04

### Fixed

- A channel with no signal no longer stops every other channel. Its tune takes about 17 seconds to fail, and the server used to hold everything else while it tried, so a multiview with one dead channel froze the good tiles too, and other screens' pictures stalled. A viewer's tune now runs beside the others.
- The picture budget on a server without a GPU no longer changes from one restart to the next. The startup encode is timed from its first frame, and the number of pictures follows how fast that 1080p60 encode ran. At about 5.5 times real time or faster, four pictures fit. From about 3.8 times up to that, two 1080p pictures fit. From about 2.7 times up to 3.8, two pictures fit and the large tile is 540p.
- An encode from about 1.9 times real time up to 2.7 keeps one 720p picture. Below that, down to about 1.4 times, the picture is 540p.

## 0.12.14 — 2026-10-04

### Added

- Settings › Tuners and channels can remove a tuner or playlist that is gone for good. Its channels leave the guide; a favorite, custom name, or pass moves to the same channel on another tuner when there is one. Recordings and their files stay. Broadwave refuses while something plays or records from it.
- A page for people installing Broadwave describes multiview: the layouts, which tile has the sound, picture sizes, and tuners.

### Fixed

- An iPhone, iPad, or Apple TV multiview link that names the hidden half of a 1.0/3.0 pair now plays the half on the guide, and an encrypted 3.0 station plays its regular broadcast with a note. That tile used to be dropped.

## 0.12.13 — 2026-10-04

### Fixed

- When two Broadwave servers run on the same computer, the apps' search now finds both of them. The one that started second used to be missed whenever Bonjour could not reach the app.
- An iPhone, iPad, or Apple TV joining a channel another screen is already watching, at a quality that needs its own encode, now shows a moving picture in about 2.5 seconds instead of up to 20. Its picture starts at the room's frame.
- An Apple screen that falls behind its room after a pause no longer stops trying to catch up for a minute when its player loses a moment while restarting.
- On Apple TV, Up and Down in the guide's channel column now step through the channels.
- A multiview page you return to with Back no longer sits paused on its pictures for 4 seconds or more before it plays.

## 0.12.12 — 2026-10-03

### Fixed

- A browser joining a channel that an iPhone, iPad, or Apple TV is already watching now shows a moving picture in about 2 seconds instead of up to 20. Its picture starts at the room's frame, so it is in step with the other screens from the start.
- An Apple screen whose player gives up on the stream after a hiccup now reloads it by itself and comes back on the room's frame in a few seconds, where it used to sit on a still picture for up to a minute. A multiview tile does the same.
- A reloaded Apple picture is no longer named "stopped" a few seconds after it came back.
- In Watch together, a seek toward live stops at the room. It used to aim a few seconds from live, which an Apple screen cannot reach.

## 0.12.11 — 2026-10-03

### Fixed

- A multiview tile on a channel that sends a keyframe only every two seconds or more no longer drops out on an iPhone, iPad, or Apple TV right after it opens. The same went for the first watch of such a channel after the server restarted. The server now remembers which channels send long groups, so every encode of them starts with room for them.
- An Apple multiview tile on such a channel no longer drifts half a second behind and stays there. Its room now really plays 20 seconds behind live, as a single screen does.

## 0.12.10 — 2026-10-03

### Fixed

- An iPhone, iPad, or Apple TV now plays a channel whose station sends a keyframe only every two seconds or more. It used to stay on "Still tuning" and then say the picture stopped: the playlist's target duration grew as longer groups arrived, and Apple's player drops a stream when that changes. The target is now set once, with room for the longest group.
- An Apple screen on such a channel no longer drifts a few hundred milliseconds behind the other screens. Its room plays 20 seconds behind live instead of 16, where the player can still speed up to catch up.

## 0.12.9 — 2026-10-03

### Fixed

- A multiview tile no longer freezes for 2 seconds now and then when the broadcast sends two keyframes a few frames apart. The tile's segment now closes when its group is complete instead of a whole group later.
- A multiview address that names the hidden half of a 1.0/3.0 pair opens the half on the guide instead of dropping that tile. An encrypted 3.0 channel opens its regular broadcast, and the tile says why.

### Changed

- The server log notes a pause of 1.5 seconds or more in a tuner's stream, and an encode that stops producing segments while the tuner is still sending.

## 0.12.8 — 2026-10-03

### Fixed

- A multiview tile of a 60-frame channel no longer waits at the live edge every few minutes. The tile kept only every other frame and lost the broadcast's keyframes with them, so its segments ran up to 4 seconds long.
- A freshly tuned multiview tile no longer freezes for 2 seconds just after it starts. It now starts a little further back, so its first moving picture comes about 2 seconds later.
- Starring the hidden half of a 1.0/3.0 pair now stars the channel on the guide.
- An iPhone, iPad, or Apple TV no longer logs a bandwidth warning on every segment of a 1080 encode. Playlists declare each encode's peak rate and its average.
- On iPhone, iPad, and Apple TV, search and a link to an encrypted 3.0 station play the regular broadcast and say why. The 3.0 mark shows on Home, the guide, and search, and you can put only the regular half on the guide.
- A link to a channel the guide already shows opens without waiting for the whole lineup.

### Changed

- On Intel's low-power GPU encoder, the server runs six pictures at once instead of four, so a quad fits beside two full screens. Diagnostics says how many pictures fit.
- Diagnostics says the 720p picture goes to a large multiview tile. Quad tiles are 360p.

## 0.12.7 — 2026-10-03

### Fixed

- A second screen joining an ATSC 3.0 channel that is already playing no longer waits about 12 seconds now and then. ffmpeg held the stream while it worked out the channel's caption track; it now settles that on the first packet. The same wait could hit a 3.0 multiview tile and a 3.0 channel shared to Plex or Jellyfin.
- Search, or a link, to an encrypted 3.0 station plays the regular broadcast and says so. The note shows again the next time, not only the first open from the guide.

### Changed

- On a TV browser, the 3.0 tag stays inside the channel name, the encrypted note sits below the tuning card, and Left and Right change a Settings menu.
- New page: [ATSC 3.0](docs/atsc3.md).

## 0.12.6 — 2026-10-03

### Changed

- On an Intel GPU, live TV now encodes on the chip's low-power encoder, which Plex and Jellyfin transcodes do not slow down. A 1080i channel kept 3.7 times real time beside three 4K transcodes, where it used to fall to 1.4 times. The server no longer moves live TV to the processor on such a machine.
- Multiview tiles decode on the GPU too. A 1080i tile takes a seventh of the processor time it did.

### Fixed

- An ATSC 3.0 channel plays its picture, without sound, on an ffmpeg that has no AC-4 decoder. It used to stop after a second and a half. Diagnostics says why.
- A playlist link that carries AC-4 sound without declaring it plays on its first watch on such an ffmpeg.
- The preview pictures for a channel group with several programs no longer time out every minute.

## 0.12.5 — 2026-10-03

### Fixed

- On an ATSC 3.0 channel, an iPhone, iPad, or Apple TV could sit a tenth of a second or more off the other screens in the room and never catch up. The channel's first segment ran four seconds long while the sound started, which kept Apple players far from live for as long as it was listed.
- The preview picture for an ATSC 3.0 channel timed out every minute and logged an error.
- Switching the sound track in a browser no longer counts the cancelled download as a player error.

## 0.12.4 — 2026-10-02

### Fixed

- After a tuner went quiet and carried on, the program clock kept the quiet time for a moment and then lost it again, so screens chased a live edge that was not there.

## 0.12.3 — 2026-10-02

### Fixed

- Live playlists keep a closed segment's parts listed for as long as low-latency HLS asks. iPhone, iPad, and Apple TV no longer lose their place in a 3.0 channel's picture when a segment closes.
- The captions playlist holds a low-latency reload until the segment it asks for is out. Apple players logged an error on every 3.0 channel and fell back to slower reloads.
- A low-latency reload that arrives before a channel's first playlist waits the full time instead of 1.5 s.

## 0.12.2 — 2026-10-02

### Fixed

- A channel whose tuner was unplugged plays from another tuner that carries it, also when that tuner's copy is hidden behind its 3.0 version. It said "This tuner did not answer."

## 0.12.1 — 2026-10-02

ATSC 3.0 channels, and a picture that never stays frozen.

### Added

- ATSC 3.0 (NextGen TV) channels on tuners that receive them. Apple TV, iPhone, iPad, and Safari get the broadcast's own HEVC picture, untouched; other browsers get H.264. AC-4 sound arrives as 5.1 Dolby Digital where the device takes it and as stereo AAC elsewhere, and a second sound track (often Spanish) can be picked like any other.
- A 3.0 channel is paired with its station's 1.0 channel and shows the same guide listings. An encrypted 3.0 channel stays hidden and opens the station's clear 1.0 channel instead; Settings lists it as encrypted rather than broken.
- 3.0 recordings keep the broadcast's own packets. A 3.0 multiview tile is sent as broadcast instead of encoded again.
- A 2160p HEVC picture passes through as sent; a picture taller than the screen it plays on is scaled down.

### Fixed

- A picture that stops moving reloads itself, then tunes again, on the web. On the server, an encode that stops writing starts again, a tuner stream that goes silent is opened again, and a recording keeps going when the tuner refuses to reopen.
- On iPhone, iPad, and Apple TV, a copied channel no longer stops after its first frame when a group opens on a tiny fragment with no sound.
- Those channels no longer pause themselves a few seconds before one of those fragments.
- On a copied 3.0 channel, Apple players no longer pause a few minutes in because a playlist reload answered before the next segment existed.
- A second screen on a 3.0 channel that is already playing keeps that channel's other sound track.
- Two screens that open the same 3.0 channel at once share one tuner, and a warm 3.0 channel gives its tuner to a new one.
- A tuner set to none is freed at once. An unplugged tuner no longer slows the tuner list or every channel start.
- Guide access is asked of every tuner, not only the first one, and program times stay right after a tuner goes quiet.
- A web page can no longer reach the server by pointing its own name at your server's address, and a page on another site can no longer join a room's live updates. A browser that reaches the server by HTTPS on port 443 needs nothing extra. Set `BROADWAVE_HOSTS` for any other public name or port.

## 0.12.0 — 2026-09-29

Live captions, every sound track in one stream, Watch together, a choice of live delay, and the last hour of each tuned channel kept for Start over and recordings.

### Added

- Live captions in the web player and in the iPhone and Apple TV players. Roll-up captions appear as they are typed, in step with the picture, and stay on through a break in the broadcast. `c` turns them on and off on the web.
- Switch between a channel's sound tracks (English, Spanish, described video) without restarting the picture, on the web, iPhone, iPad, and Apple TV. Every sound track rides in the one stream; set `BROADWAVE_ALTERNATES=0` to carry only the main one.
- Watch together in the browser: see who is watching the same channel, join or leave, and a pause, rewind, or seek moves everyone in the group.
- Live delay: Lowest, Balanced, or Stable, per room from the player's Options, with a default for each device in Settings. On iPhone, iPad, and Apple TV too.
- The server keeps the last hour of each tuned channel on disk while it is tuned, using at most half the free space and always leaving 4 GB. Record a show you are already watching and the recording starts from the beginning of the show. A series pass that finds its show already on, on a channel someone has been watching since it began, records it from the beginning. Settings can make it 30 minutes, 2 or 4 hours, or turn it off, and Diagnostics shows what each tuned channel holds.
- Channel changes are faster: the channel you just left stays warm for 20 seconds, and on Apple TV the channel the remote rests on in the Channels panel starts before you press. On the web, resting on a row in the player's Channels list starts that picture when its frequency is already tuned and a picture slot is free. That guess never tunes a new frequency, never stops another picture, and it stops after 20 seconds. Diagnostics lists the last channel starts and how long each step took.
- Web player extras: a stats overlay (`i`), keyboard help (`?`), last channel (`L`), a sleep timer, volume memory, and theater mode (`t`). A typed channel number can skip the dot, so 51 is 5.1. A TV remote can walk the guide, the player, and setup.
- Apple TV info panels (Info, Channels, Stream), Record, Start over, and Multiview in the player's menu, and clickpad up and down to change channel. On iPhone, swipe to change channel and pinch to fill the screen.
- In a phone browser, the player has Previous and Next, and a tap that shows the controls does not pause. On iPhone, Settings opens from the gear on Home, so Recordings stays on the tab bar.
- On iPhone and iPad, leaving the app starts Picture in Picture, and the player has AirPlay. A tap on the small window comes back to the same channel.
- On iPhone, iPad, and Apple TV, a recording can become a library channel, and a break can be marked by hand.
- A public page describes Broadwave and copies the install steps.
- Download a finished recording from the web. A `.nfo` file can be written beside each recording for Plex, Jellyfin, and Kodi.
- Settings lists how much space each show uses. Recordings lists what records next, including on iPhone and Apple TV, and a conflict can record the later airing instead.
- A recording that finishes counts the signal damage it carries.
- Manage recordings, skip commercial breaks, and record one airing from the guide in the Apple apps. On the web, the program sheet offers Record and Don't record for one upcoming airing, and a search result shows the day and opens that sheet.
- The web app installs as a standalone app.

### Fixed

- Screens come back on their own after the server restarts, and the pictures that were playing come back first. A multiview tile keeps its picture across a restart, the sound tile gets its picture first, and a tile the picture budget turned away asks again.
- A channel that will not start says why in plain words, and a picture that stops tries again by itself.
- A web screen joining a room starts on the room's frame instead of catching up. Every encode of a channel dates the same broadcast frame the same way, so a TV and a browser on different streams stay together.
- The web player no longer trims its speed forever when it sits just outside the sync band, which dropped frames at Lowest delay.
- The player's Options panel no longer drops half the frames on a browser drawing without a graphics chip.
- A server with a GPU and a fast processor now checks the processor with the encode live TV actually runs. The old check timed a different encode, counted process startup, and read 2.3x on a machine that runs live TV at 3.1x, so live TV stayed on a GPU that Plex was saturating.
- An Apple TV that fell a second or more behind the others skipped every minute trying to catch up: a forward jump on Apple TV lands short. It now jumps past the others and pauses the exact difference, once, and if that misses twice it stops correcting and offers "Back in sync" instead of skipping.
- Apple TVs wait for the TV to finish switching to the channel's frame rate before lining up again.
- A channel's other sound tracks are found even when the first read of the broadcast starts in the middle of a packet.
- A page kept for Back no longer holds its tuner, and a tuner held for a flip back goes to the next channel when it is needed.
- HD encodes are tagged BT.709, so small tiles keep their colors.
- The container switches to `PUID` and `PGID` safely.
- A page on another website can no longer change the server or replace its catalog through a browser open on your network. The web app and the Apple apps work as before.
- The server log no longer repeats a look around the house every 45 seconds.
- In side by side and quad, moving the sound to another tile no longer restarts the pictures.
- Rewinding live TV stays rewound. Go to live returns to the room.
- Playing a recording shows the show's length, and a seek past what is ready lands at the end. On the web, Space pauses and the arrow keys skip.
- Multiview offers another channel only when a picture is free. A tile that cannot start can be removed, and the sound moves to a tile that plays.
- An iPhone or Apple TV found over Bonjour connects on IPv4. A link-local address used to leave that server unable to connect.
- Home hides a shelf that has nothing on it. On Apple TV, focus no longer jumps back to Watch on every refresh.
- A lost server shows on the picture, not only behind the player.
- Opening the full player again keeps the picture that is already playing.
- On Apple TV, Down from Now in the guide reaches the first channel.
- Setup's signal check no longer says the tuners are busy while it only borrowed one for the guide.
- Diagnostics no longer says the time zone is unset on a normal host clock, shows the last failed guide pull, and no longer prints a channel number twice.
- A picture nobody is fetching stops holding a slot, so the next layout does not wait about a minute for it.
- VoiceOver reads a channel, a recording, and the mini player as one sentence.
- On the web, a click on Mute or Info no longer leaves the player controls up. Focus inside fading controls returns to the picture, and Tab on a faded player still brings the controls back.
- The guide's Now button scrolls to half an hour before the current show, then puts the cursor on the show that is on.
- Start over, skip back, and the slider are no longer undone by the saved resume point. A seek you just made wins.
- Right after setup, Back from the player opens the guide, because the page under the player is still the wizard.
- On Apple TV, Diagnostics no longer leaves the sidebar open. The first Fix these row takes focus, including after the notes load.

### Changed

- Settings shows the folder recordings actually use, and how to mount another one. A path typed in the app was ignored.

## 0.11.9 — 2026-09-27

Apple TVs in one room play in step.

### Fixed

- Apple TVs in one room now land within a few hundredths of a second of each other. Whole-Home Sync plays 16 seconds behind the broadcast instead of 13: at 13 an Apple TV that started behind the room could not catch up and sat a third of a second off the others.
- Typing a channel number waits until only one channel matches, you press Enter, or you pause. It used to tune on the first digit.
- When one guide source does not answer, listings still come in from the others you set.
- An Apple TV that could not speed up to catch the room tries again after a minute, not five.

## 0.11.8 — 2026-09-27

Live TV keeps playing when Plex or another app is busy on the same GPU.

### Fixed

- On a server where Plex, Jellyfin, or Channels DVR transcodes on the same Intel GPU, a 1080i channel could encode slower than real time. Apple TVs drained their buffer, paused under the progress bar, and the broadcast broke up. Broadwave now measures the CPU at startup and runs live TV on it when a 1080p60 encode runs at about 2.5 times real time or faster, leaving the GPU to the other apps. Set `BROADWAVE_ENCODER=gpu` or `software` to choose yourself.
- An Apple TV that fell half a second behind the others seeked every two seconds and froze each time. A seek that doesn't land now waits a minute and the TV plays on (with the next app update).
- An Apple TV that sat a quarter second behind the others jumped every 15 seconds trying to close a gap it could not. It now plays on, and seeks only when it is much further behind.
- A channel with no signal says it isn't coming in, in about 6 seconds when the channel is already known and about 10 the first time, and gives the tuner back. It used to spin for about 17 seconds and then say the picture stopped.
- On iPhone and Apple TV, a busy tuner, a tuner that does not answer, a dark channel, and a server that has stopped use the same words as the web, and the picture comes back when that clears.
- With only playlists, a stall no longer says the tuner did not answer and then never tries again.
- Diagnostics says when a container on the bridge network has a tuner the apps still cannot find.
- A signal check no longer says both tuners are busy when the device has more than two.

## 0.11.7 — 2026-09-27

Apple TVs play smoothly: no freeze a few seconds into a channel, and no catch in voices.

### Fixed

- An Apple TV that started a channel played a few seconds, then froze for about five while the room settled. It now waits once on its first picture and plays straight through.
- Apple TVs nudged their speed to hold sync over differences nobody could hear, and each nudge held a frame and clipped speech. They now leave anything under 60 ms alone, wait longer between nudges, and stretch sound smoothly when they do (with the next app update).
- Apple TVs report their playback health to the server log every 10 seconds, so a stutter on a real TV can be traced without a Mac attached (with the next app update).
- When the broadcast clock steps backward, the picture keeps going. It used to freeze every screen until a channel change.
- A short gap where a break restarted the encode no longer freezes the web picture for about 2 seconds.
- A browser tab that was frozen or hidden comes back on the room's frame.
- Changing channels quickly no longer waits out the tune you already left.
- An Apple screen leaves the room only when you pause. A pause the player makes on its own no longer sticks until Back in sync.

### Changed

- The install notes explain the latest image tag, an Unraid install, and that an update keeps your folders.

## 0.11.6 — 2026-09-27

Apple TVs keep playing through a garbled broadcast, and stay together from the start.

### Fixed

- One damaged frame from the antenna could stop every Apple TV and iPhone on that channel until someone changed channels. The server now drops a frame whose timing is far off and keeps the rest.
- Apple TVs that joined a channel a browser had just started sat about a tenth of a second apart for the first few minutes. They now line up right away (with the next app update).
- The player shows a clear message when a channel loses its signal, the recordings folder can't be written, or a phone loses its connection, and plays again on its own when that's fixed.
- A recording that would cross the free-space reserve says how much space is left and how much Broadwave keeps.
- Pause on iPhone and Apple TV pauses live TV. It used to start again within a quarter second. Back in sync returns that screen to the room.
- A guide, search, sports, or recordings link while a channel is up closes the player on Apple TV and shrinks it on iPhone, so the page opens.

## 0.11.5 — 2026-09-27

Optional automatic updates that wait until nobody is watching or recording.

### Added

- An optional updater for Docker Compose and Unraid keeps Broadwave on the newest release. It checks nightly at 03:30 and skips a night while someone is watching, a recording is running, or a recording starts within two hours. See "Automatic updates" in the README.
- `broadwave -update-check` reports whether the running server is busy, for any updater that can run a check first.

## 0.11.4 — 2026-09-27

Multiview and single screens stop stalling at the live edge.

### Fixed

- A multiview tile of a 60 frames-a-second channel could freeze for 15-20 seconds at a time. Its segments now stay short.
- A browser alone on a channel whose picture arrives late or unevenly stalled again and again near live. After a stall, that screen and multiview now step back from live, a little at a time, until the picture holds.

### Changed

- The install notes cover Docker Desktop, where the tuner address has to be entered by hand. Setup asks for that address above the playlist form.

## 0.11.3 — 2026-09-27

Several screens on one channel stay smooth and in step, on Apple TV and in the browser.

### Fixed

- With several screens or a multiview on one broadcast, a live encode could decode damaged data for as long as it ran, so every screen on it stuttered. Each encode now starts on a whole picture, recovers when it falls behind, and the server logs when a reader lags.
- Apple TV playback hitched several times a second while it kept in step with other screens. It now changes speed rarely and by a fixed amount, and Apple TVs in a room lock together within seconds of joining.
- Screens now share a delay of 13 seconds instead of 10, the closest Apple TV can reliably play to live.
- On Apple TV the playback controls hide again, and the notice about a new device no longer covers the picture.
- The guide no longer lists a show twice.
- A playlist channel learns its real codecs from the stream and has a preview picture.
- The web player says when live TV cannot keep going, and setup actions stay on screen on a TV.
- On Apple TV, Guide, Search, and Settings no longer leave the sidebar open over the page.
- A browser alone on a channel stays at normal speed. Easing it back from live was dropping frames in Chrome.
- On the phone, the guide can jump between now and tonight. Arrow keys move to the nearest control.

## 0.11.2 — 2026-09-27

Sound and picture line up in every browser, and Safari plays live TV again.

### Fixed

- In Chrome and other browsers the sound could play up to a second late. The server now places each track's start inside the stream itself, not only in a table that some browsers skip.
- Safari showed no picture on live TV. It plays now, and the sync between screens corrects Safari by seeking instead of changing its speed, which made it stall.
- A new screen no longer pauses and then jumps when it joins a channel.

### Added

- On iPhone and Apple TV, Settings can add and scan tuners and playlists, and add a link, a folder, or a playlist file.
- Channels can be favorited, renamed, renumbered, matched to the guide, or hidden. A series pass can change its padding, priority, which episodes, and how long to keep it.

## 0.11.1 — 2026-09-26

Live TV no longer freezes a few seconds after it starts.

### Fixed

- A few seconds into a channel the picture froze for about five seconds while the server moved everyone to the shared delay. Screens now ease onto that delay by playing a little slower for a few minutes, so nothing pauses.
- A channel starts with a short buffer instead of at the very edge of the broadcast, which stopped the brief stalls in the first minute.

### Added

- On iPhone and Apple TV, Settings can save a guide account and the free-space reserve, list and restore a catalog backup, and open Diagnostics (tuner health, guide depth, and the last antenna reading). Picture, hiding scores, autoplay, and tuner sharing are there too.

## 0.11.0 — 2026-09-26

Live playback keeps one timeline across renditions, rewinds about ninety minutes, and continues when the broadcast clock jumps.

### Fixed

- A channel the server already knows opens on the frequency it stored, and playback can start on the first segment that is ready.
- A copied broadcast and a transcode of it cut on the same pictures.
- When the broadcast clock jumps, that segment closes and the next one continues. The time the player shows stays on the wall clock.
- Rewind reaches about ninety minutes of the broadcast.
- A multiview tile shows a picture as soon as it has one, instead of staying black.
- A channel the server already knows starts before its sound scan finishes.
- A long live session no longer keeps every earlier playlist in memory.
- The software encoder no longer holds the first picture for one frame per processor core.
- Each encode follows one channel, so another channel on the same broadcast cannot delay the start.
- An export to another app reads the whole channel before it copies, the same way a live tune does.
- On now lists every channel, and the Apple guide opens on that list.
- The tuning screen names the channel. A setup step says when it still needs a look.

## 0.10.0 — 2026-09-26

The server times its own picture and sizes the stream to match. The apps can still find it when Bonjour is quiet.

### Added

- At startup the server times a short 1080p60 encode. Diagnostics reports that speed and what this machine will send: the tallest picture, whether the selected tile stays at 60, and how many tiles fit. A slow machine gets a smaller picture. A copied broadcast is unchanged.
- The iPhone and Apple TV look for the server on the local network when Bonjour finds nothing. They follow a move to a new address only when the reply proves it is the same server.
- Diagnostics lists the channels that are on, and the recent log with passwords left out.
- The web home leads with program artwork.

### Fixed

- A startup encode that runs past its deadline is stopped, including when a script keeps running under it.

## 0.9.1 — 2026-09-25

### Fixed

- Restoring a backup keeps playlist passwords.
- A sports key stays out of the log when a score request fails.

## 0.9.0 — 2026-09-25

Multiview fills the tile, and the apps can be tried with no server.

### Added

- Tiles on the web, iPhone, iPad, and Apple TV are 16:9. The one you are listening to stays at 60 frames. The others stay at 30.
- Adding a channel says whether it shares a tuner, takes one, or has to wait.
- The iPhone portrait player shows the channel, the program, and labeled controls.
- Program pictures show on the Apple guide, search, sports, and recordings, and on web search and sports.
- Apple Home shows a live frame when the listing has no picture and that channel is already on.
- Try the demo plays four short films on the phone or Apple TV when no server is set up. About credits the Blender Foundation.
- The server checks once a day for a newer Broadwave. You can turn that off.
- Settings keeps nightly catalog backups and can restore one. Recordings stay where they are.
- Settings can download a support bundle. Passwords are left out.
- Sports scores come from ESPN's public scoreboard, and only from your own server. A switch turns them off.
- Diagnostics shows the tuner model, firmware, and whether it is locked. This app does not install firmware.
- When a recording loses the tuner, the schedule names a later airing and says what a one-time skip will miss.
- In multiview, the focused tile can move to the game that matters.

### Fixed

- Apple TV keeps the channel name visible when a button is focused, and the sidebar steps aside on Home, Sports, and Recordings.
- A guide title no longer slides under the channel name, and the time labels stay clear of that column.
- The phone tab bar no longer covers the next row.
- A numbered subchannel is not starred as the main network.
- A tuner that is playing a channel is not reported as gone.
- A second picture stays on the same clock as the first.
- An older app is told when the server has moved on.

## 0.8.0 — 2026-09-25

Setup finds the house and finishes itself.

### Added

- Your home lists the tuners, servers, and screens on the network. Nothing is added until you tap, except the first HDHomeRun on a new install.
- After that tuner is in, setup scans the channels, fills the guide, checks the recordings folder, stars ABC, CBS, FOX, and NBC, and tests the picture. It ends on a Ready line.
- A tuner or screen that shows up later raises one banner.
- A station title that arrives compressed still shows in the guide.

### Fixed

- A progressive recording plays at its own 60 frames instead of being doubled.
- A scan that arrives late corrects the picture already on screen, including a movie that should play at 24 frames.
- An H.264 channel that has not been scanned keeps the frame rate it was sent at.
- A program map that spans packets keeps every audio track.
- Apple TV matches the size and frame rate of the picture on screen.
- If the graphics encode dies, it starts once more. A second death frees the tuner.
- A second full English mix stays the main track, and surround sound is passed through.
- A second tuner waits for you to add it. The server uses the address that answered, not a link the device sends.

## 0.7.1 — 2026-09-25

### Fixed

- Captions no longer knock an H.264 stream off the graphics chip. The picture stays there instead of being rebuilt in software.

## 0.7.0 — 2026-09-24

Live TV keeps the motion the station sent, and Apple devices get the surround mix.

### Added

- A 720p channel is recognized before the picture starts, so the first tune is already 60 frames.
- A movie shot on film plays at 24 frames, including when the station wove it into 60.
- iPhone and Apple TV play the station's surround sound. The player can pick the main mix, another language, or described video. Even volume stays off unless you turn it on.
- Apple TV matches the station's frame rate.
- The player can show what the stream is doing: the picture coming in, the picture going out, and how far this screen is from the others.

### Fixed

- The graphics chip decodes the broadcast, so a live channel uses less of the server.
- Invented frames on a 30-frame show looked ghosted, so that path is gone. A 30-frame show stays 30.
- Closed captions no longer knock an Apple stream off the graphics chip.
- A movie no longer leaves the channel at 24 frames. The next show is judged on its own.
- The iPad guide shows the channel number and name beside each row. A short lineup fills the screen.

## 0.6.0 — 2026-09-24

The product is now Broadwave, and 720p channels play at a true 60 frames.

### Changed

- The app, server, image, and repo are named Broadwave: `ghcr.io/wolfebase/broadwave`, `github.com/wolfebase/broadwave`, Bonjour `_broadwave._tcp`, and links `broadwave://`. The catalog file is `broadwave.db`.
- The iPhone, iPad, and Apple TV Home screen shows each program's picture.

### Fixed

- A 720p station (most ABC and FOX affiliates) played at 120 frames per second on Intel graphics and 30 without them. It now keeps its own 60 frames and is never deinterlaced or upscaled.
- A playlist or Xtream source with a password went offline at its first daily refresh, and an Xtream guide lost its password. Both refresh now, and a guide that fails says so in the activity log.

### Added

- The apps and web client check every server response against recorded examples, so a server change can't quietly break them.
- `-staging` runs a test copy next to a real server without recording, scanning, or pulling the guide.

## 0.5.0 — 2026-09-24

The guide fills in from the broadcast, and Settings says how the antenna is doing.

### Added

- A channel with no listings gets them from the broadcast when that channel is tuned, and an idle tuner checks the ones that are still empty.
- The guide runs as far as the listings go. A row says which day they run through, and a program says where its listing came from.
- Settings shows each channel as Great, OK, Weak, or Lost. Check all channels uses a free tuner and stops when you start watching.

## 0.4.0 — 2026-09-24

Broadwave can take a tuner, a playlist, or a free-channel server, and a new install walks you there.

### Added

- The server finds an HDHomeRun on the network, and looks harder for the other servers people already run.
- A playlist keeps the channel details Channels uses, including artwork and its own guide. A big list asks what to keep.
- Xtream Codes, tvheadend, Channels DVR, and the usual emulator playlists can be added. Passwords stay masked.
- Add free channels finds a FastChannels, Pluto, or Samsung server that is already running. Streams that need DRM are left out.
- Setup is five steps: sources, channels, guide, recordings, and the apps. The same steps are on iPhone and Apple TV.
- Diagnostics says what to fix, in one line, when the network, disk, clock, or tuner is in the way.
- A source says when it goes offline, when it comes back, and when every stream from it is in use.

## 0.3.3 — 2026-09-23

### Fixed

- A channel that is just starting keeps enough of the broadcast for the picture to come out. The playlist was staying empty.

## 0.3.2 — 2026-09-23

### Fixed

- A preview still is saved. The temporary file name was not one ffmpeg would write.

## 0.3.1 — 2026-09-23

### Fixed

- A preview still waits long enough for the next keyframe, so a tuned channel actually gets one.

## 0.3.0 — 2026-09-23

The guide is there when you open the app, artwork stays sharp, and a channel that is already on can show a still.

### Added

- The web app and the Apple apps open on the last guide, then refresh. The first hours load first.
- A still from a channel that is already tuned, for listings and On now cards that have no artwork. Taking one never starts a tune.

### Fixed

- A small poster stays its real size instead of being stretched across the hero.
- Hiding a score no longer changes that score for the rest of the house.
- Side by side checks that the channels fit on the tuners before it starts them.
- The multiview title matches the layout.

## 0.2.0 — 2026-09-23

Everything since the first public image: multiview, a fuller guide, and sports that follow the game.

### Added

- Watch two or more channels at once. The web app has 2-up, 1+2, 1+3, quad, and picture-in-picture. iPhone, iPad, and Apple TV have the same idea, sized for each screen. Sound follows the tile you pick.
- The guide matches listings by call sign, takes a Schedules Direct account or an XMLTV link for channels the tuner guide skips, and keeps season, episode, and artwork with each program. Search covers titles, descriptions, and recordings.
- Sports reads a public scoreboard, links a listing to the game, and keeps recording until the game is over. Follow a team to record every game. Scores stay hidden on a recording until you have watched it.
- The server recovers after a crash or a stop: leftover transcodes are cleared, a cut-off recording is marked, and a show still on the air resumes.

### Fixed

- The Apple apps build on the Xcode version CI uses, as well as newer Xcode.
- The web app talks only to the versioned API.

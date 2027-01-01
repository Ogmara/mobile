# Changelog

All notable changes to the Ogmara Mobile App will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.68.0] - 2027-01-01

### Added

- **Creating a channel suggests a slug.** It is made from the display name while you type, also for Cyrillic and Japanese
  kana. For Chinese characters there is a neutral suggestion that you can change. What you type yourself is never replaced.
- **The app shows at once whether a slug is free.** It asks the smart contract. If a suggestion is taken, you get a free
  one. If the slug you typed is taken, one is offered. A slug you registered
  before is shown as yours, so you can finish a channel that was interrupted without paying again.

### Changed

- The form asks for the channel type and the name first. Once "Private" is selected, nothing is looked up.
- **Private channels have no slug field any more.** Their slug was never registered and never unique, so a public channel
  could always have the same one. The app now makes an internal slug. Existing private channels do not change.
- Search asks the node and no longer looks only at the first 50 channels (l2-node 0.169.0). It shows up to 50 matches.

### Fixed

- **Creating a channel works with a node address that starts with `http://`.** If the node redirects to https, the app paid
  for the channel, but never published it and did not join it. Messages and other changes did not reach such a node
  either, and there were no live updates. The app now uses the https address by itself.
  If this happened to you: create the channel again with the same slug. You do not pay again, and the channel gets its name.
- If the node does not confirm a new channel, the app says so.
- **Names and descriptions that are too long are refused before the payment.** The node counts bytes, so 33 Cyrillic or 22
  Chinese characters were already too long, and the channel was paid for but stayed without a name.
- A contract call that the Klever node refuses is no longer signed. The app shows the reason instead of a message about
  wrong fees.
- **Creating a channel whose slug you already registered** completes it if it was never published. A finished channel is no
  longer overwritten.
- A private channel with the slug `ogmara` can no longer take the place of the official channel in the list.
- Channel settings: names and descriptions that are too long for the node are refused with a clear message.

### Security

- Updated `ws` and `js-yaml` (GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525,
  GHSA-2xrw-5p2q-h55j). Only build tools use them, they are not in the app.

## [0.67.1] - 2026-12-30

### Fixed

- **A device that lost its encryption keys can read new direct messages again.** This happened when the keys were gone but
  the device was still registered. It then could not read anything until the sender's key changed for another reason. Now
  the sender's app makes a new key with the next message, or up to ten seconds later if it has just looked for new devices.
  This needs a node with l2-node 0.167.0. Messages sent in the meantime stay unreadable on that device.
- **Direct messages stay readable when the connection breaks while a new key is sent.** The app remembers which key
  numbers it has used and takes a new one for the next attempt, also on older nodes and after changing the node.
- Direct messages can be read with all keys in the key backup, including those that a program with the Rust SDK added.
- A new device of the other person gets the key before your next message is sent, not after it. If the node is slow,
  the app waits two seconds, or up to ten if a new key is needed and the current one still works for others.
- **Two of your own devices that write to the same person at the same moment** no longer make two different keys with the
  same number, if both use the same node. That could make messages unreadable for good. This needs a node with
  l2-node 0.167.0.
- If nobody on the other side could read a message with the current key and no new one can be made, the app now reports an
  error and keeps your text, instead of sending something unreadable.
- Tapping "Send" twice no longer sends a direct message twice, and text you type in the meantime stays.
- **Changing the account while a direct message is being sent:** the message is not sent, and no key of the old account gets
  into the session and key backup of the new one.

### Security

- Two moderate advisories in dependencies fixed: `minimatch` 11.0.31 (GHSA-p9q2-3w37-w9wr, build tools only) and
  `ua-parser-js` 0.7.42 (GHSA-xmcr-vgrj-vxj8, only used by the web variant of `expo-device`, not on phones).

## [0.67.0] - 2026-12-29

### Added

- **Videos play inside the app**, in channels, direct messages and news. They have a play button and, if the sender's app
  made one, a preview picture. The player has a button to save or share the video.
- The app makes that preview when you send a video. In encrypted chats it is encrypted like the video. Videos sent
  before have none.
- News posts show their videos. They were missing in the app.

### Fixed

- **Videos can be sent in private channels and direct messages.** They always failed with "could not read file bytes for
  encryption"; only photos worked.
- **The node owner's upload limit counts.** The app reads it from the node (l2-node 0.166.0) and names it when a file is
  too large. Older nodes take 10 MB, though the app said 50 MB. The app itself handles files up to 64 MB.
- The app keeps reacting while a file is encrypted or decrypted.
- Encrypted videos and other files are loaded when you tap them, not when they appear in the chat.
  Other apps now get them with their name and type.
- Files that were shared with another app are deleted with the other decrypted files when you log out.
- A news post is not published when one of its files is refused. It used to go out without the file.

### Changed

- PNG pictures and screenshots stay PNG in encrypted chats. They were turned into JPEG and could lose quality, but are
  larger now.

## [0.66.0] - 2026-12-29

### Security

- **Photos and videos lose their private data before the upload** (`@ogmara/sdk` 0.79.0): place, time and camera.
  This applies to chats, direct messages, news, avatars and channel logos, encrypted or not. The
  picture is not recompressed.
  - Subtitles, chapters, 360° photos and videos, and HDR photos keep working. A subtitle track is removed only when it
    holds camera data such as GPS coordinates. iPhone photos in Apple's own HDR format may lose
    the HDR effect.
  - Files that can't be cleaned (TIFF, camera raw, PSD, damaged photos or videos) are not sent, and the app says why.
  - WebM, AVI, MP3, PDF and SVG files are not cleaned.
  - Files uploaded earlier keep their data.

## [0.65.5] - 2026-12-29

### Security

- **A node can no longer obtain a login for another node** (`@ogmara/sdk` 0.78.0). The app signs its logins for one node
  and took that node's ID from the node itself. A hostile node could name another one and use the login there. The ID is
  now checked in the on-chain registry before anything is signed. The app does not choose a node that names another
  node's ID, leaves one in use for the fastest other node, and says why it can't be used when you pick or add it in the node list.
- Updated `node-forge` from 1.4.4 to 1.6.0, which closes several advisories (for example GHSA-4f24-j528-49r3). Build tooling
  only, not part of the app.

## [0.65.4] - 2026-12-27

### Fixed

- **The wallet said "Couldn't load balances" on a network with broken IPv6.** The app waited without end for the
  first address of a server that has both IPv4 and IPv6. It now tries IPv4 first, waits at most five seconds for a
  connection to each address and then takes the next one. This covers all requests, images and live connections:
  prices, tips and transfers were affected too.

## [0.65.3] - 2026-12-27

### Fixed

- **The app hardly reacted for minutes after switching to an account the node did not know yet.** Such an account
  has to solve a puzzle once per node. The app now loads news and channels meanwhile and solves it about
  five times faster (`@ogmara/sdk` 0.77.1).
- **A second new account on the same connection could not write**, because the app took the first one's puzzle for its own.
- **A tab could show the page opened last from the menu instead of its first page**, for example Accounts instead of
  Settings. The same happened with posts, channels and conversations opened from a link, a notification or another
  tab. Back from such a page now leads to the tab's first page.
- Accounts, Add account and Edit profile no longer show a second header saying "Settings".

## [0.65.2] - 2026-12-27

### Fixed

- **New members could stay without the channel key when two nodes had settled on different keys** for the same
  channel. The app tried to pass on the key the node in use refuses, even when it also held the right one.
  After a change of the node, the app now asks which key counts there before it writes.

### Removed

- The unused on-chain device link, which the coming contract 0.13.0 would refuse. Linking through the node is unchanged.

## [0.65.1] - 2026-12-26

### Fixed

- **A valid key of a public channel could still be replaced.** This happened on a device that held
  only the channel's old key from before keys were agreed through the node, when it wrote before it
  had received the current one. The app now looks for the current key, and otherwise says that it is missing here.
- **A single member could keep others from writing in a public channel** by starting new keys again
  and again. The app now goes on with the current key until a new one is final.

## [0.65.0] - 2026-12-26

### Fixed

- **"A member's device needs an app update" was shown without a reason.** The member list of a
  channel can hold a leftover entry of a device that joined before it was linked to its wallet.
  Such entries are now ignored.
- **A missing channel key showed "could not be set up yet"** when this device had just not received
  it in a public channel. The app now says so, and that your other device or a member who has the
  key can pass it on.

### Added

- **"Create a new key"** for the case that nobody who has the key of a public channel comes back.
  It asks first, because all members then need the new key.

## [0.64.4] - 2026-12-26

### Added

- Tips, transfers and staking show the amount and the full address, and are sent only after you confirm.

### Fixed

- **A payment could be made twice after a lost answer.** When the connection broke off right
  after sending, the app said "failed" although the transaction may have gone through. It now
  looks the transaction up first, and a new try cannot be executed in addition to it, also
  after a restart. The message names the transaction and opens its explorer page.
- **No transaction worked on mainnet.** Tips, transfers, staking, registration and channel
  creation used the host names `api.klever.org` and `node.klever.org`,
  which do not exist. All Klever hosts now come from one place.
- **A tip note with an emoji or letters such as Cyrillic or Japanese made the tip fail**
  before anything was sent. Such notes now go through.
- **An amount typed with a comma was cut off:** "1,5" was sent as 1. A comma now counts as the
  decimal separator for tips, transfers and staking. Unclear amounts ("1.000,5") and
  amounts with more decimals than the token has are refused.
- The label of the "Send Tip" button was cut off, and both buttons of the dialog had different heights.
- A node that is busy (429) is asked again after a short wait (sdk-js 0.76.0).
- **A public channel name is checked on the chain before anything is paid.** A name taken by
  someone else is refused without costs. A channel this wallet already registered, for example when the
  answer got lost, is continued without paying a second time.
- A channel creation that failed on chain is reported as failed.

## [0.64.3] - 2026-12-25

### Changed

- **The start chooses the node by latency first.** The app now remembers the nodes that
  answered before, asks all of them at once and takes the fastest, usually within a tenth
  of a second. Before, it waited for the full search (registry, node lists), which takes
  seconds and meanwhile loaded everything from the node used last. The full search now runs
  after the start.

### Fixed

- **A node you picked is no longer forgotten when it is unreachable once.** The app uses
  another one meanwhile and goes back to yours when it answers again: after the start, when
  you return to the app, or at the next start. A dead favourite costs a start
  about 3 s when another remembered node answers.
- A node removed from the list is no longer asked at the next start.

## [0.64.2] - 2026-12-25

### Fixed

- **News could go blank.** Opening a post, then its author's profile, then the same post
  again, and going back ended on an empty News page. The app now returns to the post that
  is already open. Conversations, the post editor and the channel settings had the same
  problem and are fixed too, also when opened from the address book, a notification or a link.
- **The full news page showed the wallet address instead of the user name.** It now shows
  the name of the author, of the author of a reposted post, and of everyone who commented
  (with the verified badge). Bookmarks, notifications and the quoted post in the feed and
  on profiles show names too.
- When the same user appeared several times on a screen, only one place got the name and
  picture on the first visit. Now all of them do. Names are asked for six at a time, and
  a node that stalls no longer keeps a name missing until the app is restarted.
- A notification about a direct message without a valid sender is ignored.

### Changed

- `react-native-screens` 4.30.1 → 4.31.0.

## [0.64.1] - 2026-12-25

### Fixed

- **A fresh install could find no node although nodes were running.** Nodes whose last
  on-chain anchor is older than seven days were never tried. A node stops anchoring when
  its wallet runs out of KLV, but keeps working. When no recently anchored node answers,
  the app now tries the older registered nodes too, newest anchor first.
- **A first start could be slow and end up on a far-away node.** The app no longer waits
  longer than 3 s for a node that does not answer (before: 5 s). After a first start it
  looks once more and moves to another node when that one is clearly faster.
- **A saved node that is gone no longer delays the search by 10 s or more.**
- A node that starts to answer and then stalls no longer blocks the search until the app
  is restarted.
- **The fastest node is measured more reliably.** Each node was timed once, including the
  connection setup, so one lost packet could make the nearest node look like the slowest.
  Each node that answers is now timed twice and the better time counts. The times in the
  node list are therefore often lower than before.
- At the next start the app keeps using the saved node, as before, and now moves to another
  one when that is at least 50 ms faster (before: 120 ms, on the less exact times).

## [0.64.0] - 2026-12-25

### Changed

- **New installs start on mainnet.** An app that was already in use without a chosen
  network was on testnet and stays there.
- **The debug page is hidden.** Tap the version in Settings ten times in a row to open
  it. It still holds the network switch and the logs.
- The exported debug report names the real app version and the network.

### Fixed

- **"Disconnect" could delete every wallet on the device instead of the active one**
  (since 0.47.0). After a normal start it did not know which account was active, and
  then removed them all. It now removes only the account that was on screen when you
  confirmed. Otherwise nothing is removed, and the app says so.
- Only one wallet action (switch, add, remove, disconnect) runs at a time. A second one
  started meanwhile could hit the wrong account.
- When adding an account failed halfway, transactions and "Export key" could use the new
  account while the old one was shown.
- Switching accounts in the first moment after the start could mix two accounts until
  the next switch or start. Wallet actions are refused until the wallet is loaded.
- An account added while the list was being refreshed could be missing from the list.
- When the phone's storage failed while a wallet was being removed, its key could stay on
  the device and the wallet come back after a restart, although the app reported success.
  Deleting is now tried again, and if it still fails the app says so.
- After removing the last account, the app no longer keeps its signer in memory.
- When the node changed while an account was being switched, created or imported, the
  connection could go on signing as the previous account, or encryption stayed off
  until a restart.
- One failed check of the saved node could leave the app offline although the node works.
- **After changing the network, the node list still showed nodes of the other one.**
  Nodes that name another network are now left out. One that can't be reached and
  never named its network can still be listed.
- After changing the network, the app reconnected to the saved node of the old one and
  showed it as connected, and could pick such a node automatically as the fastest. It
  now looks for a node on the right network.
- Adding a node by hand that is on the other network now says so instead of connecting.
- A node of a private address with https can be added by hand.
- Removing a node you had added from the list was forgotten when the list was refreshed.
  (One listed on-chain or by another node still comes back.)
- A node you picked while the app was still starting or searching could be replaced by
  an automatically chosen one.
- After an automatic change of node, this device's encryption key was not published on
  the new one until the next start, so others could not encrypt to it there.

### Security

- Android releases are built by GitHub and signed with Ogmara's own key. Test builds up
  to now used the public Android debug key, so anyone could have made an update for them.
  Such a test build does not accept the new APK as a normal update. **Do not uninstall
  it without a backup of your wallet keys**: uninstalling deletes them.

## [0.63.2] - 2026-12-25

### Fixed

- **After moving from testnet to mainnet (or back), "Message-key backup paused"
  stayed on screen and Retry did not help.** The app remembered per wallet that a
  key backup exists, but not on which network, so it took a new network's empty
  answer for a lost backup. It now remembers this per wallet and network, for both
  backup formats, for the recovery code and for the reminder to create one.
  Existing records stay valid for testnet, and for mainnet if the app was used
  there before the update.
  **If you already moved to mainnet with an older version,** the message can stay after
  the update: the app cannot tell whether a mainnet backup once existed. If you
  never had a backup on mainnet, choose "Replace" once to end it.
- The check on other nodes before a first v2 backup is created also counted known
  nodes of the other network. They could never confirm, so the backup was not
  created automatically.
- That check now goes through the list of known nodes until it has found enough on
  the right network, instead of only looking at the first few. A node it did not
  get to counts as "may have a backup", so no new one is created over it.
- A node known under two addresses could confirm twice that no backup exists, even
  the connected node itself. Each node now counts once, and one that refuses to
  answer counts as "may have a backup".
- "Restore with recovery code" said that no backup exists when other nodes
  that may have one could not be asked. It now reports a failure.

## [0.63.1] - 2026-12-24

### Fixed

- **On-chain device link, revoke and key-rotation calls used a wrong key format.**
  The key was sent as 32 raw bytes, but the contract stores keys as their
  64-character hex text and refuses the call. No screen uses these functions yet.
  Now the same as web 0.89.1 and desktop 1.89.1: keys are sent as hex text
  (lowercase when linking, the spelling found on-chain when revoking), a link is
  always a full one, and `waitForTxResult` reports the on-chain result.
- The verification texts said about 4.4 KLV network fee; it is about 11 KLV. The
  verification fee itself was already read live and correct.

## [0.63.0] - 2026-12-16

### Added

- **Post-quantum activation rotation** (protocol §8.1.6, clients §8.4 5b; plan
  Phase 6). Only where the configured network's activation is set and has
  passed — testnet from 2027-01-08T00:00:00Z; never on mainnet (active from 0):
  - **Private channels** (private-range id or a pinned creator): a channel whose
    trusted key was established before the activation (or has no `key_ts`)
    moves to `epoch + 1` before the next send or cover. A send rotates at once
    (the user sees "re-keying…"); opening the channel or a background cover
    pass waits the spec's per-(channel, wallet) stagger (up to 10 min), then
    re-checks whether another member already rotated. A pre-activation key is
    never sent under and never covered (the post-quantum floor, re-checked on
    every send and pass). Public / ReadPublic channels are not forced.
  - **DMs**: your own sending key is not used once its `key_ts` predates the
    activation; the next send opens a fresh epoch above everything either side
    has. Several of your devices may each open one fresh epoch, all readable.
    Never staggered.

### Changed

- Requires sdk-js 0.75.0 (testnet activation value). **A testnet node must run
  l2-node 0.157.0+**: an older node does not report the value and is refused
  for key wrapping ("node/client mismatch").

### Fixed

- **Buttons that opened a screen in another tab did nothing.** "Send message" on a
  profile opened outside the DMs tab, a post on a profile outside News/Search, the own
  profile's Settings, a bookmarked post, a mention/reply/DM in Notifications, channel
  Admin from Search and editing a post from Search all navigated to a screen the
  current tab's stack does not have; React Navigation dropped the action (silently in
  release builds; the profile button since 0.10.0). They now go through
  `navigateAnywhere` (`src/lib/crossTabNav.ts`), which opens the screen in the tab
  that owns it. `crossTabNav.test.ts` scans every screen against the tab stacks so a
  new flat cross-tab navigate fails the tests. Tapping a DM push notification had
  the same bug outside the DMs tab and now opens through it. `NewsDetail`,
  `ComposePost` and `ChannelAdmin` got a per-post / per-channel `getId`, so a
  cross-tab open never reuses an instance seeded with another post's or channel's
  state (an edit form for one post could otherwise save another post's text), and
  `ChannelAdmin` is also registered in the Search stack next to its channel.
- **An open DM conversation never showed new messages.** The node never pushed a
  DM sent through `POST /api/v1/dm` to sockets on the same node (fixed in
  l2-node 0.157.1), and mobile — unlike web — had no poll. The open conversation
  now re-fetches every 8 s while focused and in the foreground, keeping optimistic
  sends the server page does not hold yet and skipping unchanged results.
- **A DM I sent to someone else could appear in the open conversation.** The live
  handler accepted every own-authored DM; it now requires the DM's recipient to
  be the open peer (the node echoes own DMs from every device of the wallet).
- **Back after posting showed the submitted form again.** Saving a post now uses
  `popTo('NewsFeed')` instead of `navigate`, which in React Navigation 7 pushed a
  second feed over the form (Back → the form → a second post).
- **A DM could be sent under a key the node supplied.** Own DM keys served by
  the node are not signature-checked yet, so a malicious node could plant one —
  via a key fetched to show your own messages, or by replacing a restored key's
  bytes — and the next send used it. Now only a key this device created, or the
  first key it picked up while it had none, is used for sending; keys fetched to
  decrypt and keys restored from the backup are used to decrypt only, and a
  fetch never replaces a sending key. A node answer for another epoch than the
  one asked for is refused. (The first pick-up, also after a restart, and the
  check right after creating a key still trust the node until own keys are
  signature-checked.)
- After an app restart, a contact's newly added device receives your current
  DM key with your next message (before, an incoming message could wrap a key
  fetched from the node to it).
- A DM epoch is never created over a key this device already holds (e.g. one a
  backup restore brought in meanwhile), and DM epochs above 2^32 are refused, so
  a hostile node can no longer make a conversation silently undecryptable.
- A DM key creation still running from before a sign-out and back no longer
  clears the in-progress marker of a newer one (which could start a second key
  at the same epoch and leave some of the contact's devices unable to read).
- **A DM re-key could reuse an epoch one of your devices already holds**, which
  could make your messages unreadable for the other side, or send under an old
  key again. When your device list or any of your own devices' key slots could
  not be read, that read counted as "no key" (and this device's own slot counted
  as empty when its key did not unwrap). Now every own slot is read (with
  retries) and its epoch counts whether or not it unwraps here; a failed read
  makes the send fail instead (retry it). The new epoch is also above the
  epochs this device knows locally and, on l2-node 0.157.0+, above the highest
  epoch any of your devices ever used (also revoked or replaced ones the device
  list no longer shows). Matters more from the activation, when every
  pre-activation DM key re-keys.
- A test that builds a classic wrap no longer depends on the testnet gate (it
  would have failed after the activation).

### Security

- Dependencies (build tooling only, nothing shipped): semver 6.3.2 / 7.8.6
  (GHSA-rfgr-cjwv-66j6, ReDoS), via `npm audit fix` (patch bumps only).

versionCode 90.

## [0.62.1] - 2026-12-09

Follow-up to 0.62.0 (cross-client patch with web 0.88.1 / desktop 1.88.1).

### Fixed

- **Key backup v2 "Replace" minted even when the check of the other nodes
  itself failed**; it now fails instead and replaces nothing (peers that do not
  answer still count as having no copy, as before).
- This device's own channel-key wraps from before a device-key rotation now
  also verify in the epoch flow (retired-key fallback; reads were already
  covered in 0.62.0).
- A failed read of the saved network no longer fixes "testnet" for the whole
  session; only a successful read is kept.
- "N devices need an update" notices use the singular for one device.

### Added

- Settings → E2E self-check shows how many recently unwrapped channel keys were
  wrapped hybrid vs classic.

versionCode 89.

## [0.62.0] - 2026-12-09

Post-quantum hardening, client side (protocol §2.4, §2.5, §8.1; clients §8.4,
§8.5.1). Same rules as web 0.88.0 and desktop 1.88.0. Requires `@ogmara/sdk`
0.74.0 and an L2 node that lists `pq_kem_v1` (0.156.0+) for hybrid wraps.

### Added

- **Hybrid post-quantum key wrapping (X-Wing: ML-KEM-768 + X25519).** Every
  device gets a KEM seed (SecureStore `ogmara.e2e.kem_seed.<addr>`, created once,
  single-flight) and binds its KEM public key to its encryption key (binding v2).
  DM and channel keys are wrapped hybrid to every device whose KEM key verifies
  as bound to exactly that row's device and encryption key; unwrapping dispatches
  on `wrap_alg` and never falls back between algorithms.
- **Post-quantum gate.** Decided for this app's CONFIGURED network (Debug →
  Klever network), never for the network a node reports. While the gate is on,
  a device without a usable KEM key gets no wrap ("needs an app update", shown in
  the DM and channel headers with counts), and nothing is wrapped classic. A node
  that disagrees on the activation time, can't store hybrid wraps, or doesn't
  answer `/health` gets no wrap either, with its own message. The gate is OFF on
  testnet and ON on mainnet from activation.
- **Key backup v2 + recovery code** (Settings → Encryption & key backup). A random
  vault root key opened by slots: the wallet's signature (the same signature as
  the v1 backup, so no extra prompt) and an optional recovery code (9 groups,
  shown once, 2 groups retyped to confirm; never on the clipboard, inputs don't
  learn or suggest). v2 restores before v1 and publishes (and reads back) before
  v1; it keeps publishing on its own while v1 is blocked. A first v2 backup is
  created only for a brand-new wallet or after other nodes confirm none exists;
  copies held by other nodes are adopted and merged. Its own notices: can't be
  opened (restore with the recovery code, Retry, Replace), missing (Retry,
  Replace), written by a newer app, and "your recovery code no longer works".
  Replace needs two separate confirmations and first asks other nodes, adopting
  their copy when one still exists. A one-time nudge offers a recovery code after
  the first v1 → v2 migration.
- **Device-key rotation** when the node confirms our encryption key was revoked,
  or our KEM key binding conflicts (a lost seed). A second node on the configured
  network that lists `pq_kem_v1` must refuse the same binding first; at most one
  rotation per account per 24 h. Old keys go to an append-only archive (up to 16
  per account) and are still tried for older messages.
- **"Your recovery code no longer works"** is kept per account until dismissed
  and shown once as an alert when it is detected (not only in Settings).
- **Diagnostics:** Settings → E2E self-check now also shows the device's KEM
  binding and the node's post-quantum state; the DM self-check reports `wrap_alg`
  and the devices needing an update.
- **First run:** on a device with no account at all, every "Connect wallet"
  place (wallet, receive, staking, notifications, DMs, bookmarks, channel
  composer, channel join, edit profile, compose, create channel, follow, react,
  bookmark) now offers or opens account creation. With accounts on the device the
  existing behaviour stays.

### Changed

- The API client and the live socket carry the configured network
  (`expectedNetwork`) and refuse a node on another network. A network change in
  Debug now asks for an app restart (the session's vault and key state belong to
  the old network). **Mainnet users must set the network to mainnet** there:
  mobile still defaults to testnet (this default flips at mainnet launch).
- Encryption errors on DM send and edit now say what happened (the person's
  devices need an update, the node refused a classic wrap, node/app mismatch,
  node needs an update, node didn't answer) instead of a raw message.
- A DM wraps to at most the 32 newest device rows per wallet a node lists
  (nodes keep at most 10 active keys per wallet, so an honest node never hits
  it); the rows are checked one at a time.
- Channel cover passes skip devices without a usable KEM key without marking
  them covered, so they are picked up once they update; one device's bad key no
  longer stops the others.
- Settings: the screen lifts its content above the keyboard (first text fields
  on it).
- **Dependencies:** `@noble/post-quantum` 0.7.1 and `tweetnacl` 1.0.3 added,
  pinned exactly (runtime). Metro forces a single copy of both and of
  `@noble/curves`; the production bundle has one copy of every `@noble/*`
  package, `@msgpack/msgpack` and `tweetnacl`.

### Fixed

- **Wallet showed no tokens when loading failed.** A timeout, HTTP error or
  malformed reply from the Klever API used to look like an empty wallet. The
  load is now retried once and then shows "Couldn't load balances" with Retry
  (wallet and staking screens); a refresh that fails keeps the last amounts and
  says so. An address that has never been on chain still shows as empty.
- **Creating or importing an account left you on the start tab** instead of
  Accounts (the switch remounts the navigator under the old screen). You now land
  back on Accounts.
- **Accounts showed "Unnamed" for every row for ~2 s** when opened. Names are
  read in parallel, the last known names show immediately, and a row says
  "Unnamed" only once its read says so.
- **App lock:**
  - an iteration-count migration cut off between its two writes, or a corrupt
    stored count, no longer locks the PIN out; the current count is also tried
    and the stored count repaired;
  - the lock screen re-reads the cooldown after an error part-way through
    recording a failed attempt;
  - a biometric error counts as a failed attempt instead of an unhandled
    rejection.

### Removed

- The unlock side of PIN-at-rest vault encryption (`vaultUnlockWithPin`,
  `completeDeferredV3`, and the vault re-encrypt in the PIN iteration
  migration). The git history shows the only writer of that format,
  `vaultEncryptWithPin`, never had a caller in any version, so no device holds
  it; the re-encrypt would have stored the key under a key the unlock never
  returned. Read-only detection stays.

### Security

- `minimatch` 11.0.8 → 11.0.12 via `npm audit fix` (GHSA-3924-r96c-gp9w, low:
  a `__proto__` key bypassed the matcher cache's weighting; in Expo's fingerprint
  tooling, **build-time only**, not shipped). `npm audit`: 0.

### Known limitations

- Older app versions (before 0.62.0) that try to wrap a key classic after the
  activation are refused by the node (`key_wrap_pq_required`); their users must
  update. What 0.61.0 does with that refusal (read from its code; not observable
  live yet, the gate is off on testnet): a DM send shows the raw node error
  (`API error (400): {"error":"key_wrap_pq_required"…}`, cut to 150 characters)
  and sends nothing; a channel cover pass logs the target as rejected and counts
  it as done for that epoch (no retry loop), so that member gets no key from
  this device. Nothing crashes.
- Replacing or removing an existing recovery code is not available yet.
- The recovery code screen does not block screenshots (no app screen does).
- Per-device "needs update" markers, activation-time DM key rotation and signed
  DM `key_ts` follow in a later release (post-quantum plan Phase 6).

## [0.61.0] - 2026-12-03

### Changed

- **`@noble/hashes` 1.8.0 → 2.4.0 and `@noble/ciphers` → 2.4.0**, pinned exactly
  (runtime crypto dependencies; no advisory — alignment with `@noble/post-quantum`
  for the planned hybrid key wrapping). Published tarballs verified: SLSA
  provenance, no install scripts, lockfile integrity matches the registry.
  Known-answer checks show PBKDF2, HKDF, AES-GCM, SHA-512 and Keccak-256 outputs
  byte-identical to 1.8.0; 2.x throws on string input instead of hashing it.
  Imports use the `.js` subpaths; `randomBytes` for the settings-sync nonce now
  comes from `@noble/ciphers/utils.js` (2.4 no longer exports it from
  `webcrypto`; it reads the CSPRNG at call time and throws if none exists).
  Metro still bundles exactly one copy of each `@noble` package. Requires
  `@ogmara/sdk` 0.73.0.

### Fixed

- **App lock could get stuck.** A failing PIN key derivation (for example a
  corrupt stored iteration count) left the unlock promise unsettled, and the lock
  screen had no `finally`, so it stayed in "checking" for good. The derivation now
  rejects, and the lock screen always releases and shows the generic error
  without counting a failed attempt.
- A correct PIN is no longer counted as a failed attempt when the write that
  resets the failed-attempt counter fails afterwards; only a failed token
  decryption counts as a wrong PIN.

## [0.60.2] - 2026-12-03

### Security

- **`i18next` 26.0.1 → 26.7.2** (GHSA-6jcc-5g8w-32mx: `deepExtend` recursed
  into inherited built-ins, DoS). **Runtime**, shipped in the app bundle;
  within the existing `^26.0.1` range.
- Build tooling only (Expo CLI / Metro, not in the app):
  `cross-spawn` 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m, command injection on
  Windows), `ws` 7.5.13 / 8.22.2 → 7.5.14 / 8.23.1 (GHSA-37g9-w4hg-h9qr, pong
  memory exhaustion in the dev server), `terser` → 5.51.4
  (GHSA-6jpm-p5cq-9q44, sourcemap `sourcesContent` leak), `node-forge` →
  1.4.4 (GHSA-w73w-hhm4-q25p).
- All lockfile-only via a non-forced `npm audit fix`; `npm audit`: 0. Verified
  with `tsc`, all 395 tests and a release APK build.
- `app.json` `versionCode` was 84 while the Gradle build used 85; both are
  now 86.

## [0.60.1] - 2026-11-22

### Fixed

- **Links in your own chat messages were invisible.** Own bubbles are filled
  with the accent colour and links were always drawn in the accent colour, so
  a message containing only a link looked like an empty bubble (the link
  still worked when tapped). Links in own bubbles now use the bubble's text
  colour and stay underlined; other bubbles keep the accent link colour.

## [0.60.0] - 2026-11-20

Message permalinks (spec 06 §6.5; mobile phase of
`docs/planning/message-permalinks-plan.md`). Ports the web 0.86.0 / desktop
1.86.0 behaviour onto the React Native screens; needs l2-node 0.150.0+ for the
`around` jump and `@ogmara/sdk` 0.71.0 (`buildPermalink` / `parsePermalink`).

### Added

- **Open a link to a chat message.** `ogmara://chat/<id>?msg=<hex>` (and the
  same route behind `https://ogmara.org/app/#/…`) opens the channel with ONE
  `GET …/messages?around=<msg>&limit=50`, centres and highlights the message,
  and shows a "Viewing older messages · Jump to present" banner. Scrolling up
  pages older history (`before`, gated on `has_more_before`, else `has_more`),
  scrolling down pages newer (`after`, gated on `has_more_after`); when the
  window reaches the newest message it rejoins the live view. Live messages
  that arrive meanwhile are held back (the banner counts other people's) and
  the channel is marked read only once the view is back at the live end.
  Outcomes get their own notice: "This message isn't on your current node"
  (`target_found: false`) with a node picker that retries the jump on the
  chosen node; an older node without `around` (no `target_found`) lands on the
  message if it is in the newest page, else says the node can't jump there; no
  access / channel gone are told apart via the channel record, with Join for a
  public channel.
- **Mention notifications open the mentioned message**, not just the channel.
  The push's `channel_id` / `msg_id` are validated through `parsePermalink`;
  a bad `msg_id` opens the channel only.
- **Older history in channels.** The channel view used to fetch a flat page
  and stop; it now loads the newest page (100) and older pages of 50 as you
  scroll up.
- **Copy link / Share…** in the message long-press menu. For a private or
  encrypted channel the toast says only members can open the link.
- **News:** a Share button on the post, the post's comments listed under it
  (as served inline by the node, max 200) each with a copy-link button, and
  `ogmara://news/<hex>?c=<hex>` scrolls to and highlights that comment. A post
  opened from a link is now loaded from the node — it used to show "Not found"
  without a feed-provided copy.
- Ogmara share links inside messages and posts open in the app instead of the
  browser.
- **No silent join from links.** An encrypted public channel opened from an
  inbound link or a push (internal `fromLink` marker, set only by the
  link-resolution path) is no longer auto-joined; a "join to read" bar with a
  Join button joins on tap. In-app navigation keeps the automatic join.
- Posting a comment on a news post reloads the comment list.
- 21 new strings in all 7 locales.

### Changed

- **Every inbound link goes through `parsePermalink`** (`lib/deepLinkPaths.ts`,
  `resolveInboundPath`) before navigation: chat / news / join links are rebuilt
  from the parsed target, so a link's own query keys never reach a screen; a
  malformed target is dropped silently and the bare channel / post / join page
  opens if its id is valid; anything else is ignored. The route table moves to
  `chat/:channelId` with `channel/` kept as an alias for existing push links;
  the Chat and News stacks keep their list screen underneath a linked screen.
  Only the exact share base is accepted for https links
  (`https://ogmara.org/app` followed by the `#/` route); the bare-host prefix
  and non-hash paths are ignored.
  The join page still treats `node` as UNTRUSTED (`validateNodeUrl` before any
  fetch, host-only display) and never switches the user's node — it federates,
  as before.
- `lib/share.ts` builds every link with the SDK's `buildPermalink` (chat,
  news post, news comment, public invite); identical bytes to web / desktop.
- `ChannelMessages` route params gain `msgId?` (both stack declarations) and
  `channelName` becomes optional (resolved from the channel record);
  `NewsDetail` gains `commentId?`.

### Fixed

- Bookmarks, the news feed and user profiles showed the raw key
  `message_deleted` for a deleted item; they now use the existing
  "deleted" string.
- The newest-page fetch replaced the message list, dropping a live message or
  an unconfirmed send that landed while it was in flight; it is now merged.
- The live-message cap sliced by array position, which with fetched (oldest-
  first) and live (newest-first) rows mixed could drop the NEWEST rows; it now
  keeps the newest by timestamp and re-arms "older history" when it sheds.
- The launch link was re-applied on every unlock (the navigation container
  remounts behind the lock screen); a link that arrives while locked is now
  opened after unlock, and a cold-start link is re-dispatched when the tab tree
  remounts for the restored account (first restore only — never across an
  account switch).
- A link that brought the app to the foreground right before the auto-lock
  engaged is replayed after unlock; a push tapped while locked is opened after
  unlock only once the navigator has remounted. The cold-start re-dispatch runs
  at most once per process.
- Deleted news comments show "This message was deleted" with no link button;
  a deleted reposted original used a missing string key and now shows the same
  text.
- A jump whose account changed mid-request no longer leaves "Jumping…" up; a
  landed jump that rejoined the live view clears its target from the route so
  it is not re-run.
- A jump is dropped, never re-run, when the account changes; every page /
  jump result is discarded if the channel, node, account or jump changed while
  it was in flight. The jump window is never written to the message cache —
  only the contiguous live view is.

### Security

- `npm audit --omit=dev` and `npm audit`: 0 vulnerabilities. No dependency
  changes.

### Known limitations

- OS-level `https://ogmara.org/app` links (Android App Links / iOS Universal
  Links) are not registered yet (plan Phase 7: `intentFilters` with
  `autoVerify`, `associatedDomains`, website `.well-known` files — blocked on
  the release keystore fingerprint and Apple Team ID); `ogmara://` links work.
- A comment beyond the node's 200-comment inline cap opens the post without
  scrolling.
- Deferred: the `channel_invite` push route still opens the join screen as
  the only screen in the Chat stack (no list underneath, no `initial: false`)
  and is not routed through the permalink validator beyond its id check.

## [0.59.2] - 2026-11-15

### Fixed

- **A message with only an attachment (no text) could not be sent** in channels.
  `handleSend` read `pendingAttachments` / `pendingEncryptedMedia` through a
  stale closure (they were declared after the callback and left out of its
  dependency list), so an attachment-only send saw empty lists and silently did
  nothing; it only worked once text had been typed because typing re-created the
  callback. The state is now declared before the callback and is in its deps
  (the DM screen already had this right).
- **Inline images were not placed inside the message bubble** (shifted right and
  running past the bubble's right edge). The image width was derived from the
  window width, but the bubble is capped at 90% of the message list's content
  width and the image sits inside the bubble's own padding; the width now uses
  those real bounds.

## [0.59.1] - 2026-11-15

### Fixed

- **Every upload failed with "Unsupported FormDataPart implementation"** after
  the SDK 58 upgrade: Expo's new global `fetch` no longer accepts React
  Native's `{ uri, type, name }` FormData parts. Uploads (chat attachments,
  encrypted media, post attachments, avatar) now build the multipart body in
  JS (`lib/multipart.ts`, `lib/mediaUpload.ts`) and post it as bytes with an
  explicit boundary; header values are stripped of CR/LF/quotes so a file name
  cannot inject headers.
- **A joined channel could be missing from the channel list.** The list asked
  the node for 20 channels per page (desktop and web ask for 50) and only
  showed joined channels that were in that page, so a freshly created or synced
  private channel could stay invisible even after a restart. The list now asks
  for 50 and fetches any joined channel it lacks by id (capped at 40 per load).
  A failed save of the new channel to the joined set is now logged in the debug
  log instead of being swallowed. The by-id fetch takes the most recently
  joined channels first when the cap bites, and skips the limited stub the node
  returns for a private channel the account is not a member of.
- A slow channel-list response for the previous account could overwrite the
  current account's list (`useApi` had no stale-response guard); only the newest
  request may now write state.
- Upload size is now checked in the upload helper, using the larger of the file
  system's size and the picker's, before the file is read; when neither is known
  (the file system reports 0, not null) the file is still read but rejected by
  length before anything is sent. The avatar cap (5 MB) is enforced there too
  (it was skipped when the picker gave no size), and the "file too large" error
  shows a readable message in the profile and post screens.

### Known issues

- l2-node applies a 10 MiB request-body limit to every route, including media
  upload, while the apps and `max_upload_size_mb` allow 50 MB, so uploads over
  10 MB are rejected by the node (pre-existing; needs a node-side per-route limit).
- Expo's `fetch` ignores `cache: 'no-store'`; on iOS the shared URL cache could
  serve an authenticated GET across accounts. Android is not affected. To close
  before an iOS release (node `Cache-Control: no-store` on authenticated
  responses or a request header in the SDK).

## [0.59.0] - 2026-11-11

Platform upgrade: **Expo SDK 54 → 58** (React Native 0.81.5 → 0.88.1, React
19.1 → 19.3, TypeScript 5.9 → 6.0, reanimated 4.1 → 4.7, gesture-handler
2.28 → 3.3, screens 4.24 → 4.30, async-storage 2.1 → 2.2, every `expo-*`
module to its SDK 58 release). `npm audit` goes from 14 findings to **0**.

### Security

- Closes the 14 findings left by 0.58.1 (build/dev tooling only, none shipped
  in the APK): `image-size` (high; current Metro no longer depends on it) and
  the 12 moderate + 1 low `@expo/*` / `glob` / `uuid` / `xcode` / `deepmerge`
  findings, all resolved by the SDK 58 dependency set.
- `minimatch` (GHSA-g3hv-75wg-m249, moderate DoS) is pinned to `^11.0.1` for
  `@expo/fingerprint` via `overrides` because that package still pins `^10`;
  remove the override once Expo's fingerprint depends on `>=11.0.1`
  (`package.json` `//overrides-minimatch`).

### Fixed

- **Saving an image to the gallery always failed** after the upgrade
  (`expo-media-library` ≥ 56 made the root import the new API; the old
  `saveToLibraryAsync` now throws). The viewer uses
  `expo-media-library/legacy`.
- **`File.write()` became asynchronous in `expo-file-system` 58**; the
  fire-and-forget call sites (share-as-file, image save, decrypted-media disk
  cache) now use `writeSync()` so the file is complete before it is shared,
  saved or rendered (otherwise a half-written cached image could be served for
  the whole cache TTL).
- Type fixes for the new React Native typings (`TextInputInstance` refs,
  `ListViewToken`, list footers, `Buffer` access, a handler return type).

### Changed

- `app.json`: splash screen is configured through the `expo-splash-screen`
  plugin (the top-level `splash` key is no longer read; background stays
  `#0E1621`); `userInterfaceStyle` needs `expo-system-ui` (added);
  `edgeToEdgeEnabled` and `newArchEnabled` removed (edge-to-edge is mandatory on
  Android 16, the old architecture is gone). Added the now-required direct peer
  dependencies `expo-font` and `react-native-worklets`.
- Android status/navigation bars are transparent (edge-to-edge) and the splash
  uses the AndroidX SplashScreen API — verify the look on a device.
- Expo plugins `expo-sharing` and `expo-status-bar` were added to `app.json`
  by prebuild (no new permissions; incoming-share handling stays off). The
  external-storage permissions in the manifest are now capped at Android 12L
  (`maxSdkVersion="32"`), narrower than before.
- Native project regenerated with `expo prebuild --clean`. The debug keystore
  is unchanged (checked by md5), so `adb install -r` still upgrades in place and
  keeps the wallet. R8 minification stays **off** (the SDK 58 template turns it
  on; it is untested here and would make this APK behave differently from every
  APK tested so far) — see BUILDING.md.

### Known limitations

- Not exercised on a device yet; manual smoke test required (launch, wallet
  unlock, vault restore, push token registration, image save/share, splash and
  status bar look, key-epoch flows).
- `Gesture.Pinch/Pan/Tap` in the image viewer are deprecated in
  gesture-handler 3 (still work); `shouldShowAlert` in the notification
  handler is deprecated; `FileInfo.modificationTime` is deprecated.

## [0.58.1] - 2026-11-11

### Security

Dependency scan (`npm audit`), **build tooling only — none of it ships in the
APK**. A plain non-force `npm audit fix` (lockfile only, no `package.json`
dependency change) took the findings from 19 to 14 and cleared the one
critical and three of the four highs: `shell-quote` (critical, via
`react-devtools-core`), `node-forge` and `undici` (high, via `@expo/cli`), plus
a `ws` bump. Verified: `tsc` clean, 359/359 tests, and `expo export --platform
android` produces a Hermes bundle of the same size whose only byte differences
are the same ~30-byte non-deterministic region and footer checksum that two
exports of one tree also differ in (the JS payload is unchanged).

**Still open — 14 findings, no fix reachable without a breaking upgrade:**
- `image-size` (high; DoS via crafted JXL/HEIF/ICNS images): pinned by
  `metro@0.83.3` (`^1.x`). Fixed only in current metro (0.88 no longer depends
  on it), i.e. Expo SDK 54 → 58 with a React Native bump. Reachability: used
  by Metro when bundling image assets on the developer machine; needs a
  malicious image committed to this repo.
- 12 moderate + 1 low (`@expo/*`, `expo-constants`, `expo-notifications`,
  `glob`, `minimatch`, `uuid`, `xcode`, `deepmerge`, …): resolved by the same
  SDK upgrade (`npm audit` points at `expo@58.0.24`; re-verified that the
  patched `@expo/cli`/`@expo/metro-config` exist under SDK 58). Build/dev
  tooling reached through `expo`/`react-native`.
- Deferred, not ignored: a four-major Expo jump needs the full Metro/Hermes
  retest, native-module compatibility check and an on-device smoke test, so
  it is not applied blind (`npm audit fix --force` was NOT run).

## [0.58.0] - 2026-11-03

Private-channel "verify before cover" (protocol §3.9.2, clients spec §8.4
item 5; sdk-js 0.66.0, l2-node 0.142.0+) and node-arbitrated channel key
epochs (protocol §8.1.5; sdk-js 0.67.0 `establishEpochKey`, l2-node 0.143.0+
`key_commitment_v1`), and the shared channel keyring (sdk-js 0.68.0
`ChannelKeyring`), same rules as web 0.85.0 / desktop 1.85.0. All changes
are in shipped (runtime) code. The orchestration is pure and
dependency-injected: `lib/privateCoverCore.ts` (verify-before-cover),
`lib/epochWiring.ts` (the SDK epoch protocol's deps + outcome handling),
`lib/channelKeyCore.ts` (peer rule, heal, floor coalescing, send / cover /
resume decisions) and `lib/deviceEncCore.ts` (re-bind backoff), pinned by their `*.test.ts`;
`channelCrypto.ts` / `deviceEnc.ts` wire them to the SDK and storage.

### Security

- **Channel key epochs are arbitrated by the node; this app's own
  fork-resolution protocol is gone.** Audits reproduced PERMANENT key forks
  with per-device first-write-wins storage (concurrent rotators after a kick
  each won some devices). Every establishment, rotation and adoption now runs
  the SDK's shared `establishEpochKey` against the node's one winner per
  (channel, epoch) (lowest `(key_ts, key_commitment)`, final after 120 s). The
  removed `privateCoverCore.ts` `establishEpoch` and its tests are replaced by
  `epochWiring.ts`, which supplies every dependency: a timeout on each injected
  call plus an account guard (an account switch mid-establish publishes
  nothing more), a per-account pending-key store (zeroed on switch), a shared
  per-account escalation gate and token bucket, `highestEpochSeen` from
  AUTHENTICATED evidence only — messages decrypted under a TRUSTED key
  (author-verified AND pair-consistent), verified wraps, our own
  establishments and node pair matches of author-verified keys; never a raw
  `key_epoch` from a message, a commitment-less (legacy) key, or a
  vault-restored key whose own-slot wrap was not re-verified — so a
  commitment-less wrap a hostile node serves at epoch 100000 does not, by
  itself, make every node look "lagging" after a restart. (It does not stop
  that node from later reporting a commitment that matches the planted key;
  see the N1 residual below.) Holding a key for an epoch makes THAT epoch
  known to exist: a node answering `none` for it yields `node_lagging` and
  never gets a second key there. `peerCommitments` queries up to 3 other
  nodes from the user's known-node history on the same Klever network under
  the cross-client peer rule: a commitment is an answer, 403/404 ("does not
  carry the channel / not a member there") is skipped, 401 / network /
  timeout / 5xx are failures; `[]` when there are no peers or all were
  skipped, the answers when at least one answered, and an error (key stays
  unconfirmed) only when none answered and at least one failed. Peer probes
  never solve proof-of-work (a challenge counts as a failure). The epoch
  NUMBER being established (never the key) is persisted per wallet
  (`ogmara.pchan.establishing::<wallet>`, new AsyncStorage row) before each
  call and resumed after a restart before anything else, so a crash after the
  own-device publish still covers the remaining members with the SAME key.
  Establishment is refused on nodes without `key_commitment_v1`.
- **Inbound channel keys are verified.** Our own slot is read with `?proof=1`;
  a wrap at an arbitrated epoch is accepted only if `verifyChannelKeyWrap`
  passes (signed 0x61 bound to this channel / wallet / device, author a
  verified member — for private channels via the member-proof verifier —
  commitment matching the unwrapped key). Previously a node could plant a key
  of its choosing into this device's slot. Commitment-less (legacy, pre-0.143)
  records are still unwrapped for history but never count as evidence.
- **Strict publish policy.** Every channel-scope key envelope is built with
  `buildChannelEpochKeyEnvelope` (commitment + `key_ts`); the broken
  commitment-less call site in `channelCrypto.ts` is gone. Covering a new
  member at an EXISTING epoch reuses that epoch's `(keyTs, keyCommitment)`
  pair, and only after checking that the node's winner hashes to the key we
  hold. Keys carry their pair in memory; a key restored from the key vault
  (whose SDK format carries keys only) gets the pair back from the node's
  commitment, verified locally (`H(scope, epoch, key_ts, key) == commitment`).
  A key of a LEGACY epoch cannot be covered on an arbitrating node: channels
  that may rotate then rotate (gated) when a member is uncovered.
- **Rotation is a no-op for public channels.** `rotateChannelKey` (and every
  follow-up rotation: escalate, split, node-lagging recovery, unconfirmed
  exhaustion, legacy, epoch-too-low, heal) runs only for ids in the private
  namespace (>= 2^32) or channels with a creator pin; the effective floor of a
  public channel is 0. The screen's rotation gate no longer uses the
  node-derived channel type. A hostile node can no longer make members rotate
  a public encrypted channel with a members-changed event.
- **Split handling + heal trigger.** `split` (a peer node finalized a
  different key) and `node_lagging` rotate through the escalation gate (once
  per channel per 10 min). A message at our LATEST epoch, whose key this app
  CONFIRMED, that does not decrypt triggers a gated rotation past it — only
  once per epoch (the attempt is persisted per wallet in
  `ogmara.pchan.healed::<wallet>` BEFORE rotating and marked done once the
  rotation produced a key past it), so an old bad message can no longer
  re-heal on every remount / restart (E+2, E+3 …). An attempt that never
  finished (app killed, account switch, a joined flow for another epoch, a
  terminal problem) may be retried after 10 min, at most 3 times, still
  through the escalation gate.
- **Unified client guard: nothing beyond the node's highest epoch + 256.**
  Every establish / rotate plan (send, rotation, heal, legacy, escalation,
  recovery) first reads the node's highest epoch and refuses — nothing
  persisted, nothing published — an epoch above it + 256 (the node's own
  acceptance bound, SDK `NODE_EPOCH_MAX_AHEAD`); a node-served
  `key_epoch_floor` above that bound is never trusted (send / rotation
  refused, "switch to another node").
- **A held key is never overwritten.** A different key arriving for an epoch
  we already hold (a verified wrap, a flow result, a vault restore) is kept
  as an alternate: every held key decrypts, sending uses a CONFIRMED one, the
  mismatch is logged and — at our latest epoch, where rotation is allowed —
  rotated past (gated, recorded in the heal ledger). See "Shared channel
  keyring" below for the store, the vault format and its caps.
- **Escalation slots are spent only on a real start**: a gated plan (heal,
  key mismatch, legacy cover rotation, seeding past a legacy epoch) takes the
  gate only when it really starts a flow — not when it joins one already in
  flight or a confirmed key at (or above) the epoch is already held. The
  automatic re-key retry budget (12) resets only on a COMPLETE result; an
  outcome with uncovered members keeps counting.
- **Floor-driven rotations are coalesced.** A node-supplied
  `channel_members_changed` floor starts at most one rotation per channel at
  a time, keeps ONE queued follow-up (the highest floor seen meanwhile) and
  waits at least 60 s between two starts.
- **Own-device re-bind is rate-limited.** Re-binding an own enc row the node
  serves `bound: false` never happens against nodes < 0.142.0 (checked via
  `/health` version), and otherwise at most 1 h → 4 h → 24 h apart per
  (wallet, device, enc_pub), 1 h after a 429 (the node allows 10 DeviceEnc
  envelopes per hour per wallet). Backoff persisted in the new per-wallet row
  `ogmara.e2e.rebindBackoff::<wallet>`. One binding run per wallet at a time.
- **Stale-key revocation only for our own verified rows.** After binding a
  new enc key this device revokes only rows for its device id whose
  wallet-signed binding VERIFIES (the signature covers device id + wallet);
  a node serving another device's or a fabricated row under our device id can
  no longer make us revoke it.

- **A node can no longer get this app to wrap a private channel's key to a
  wallet it merely claims is a member.** Before covering new joiners,
  establishing an epoch or rotating, every other member listed by the node is
  run through the SDK's `filterVerifiedMembers`, which re-verifies the signed
  membership evidence (`POST /channels/{id}/member-proofs`) locally. Enc keys
  are fetched, and keys wrapped, ONLY for members that verify, plus this
  wallet's own devices (always included explicitly, never sent to the
  verifier). Anything unverifiable — bad evidence, an old node that 404s the
  endpoint, a 429, a network error — is not covered (fail closed); that member
  stays in the existing "waiting for key" state until a later pass verifies
  them. Public channels are unchanged.
- **Which channels count as private is no longer the node's call alone.**
  Every channel id in the private namespace (>= 2^32, l2-node
  `PRIVATE_CHANNEL_ID_FLOOR`) is treated as private for key cover, sending and
  encryption whatever type the node reports (same rule as the join screen's
  `isInviteGatedChannel`) — a node calling a private channel "public" gets
  neither plaintext sends nor unverified key cover. A channel this wallet ever
  pinned a creator for (under either network) is verified too. Rotation always
  verifies. The node-reported network must be `mainnet` or `testnet`; anything
  else, or an unreadable trust state, skips the cover pass entirely instead of
  falling back to "public".
- **Only wallet-signed enc keys receive private-channel keys.** Each enc-key
  row goes through `verifyEncKeyBinding` — rows the node serves `bound: true`
  are selected FIRST, then the 10 newest (the node's per-wallet cap), so newer
  unbound junk rows can no longer push a member's real bound rows out of the
  examined window:
  `invalid` rows AND `bound: false` rows are never wrapped to in a private
  channel — a node can mint an unsigned row for any wallet, this one included.
  Two bound rows for one device are ordered by the wallet-signed timestamp,
  not the node's `created_at`. Verdicts are cached per account (bounded LRU,
  keyed by wallet, device, key, signed ts and signature). This device
  re-publishes its `DeviceEncBinding` on connect whenever the node serves its
  own row as `bound: false` (built-in wallets only; account re-checked inside
  the publish retry), so own devices bound before l2-node 0.142.0 re-bind
  themselves.
- **Creator pin + seen removals, per wallet.** The creator established by the
  first verification (or, for a private channel this wallet creates — id in the
  private namespace only — the wallet itself) is pinned per `network:channel`
  and passed as `pinnedCreator` on every later pass; a pin always wins and is
  never overwritten (a pass that raced a different pin is discarded). Verified
  Kick/Ban timestamps (`seenRemovals`) are merged (union, max) and carried
  across passes and nodes. Both live in NEW AsyncStorage keys
  `ogmara.pchan.creatorPins::<wallet>` and `ogmara.pchan.seenRemovals::<wallet>`
  (explicit-address writes, serialized; a load waits for queued writes; sign-
  out's scope wipe removes them). Vault / SecureStore keys and formats are
  untouched. A storage read error skips the pass instead of reading as
  "nothing stored". Cap refusals (4096 pins, 512 channels / 2048 removals per
  channel) are logged. `allowUnderivedCreator` is never set. Seen removals
  are stored ONE ROW PER CHANNEL (`ogmara.pchan.seen.<network>:<id>::<wallet>`
  plus a count index `ogmara.pchan.seenIndex::<wallet>`), read lazily per
  channel, with a wallet-wide cap of 65536 entries (a channel past it keeps
  its newest) — a single blob of every channel could exceed Android
  AsyncStorage's ~2 MB row limit. The pre-release single-blob row
  `ogmara.pchan.seenRemovals::<wallet>` is merged into the per-channel rows
  (never over a fuller row) and removed after they are written.
- **Account switch mid-flow publishes nothing.** Cover, establish and rotate
  capture the account (wallet, scope, reset generation, client, signer) before
  resolving the device context and re-check it after every await AND inside
  every retried request (`guarded` — a switch during a 429 backoff sleep never
  sends on the retry): member list, member-proofs, enc keys, key-envelope
  publishes, key read-backs, trust-state writes. The SDK proof cache and the
  binding-verdict cache are replaced (not cleared) on every switch.
- **Unknown channel type → no cover.** The screen passes the channel type only
  once the channel record is resolved (`resolveCoverType`); the late-key
  re-poll used to cover while the record was still the placeholder (Public).
- **A channel-key fetch finishing after an account switch is discarded**
  instead of being cached into the new account's session (and its key-vault
  backup). Pre-existing; found while wiring the account guard. The fetch
  de-dup entry is only removed by its own promise.

### Changed

- **Shared channel keyring (sdk-js 0.68.0).** This app's own channel key
  cache and vault mapping (`ChannelKeyring` / `exportVault` / `importVault`
  in `channelKeyCore.ts`, with its own results, alias forms and caps) are
  gone; channel keys now live in the SDK's `ChannelKeyring` — the same class
  web and desktop use — behind the thin adapter `ChannelKeyStore`
  (`channelKeyCore.ts`). Mapping: a verified own-slot wrap → source `wrap`;
  an `establishEpochKey` result → `establish` (final only when the node
  reports it final, otherwise PROVISIONAL: held, not backed up, not sent
  under except the early-use first key); a commitment-less node key →
  `legacy`; vault entries → `importFromVault`. Results `added/same` →
  stored, `mismatch` → a different key held at the epoch (conflict /
  promoted, compared BY BYTES — the keyring hands out copies), `full` →
  `refused` (node-served keys only; respected, no fallback). The keyring
  never lowers a key, so "this key's pair lost at the node"
  (`KeyCommitmentConflictError` on cover) is kept by the adapter and cleared
  when the node reports the pair as ours again. Every put / import / export
  carries the account generation; the keyring is cleared on every account
  switch. Vault SecureStore / AsyncStorage keys are unchanged; the vault
  `chan` map format stays compatible (`S:E` plus aliases: reads `#alt1..`,
  the pre-release mobile `~<n>`, `#ovf`, `#pri`, `#ns`; unknown entries kept
  verbatim — now up to 8192, the old mobile cap of 1024 is gone).
- **Trust after a restart.** Every restored key is a `vault` key: it
  decrypts, but is not evidence, not sent / covered under and not the
  rotation base until this app re-reads OUR OWN slot's wrap for that epoch
  (`?proof=1`, `verifyChannelKeyWrap`) and it carries the same bytes — then
  it is re-put as `wrap` and the node's pair is recorded. This replaces the
  earlier rule that a node-matched commitment hash alone made a vault key
  evidence (a hostile node can compute a matching pair for any key of its
  own). Cover requires an author-verified key: we never vouch (by wrapping
  it to members) for a key a node served. A wrap from our own slot whose
  verified author is our own wallet is put with `ownSlot` (ours: never
  member-capped); before the first wrap ANOTHER member authored is cached
  for a channel, the latest held epoch is re-verified that way (once per
  channel per account generation). `final` is set only from the node's
  commitment `final` flag for exactly that pair.
- **Every keyring query is bounded to the node's highest epoch + 256**
  (send key, cover key, rotation base, heal target, evidence used for
  targets): a malicious member's verified wrap far ahead no longer moves the
  rotation base. A send, cover, rotation or heal without the node's latest
  epoch answer fails closed (`waiting` / skipped) instead of picking from an
  unbounded view. "Already rotated" after a kick counts only TRUSTED keys
  (a planted key at the floor can no longer suppress the rotation). Every
  keyring PUT of a key that is not ours (a legacy node key, another member's
  wrap) passes `maxEpoch` = node highest + 256 (above it: refused); the fetch
  / decrypt-miss path reads the node's highest first and caches nothing
  without it (`waiting`). Vault restores pass no ceiling (the record spans
  every channel). A decrypt miss fetches at most 3 times per (channel,
  epoch) per minute (then "waiting" and a vault restore request; bounded,
  cleared on account switch); an epoch above the ceiling is never requested;
  a failed node-highest read is not repeated for 30 s.
- **Legacy key envelopes are bound to the requested epoch** (SDK
  `acceptFetchedEnvelope`): the envelope's own epoch must equal the epoch
  asked for; for a "latest" read the node's label must agree with it.
  Previously the node's label won.
- **Key backup re-opens the remote vault before every seal.** Each
  automatic or manual backup first fetches and opens the node's current
  vault and merges it (the vault is one last-write-wins record: a key
  another device backed up after our restore is no longer overwritten). A
  failed fetch sends nothing (retried); a vault our key cannot open, or a
  404 for a vault this device has seen, pauses backups (existing
  Retry / Replace flow). "Replace backup" alone skips this step. The export
  is TWO-STEP (`prepareExport` → publish → `commitExport`): keys are marked
  backed up only after the node accepted the publish; a failed / stale /
  blocked publish commits nothing. The "anything to back up?" check uses the
  keyring's `heldEpochCount` / `opaqueCount` (no export).
- **Backup paused instead of shrunk.** When the keyring refuses to export
  (`vault_too_large`: the keys that must be backed up exceed the budget;
  `opaque_overflow`: more unreadable entries than it can keep) the backup is
  PAUSED — shown in Settings → Encryption & Key Backup and in the "Back up"
  result, nothing sent, not retried as a failure (new i18n keys
  `e2e_backup_paused_large` / `e2e_backup_paused_opaque`, all 7 languages).
  For `vault_too_large` Settings offers "Free up backup space" — the same
  PRUNE LADDER as web / desktop, one level per press, least risky first,
  each a DRY RUN whose per-class counts / KB the confirm shows: (a)
  node-served keys no author vouched for (default); (b) other members'
  unconfirmed wraps in the ONE most flooded channel; (c) restored older
  alternates, warning how many may be the user's own outranked keys
  (`ownAlternatesAtRisk`); (d) LAST RESORT restored primary-name keys
  (most likely own history) behind two confirms. Each channel's 16 newest
  epochs and every own / verified / provisional key are always kept. The
  SDK remembers pruned keys for the session, so the backup that follows
  (with its pre-seal re-import) does not bring them back. A confirmed level
  is applied only if a fresh dry run (same level and channel) removes NO MORE
  than the confirm showed — in total, in bytes and in every class; otherwise
  nothing is removed and the dialog is shown again with the new counts (at
  most 3 rounds, `e2e_prune_changed`). Settings stays busy for the whole
  dialog (no second confirm in parallel). Texts: mobile
  `e2e_prune_*` plus web's `keyvault_prune_members_confirm`,
  `keyvault_prune_alternates_confirm`, `keyvault_prune_primaries_confirm`,
  `keyvault_prune_primaries_confirm2` (all 7 languages).
- **Sending never blocks on an unverifiable key.** When the latest held key
  is node-served / restored and its own-slot wrap does not re-verify, the
  send falls back to the highest TRUSTED + FINAL key at or above the floor
  (as web); our own pending rotation still waits for FINAL. "Already
  rotated" after a kick counts only FINAL trusted keys. The early-use first
  key requires the VERIFIED establishment targets to be complete, non-empty
  and all our own wallet (the node's member list alone is no proof).
- **Paused backups cost nothing in the background.** While the keyring
  refuses to export, key changes no longer trigger the debounced fetch +
  open + import of the remote vault; a manual backup first re-checks the
  (side-effect-free) export and only then contacts the node.
- **Legacy epochs are never sent under (decision for all three clients).**
  At an epoch the node reports LEGACY (commitment-less) this app no longer
  sends under the held key — there is no commitment, so the key may be one
  a node chose. Whoever may establish (creator / mod, or any member of a
  channel that may rotate) moves the channel to a new ARBITRATED epoch above
  the node's highest, through the escalation gate (slot spent only on a real
  start; target above the trusted base, the node's highest and the
  authenticated highest — for cover and send alike); everyone else waits.
  The pre-release legacy-send exception (and
  any `bestForSendLegacy` / `allowUnverified` use) is gone. Legacy keys still
  decrypt history.
- **W1 (re-audit): an automatic resume never replays the plan's escalation
  gate / heal-ledger write** (`resumePlanOpts`). Before, a heal / mismatch /
  legacy-cover plan's resume re-ran its `gate` and `beforeStart`: each retry
  spent an escalation slot and recorded another heal attempt, or was refused
  by the gate and left the epoch unfinished.
- Tests: the old keyring tests are gone (covered by the SDK's keyring and
  property tests); `channelKeyStore.test.ts` pins the wiring against the
  REAL SDK keyring and `sealKeyVault` / `openKeyVault`.
- **Re-keying waits for FINAL.** After a kick / rotation, sending waits until
  the node reports the new epoch's winner final (~120 s); the channel header
  and the send attempt show "Re-keying the channel… This can take about 2
  minutes" (new i18n key `e2e_channel_rekeying`, all 7 languages). The very
  first key of a brand-new channel whose creator is its only member is used
  immediately (SDK early-use hook, only for that case). Problems are surfaced
  in the header (`e2e_channel_key_node_behind` for epoch-too-high /
  unrecoverable lagging node, `e2e_channel_key_failed` otherwise — "Sending
  again will retry": problem states are retried by the next send; automatic
  resumes give up after 12 attempts and then show this state instead of
  "re-keying…" forever).
- **Latest epoch re-read on send.** When the last check is older than 30 s,
  or after a members-changed / live message event for the channel, a send
  first reads the node's latest epoch and adopts a newer arbitrated epoch
  (verified wrap) instead of sending under a stale one.
- `ensureChannelKeyForSend` / `buildEncryptedChannelMsg` can return
  `'rekeying'`; new exports `getChannelKeyStatus`, `subscribeChannelKeyStatus`,
  `markChannelKeyStale`, `resumeChannelKeyWork`.
- `coverChannelMembers(channelId, isPrivate | null)`,
  `rotateChannelKey(channelId, floor)` (always verifies),
  `ensureChannelKeyForSend(channelId, canEstablish, floor, isPrivate)` and
  `buildEncryptedChannelMsg(…, floor, isPrivate)` take the channel type
  explicitly where it matters (required, so no caller silently falls back).
- Private cover passes are throttled to one per 60 s per channel (public stays
  at 10 s). A pass stops at the first failed `member-proofs` fetch (429, 503,
  network, old node) instead of trying the remaining chunks; members not yet
  covered for the current epoch are verified first, and a per-channel offset
  rotates through very large channels so the tail is eventually reached.
- Verification runs in chunks of 100 wallets (the node's per-request cap) and
  yields to the UI between chunks and every 16 fresh binding verifications.
- A pass whose response exhausted the verifier's budget backs that channel's
  cover off for 60 s, doubling to 10 min, reset by the next clean pass.
- Account-change and "pass skipped" are distinct errors in the E2E trace
  (`AccountChangedError` / `CoverSkippedError`).

### Known limitations

- **Shared keyring (sdk-js 0.68.0) — limitations:**
  - After a restart a vault key needs one own-slot wrap read per epoch before
    it is sent / covered under (a node round trip on the first send). If the
    node no longer serves our wrap for that epoch, the key only decrypts; the
    send settles through the SDK (adopt / rotate, gated) instead.
  - Sending needs the node's latest-epoch answer (l2-node 0.143.0+); on an
    older node or while it cannot be read the send shows "waiting".
  - Members of OLD (legacy-epoch) channels cannot send until one gated move
    to an arbitrated epoch has run (by a member who may establish; at most
    once per channel per 10 min through the gate) and is final (~2 min).
    A public channel whose sender is not a mod waits for a mod to send.
    Sending on pre-0.143 nodes is not supported.
  - `vault_too_large` / `opaque_overflow` stop backups until resolved. The
    prune ladder can remove history only the pruned keys could open; level
    (c) may remove the user's own outranked keys (the confirm says how many
    at most) and level (d) most likely own history — both only after
    explicit confirmation. `opaque_overflow` has no in-app remedy (update the
    app that wrote the unknown entries).
  - Vault restores carry no per-channel epoch ceiling (the SDK takes one
    `maxEpoch` per record); a restored member flood is pruneable only via the
    ladder.
  - The ceiling (node highest + 256) is the HOME node's word: a hostile home
    node controls its reported highest and therefore also lifts the
    keyring's `maxEpoch` ceiling for its own users (same class as "a hostile
    home node can withhold keys").
  - On nodes older than l2-node 0.143 the decrypt-miss path never fetches
    missing keys (no node-highest answer → nothing cached); only keys from
    the vault decrypt there. Ship only after the fleet runs l2-node 0.143+.
  - The node-highest cache is per channel, not per node: after a node switch
    the previous node's value is used for up to 30 s.
  - Older clients (web <= 0.84, desktop <= 1.84, mobile <= 0.57) reading a
    backup written by this version: see sdk-js 0.68.0 "Older clients" —
    values survive their re-export, old mobile keeps at most 1024 unknown
    entries.
  - Each backup now costs one extra vault fetch + open + import (and the
    SDK export) on the JS thread; on Hermes that is noticeable only for very
    large vaults (debounced, 4 s).
- **Regression for pre-l2-node-0.139 private channels:** their `ChannelCreate`
  has no id derivation, and mobile keeps no own copy of it, so without an
  existing pin every member fails closed — new joiners of such channels are
  no longer covered by this app.
- **New joiners wait longer.** Up to 60 s between private cover passes, longer
  while a node rate-limits (`member-proofs` is 20 requests / 60 s per wallet,
  one request per 100 members per pass) or after a budget exhaustion.
- Own devices still on a `bound: false` row are not covered in private
  channels until the automatic re-bind lands (next connect); other members'
  pre-0.142 devices stay uncovered until those devices run a re-binding client.
- Hermes runs the verifier's Ed25519 checks as pure JS on the UI thread;
  within one 100-wallet chunk there is no yield point (the SDK exposes none).
  A legitimate chunk costs a few hundred verifications, a hostile one up to
  the SDK budget (2000) — seconds of jank, then the backoff applies.
- **Re-keying takes ~2 minutes.** After every kick / rotation, sending is
  blocked behind "re-keying…" until the epoch is final on the node.
- **OPEN RESIDUAL (accepted): a network partition during a rotation can split
  an epoch for good** — no node-to-node sync carries key envelopes. Mitigated,
  not prevented: `peerCommitments` catches a split before confirming (only
  with a reachable peer node in the picker history; a peer whose `/health`
  cannot be read is not counted, so with no reachable peer the check is off),
  and the heal trigger rotates when a message at a confirmed epoch does not
  decrypt. Both are gated to one rotation per channel per 10 min — anyone able
  to post garbage ciphertext at the latest epoch (or a single hostile peer)
  can force one gated re-keying per 10 min.
- **Unreachable peers silently disable split detection.** A peer whose
  `/health` cannot be read when the list is built is left out (the list is
  rebuilt up to 5 times, 60 s apart); with no reachable same-network peer,
  only the heal trigger remains. Peer requests follow HTTP redirects (the
  SDK's `fetch` has no redirect option); the URLs come only from the user's
  own node history.
- **A hostile home node can still drive floor rotations** — at most one per
  channel per 60 s (one in flight, one queued); each blocks sending ~2 min.
- Residual (W3) CLOSED by the legacy decision above: a commitment-less wrap
  a hostile node serves is still unwrapped (it decrypts history) but is never
  a send key; a node that falsely reports an epoch as legacy only triggers
  one gated move.
- Residual (W4): keys whose `(keyTs, commitment)` pair cannot be recovered
  (vault key, node lacks the epoch) only decrypt; they are never used to
  cover and never count as evidence. Sending under such a key is refused:
  holding it makes its epoch known, so a node answering `none` gets
  `node_lagging`. In a PRIVATE channel that self-heals through one gated
  rotation past the epoch; in a PUBLIC encrypted channel (no rotation) the
  user cannot send on that node at all and the header says "switch to
  another node" (`e2e_channel_key_node_behind`, also used for epoch-too-high
  and unrecoverable lag) — "Sending again will retry" is not shown there.
- Residual (N1): a hostile home node can plant a commitment-less key far
  ahead (e.g. epoch 100000) and later report a commitment matching it, so
  that key would confirm. Sending only ever picks a held key at most 256
  epochs above the node's highest known epoch (the node's own acceptance
  bound); a hostile node that also reports a matching "highest" still wins
  for its own users (same class as "a hostile home node can withhold keys").
- The key vault (SDK format) stores keys only; a restored key's
  `(keyTs, commitment)` pair is recovered from the home node. If that node no
  longer has the epoch (evicted / lagging), the key still decrypts history
  but is not used to cover or send.
- Legacy (pre-0.143) epochs: their keys still decrypt (never send, see
  above), and new members cannot be covered at them; a public encrypted channel whose latest
  epoch is legacy keeps new joiners waiting until a member who may seed sends
  (which opens a new arbitrated epoch, gated). Establishment is refused on
  nodes without `key_commitment_v1` (keys restored from the vault then cannot
  be confirmed for sending there).
- After an adoption, this device re-covers the current members once (the
  node answers already-present wraps without storing them again); after its
  own establishment only members that joined since are wrapped to.
- Own devices whose enc row the node serves `bound: false` re-bind at most
  once per 1 h / 4 h / 24 h; until then they are not covered in private
  channels. A stale own row stored before 0.142.0 (unbound, unsigned) is no
  longer revoked automatically.
- Persisted establishing epochs are resumed sequentially in the background
  after connect; at most 12 automatic resume attempts per channel per session.
- Residual W3 (from the SDK): a node that WITHHOLDS a Kick/Ban or omits a
  `ChannelLeave` can keep an old, once-valid join covered; `seenRemovals`
  narrows this, it does not close it.
- A node can push a member's real enc-key rows out of the 8 examined by
  serving newer junk rows — that member is then not covered (fail closed, no
  key exposure).
- Deferred (audit N3): a pin / seen-removals write already queued when the
  account signs out can land after `wipeWalletScope` and re-create the
  `ogmara.pchan.*::<wallet>` keys. Those keys then become candidates in
  vault.ts `parseAddressesFromScopedKeys`; that scan is bounded and its slot
  probe filters them out. Same race as the existing `addJoinedChannelFor`.
- Deferred (audit N5): a channel-key fetch discarded after an account switch
  returns `missing`, and the decrypt path then calls `requestVaultRestore()`
  for the CURRENT account. Harmless: one extra restore attempt.

## [0.57.0] - 2026-10-20

Key-vault data-loss fixes (protocol §2.5, spec 05 §8.5), same rules as web
0.84.0 / desktop 1.84.0. The E2E key vault is one last-write-wins record per
wallet, so any publish replaces it on every node. New rule: the vault is never
overwritten unless this session, for this account (wallet, storage scope, reset
generation, signer), opened it with the wallet's own backup key, confirmed it
verifiably empty, or the user explicitly chose "Replace backup". All fixes are
in shipped (runtime) code; the state machine moved into a pure
`createVaultController` in `lib/keyVaultCore.ts` (`keyVault.ts` is wiring and
keeps its exported API).

### Security

- **"Back up keys now" no longer overwrites the remote vault with a partial
  keyring.** It used to start the restore without waiting and publish
  immediately, sealing only what was in memory (a fresh install or a restore
  that had not finished yet replaced the full backup everywhere), and it
  reported "backed up" whenever nothing threw. `backupNow()` now joins (or
  starts) this session's restore — a single fetch — and never publishes unless
  restore finished `done`; it then waits for any in-flight publish and runs
  exactly one, returning the real outcome (`published`, `nothing`,
  `restore-failed`, `blocked`, `stale`, `failed`, `unavailable`). Settings shows
  a distinct message for each and disables the row while it runs.
- **A 404 no longer means "no vault anywhere".** Vaults replicate by live
  gossip only, so a node that joined after the last publish answers 404 for a
  vault that exists elsewhere. A 404 now counts as empty only when this device
  has never opened or published the wallet's vault (new per-wallet marker
  `ogmara.keyVaultSeen::<wallet>`, written with the explicit-address helper
  only for the run's own account, removed by sign-out's scope wipe; a storage
  read error is "unknown", never "empty"). With the marker set, backups pause
  (`blocked: missing`). Remaining gap: a fresh device on a node without a copy
  still can't be told apart from a new user until nodes backfill vaults.
- **An unreadable vault is no longer overwritten.** A vault our own key can't
  open (another key's blob, corruption, an unsupported `format_version` from a
  newer client) ended restore as `done` and the next backup replaced it. It now
  pauses backups (`blocked: unreadable`). Settings → Encryption & Key Backup
  explains the state and offers **Retry** and **Replace backup** (behind a
  confirmation that keys only in the old backup are lost for good). While
  blocked there is no GET loop; the pending backup survives until the user
  decides.
- **Publishing is gated twice.** Restore must be `done` for the current
  account, checked in the controller and again inside `runKeyVaultPublish`
  after its last await.
- **The backup key is only derived when the signer is the wallet's own key**
  (`signer.address === wallet`), signing with exactly the signer that was
  checked (no second read of the crypto env). K5 accounts are refused by
  construction, matching `e2eAvailable()` (built-in only).
- **"Replace backup" only acts for the account it was confirmed for.** The
  account was captured only after the confirmation dialog closed, so if the
  account switched while the dialog was open and the new account was also
  blocked, the new account's remote vault was replaced without its own
  confirmation. Settings now captures the account (`keyVaultAccount()`) before
  opening the dialog and passes it to `replaceKeyVault(forAccount)`; the
  controller's `replace(forRun)` returns `stale` and publishes nothing if a
  different account (or an A→B→A round trip) is active, and re-checks after
  waiting for an in-flight publish. A node switch alone (same account) still
  replaces, on the new node. Settings shows the existing "nothing was
  overwritten — please try again" message.

### Fixed

- **Backups requested during an in-flight publish are no longer dropped.** A
  key cached while a publish was running used to be skipped until the next
  change (keys live in memory only). One follow-up publish is now armed for
  the requesting account if it is still active.
- **A node switch no longer silently cancels a pending backup.** A publish (or
  restore) aborted only because the crypto client was replaced — same wallet,
  scope, generation and signer — is re-armed once on the new client
  (`isSameAccountIgnoringClient` in `accountGuard.ts`). An account switch is
  never re-armed.
- **Failed publishes retry** with backoff 60 s → 5 min → 15 min (at most 3
  attempts); success or a session clear resets it.
- **"Restore message keys" reports what happened** — keys restored (count),
  no backup on the node, couldn't reach the node, or the backup is
  unreadable / missing — instead of always "Restore requested". A manual
  re-fetch that fails does not undo an earlier successful restore.
- i18n (all 7 locales): `e2e_backup_nothing`, `e2e_backup_restore_failed`,
  `e2e_backup_blocked`, `e2e_backup_failed`, `e2e_backup_stale`,
  `e2e_backup_unavailable`, `e2e_backup_running`, `e2e_replace_backup`,
  `e2e_replace_confirm`, `e2e_replaced`, `e2e_replace_failed`,
  `e2e_restore_ok`, `e2e_restore_none`, `e2e_restore_failed`,
  `e2e_blocked_title`, `e2e_unreadable_body`, `e2e_missing_body`,
  `e2e_retry`; `e2e_restore_done` reworded (now the in-progress label).

### Tests

- `keyVaultController.test.ts` (new, 21 tests) against the real account guard,
  each rule with a negative control replaying the 0.56.0 flow (for Replace: an
  unbound call made after an account switch overwrites the other account's
  vault); `keyVaultCore.test.ts` updated (a real decrypt failure is
  `unreadable`, no longer `done`; outcomes are named) and extended;
  `accountGuard.test.ts` covers the client-swap predicate.

### Known limitations

- **The `keyVaultSeen` marker does not survive sign-out.** It lives in the
  wallet's storage scope, which `wipeWalletScope` removes; after the account is
  added again the device is back in the "fresh device" gap, where a 404 from a
  node without a copy of the vault reads as "no vault yet" and the next backup
  replaces the real one everywhere.
- **A node can serve an older vault version.** A node that missed the latest
  gossip update can return an older vault that our key still opens; it restores
  fine, and the next publish then overwrites the newer version on every node.
  Same root cause as the 404 gap: vaults have no node backfill, and the
  response carries no `updated_at` to compare against.
- **"It will be retried automatically" is only true three times.** After a
  failed publish or replace the controller retries at 60 s, 5 min and 15 min,
  then stops until the next key change, manual backup or app restart; the
  message does not say so.

## [0.56.0] - 2026-10-20

Client half of the private-channel invite gate (protocol §3.9.1, spec 05
§8.4, spec 06 §6.5; needs `@ogmara/sdk` 0.64.0 and l2-node 0.140.0+, which
rejects a Private `ChannelJoin` / federate request without the joiner's own
signed invite). Same semantics and wording as web 0.83.0 / desktop 1.83.0.

### Security

- **Private channels are joined only with a personal invite.** The join
  screen takes the invite from the personal link's `inv=` parameter or from
  the newest pending `channel_invite` notification (`findPendingInvite`), and
  passes the SAME raw bytes to `federateChannel(..., { invite })` and
  `joinChannel(..., { invite })`. Without a usable invite there is **no Join
  action**: the screen says the channel is invite-only and offers "copy my
  address"; an expired invite and an invite for another account say so. An
  inviter the client cannot show as creator/moderator only adds an
  informational line (the node verifies). A private-channel rejection
  (`invite proof required`, or any 403 — `isPrivateJoinRejection`) drops back
  to the invite-required state instead of a raw API error; public-channel
  errors are shown unchanged. The invite is
  re-evaluated against the exact clock at tap time, and a 30 s tick removes
  the Join button once it expires on screen.
- **Gating is fail-closed.** Only a record that positively says Public (0) /
  ReadPublic (1), for an id below the private floor (2^32), takes the old
  permissionless join; Private, a missing / unknown type, or an id at or
  above the floor gets the invite gate (shared `isInviteGatedChannel`,
  identical across web / desktop / mobile).
- **Lookup results are tagged with the (wallet, channel) they were fetched
  for** and ignored for any other, so a lookup that outlives an account or
  channel change never drives the screen. The 2026-10-12 account-switch
  guards are kept (snapshot first, re-check after every await, joined-set
  write into the starting account).
- **No more bare copy-link for Private channels** (it never granted access).
  The admin share-link button is Public / ReadPublic only, and hidden while
  the channel record is unresolved.

### Added

- Channel admin (Private): invite validity picker (1 h / 24 h / 7 d / 14 d,
  default 7 d) and, after a successful invite, "Copy personal invite link" for
  that invitee with "Valid until …". Inviting waits until the channel type is
  known; the personal link is tagged with the account + channel it was made
  for. The SDK bundles the moderator grant when the inviter is not the creator.
- An account already KNOWN to be in a private channel gets the shared
  `member` state — "Open channel" instead of the invite-only dead end
  (previewed from another host: re-federate without an invite, which the node
  accepts for members). Evidence is local only: the creator field of the HOME
  node's own record (never a cross-node preview, whose host is chosen by the
  link), or the account's own joined-channel set. Unknown membership falls
  back to the invite gate.
- A channel's creator can host their OWN private channel on a fresh home node
  ("You created this channel — host it on this node"): offered only for a
  cross-node preview whose record (for this exact channel id) names the active
  wallet as creator and when no usable invite exists; it federates with NO
  invite (the home node verifies the creator itself) and opens the channel,
  under the same account guards. The preview's creator claim is never used as
  membership evidence; a hostile host claiming the viewer only earns a
  403/502, mapped like any other error.
- Rate-limited / busy federate or join (HTTP 429 / 503) shows "The node is
  busy. Please try again shortly." instead of an invite or raw error.
- Join-screen host hint falls back to the invite's anchor node (link invite,
  then pending invite) when `?node=` is absent.
- Tapping a `channel_invite` push notification, or a `channel_invite` entry in
  the notification center ("invited you to a channel"), opens the join screen
  for that channel — the in-app entry also passes its `anchor_node` as the
  host hint (`joinRouteForInviteNotification`). The envelope is never put in a
  route; the screen finds it via `findPendingInvite`. Malformed channel ids
  never navigate.
- `lib/privateInvite.ts`: the shared pure invite API, byte-identical to web
  above the "Mobile-specific helpers" marker (`evaluateInvite`,
  `resolveJoinInvite` incl. the `member` state, `membershipEvidence`,
  `isMemberState`, `isJoinableInvite`, `isInviteProofRejection`,
  `isPrivateJoinRejection`, `joinRouteForInviteNotification`,
  `INVITE_TTL_OPTIONS`, `DEFAULT_INVITE_TTL_OPTION_MS`, `inviteTtlFromPicker`,
  `PRIVATE_CHANNEL_ID_FLOOR`, `isInviteGatedChannel`, `isPreviewCreator`,
  `isTransientFederateError`) plus mobile helpers
  `isKnownPrivateMember`, `channelInvitePushRoute`; covered by
  `privateInvite.test.ts` (the web tests verbatim, plus a real signed invite round-tripped through
  the link encoding, a forwarded link, and negative controls).
- `ogmara://join/{id}?node=…&inv=…` deep links reach the join screen with
  `inv` and `node` intact (`ChannelJoin` route param; pinned by
  `deepLinkPaths.test.ts` against React Navigation's real `getStateFromPath`).
  Invites otherwise arrive as `channel_invite` notifications. `https://`
  share links still do not open the app (no Android App Links / iOS
  Universal Links configured yet).
- i18n (all 7 locales, same strings as web/desktop):
  `channel_invite_required`, `channel_invite_required_desc`,
  `channel_invite_expired`, `channel_invite_wrong_account`,
  `channel_invite_copy_my_address`, `channel_invite_address_copied`,
  `channel_invite_copy_personal_link`, `channel_invite_validity`,
  `channel_invite_valid_until`, `channel_invite_ttl_1h|24h|7d|14d`,
  `channel_invite_inviter_unverifiable`, `channel_invite_creator_host`,
  `channel_invite_busy_retry`, `channel_open_channel`,
  `notifications_channel_invite`.

### Fixed

- **Inbound deep links never worked.** The linking config mapped
  `user/:address` in both the News and Chat stacks; React Navigation's
  `getStateFromPath` throws on duplicate patterns, so every `ogmara://` link
  (join, channel, news, dm, user) failed to resolve. The Chat-stack duplicate
  is removed (profiles open in the News stack); the pure config now lives in
  `lib/deepLinkPaths.ts` and is covered by a regression test.

### Removed

- Dead `parseJoinUrl` share helper (no callers; its `decodeURIComponent` could
  throw) and the now-unused host-hint parameter of `buildChannelInviteUrl`
  (Public / ReadPublic links only).

### Changed

- `channel_private_invite_link` reworded: a personal invite from a member is
  required (there is no request-access flow).
- Version 0.56.0, Android `versionCode` 77.

## [0.55.0] - 2026-10-12

### Security

- **Encrypted-channel auto-join now requires positive evidence.**
  `ChannelMessagesScreen` auto-joined whenever `isEncrypted && !isPrivate`
  — but `isEncrypted` deliberately fails CLOSED (`true`) until the channel
  record is fetched, and `isPrivate` was computed from the placeholder
  `channelType: 0`, so the predicate was `true` for EVERY channel during the
  metadata round-trip and forever after a failed detail fetch. The node
  accepts a join for a channel it doesn't know and for a private channel
  (granting real membership + key cover), so opening a private channel
  could silently self-join it. New pure `shouldAutoJoinEncryptedChannel`
  (`lib/channelEncryption.ts`) joins only when the record resolved, says
  `encryption_enabled`, and is not private; the fail-closed `isEncrypted`
  is unchanged for confidentiality decisions (encrypt-on-send, media).
- **Channel-metadata "resolved" is now bound to the channel it was fetched
  for.** It was a bare boolean, so for the one commit after a channel /
  node switch it still described the PREVIOUS channel and effects in that
  commit could act on the new channel id with the old channel's flags. It
  is now derived from the `(client, channelId, account)` the record was
  fetched for (pure `isChanMetaResolvedFor`), so a record fetched for a
  previous node, channel or account never counts as resolved.
- **Message-button presses are refused until the channel record resolves**
  (same guard and `chat_channel_info_loading` notice as text send). While
  unresolved, `isPrivate` read `false` from the placeholder type, so
  `canEstablishKey` was `true` and the key floor `0` — a press could let a
  non-moderator seed a private channel's epoch key or send below its key
  floor. A press whose origin channel isn't the open channel is refused too.
- **Auto-join is tracked per `node|account|channel`** instead of one
  screen-wide boolean that was never reset (every later encrypted channel
  on the same screen instance was never joined); a failed join is removed
  from the set so a later open retries.
- **Mark-read on channel open is gated on the resolved channel record**,
  so no signed read-cursor write is sent for a channel id the node could
  not confirm.
- **Async join / create flows no longer act as an account switched to
  mid-flow.** `ConnectionContext.switchAccount` calls `client.withSigner`,
  which mutates the SAME client object, and the App-level remount doesn't
  stop an in-flight closure. So a switch during `ChannelJoinScreen`'s
  federate round-trip signed the private-channel `ChannelJoin` as the NEW
  account and added the channel to its joined set; `CreateChannelScreen`
  could likewise publish the L2 `ChannelCreate` (after the long on-chain
  confirmation) as the new account; and `ChatScreen`'s joined-set seeding
  could write the previous account's private channels into the new
  account's set. Each flow now snapshots `{wallet, signing key}` at start
  and silently aborts after every await unless both are unchanged (pure,
  tested `lib/accountGuard.ts`; the signing key is compared to its own
  start value so K5 device-key accounts work). Joined-set writes in these
  flows target the starting account explicitly
  (`addJoinedChannelFor`), so a switch during the write's own internal
  await can't redirect it either.
- **Settings sync can no longer apply one account's synced data into
  another's.** `downloadSyncedObjects` checked the wallet once, then awaited
  `addJoinedChannels` (which resolves the ACTIVE scope internally) and wrote
  hidden DMs / followed topics into whatever caches were live — after a
  switch, the previous account's whole joined set, hidden-DM peers and
  topics landed in the new account's freshly reset caches, persisted under
  it, and were later uploaded under its key (linking the two accounts
  server-side). `decryptAndApplySettings` (manual download) had no re-check
  at all. Both now go through the pure, tested `lib/settingsApply.ts`: the
  account is captured at start and re-checked — crypto-env wallet, storage
  scope AND a new cache-reset generation counter (`walletScope.ts`, which
  also catches an A→B→A round trip and the pre-activation reset window) —
  after every await and immediately before every write; the first failure
  abandons the rest. Joined channels are written to the captured account
  explicitly (`addJoinedChannelsFor`). The manual download now reports
  `false` when it aborted.
- **Settings UPLOAD is now account-bound too** (round 3 only covered
  download/apply). An upload already running when the user switched
  accounts exported the key first (`vaultExportKey()` — the ACTIVE
  account's, which `vaultActivate` flips before scope/signer follow), then
  awaited ~8 reads and cache hydrations, then signed `syncSettings` with
  whatever signer the shared client held: A's data sealed with B's key and
  posted as A (undecryptable on A's devices), B's data under A's key, mixed
  blobs, or freshly reset EMPTY caches uploaded over real synced state.
  `uploadSettings` now captures wallet + scope + reset generation + the
  client and its signing key at entry, exports the key of THAT account only
  (`vaultExportKeyFor(signer)`), and re-checks after every await and
  immediately before the signed upload (pure, tested
  `lib/settingsUpload.ts`); a mismatch returns `false` with nothing sent.
  Both download paths also use `vaultExportKeyFor` and the captured client.
  `vaultExportKeyFor` (also used by the pre-removal backup gate) now
  verifies the key it returns derives the requested address. The manual
  "Upload" button only reports success when something was actually sent.
  (Signer compared to its own start value, so K5 device-key accounts keep
  syncing.)
- **E2E key-recovery vault can no longer use one account's backup key for
  another.** `ensureBackupKey` de-duplicated the (async, signature-based)
  derivation with ONE global in-flight promise, so a caller for wallet B
  could get A's derivation back, and `clearKeyVaultSession` didn't clear
  it. Restore never checked whose key it got: B's restore could decrypt
  with A's key, fail, go terminal `done`, and the pending backup would then
  overwrite B's remote vault with a partial keyring. Now (pure, tested
  `lib/keyVaultCore.ts`): a per-wallet `BackupKeyCache` never returns a
  cached or in-flight key of another wallet and `clear()` invalidates
  in-flight derivations; restore and publish bind to the full account
  context (wallet + storage scope + reset generation + client + signer,
  shared `lib/accountContext.ts`) and re-check after every await and right
  before decrypt / seal / signed upload; a key for another wallet, a
  zeroed (cleared) key, or any failure caused by a switch ends `idle` —
  never terminal `done`; a restore from a cleared session no longer writes
  the session state or fires the pending backup for the next account.
- **Manual settings download is bound to one account end-to-end.**
  `downloadSettings` fetched the blob BEFORE capturing the account, so a
  switch during `getSettings()` decrypted account A's blob with B's key
  (the AES-GCM tag check failed — nothing was corrupted — and the user saw
  an error alert). The account is now captured before the fetch and
  carried through key export, decrypt and apply; a switch at any point
  returns `false` quietly instead of raising an error.
- **Channel metadata only counts as resolved for a usable record**
  (spec 06 §6.10 rules 3/5, parity with web/desktop): a missing
  `channel`, a non-number `channel_type`, the node's `restricted: true`
  non-member summary, or a record naming a different channel is treated
  like a failed fetch (fail closed). `channel_type` is no longer defaulted
  to 0 (Public) from the record — an unknown type is not evidence of a
  public channel. Pure, tested `isChannelRecordUsable`.
- **Dependency audit (report only, no changes this release):** `npm audit`
  now lists 36 findings (1 critical, 22 high, 13 moderate). All are in the
  `expo` / `react-native` / `metro` / `jest` build & dev-tooling tree, not
  in shipped JS. New since 0.54.0's 35: `shell-quote` 1.8.4–1.10.0
  (GHSA-pqg4-j6r4-53mv, critical, `quote()` command injection), via
  `react-native` → `react-devtools-core`, which only loads in dev builds;
  `npm audit` lists a non-breaking fix. Not applied here:
  per the dependency-security rule, Expo/Metro fixes are only applied in a
  session where the APK build can be verified.

### Fixed

- **Channel unread badges never rendered.** `ChatScreen` read
  `resp.channels[].unread_count`, but the node / SDK (`getUnreadCounts()`)
  return `{ unread: { "<channelId>": n }, mentions: {...} }` maps, so the
  unread map was always empty. Parsing moved to the pure, tested
  `lib/unreadCounts.ts` (string keys → numeric ids; malformed keys/counts
  dropped; null-prototype result). `mentions` is not consumed — the
  channel list has no mention indicator.
- **Fresh accounts no longer open to a "99+" on the default channel.** Now
  that badges render, a brand-new account (no read cursor on the node) saw
  the default channel's whole history as unread. The create-new paths
  only (`generateWallet`, `createAccount` — never import / restore /
  add-from-key) arm a per-account flag (`lib/unreadBaseline.ts`);
  `ChatScreen` consumes it after the first live channel list by marking
  the default channel read, clearing it only once that succeeded. Each
  step re-checks that the effect run is still current (the account-switch
  remount cancels it) and that the client's live signing key is unchanged, so a
  run spanning an account switch never marks read as the wrong signer or
  clears another account's flag.

- **Channel creation interrupted by an account switch now says so.** The
  guard still never signs the L2 `ChannelCreate` as the account switched
  to, but instead of a silent abort it shows `channel_create_interrupted`
  (all 7 locales): for Public/Read-Public, that the on-chain registration
  was completed and paid for by the previous account and where to find /
  redo it; for Private, that nothing was created. A create that completed
  is added to the STARTING account's joined set even if a switch lands
  during that write.

### Known limitations

- The channel detail fetch is **not retried within a mount**: after a
  failure the channel stays "unresolved" (send, attach, button presses,
  auto-join and mark-read stay blocked, fail-closed) until it is reopened.
- `npm audit` lists 36 findings including a critical `shell-quote`
  (GHSA-pqg4-j6r4-53mv), dev-only via `react-native` →
  `react-devtools-core`. A non-breaking fix is available but deferred
  until an APK build can be tested in the same session.
- A joined-channel write for the starting account that lands after that
  account was REMOVED mid-flow can leave an orphan
  `ogmara_joined_channels::<addr>` key. Harmless (the vault recovery scan
  only adopts an address whose key slot still exists) and not cheaply
  preventable: the vault index is not a reliable existence check for
  K5/legacy accounts.
- A debounced settings upload interrupted by an account switch sends
  nothing; that account's newer local copy is pushed on its next edit, or
  re-seeded by `downloadSyncedObjects` (App.tsx, on connect / account
  activation and on a `settings_changed` nudge) when the local copy is
  newer than the node's.
- A baseline flag whose mark-read never succeeds (or whose run was
  interrupted by an account switch) stays pending and is applied on that
  account's next channel-list load.

### Tests

- `channelEncryption.test.ts`: full `shouldAutoJoinEncryptedChannel`
  truth-table plus the exact unresolved-defaults regression.
- New `unreadCounts.test.ts`: real wire shape, legacy shape yields
  nothing, malformed input, `__proto__` key.
- `channelEncryption.test.ts` also covers `isChanMetaResolvedFor`
  (channel / node / account switch) and `isChannelRecordUsable`
  (restricted, untyped, wrong-id records).
- New `accountGuard.test.ts`: K5 signer≠wallet, cleared values, and a
  switch landing mid-await with the client's signer swapped in place.
- New `settingsUpload.test.ts`: the active account flips inside each
  awaited upload step in turn → nothing uploaded; switch before start →
  key never exported; no-switch control uploads A's data, A's key, signed
  as A.
- New `keyVaultCore.test.ts`: in-flight/cached key never crosses
  wallets, `clear()` mid-derivation, synchronous derive failure; restore
  and publish with a switch at each await, a foreign-wallet key, a zeroed
  key, and no-switch controls.
- `accountGuard.test.ts`: `isAccountContextValid` for built-in AND K5
  (scope = external wallet, signer = device key), drift and inconsistent
  starts. `settingsUpload.test.ts`: negative control — the same harness
  shows a collector without the re-checks leaks.
- New `settingsApply.test.ts`: mutation-style — the active account flips
  inside each awaited step in turn; asserts nothing is ever written under
  the other account, plus a no-switch control that applies everything.

## [0.54.0] - 2026-10-06

### Security

- **Private channel creation no longer computes `channel_id` locally** —
  `CreateChannelScreen` now lets `OgmaraClient.createChannel` (sdk-js
  0.63.0+) derive it, using the signer's resolved wallet identity.
  Closes l2-node 0.139.0's `federate_channel` first-sight-trust residual
  from the client side: the node now verifies this derivation, which
  only works if the client actually sends the `id_derivation_ts` it was
  computed with — see that release's CHANGELOG for the full rationale.
  Also removed the now-unused `walletAddress || address` fallback (the
  SDK owns wallet-identity resolution now) and fixed the slug sanitizer
  (`/[^a-z0-9-_]/g` → `/[^a-z0-9-]/g`, matching web/desktop's charset) —
  it previously preserved `_`, which the node's slug validator rejects
  outright, so a slug containing an underscore failed only AFTER
  submission instead of being caught client-side. No other user-visible
  behavior change.
- **Dependency audit**: `npm audit fix` (non-force, applied twice until
  stable) resolved 9 of 44 findings — all of `@xmldom/xmldom` (10
  advisories collapsed into one fix) plus `undici`. The remaining 35 (22
  high, 13 moderate) are **unchanged from before this session** and
  **not newly introduced** — all rooted in the `expo`/`react-native`/
  `metro`/`jest`/`braces` build-and-test tooling chain (confirmed:
  `react-native` itself is flagged only via its CLI/test sub-
  dependencies, e.g. `@react-native/community-cli-plugin` →
  `babel-jest` → `jest-environment-node`, not its shipped runtime JS —
  none of these 35 ship inside the built APK). `npm audit fix --force`'s
  only offered path **downgrades `expo` to 44.0.6** — the project is
  currently on `expo@54.0.37` (latest patch of the declared `~54.0.33`
  range; no newer 54.x exists to patch-bump into instead) — a severe
  regression, not a fix. Matches this repo's own prior findings exactly
  (mobile 0.32.0 through 0.42.0: `image-size`'s advertised "SDK 57 fixes
  it" `fixAvailable` hint was independently verified FALSE each time —
  `metro@latest` still pins the same vulnerable range regardless of Expo
  SDK version). Closing these for real needs a deliberate, separately-
  tested Expo SDK migration with real Android/iOS build verification
  this session's toolchain can't perform. Deferred explicitly, not
  silently — flagged here per this project's mandatory
  dependency-security gate.

## [0.53.2] - 2026-09-24

### Fixed

- **Still slow after 0.53.1's decrypt-parallelization fix, and text bubbles
  were still empty on a quick reopen of a just-visited channel.** Every
  message decrypt calls `deviceCtx()` first (device encryption keypair +
  device id), and it was doing REAL, uncached work on every single call: a
  native `SecureStore` round-trip plus an X25519 public-key derive for the
  keypair, and an `AsyncStorage` read for the device id — identical for
  every message in a channel, but redone from scratch per message. For a
  page of 50-100 messages that's 50-100 redundant native Keystore calls
  contending with the JS thread's own rendering work — the dominant cost
  once 0.53.1 removed the sequential-decrypt bottleneck. `deviceCtx()` now
  memoizes this (in-flight promise, not just the resolved value, so a burst
  of concurrent calls shares one round-trip) keyed by wallet address,
  cleared on logout/wallet switch. A revisit within the same session should
  now decrypt near-instantly (the per-channel key is also already cached
  from the first open), matching the actual reachable ceiling: the network
  refetch `messageCache.ts` was never meant to skip, plus one AEAD decrypt
  pass per message.
- Confirmed (not a bug): encrypted image/video attachments were already
  disk-cached (`mediaDiskCache.ts`, 7-day TTL, pre-existing) and were NOT
  being re-downloaded on revisit — but attachment loading only starts once
  its message's TEXT payload has decrypted (the descriptor rides inside the
  decrypted content), so the same `deviceCtx()` bottleneck above was
  delaying image loads from starting, not re-fetching images that had
  already loaded.

## [0.53.1] - 2026-09-24

### Fixed

- **The 0.53.0 message-history cache appeared to do nothing, and channels
  with lots of images showed empty bubbles for a while** — root cause was
  unrelated to the cache's own correctness: `ChannelMessagesScreen.tsx`'s
  and `DmConversationScreen.tsx`'s decrypt effects processed every message
  SEQUENTIALLY (one `await` at a time) and only revealed anything via a
  SINGLE batched state update after the *entire* list had decrypted. Since
  the cache holds ciphertext only, a cache hit still has to go through this
  same pass — so "painted instantly, then blank while decrypting" and "cache
  didn't work, slow reload" looked identical. Both effects now fire every
  message's decrypt concurrently and reveal each one as soon as it
  individually resolves, so already-resolvable messages (plaintext, or an
  already-cached key) paint within roughly one decrypt's latency instead of
  the sum of the whole batch's.
- **Fixed a regression the fix above would otherwise have introduced**:
  parallelizing the decrypt calls removes the sequential loop's incidental
  serialization of key-fetch requests — on a cold open of an encrypted
  channel/DM (module key caches empty), every message in the page would
  otherwise miss the key cache at once and each independently call
  `getKeyEnvelope` for the identical (scope, epoch), up to ~100 duplicate
  requests simultaneously, risking a sustained "waiting for key" state
  against a rate-limited node. `channelCrypto.ts`'s `fetchChannelKey` and
  `dmCrypto.ts`'s `fetchConvKey` now each have their own in-flight request
  de-duplication (the existing `establishing` map in both files only
  covers the SEND-side key-establishment path, not decrypt).

## [0.53.0] - 2026-09-24

### Added

- **Local message-history cache for channel and DM chat** (Phase 3 of the
  cross-client caching plan — web shipped 0.80.0, desktop 1.80.0). Reopening
  a channel or DM now paints instantly from the last-seen local snapshot
  instead of blanking on every open, reconciled against the next full fetch
  (never refreshed via an `after` cursor — see `lib/messageCache.ts`'s doc
  comment). Not a mechanical port: mobile's storage is asynchronous
  (`@react-native-async-storage/async-storage`, not `localStorage`), its
  fetching hook is React's `useApi` (not SolidJS's `createResource`), and
  its account-switch model remounts the entire navigation tree rather than
  leaving a screen mounted across a switch. Ciphertext-only, matching
  web/desktop (a deliberate choice against mobile's own precedent of
  caching decrypted plaintext media in `mediaDiskCache.ts`, made explicitly
  this session for consistency across all three clients). New
  `lib/messageCache.ts`, integrated into `ChannelMessagesScreen.tsx`/
  `DmConversationScreen.tsx`, with cache-clearing wired into every
  leave/delete/hide/kick/ban path (`ChatScreen.tsx`, `DmListScreen.tsx`,
  `ChannelAdminScreen.tsx`, `App.tsx`'s real-time revocation handler).

### Fixed

- **A pre-existing bug found while integrating the cache**:
  `DmConversationScreen.tsx` never cleared `messages` on a peer switch (the
  channel screen already did this for channel switches) — the previous
  peer's messages, including your own optimistic sends, rendered under the
  newly-opened conversation's header until the fetch resolved.
- **Cross-wallet cache leak on account handover.** `ConnectionContext.tsx`'s
  `switchAccount`/`removeAccount` flip the active wallet scope before the
  `<TabNavigator key={walletAddress}>` remount that unmounts the departing
  wallet's open chat screens actually commits — so a screen's own
  unmount-triggered debounced write could execute with the NEW wallet
  already active, writing the departing wallet's messages into the arriving
  wallet's cache namespace (and repopulating the in-memory layer moments
  after the wallet-switch reset had cleared it). `writeCachedMessages` now
  takes an explicit `ownerWallet`, captured from React state (not the
  module-level scope signal, which can itself run ahead of a render) at the
  moment a write is armed, and re-checked — at entry, after the
  quota-exceeded eviction retry, and again before updating the in-memory
  cache — bailing on any mismatch.
- **A channel access-revocation (403/404) deterministically re-wrote the
  just-cleared content back to disk** about a second later: the revoked
  branch cleared the cache view but left the live `messages` state
  untouched (preserving `useApi`'s existing error-surfacing behavior),
  which the merged view — and the debounced persist effect watching it —
  still reflected. Both are now cleared together, and the persist effect
  additionally refuses to arm a write at all while the current channel is
  known to be revoked.
- **A race between two independently-debounced screens** (the bottom-tab
  navigator keeps a Chat-tab channel and a DM-tab conversation mounted at
  once) **could silently drop one conversation's LRU-index entry**, a
  regression introduced by porting web/desktop's synchronous `localStorage`
  design to asynchronous `AsyncStorage` (the read-modify-write of the
  shared index is no longer atomic for free). All index mutations now
  serialize through one lock.
- Fetch results are now tagged by node URL as well as channel/peer id — the
  app can switch nodes automatically in the background (`maybeOptimizeNode`,
  once per launch); without the tag, a slower fetch against the old node
  resolving after the switch could apply a different node's channel history
  under the new node's cache key.

Went through 3 rounds of Code + Security audit (Agent tool, `model: opus`,
in parallel each round) before landing — see `project_message_history_cache`
memory for the full trail, including two residual, low-severity, cache-only
gaps deliberately deferred (never cross-wallet content, never key material):
an index-key TOCTOU inside the LRU eviction helpers, and a quota-exhausted
write that can leave the in-memory cache briefly out of sync with a
concurrent clear on disk. `npm audit`: only the pre-existing, already-
tracked Expo/build-tooling findings (zero new dependencies). 83/83 tests
pass (`messageCache.test.ts`: 40, up from the pre-existing 43).

## [0.52.3] - 2026-09-24

### Fixed

- **The 90% bubble width from 0.52.2 didn't actually show** on content with
  an inline image (e.g. a bot-posted chart): `MessageBubble.tsx`'s
  `inlineImage` had a hardcoded `width: 220`, and a `View` shrinks to fit
  its widest child — so the fixed-width image silently capped the whole
  bubble regardless of the 90% `maxWidth` on the container. Now computed
  from screen width (`Dimensions.get('window').width * 0.9 - padding`; the
  app is portrait-locked, so a static read at module load is sufficient).
- **Peer (incoming) message bubbles had no visible background at all** —
  only the sender's own bubble (a distinct accent color) was visible; every
  incoming message floated directly on the screen background with no
  border or fill. Root cause: the dark theme's `bgSecondary` (used for
  peer bubbles) was set to the exact same color as `bgPrimary` (the screen
  background) — `#0E1621` for both. Gave `bgSecondary` a genuine
  intermediate shade between `bgPrimary` and `bgTertiary`.

## [0.52.2] - 2026-09-24

### Changed

- Chat and DM message bubbles now use up to 90% of the available width
  (was 85%) — noticeably cramped for wide content like bot cards/embeds.
  `MessageBubble.tsx`'s `styles.container`, shared by both channel and DM
  screens.

## [0.52.1] - 2026-09-23

### Fixed

- **DM peer's display name never resolved anywhere** — the DM conversation
  list and the DM thread screen (header + every peer message bubble) only
  ever trusted an optional `displayName` route param that almost no caller
  actually passed (only `UserProfileScreen`/`AddressbookScreen` did;
  `DmListScreen`, `NotificationsScreen`, and deep links/push all omitted
  it), so DMs fell back to the raw wallet address while regular channel
  chats — which have their own working name-resolution effect — showed
  names correctly. Both DM screens now call the existing `useUserDisplay`
  hook (already used successfully in `FollowListScreen`/`NewsFeedScreen`)
  instead. The DM list's row markup was extracted into a `DmConversationRow`
  component since a hook can't run inside a bare `FlatList.renderItem`
  function.
- **Regression introduced by the fix above, caught in review**: React
  Navigation reuses an already-mounted `DmConversation` screen instance
  (and only replaces its params) when navigating to it again from elsewhere
  in the same stack — e.g. open a DM with Alice, go to her profile, follow
  a link to Bob's profile, tap "Message". Since `useUserDisplay` never
  resets its internal state when its `address` argument changes, the
  screen kept showing the *previous* peer's resolved name over the *new*
  peer's messages — not just a stale label, but misidentifying who you're
  actually talking to. Fixed by giving the `DmConversation` screen
  registration a `getId` keyed on the peer address
  (`navigation/TabNavigator.tsx`), which forces a fresh mount — and
  therefore fresh hook state — whenever the peer actually changes.
- Avatar-initial letter in the DM list could render blank (a display name
  that was only whitespace was truthy, so the `'?'` fallback never kicked
  in) or a broken glyph (a non-BMP first character, e.g. an emoji, is a
  UTF-16 surrogate pair — raw `[0]` indexing grabbed only half of it).
  Fixed with `.trim()` and `Array.from(...)[0]`.

### Note

- Not changed: `useUserDisplay`'s `apiFetched` guard re-fetches a
  persistently-failing address (node error, not just "no profile yet") on
  every component mount rather than backing off — with the DM list now
  calling the hook once per row, fast scrolling through a large list could
  mean a request per cell remount for such an address. Reviewed and left
  as-is: bounded by scroll rate, realistically dozens of requests rather
  than an amplification vector, and this is pre-existing behavior of a
  hook already used elsewhere, not something this fix introduced.

## [0.52.0] - 2026-09-22

### Added

- **Interactive message buttons** (protocol §3.3, `sdk-js` 0.61.0+): any
  wallet's chat message can attach up to 10 rows × 8 buttons (40 total) that,
  when tapped, sign and send an ordinary message whose content is the
  button's literal command — no confirmation dialog, matching the "immediate
  send" design. A press is flagged `via_button` and hidden from the default
  feed (but never from search, permalinks, or moderation views, per spec —
  this client has none of those to suppress it from, so the point is moot
  here but stated for parity with web/desktop's changelog wording), so only
  the bot's reply becomes visible, letting a bot author build Telegram-style
  quick-reply menus (price/chart timeframe pickers, poll options, sub-menus)
  without any new wire construct. Works unchanged in encrypted and private
  channels — only `content` is ever sealed, so a press there is built and
  sent through the same epoch-key path as a typed message.
- Disclosure of the literal command a button will send (frontend spec
  §6.1.3, mandatory): a non-auto-clearing "Sent: `<command>`" line after a
  press. No hover exists on touch, so unlike web/desktop's tooltip-before +
  confirmation-after, this relies solely on the spec's "immediately after"
  branch — the same branch web/desktop's own touch fallback already relies
  on. Known gap versus web/desktop, deferred: `FlatList` unmounts a
  scrolled-away row, so scrolling away and back loses this confirmation
  (web/desktop's DOM-based lists don't); a future pass should lift it to
  screen-level state that survives cell recycling.
- Buttons are gated behind the same posting-policy check the composer
  should have (and, discovered while building this, didn't: mobile had no
  `canPostHere()`-equivalent at all before now, unlike web/desktop — see
  Fixed) — a tap can't trigger an encrypted channel's epoch-key
  establishment as a side effect for a viewer who could never actually post
  in a `ReadPublic` (broadcast) channel.
- New `Button` size, `"xs"`, for the compact per-row grid this needs — added
  to the shared `Button.tsx` primitive rather than a hand-rolled
  `TouchableOpacity`. A full 44×44px touch target (frontend spec §7's
  mobile minimum) despite the name — "xs" describes the tighter padding and
  font for a dense row, not a smaller tap target, since a tap is an
  immediate, no-confirmation send and a mis-tap from an undersized target
  would sign and broadcast the wrong command.

### Fixed

- Every button press was being sent to **channel 0**, not the channel it
  was pressed in — the SDK's `Envelope` type doesn't actually carry
  `channel_id` (it lives inside the msgpack payload, not the envelope), so
  an `?? 0` fallback silently fired on every message loaded via the normal
  REST fetch. In an encrypted channel this minted and published a fresh
  epoch key scoped to channel 0 as a side effect of one tap. Fixed by
  sourcing the channel from the screen's own route param, the way
  web/desktop already do, instead of trusting the envelope.
- A button-press message flagged `via_button` is no longer suppressible by
  anyone but its own sender — mobile has no pagination at all (a fixed
  200-message page, no load-more), so, unlike web/desktop which can page
  past a suppressed run, any wallet could have blanked a mobile user's
  entire visible history by posting 200+ ordinary messages flagged
  `via_button: true`, since that flag carries no server-side authority.
  Narrowed the suppression to the viewer's own presses only — a deliberate,
  documented deviation from web/desktop's broader "hide everyone's presses"
  behavior, made specifically because mobile has no pagination to recover
  through.
- A bot editing a message's `buttons` in place (protocol §3.7's sub-menu
  mechanism) had no effect on mobile — the cached decoded buttons survived
  a live edit event, so the old row stayed rendered and tappable, still
  signing whatever command the bot had already retired.
- Switching channels while the previous channel's message list was still
  showing (the fetch for the new channel hadn't resolved yet) could carry a
  stale message — and its buttons — into the new channel view; pressing one
  would sign into the newly-open channel with a `reply_to` pointing at a
  message from the one just left.
- `canPost()` (posting-policy gate, protocol §3.6) was not enforced
  ANYWHERE on mobile before this — not even for the ordinary composer, which
  this feature did not introduce and does not fix (out of scope here; the
  server always validates independently, so this was a client UX gap, not a
  security hole — a `ReadPublic`-restricted user's composer stayed visible
  and any send attempt failed with a raw node rejection instead of the
  composer simply not showing). Flagging for a future session: web/desktop
  already hide the composer and show an explanatory banner in this case.
  The new `canPostHere` gate added for buttons also failed OPEN during the
  channel-metadata loading window in its first draft — corrected to fail
  closed (buttons hidden until resolved), matching this same file's
  existing `isEncrypted` discipline.
- The channel-metadata fetch (`getChannelDetail`) silently swallowed its own
  failure and still marked itself "resolved" with plaintext-shaped defaults
  — undermining `isEncrypted`'s documented fail-closed guarantee (a private
  or `encryption_enabled` channel could be treated as plaintext after a
  failed fetch) and, transitively, the new `canPostHere` gate above. Fixed
  to let the failure propagate and stay unresolved instead. That surfaced a
  second issue the first fix's caller wasn't re-checked against: the
  ordinary composer (`handleSend`) had no guard for "channel metadata isn't
  resolved yet", so after a transient fetch failure it would now silently
  take the FAILS-CLOSED-MEANS-ENCRYPTED branch for what might be an
  ordinary plaintext channel and mint + publish an unwanted epoch key.
  `handleSend` now refuses with a visible message instead, matching the
  existing guard the attachment picker already had.

### Known deviation from spec §6.1.3, recorded not silent

- Frontend spec §6.1.3 says a compliant client suppresses `via_button`
  messages from the default feed unconditionally (for everyone, with an
  exception only for the addressed bot). Mobile's actual behavior (see
  Fixed, above) suppresses only the viewer's OWN presses, because mobile
  has no pagination to recover through if a wider filter is exploited. This
  needs one of two resolutions in a future session: either spec §6.1.3
  gains a carve-out for clients without pagination, or mobile grows
  `onEndReached`-based pagination and adopts the broader filter web/desktop
  use. Not resolved here — recorded so it doesn't get silently forgotten.

### Security

- Hoisted a `safeText()`/`stripBidi()` duplicate out of `ComposerSuggestions.tsx`
  into the shared `sanitize.ts` (mobile had no such shared helper before —
  unlike web/desktop, where it already existed), now reused for message
  button `label`/`command` sanitization at both decode and render time.

## [0.51.0] - 2026-09-13

### Added

- **Invite-by-address now works for public channels too**, not just
  private ones. It previously granted no access on a public channel (anyone
  can already self-join freely) so the UI only showed it for private
  channels — but `ChannelInvite` now also generates a `channel_invite`
  notification (l2-node 0.128.0+) addressed to the invitee regardless of
  channel type, which is how a service/bot discovers "a channel owner wants
  me here" and joins on its own. A moderator or owner can now invite a bot
  (or anyone) to a public channel the same way they could already invite to
  a private one.

## [0.50.0] - 2026-09-12

Requires l2-node 0.127.0 for the bot endpoints.

### Added

- **`@`-mention autocomplete — mobile could not mention anyone at all before
  this.** `handleSend` never set `options.mentions`, and unlike web/desktop there
  was no raw `@klv1…` fallback parsing either, so **every message mobile has ever
  sent carried an empty `mentions[]`** and no mobile user could generate a
  mention notification. Typing `@` now opens a suggestion sheet backed by
  `users/search`, and the send path merges picker-resolved addresses with any raw
  `@klv1…` in the text, exactly as web/desktop do.
- **`/`-command autocomplete for bots in channels** (frontend §6.1.2). Typing `/`
  at the start of the composer lists the commands bots in that channel advertise.
  Picking one sends an ordinary chat message; when two bots expose the same
  command name it inserts `@handle` **and** puts the bot's wallet in `mentions[]`
  so the address routes rather than the self-declared, non-unique handle.

  This is why the two shipped together: the command picker's disambiguation
  depends entirely on `mentions[]`, so on a client that never sent mentions it
  would have silently degraded to handle-only routing — precisely the ambiguity
  the design exists to prevent.
- **Bot badge** on message authors and suggestion rows. Neutral chrome beside the
  on-chain verified badge, never merged with it: `verified` means the wallet paid
  to register, `bot` means the account says it is automated. Shown for **every**
  self-declared bot, verified or not — an unverified bot is precisely the one a
  user most needs labelled.
- `isBot` threaded through `useUserDisplay` and the user cache, and counted as
  "something worth showing" so a bot with no name, avatar or registration still
  gets a badge rather than being dropped.
- New i18n keys (`bot_badge`, `bot_badge_tooltip`, `bot_commands_label`,
  `mention_popover_label`) in all 7 locales.

### Notes

- Both pickers share one `ComposerSuggestions` component. On mobile they differ
  only in the data source and what gets inserted; the shared half — a sheet
  docked above the composer, the list, insertion, and the `mentions[]` plumbing —
  is the bulk of the work, so splitting them would only duplicate it. Web and
  desktop keep two components because they already had one.
- Docked above the composer rather than floating at the caret: React Native
  exposes no caret geometry. Uses the screen's existing `KeyboardAwareView`, not
  `KeyboardAvoidingView` (inert under `edgeToEdgeEnabled`), and no `Alert.alert`.
- The `/` trigger closes on ANY whitespace until the composer is back to a bare
  token, matching web 0.77.0. The weaker "caret is before the first space" rule
  let the picker reopen while arguments were already typed, where selecting a row
  replaced the whole composer and discarded them.
- Descriptor text renders as plain text and passes the node's full forbidden
  codepoint set, since the node serving you may predate 0.127.0 and never have
  validated. ZWNJ and ZWJ stay permitted so emoji sequences and Persian/Indic
  text still render.
- **Not runtime-verified on a device in this pass** — typecheck and the audit
  pipeline only. The composer sheet's keyboard interaction in particular wants a
  real device before release.

### Security

`npm audit` reports 26 findings (15 moderate, 11 high), none introduced by this
change — no dependency was added or changed. They resolve to three roots, and the
split between them is not what an earlier note recorded:

- **`@xmldom/xmldom`** (10 advisories) — reached via `expo` → `@expo/cli` →
  `@expo/plist`. **Build-time only**: plist/manifest manipulation during
  prebuild. Not in shipped app code.
- **`image-size`** — reached via `expo` → `@expo/metro` → `metro`. **Build-time
  only**, the bundler. Still no upstream fix; Expo SDK 57 does not resolve it,
  contrary to `npm audit`'s own `fixAvailable` hint.
- **`decode-uri-component@0.2.2`** (GHSA-vcc3-ghjq-m6fr, DoS via exponential
  decoding) — reached via `@react-navigation/native` → `@react-navigation/core` →
  `query-string@7.1.3`. **This one is RUNTIME**, in the URL-parsing path that
  handles deep links, so it is reachable by getting a user to open a crafted
  link. Impact is a hang, not data loss or key exposure.

  **No safe fix exists today, and this is a blocker rather than a deferral.**
  The advisory covers `<=0.4.2`; `0.5.0` is clean but is **ESM-only**
  (`type: "module"`), while `query-string@7.1.3` is CommonJS and declares
  `^0.2.2` — an `overrides` pin to `0.5.0` would break Metro's CJS require and
  crash the app on any navigation that parses a URL. `npm audit`'s suggested fix
  is a **major downgrade** of `@react-navigation/native-stack` to `5.0.5`, which
  is worse than the problem.

  The condition that would close it: a `@react-navigation` release that moves off
  `query-string@7`. Re-check on each dependency pass rather than trusting this
  note — upstream moves.

Per the standing rule, no `npm audit fix --force` was run: the Expo/Metro
toolchain cannot be build-verified in this session.

## [0.49.1] - 2026-09-04

Two more issues found in on-device review, again run through the full audit
pipeline (code + security in parallel, then a re-check).

### Fixed

- **Settings still showed the letter monogram instead of the uploaded
  avatar.** The 0.49.0 fix only covered Edit Profile; the profile card at the
  top of the Settings page had the identical bug (local-setting-only avatar,
  no node fallback). Fixed the same way — resolves `avatar_cid` via
  `client.getMediaUrl`, falls through local → node → monogram on load failure —
  and now also refreshes on screen focus, so a name/avatar just changed in Edit
  Profile shows immediately instead of only after the next app launch.
  **Security audit caught a real regression in that fix before it shipped:**
  the resolved avatar URL was only ever *set*, never cleared, so switching from
  an account with an avatar to one without would keep showing the previous
  account's photo under the new account's name. Fixed by resetting the
  resolved URL at the start of every focus.
- **"Ungrouped" was the only channel-list section that couldn't collapse** on
  Chat, while user-created groups could. The header rendered but its tap
  handler and chevron were gated on `groupId`, which is `null` for the
  ungrouped bucket by design (it isn't a real, renameable group) — that same
  `null` was wrongly used to gate collapsibility too. Introduced a separate
  `UNGROUPED_GROUP_ID` sentinel used only as the collapse-state key, so
  "Ungrouped" collapses like any group while still correctly having no
  rename/delete menu. Desktop and web had the identical bug (their ungrouped
  header was a plain non-interactive `<div>`) and got the matching fix in the
  same pass — see their CHANGELOGs.

## [0.49.0] - 2026-09-04

On-device review of the Settings and profile screens turned up four issues.
The full audit pipeline (code + security in parallel, then spec compliance,
then a re-audit of the fixed tree) ran twice; findings and their dispositions
are noted below.

### Added

- **Auto-lock delay is now selectable.** `getLockTimeout` / `setLockTimeout`
  already existed and `App.tsx` already honoured them, but nothing in the UI
  ever set the value. Security now has an "Auto-lock" row (shown once a PIN is
  set) with Immediately / 1 min / 5 min / 15 min / 1 hour. Default stays 5 min.
  `getLockTimeout` no longer coerces a deliberate `0` ("Immediately") back to
  300 via `parseInt('0') || 300`. Note: "Immediately" locks on *every* return
  from the background, including after the system image picker or biometric
  prompt — that is the intended meaning of the option.
- **Change / turn off an existing PIN.** Tapping the PIN row while a PIN is set
  now opens a dialog with Change PIN / Turn off PIN. "Turn off" re-verifies the
  current PIN via `removePin` (the PIN is a UI gate only — it does not encrypt
  the vault key — so removing it cannot strand a wallet). The turn-off flow
  shares the lock screen's escalating cooldown, so repeated mistypes here can no
  longer silently arm a lock-out that only shows up at the next real unlock.

### Fixed

- **Edit Profile showed the letter monogram even when an avatar had been
  uploaded.** The screen read the local `avatarLocalUri` setting only, so a
  picture uploaded from another device, or present after a reinstall or on an
  imported account, looked lost. It now also fetches the node profile and
  resolves `avatar_cid` through `client.getMediaUrl`, prefills name/bio from the
  node (clamped to the input limits) when this device has no local copy, records
  the CID on save, and falls through local → node → monogram if an image URL
  fails to load instead of showing a blank circle.
- **"Face ID unlock" was mislabelled and gave no feedback.** The label came
  from `supportedAuthenticationTypesAsync()`, which reports hardware capability
  rather than what is enrolled, so a fingerprint-only device was told "Face ID".
  The row is now "Biometric unlock" with the detected method(s) shown as a
  hint, and enabling it runs a live biometric check first — a sensor that does
  not authenticate no longer silently reports itself as on. The OS still
  chooses which modality the prompt uses; an app cannot force one.
- **`removePin` was not crash-safe (security audit).** It deleted the PIN salt
  before clearing the lock-enabled flag, with the first two deletes uncaught. A
  keychain/Keystore fault mid-wipe could leave the lock armed with no salt —
  `verifyPin` can then never succeed, stranding the user at the lock screen with
  the wallet key present but unreachable. `removePin` now clears the gate flag
  first (fail-open is correct for a UI lock) and best-effort each delete.
- **`setupPin` left a stale `cooldown_until` (re-audit).** Changing the PIN
  while in a failed-attempt cooldown cleared the attempt count but not the
  cooldown timestamp, so the new (valid) PIN was still locked out at the next
  unlock. `setupPin` now clears it.
- Hardcoded English strings in `PinSetupScreen` / `LockScreen` moved to i18n
  (all 7 locales); `setLockTimeout` failures now revert the UI instead of
  becoming an unhandled rejection.

### Changed

- `expo-local-authentication` added to the `app.json` plugins list so a future
  prebuild keeps the `NSFaceIDUsageDescription` / `USE_BIOMETRIC` entries that
  are currently only hand-maintained.

### Known / deferred (from the audit)

- The mount effect and the node-profile fetch in Edit Profile race as
  "first non-empty value wins"; a field cleared during the sub-second fetch can
  be refilled. No data is lost (`updateProfile` treats empty as "leave
  unchanged"). Not fixed this pass.
- Spec `05-clients.md` §5.6.3 documents underscored config-key names
  (`ogmara.app_lock_timeout_seconds`) and Argon2id KDF; the shipped clients use
  a dotted namespace and PBKDF2 (a documented Hermes-performance decision). Spec
  doc lag, tracked separately — no code change.

## [0.48.1] - 2026-09-03

### Fixed

- **Account names did not appear after adding or renaming.** Three separate
  causes, all of which had to be fixed to make the name show up reliably:

  - The node was only ever asked for a profile inside `connectToNode`, never on
    an account switch. Switching or adding re-read the LOCAL setting only — and
    an account IMPORTED onto this device has a profile on the node but no local
    state yet, so the header went blank and the Accounts row read "Unnamed"
    while every other client displayed the name correctly. A shared resolver
    now runs on connect, on switch and on profile refresh: local first, node
    second, answer written back so it costs one lookup.
  - The Accounts list re-read names only when the account LIST changed. A
    rename does not change the list, and the screen stays mounted while the
    profile editor sits on top of it, so a rename never appeared. It now
    reloads on focus, which covers both returning from the editor and returning
    after adding an account.
  - The Accounts list read local storage exclusively, so only the ACTIVE
    account ever got its name resolved. Rows still missing a name now resolve
    against the node themselves — bounded by the account cap, cached scoped.

  The startup lookup this replaces wrote through the UNSCOPED setter with no
  guard, so an account switch landing mid-fetch would file one account's name
  under another's namespace. All writes now go through `scopedSetFor(addr, …)`
  and are applied only while that account is still active.

## [0.48.0] - 2026-09-03

On-device testing of the multi-account build turned up four issues. The
registration fee itself was verified working on testnet (tx `99ee764d…`).

### Fixed

- **The "+" button on the Chat screen did nothing.** The floating action button
  was rendered as the FIRST child of its container with `position: absolute`,
  and the channel list after it. `elevation` raises a view in Android's DRAW
  order but not its TOUCH order, so the FAB painted on top while the list
  underneath it swallowed every tap — visible, correctly styled, and completely
  inert. It is now the last child, with an explicit `zIndex`. Creating a
  channel never required a verified account; the button simply could not be
  pressed.
- **Disconnecting left the previous account's name in the header.** The header
  shows the display name next to the burger menu, and the disconnect path
  cleared the signer, address and wallet source but not the name — so it stayed
  visible through wallet creation, for an account that no longer existed, until
  the app happened to be restarted. `removeAccount` had always cleared it; this
  path had not.
- **"Register on-chain" stayed offered after the account was already
  registered.** Nothing ever asked the chain. The action is now hidden once the
  node reports a public key for the wallet, and hidden immediately after a
  successful registration rather than at the next launch. The check is
  deliberately TRI-STATE: an offline node or a failed lookup is "unknown", not
  "unregistered", and leaves the action available — hiding it on a failed
  lookup would strand a genuinely unregistered user with no way to verify.

### Added

- **A profile editor, reachable from the Accounts screen.** Tapping an account
  now opens an action sheet — switch, edit profile, remove — instead of only
  switching, which is what a row needs once it has more than one verb. Editing
  a non-active account switches to it first, because `updateProfile` is signed
  by whichever account is active; the edit would otherwise be written against
  the wrong one. The switch now reports success so a failed one cannot navigate
  into the editor for the wrong account.

  Profile editing previously lived inline inside Settings, which is a poor
  place to look for it in a multi-account app. It is now its own screen, linked
  from both Settings and Accounts, and the dead inline editor was removed
  rather than left behind.

- **The avatar is now actually uploaded.** Picking an image only ever wrote
  `avatarLocalUri`, so the picture stayed on that one device and every other
  client kept rendering the default — the control looked like it worked and
  never changed anything anyone else could see. It now uploads to the node and
  sets `avatar_cid`, capped at 5 MB with a sanitized filename. A failed upload
  fails the save rather than quietly storing the name change and dropping the
  picture.

  Empty name or bio means "leave unchanged", matching what the node does with
  omitted fields, instead of clearing locally and diverging until the next
  fetch pulled the old value back.

- `register_already`, `accounts_switch_to`, `accounts_edit_profile`,
  `accounts_actions`, `profile_display_name` and `profile_avatar_too_large`
  across all 7 locales.

## [0.47.0] - 2026-09-02

Multi-account: hold several wallets on one device and switch between them.
**VAULT_VERSION 2 → 3.**

### Added

- **Accounts screen** (burger menu → Accounts) — switch, add and remove
  accounts. Switching is not a sign-out: each account keeps its own profile,
  channels, topic follows, contacts and mutes, and they come back when it is
  selected again. Built on the per-wallet namespacing added in 0.46.0.
- **Add account** — create a fresh wallet or import a 64-hex private key. Both
  add and switch without touching the current account.
- 20 new strings across all 7 locales.

### Changed

- **The vault holds N accounts.** Per-address SecureStore slots
  (`ogmara.vault.private_key.<addr>`) plus an account index. Note `.`, not
  `::` — SecureStore validates keys against `/^[\w.-]+$/` and THROWS on a
  colon, so the AsyncStorage scope separator cannot be reused there.
- **The device E2E identity is now per account.** A shared X25519 keypair
  would publish the same `enc_pub` for every wallet on the device, proving to
  the node and to every peer that they are the same person — which defeats the
  point of separate accounts. It also means a ciphertext wrapped to one
  account would be decryptable with another's key.
- `deviceRegistered` moved to per-account storage; it was excluded before on
  the grounds that it identifies the active wallet, which was wrong — it is
  per-account registration state and was clobbered on each registration.
- `vaultExportKey()` reads the ACTIVE account's slot. It previously read the
  single legacy slot, which with several accounts would have had
  `settingsSync` encrypt one account's settings with another's key.
- `runVaultMigrations()` is a loop. It returned after a single step, so a
  device two versions behind needed one launch per version.

### Security

- The account index is **triple-redundant** — an AsyncStorage primary, a
  SecureStore mirror, and a recovery scan of `<base>::<address>` preference
  keys. SecureStore has no key-enumeration API, so a lost index means a key
  slot nobody can find: an unreachable wallet. No single source can lose an
  account.
- **The legacy key slot is never deleted** while the account exists. It is the
  only slot findable without an index, so it stays as the anchor that keeps
  the pre-existing wallet reachable even after a failed migration or a
  downgrade.
- The v3 migration writes the new slot, **verifies it by re-deriving the
  address from a read-back**, and only then indexes it. The version tag is
  written last and is the commit point, so any crash leaves a pristine,
  working v2 that simply retries.
- An **encrypted-only vault defers**: the address cannot be derived without
  the PIN, and guessing it from the persisted wallet address would
  mis-attribute the slot for a K5 delegation. The tag stays at 2 and the
  legacy vault keeps working until the PIN is entered.
- The v3 migration **claims the existing device E2E identity** for the
  migrating account. Without it `ensureDeviceEncBinding` would mint a fresh
  keypair, publish a new binding and revoke the old `enc_pub`, making any
  channel-key envelope wrapped to it permanently undecryptable.
- Account removal deletes key slots **before** the index entry. That is the
  inverse of the intuitive order and is deliberate: a crash between the two
  leaves a visible, self-healing index entry rather than an orphaned slot of
  private key material that nothing can enumerate and no UI can remove.
- Removal is gated behind an explicit key-export step.
- Cache resets on a wallet switch are now **synchronous**. They were dispatched
  via `void import(...)`, leaving a window where the scope had already flipped
  while the caches still held the previous account — reads in that window
  returned the wrong account's data and writes persisted it under the new
  wallet and synced it to the node. Harmless when only boot and sign-out
  changed the scope; fatal once accounts can be switched at runtime.
- 25 unit tests over the index core, including that no SecureStore key can
  contain a colon and that each redundancy source alone keeps an account
  reachable.

### Fixed before release (audit pipeline)

The Code and Security audits both blocked the first cut of this work. Each of
these was a genuine key-loss or key-exposure path, found before any build:

- **`vaultWipe()` did not wipe the vault.** It deleted only the three legacy
  slots, so every `ogmara.vault.private_key.<addr>` survived a sign-out — and
  because `vaultInit` now prefers the recorded active account, the "removed"
  wallet came back with a full spending signer on the next launch. It now
  enumerates the index union and deletes every account's slots, the indexes,
  and the retained device-global E2E key.
- **A failed slot read could delete the index.** `vaultListAccounts` persisted
  the PROBED set, and probing cannot distinguish "absent" from "unreadable" —
  vault items are `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so one read while the
  device is locked (or an Android Keystore fault) would have overwritten both
  indexes with `[]` while the key slots still existed. With no enumeration
  API, those wallets would have been unreachable forever. The persisted value
  is now always the union; probing only affects what is displayed.
- **"Create new" ran the single-wallet onboarding path**, which overwrites the
  legacy anchor and deletes the encrypted slot — for a PIN user whose
  migration had deferred, that was their only key copy. It also skipped the
  session teardown, so the previous account's DM and channel keys would have
  been sealed under the new account's backup key and uploaded to the node.
  Creation is now additive and goes through the same teardown as a switch.
- **K5 delegations are no longer switchable or removable.** Their indexed
  address is the local device key while the identity and all data live under
  the external wallet, so either action destroyed the delegation and orphaned
  its data.
- **`vaultExportKey` could return another account's key** on a transient read
  failure, which would have had `settingsSync` encrypt one account's settings
  with another's key.
- Restoring the key vault, and publishing an encryption binding, are now
  guarded against an account switch landing mid-flight — the latter would
  otherwise have revoked the previous account's real `enc_pub`.
- Private-key export before removal is now optional (an "I already have a
  backup" path) and the clipboard is cleared after 60s, matching the existing
  wallet screen. Forcing a raw key onto the clipboard was a worse exposure
  than the one it guarded against.

The audits' *warning* and *note* findings were then worked as well, and two of
them were shipped-blocking despite the label:

- **The account recovery scan was unbounded.** It read every AsyncStorage key
  and, for each candidate, did up to three SecureStore reads plus an ed25519
  derivation — on every boot and every account create. A device carrying many
  stale scoped keys could have failed to start. Capped at `MAX_ACCOUNTS`,
  which no legitimate install exceeds.
- **Enabling a PIN protected nothing.** `vaultEncryptWithPin` encrypted only
  the legacy slot, so after migration it deleted the plaintext anchor, left
  every `ogmara.vault.private_key.<addr>` in the clear, and reported success —
  handing a backup or forensics attacker raw hex where they previously got an
  AES-GCM blob. Replaced by `vaultEncryptAllWithPin`, which encrypts every
  account and verifies each ciphertext round-trips before destroying the
  plaintext. Still unwired (App Lock remains a UI gate), but correct before it
  gets a caller.
- **Encrypted-vault users were stranded at v2 forever.** The deferral wrote a
  `v3_pending` marker that nothing read, so PIN users would have kept an empty
  Accounts list and a null `vaultExportKey()` — breaking settings sync. The
  migration now completes on a successful PIN unlock, which is the first
  moment the address is knowable.
- `vaultHasWallet` counts per-account slots, so removing the pre-migration
  account no longer makes App Lock permanently un-enableable.
- No device encryption keypair is created while no account is scoped; it would
  have been minted into the shared legacy slot and inherited by whichever
  account was activated next.
- `vaultAddAccount` validates the key format; `deviceRegistered` was added to
  the legacy claim list; the unused `KVStore` exports (which implied test
  coverage that does not exist) were removed, and the doc claiming an
  account-rename feature was corrected — `label` is reserved but unwritten.

A second audit round was then run against the fixed tree, on the principle
that fixes are where regressions come from. It found four, three of them
caused by the first round's own fixes:

- **"Disconnect" would have destroyed every wallet on the device.** Making
  `vaultWipe` total (so sign-out stopped leaving keys behind) turned a
  two-tap path whose confirmation still says "the wallet", singular, into a
  multi-wallet erase with no per-account export gate. Disconnect now removes
  only the ACTIVE account and hands over to another held wallet, matching what
  the Accounts screen already does.
- **The `MAX_ACCOUNTS` cap evicted real accounts first.** Entries recovered
  from the scan carry no timestamp and sorted ahead of genuinely added ones,
  so the cap added to bound work would have dropped real accounts from both
  indexes. The cap now applies to the untrusted scan input only, and real
  entries sort ahead of unconfirmed ones.
- **Three index mutations still wrote the pruned set**, undoing the union
  guarantee microseconds after it was written. They now merge into what is
  persisted rather than into the probed list.
- **`downloadSyncedObjects` had no wallet guard** — the same class as the key
  vault fix, in a file the first round did not touch. After a successful
  decrypt, an account switch mid-flight would have written one account's
  channel memberships, hidden-DM peers and followed topics into another's
  caches, then uploaded them under that account's key — linking two accounts'
  interest graphs on the server, which is precisely the unlinkability
  multi-account exists to provide.

Also: PIN-at-rest encryption was **removed** rather than carried forward. It
had never had a caller, and with per-account slots it would have made every
account it touched permanently unloadable — `readKeyFor` has no decrypt path.
A dead function that would lock a user out of every wallet if anyone wired it
is worse than not having the feature. Plus: the DM decrypt path no longer
propagates the new unscoped-keypair throw, the removal fallback skips K5 rows
it cannot switch to, the WebSocket closes during teardown instead of
delivering the old account's frames into the new account's screens, debounced
uploads are cancelled before activation, and the wipe enumerates `SS.active`.

### Security — dependency audit

`npm audit` reports 25 findings, up from the 17 last recorded: new advisories
have landed upstream since the August pass. They come from four roots. Only
one had a fix:

- **browserslist** (high, unbounded memory growth → OOM) — **fixed**, pinned
  to `^4.28.8` via `overrides`. Every consumer already accepted `^4`, so this
  is a patch-level move with no semver pressure. Build tooling only.

The other three have no fix available today. Verified against upstream this
pass rather than carried over from the earlier note, because `npm audit`'s own
`fixAvailable` hint is wrong on two of them — it proposes a major `expo@57`
bump that does not resolve either:

- **image-size** (high, ICNS infinite loop) — affected range is `*`. There is
  no patched release at ANY version; latest (2.0.2) is inside the vulnerable
  set. Reached only by `metro` when hashing image assets at bundle time, from
  files in our own repo. Nothing to adopt, at any version.
- **@xmldom/xmldom** (moderate) and **uuid** (moderate) — patched versions
  exist (0.9.x, ≥11.1.1) but are unreachable: `@expo/plist` and `plist` pin
  `^0.8.8`, and `xcode` pins `^7.0.3`. Forcing either across the pin means
  running parents against an API they were never tested on, and `uuid` ≥11 is
  ESM-only against a CommonJS consumer. Both are iOS prebuild tooling and do
  not execute in the Android build at all.
- **decode-uri-component** (moderate, DoS on malformed percent-encoding) is
  the one that gave pause: it is reached at RUNTIME, by `query-string` inside
  `@react-navigation/core`, so it parses deep-link URLs. The sole patched
  release, 0.5.0, is `"type": "module"` — pure ESM — while `query-string@7` is
  CommonJS and `require()`s it. Overriding would trade a parsing DoS for a
  hard crash on every deep link. Closing condition: a CJS-compatible patched
  release, or `@react-navigation` moving to `query-string@9`.

The version was not bumped for this: 0.47.0 has not shipped an artifact yet,
so the dependency change is folded into it rather than pretending a release
happened between the two.

## [0.46.0] - 2026-09-02

Switching wallets left the previous account's data on screen. Reported after
disconnecting a verified wallet and creating a new one: the old display name,
joined channels and news topic groups all persisted. DMs were correctly clean.

### Fixed

- **Account state is now namespaced per wallet** (`walletScope.ts`, keys become
  `<base>::<address>`) and **wiped on disconnect**. The project rule is that
  all data is indexed under the wallet address; the vault and E2E layers
  already honoured it, the profile/preference layer never did. Affected:
  display name, bio, avatar, joined channels, news topic groups, hidden DMs,
  channel organization and group ordering, the addressbook, pinned/muted
  channels and users, and news resume anchors. Namespacing means switching
  back restores that account's data; wiping means a deliberate sign-out leaves
  nothing behind on the device.
- **In-memory caches are reset on every wallet change.** Namespacing storage
  alone was not enough: `topicGroups`, `dmHide` and `channelOrg` memoize for
  the life of the process, so the previous account's data still rendered — and
  the first edit would have written it under the NEW wallet and synced it to
  the node. Pending debounced uploads are cancelled too, so a timer armed
  before a switch cannot encrypt the old account's data with the new account's
  key.
- **The K5-delegation path now sets the scope** when the external wallet is
  registered. It previously kept writing under the built-in device address
  while a restart scoped to the external one, so anything configured in that
  session became unreachable on the next launch and was left behind by a later
  disconnect.
- **The display name is read after the wallet scope is set.** It is a
  per-wallet key read during init, before the scope existed, so it returned
  null on every launch and left the drawer header blank for anyone whose name
  is local-only.

### Changed

- The burger-menu entry that opens the Addressbook now says "Addressbook"
  instead of "More" (`nav_addressbook`, all 7 locales). The bottom tab keeps
  "More" — that tab holds Settings and Bookmarks too, not just contacts.

### Notes

- **Migration is one-shot and claims the legacy data for the wallet that owned
  it.** The obvious approach — migrate on each boot into whatever wallet is
  active — is actively dangerous on exactly the devices this fixes: a user who
  creates a NEW wallet and restarts would have had the OLD account's data
  permanently adopted into it. A global marker makes it run once, ever, and
  ownership comes from the persisted wallet address at upgrade time. Orphaned
  data (owner already disconnected) is discarded rather than handed to the next
  account. Existing per-wallet values are never overwritten.
- No SecureStore, `vault.ts`, `appLock.ts` or `VAULT_VERSION` changes — wallet
  storage is untouched.

## [0.45.1] - 2026-09-02

Found by the pre-build audit, before any APK was produced. 0.45.0 was
committed but never built or installed, so no device ever ran the gap below.

### Security

- **Three of the security fixes 0.45.0's changelog claimed were missing from
  this client.** `src/lib/registration.ts` was copied from the web client
  BEFORE those fixes were applied and never re-synced, so mobile shipped with:
  the displayed fee taken from the node's own `registration_fee_klv` string
  rather than derived from the amount actually signed; no upper bound against
  the contract's 10,000 KLV ceiling (only `MAX_SAFE_INTEGER`, six orders of
  magnitude higher); and no rejection of negative fees.
  **Mobile was the worst client to have this gap.** Web and desktop route
  through the Klever extension, which shows the real value in its own prompt;
  mobile signs locally with the vault, so the confirmation dialog is the only
  place a user ever sees an amount. A node could have displayed "100 KLV" and
  had 10,000 KLV signed. The file is now byte-identical to the web version
  apart from its async client call.
- The node's `registration_fee_klv` was also being pasted through
  `String.replace('{fee}', …)`, where `$&` and similar sequences expand — an
  injection surface into the confirmation text. Deriving the display from the
  signed amount closes it.

### Fixed

- **A single failed `networkStats()` call disabled every on-chain action for
  the session.** The contract address was cached from that one response, so a
  transient failure left it empty and register/createChannel/delegation all
  threw "Smart contract address not configured" — despite the correct address
  being compiled in. It is now resolved from the pin on every call.
- The same caching went stale across a node switch: moving from a mainnet node
  to a testnet one could sign a payable call against the other network's
  contract address. Resolving per call fixes both.
- The confirmation dialog now says plainly when the fee could not be read,
  instead of showing generic text that implies success. On mobile there is no
  second wallet prompt, and a zero-value call against a live fee is a
  guaranteed on-chain revert that burns the network fee.
- 0.45.0's changelog named a `verification_fee_*` i18n key that does not exist
  in this client; the actual keys are `register_confirm_fee` and now
  `register_confirm_fee_unknown`.

## [0.45.0] - 2026-09-02

Verification now pays the on-chain registration fee and credits the node the
user verified through (smart-contract 0.10.0, l2-node 0.126.0+).

### Fixed

- **`callValue` was sent as a STRING, which the Klever node rejects outright**
  ("cannot unmarshal string into Go struct field
  SmartContractRequest.callValue of type int64"). Every payable contract call
  from this client was therefore broken. It went unnoticed because no payable
  call had ever shipped — `sendTip` builds a type-0 transfer, not a contract
  invoke, so `value` was never set. Verified against live testnet on both the
  extension and direct-RPC signing paths: the number form is accepted, the
  string form is not. **This fix is a prerequisite for verifying at all once a
  fee is set.**

### Added

- `registerUser` accepts the live fee and the node operator to credit. The fee
  is read from `GET /api/v1/registration/info` at CONFIRM time, never
  hard-coded — it is set by node governance and changes with no client
  release. `via_node` is an `OptionalValue` tail argument encoded by presence,
  so omitting it routes the whole fee to the protocol treasury.
- Cost disclosure before the user commits: the fee, the operator's share, the
  network fee, and what verification unlocks. Folded into the existing confirmation dialog rather than a new screen.
- New `register_confirm_fee` / `register_confirm_fee_unknown` strings in all
  7 locales.

### Changed

- Stale cost text corrected. "~4.4 KLV" is the NETWORK fee only; the protocol
  verification fee is separate, governance-set, and read live.


### Security

- **CRITICAL — the smart contract address was taken on the connected node's
  word.** `setContractAddress` accepted whatever `GET /api/v1/network/stats`
  reported, overwriting any configured value. Harmless while `register` was a
  zero-value call; the moment it carries a 100 KLV payment, a hostile node
  operator — anyone may run one — could name their own contract and receive
  the fee outright, with no refund and no recourse. The canonical addresses
  are now PINNED in the client per network, the node's value is advisory only
  and a mismatch is refused, and `invokeContract` additionally refuses to
  attach any value to an unpinned address.
- **Malformed operator addresses reached calldata.** `operator_address` came
  straight from the node into the `via_node` argument. The bech32 decoder
  verified only the charset — not the checksum or the 32-byte length — so a
  corrupt value produced a wrong-length argument that reverted the invoke,
  burning the network fee on every attempt with nothing pointing at the cause.
  The address is now validated centrally in `loadRegistrationCost` (checksum
  and payload length) and dropped to `null` when malformed, which the contract
  already handles by routing the whole fee to the treasury. The decoder itself
  was also hardened, and verified to produce byte-identical output to the
  SDK's across 2000 generated addresses.
- **A node could display one amount and charge another.** The displayed fee
  came from the node's own `registration_fee_klv` string while the signed
  amount came from a separate field, so the two could disagree. The display is
  now derived from the amount actually signed, and the panel's value is the
  one submitted rather than a second, later fetch.
- Fees above the contract's own 10,000 KLV ceiling are rejected as UNKNOWN
  rather than signed. Negative and non-decimal values are rejected too.
- The verify button is disabled during the fee lookup. Repeated taps on a
  slow node previously queued duplicate lookups and stacked dialogs.

### Notes

- A failed fee lookup NEVER blocks verification. It degrades to "amount
  unknown — your wallet will show the exact cost", because the wallet's own
  confirmation still reveals it. Refusing to let someone verify because a
  lookup failed would be the worse failure.
- `contract_configured: false` and a null fee both mean UNKNOWN, not free.
  Treating either as 0 would build a zero-value transaction the chain rejects.

## [0.44.0] - 2026-09-01

### Added

- **Topic groups are selectable straight from the News Feed.** Once you follow a
  topic or create a group, the All / Following toggle is replaced by a
  horizontally-scrollable pill strip: `All · Following · 🏷️ Followed · 📁 <group>
  …`, with a trailing `🔥 Topics` pill for the manage screen. Tapping a pill
  filters the feed in place; the strip scrolls when there are more groups than
  fit. Until the first follow/group exists nothing changes (plain All/Following
  toggle), so the row only appears when it earns its space.

## [0.43.1] - 2026-09-01

### Fixed

- **Settings sync never worked on mobile at all** — "Upload Settings" /
  "Download Settings" (and the automatic on-connect / `settings_changed` pull)
  errored with "Signer required" / "undefined is not a function". `settingsSync.ts`
  was calling the **signer-less** `getClient()` singleton from `lib/api.ts`
  instead of the signer-bound client `ConnectionContext` attaches the wallet to.
  Now uses `getCryptoClient()` from `lib/cryptoEnv.ts`, the same
  authenticated-client accessor `dmCrypto` / `channelCrypto` use. This is why
  mobile was the one client not receiving cross-device settings.

## [0.43.0] - 2026-09-01

### Fixed

- **Followed topics, channel groups and hidden DMs now sync across nodes, not
  just when every device happens to be on the same node.** Needs l2-node
  0.125.0+ (gossips the encrypted settings blob on the profile topic) and
  `@ogmara/sdk` 0.54.0. `encryptSettings` now sends a cleartext `updated_at`
  (max `updatedAt` across the synced objects) as the node's last-writer-wins
  key, and `downloadSyncedObjects()` (on connect + on `settings_changed`)
  re-uploads this device's copy once when it is newer than the node's, or when
  the node has none — seeding that node so the mesh converges.

### Security

- `npm audit`: unchanged from 0.42.0 (no dependencies added) — 24 findings, all
  dev/build tooling, `expo@57`-gated, see the 0.42.0 note.

## [0.42.0] - 2026-09-01

### Added

- **Follow news topics + Hot Topics.** A new **Topics** screen (reachable from
  the "🔥 Hot topics · Topics" link above the News Feed toggle) lets you follow
  specific hashtags and organize them into user-named subgroups. Followed
  topics, groups, and their membership sync across web/desktop/mobile inside the
  encrypted settings blob (LWW by `updatedAt`; `src/lib/topicGroups.ts`), and a
  `settings_changed` WebSocket nudge re-pulls them when another device edits.
  Tapping a single tag, a group, the "Followed Topics" union, or a Hot Topic
  opens the News Feed as a filtered view over the global stream
  (`listNews({ tags })`), with a "Filtered by …" bar to clear it. Hashtag chips
  now render on news cards and are tappable.
- **Hot Topics list** on the Topics screen — the network's most-used hashtags
  over a rolling 24h window with per-tag post counts, from
  `GET /api/v1/news/hot-topics` (l2-node 0.124.0+). Against an older node the
  SDK degrades to an empty result and the section stays hidden; a node serving
  only its local view is labelled as such.

### Changed

- On connect, and on every `settings_changed` event, the app now pulls the
  synced *object* settings (channel organization, hidden DMs, followed topics)
  via `downloadSyncedObjects()` without touching this device's theme/language.
- Requires `@ogmara/sdk` 0.53.0+ (adds `getHotTopics`, `listNews({ tags })`,
  `normalizeHashtag`).

### Security

- `npm audit`: 24 findings (15 moderate, 9 high), **all in dev/build tooling
  only** — Metro/`@expo/cli`/`image-size`, `xcode`→`uuid` via
  `@expo/config-plugins`, and `@react-navigation/*`→`query-string`→
  `decode-uri-component`. None reach shipped app code. The count rose from 17
  (0.40.3) purely through upstream advisory churn — this release adds no
  dependencies. The only offered fix is `npm audit fix --force` → `expo@57`
  (breaking, unverifiable without a full native build), so it stays deferred
  per the "never fix-force blind" rule; `decode-uri-component` has no fix at
  any version. Revisit with the Expo SDK 57 upgrade.

## [0.41.0] - 2026-09-01

### Added

- **News Feed history + resume position.** The feed is now an accumulator, not
  a fixed 20-post fetch. `onEndReached` autoloads the next-older page; pull-to-
  refresh loads posts that arrived since (when resumed) or reloads the newest
  page. Reopening the feed within 24h restores the post you were last looking at
  as the scroll anchor (a page is fetched each side of it) and scrolls to it;
  idle over 24h — or a first visit — opens at the newest post. Applies to both
  the All and Following feeds. Needs l2-node 0.123.0+ / `@ogmara/sdk` 0.52.0+.
- **Tip on news.** A `💰 Tip` action on every news card (and on the post detail
  screen) opens the existing `TipDialog` → a KLV transfer to the author, hidden
  on your own posts. Previously tipping was reachable only from channel chat.
- **"Show new posts" banner** when a post arrives while you're scrolled into
  history — tap to reload the newest page and jump to the top (parity with the
  web/desktop pill).
- **Verified badge** next to on-chain-registered authors — on news cards, the
  post detail, chat message headers, and the profile screen (mirrors the web
  client's `✓`; derived from the profile carrying a `public_key`).
- **Clickable links.** External `http(s)://` URLs in a news post body and in
  chat bubbles are now tappable (open in the system browser) via the shared
  `FormattedText` component, which also renders `**bold**` / `*italic*` /
  `` `code` `` inline.

### Changed

- News posts (and bookmarks, profile posts, DM list, notifications, wallet
  history) now show **date and time**, not date only — via a new shared
  `src/lib/datetime.ts` (`formatDateTime`), ported from the web client so a
  timestamp reads identically across platforms.
- Live news WebSocket envelopes are applied **in place** to the affected card
  (reaction ±1, comment count, edited/deleted) instead of triggering a blanket
  refresh — the feed no longer jumps to the top on a reaction, and the echo of
  your own action is skipped.
- The stale `App starting v0.4.6` debug log now reports the real app version.

### Security

- `npm audit` reports **24 transitive advisories (15 moderate, 9 high)**, all in
  the Expo SDK / Metro build-and-dev toolchain — none in shipped runtime code.
  No non-breaking fix exists; the only remedy is `npm audit fix --force` (a
  breaking bump of the Expo toolchain) which cannot be build-verified in this
  session. **Deferred to a build-capable session** per the repo's
  "never fix-force blind" rule; this release adds no dependencies of its own.

## [0.40.4] - 2026-08-30

### Fixed

- **Profile "Posts" count stuck at 20** for any user with more than 20
  posts — reported against klv1960xd08tq4kjfh2mhsd2kr3c3flurch5eawgau6vr3zdt535cmxqt9enen,
  which showed 20 on mobile but 50 on web/desktop (both wrong, just capped
  at different ceilings). `UserProfileScreen.tsx` displayed
  `userPosts.length` — the length of the `limit: 20`-capped fetch — instead
  of the server's real count. Now reads the API response's `total` field
  (fixed server-side in l2-node 0.122.2, which had the same bug: it echoed
  back the page length instead of computing a real total).

## [0.40.3] - 2026-08-30

### Fixed

- **Pushed "detail" screens (UserProfile, FollowList, NewsDetail) had no
  back button at all.** `TabNavigator.tsx` hides the native stack header
  (`headerShown: false`) on every nested stack, and none of these screens
  drew a back control of their own — the only way out was an OS-level
  edge-swipe/back gesture. Extended the existing `MoreTab`
  own-header-per-screen pattern (already used for Bookmarks/Addressbook/
  Wallet screens) to `NewsTab`/`ChatTab`/`DmTab`/`SearchTab`: the affected
  screens now get `headerShown: true` with React Navigation's automatic back
  button, and the outer `Tab.Navigator` header hides itself while one is
  focused (via `getFocusedRouteNameFromRoute`), matching how `MoreTab`
  already handled it.
- `ChannelMessagesScreen` and `DmConversationScreen` draw their own header
  in-body rather than using the native one — added a `←` back button
  (`navigation.goBack()`) to each, since re-enabling the native header there
  would have doubled up.
- **The channel-invite address input was visible to every member**, not just
  creator/moderators, even though the node rejects a `ChannelInvite` from a
  plain member — pressing "Invite" as a non-mod silently did nothing (the
  guard in `handleInvite` returned before any error). Gated the invite input
  in `ChannelAdminScreen.tsx` on `isMod && channel_type === 2` (invites only
  apply to Private channels per protocol spec §3.9), matching the equivalent,
  newly-added UI in web/desktop.

## [0.40.2] - 2026-08-29

### Fixed

- Adjusted `ChannelMessagesScreen`/`DmConversationScreen`'s local
  `ExtendedEnvelope` type and `MessageBubble`'s `message` prop for
  `@ogmara/sdk` 0.51.0's `Envelope.payload`/`Envelope.signature` type fix
  (now correctly `number[]`, matching the wire, instead of the old — wrong —
  `string`). These screens genuinely construct locally-only optimistic
  messages with a plain content string in `payload` before the real
  server envelope arrives; that's a legitimate app-local convention, so the
  screens' own types now explicitly widen `payload` to `number[] | string`
  rather than the SDK type doing so for every consumer.
- `envelopeNormalizer.ts` no longer hex-encodes `signature` on incoming
  envelopes. It did so on the belief (per its own comment) that "the SDK's
  Envelope type expects hex strings for msg_id and signature" — true of the
  old, wrong SDK type, never true of the wire (`envelope_to_json` in
  l2-node only ever converts `msg_id`). Nothing in the app reads
  `.signature` off a received envelope, so this was inert, but it doc-lied
  about the format if anyone went looking.

## [0.40.1] - 2026-08-28

### Fixed

- **Reposts rendered as empty cards** in the feed, a repost's own detail
  screen, bookmarks, and a user's profile posts — just the author row and
  action buttons, no content, no link back to what was reposted. A
  `NewsRepost` payload only carries `{original_id, original_author,
  comment}`; the code decoded it the same way as a `NewsPost`
  (`title`/`content`), which is always empty for this type. Requires
  l2-node 0.122.1, which now enriches repost items with `original_*`
  preview fields. `NewsFeedScreen`, `NewsDetailScreen`, `BookmarksScreen`,
  and `UserProfileScreen` all gained a quote-card branch rendering the
  reposted post's author/title/content (or "Original post unavailable" /
  "Message deleted" when it can't be shown), plus the repost's own optional
  quote-comment text. Also fixed `NewsDetailScreen` treating every repost as
  "not found": its `!post || !decoded` guard assumed every post decodes to
  a title/content payload, which a repost never does.

## [0.40.0] - 2026-08-25

Button design system. Roughly thirty hand-rolled button styles across the app
meant the same logical action looked different depending on which screen you
were on — the wallet's bordered buttons read as designed, while flat
solid-accent blocks elsewhere ("Claim rewards", "Stake", the feed tabs) read as
unstyled system defaults. They effectively were: a full-bleed accent rectangle
with no border, no radius scale and no press state is what an unstyled control
looks like.

### Added

- **`Button`** — the single button primitive. Variants: `primary` (filled
  accent, the one obvious action on a screen), `secondary` (transparent +
  hairline border — the wallet's Send/Receive/Undelegate treatment, and the
  right default for anything that isn't the primary action), `danger` (filled
  error, destructive only) and `ghost` (text only). Sizes `sm`/`md`/`lg` map to
  fixed heights so a row lines up regardless of label length or variant.
  Built-in `loading` (spinner replaces the label and blocks presses) and
  `disabled`, which dims rather than swapping in a grey fill — a disabled button
  should read as the same button, unavailable, not as a different one.

- **`SegmentedControl`** — pill switch for mutually-exclusive options. A single
  rounded track with an inset pill marking the selection, instead of two
  hard-edged accent rectangles that read as separate tabs.

### Changed

- Converted every primary/confirm action to `Button`: staking (Claim rewards,
  Stake, Delegate/Undelegate/Unstake), wallet send dialog, Receive, compose
  post, create channel, news reply, tip dialog, channel admin (share invite,
  add moderator, invite), address book, DM list, node selector, channel join,
  debug. Also `AlertHost`, `InfoModal`, `ConfirmModal` and `PromptModal`, so
  dialogs match the screens they open over.
- News feed All/Following and the create-channel type picker now use
  `SegmentedControl` — three mutually-exclusive options is one control, not
  three buttons.
- **Reaction chips** are tinted rather than solid accent: a `13%`-alpha fill
  with an accent border and accent-coloured count, on a full pill radius. A
  saturated fill made a passive count compete with the post's own content for
  attention. Neutral chips (the add-reaction trigger and the expanded picker)
  use the same shape with border tokens.

Nine hand-rolled touchables remain on purpose, because they aren't buttons in
this sense: the news Reply/Repost/Bookmark inline text links, the lock screen's
biometric affordance, message-bubble emoji chips, and the image viewer's
overlay controls on a black backdrop.

## [0.39.0] - 2026-08-25

### Fixed

- **Your own avatar never showed on your own posts.** The own-address branch of
  `useUserDisplay` read only `avatarLocalUri`, the file written when you pick an
  avatar *on this device*. Set it from web or desktop and mobile had nothing, so
  your posts fell back to the letter circle while every other client showed the
  picture. It now falls through to the node's `avatar_cid` when there is no local
  file, exactly as for any other user.

- **A profile carrying an avatar but no display name was discarded.**
  `useUserDisplay` gated the whole API response on `user.display_name`, so such a
  profile was never rendered and never cached — and because `apiFetched` is never
  cleared, that address was then skipped for the rest of the session. It now gates
  on the profile existing, keeps the context name rather than letting an empty
  server profile blank it out, and un-marks the address on a fetch failure so a
  transient error doesn't disable it for the session.

### Changed

- **Tapping an image in a news post opens the fullscreen zoom viewer** instead of
  the post. `ImageViewerModal` (pinch-zoom, pan, save-to-device) already existed
  and was wired into chat, but never into news. Tapping anywhere else on the card
  still opens the post, as before — the image sits in its own nested touchable, so
  its tap is consumed there and never reaches the card.

## [0.38.0] - 2026-08-25

Three news-feed fixes from device testing.

### Fixed

- **Other people's reactions were invisible.** `NewsCard` initialised
  `reactionCounts` to `{}` and only ever incremented it locally when you tapped,
  so a card showed reactions YOU added in this session and nothing else, no
  matter how often you refreshed. The node returns `reaction_counts` on every
  news item and `normalizeEnvelope` spreads it through untouched — it was simply
  never read. Now seeded from the server, and re-seeded when the list refetches,
  since `FlatList` reuses card instances by key and `useState`'s initial value
  alone would keep showing a stale count. Same fix on the detail screen, which
  renders the post object handed over by the feed.

  Needs l2-node 0.120.0 for reactions to arrive *live*; before that they appear
  on the next refetch.

- **Avatars never appeared in the news feed.** `useUserDisplay`'s cache branch
  hardcoded `avatarUri: null` while `setCachedUser` faithfully stored the
  `avatarCid` — the cache held the avatar and the read path threw it away.
  Combined with the module-level `apiFetched` guard, which never clears, an
  address was fetched at most once per session: the first card for a user showed
  their avatar and every later one fell back to the letter circle. In a
  `FlatList` that recycles cards constantly the feed effectively never showed
  avatars, while the profile screen — which fetches directly — always did.

- **Post images rendered as thumbnails.** Attachments went into a fixed 180px
  box with `resizeMode="contain"`, which letterboxed them: a wide screenshot
  became a small strip floating in dead space. The new `PostImage` fills the
  width and derives its height from the image's own aspect ratio, measured via
  `Image.getSize`, so nothing is letterboxed or cropped. It holds a 16:9 box
  until the measurement lands so rows don't jump, and clamps anything taller
  than 4:5 portrait so one screenshot can't take over the feed.

### Added

- `PostImage` component.

## [0.37.0] - 2026-08-25

Three UI fixes from device testing.

### Fixed

- **The keyboard covered the input on every screen you can type on.** The app
  builds with `edgeToEdgeEnabled=true`, and in edge-to-edge mode Android no
  longer resizes the window for the IME — the app draws behind it. That makes
  the manifest's `android:windowSoftInputMode="adjustResize"` inert, and
  `KeyboardAvoidingView`'s Android `behavior="height"` path, which derives its
  adjustment from exactly that window resize, computes nothing.

  Replaced with a `KeyboardAwareView` that measures the keyboard directly from
  `Keyboard` events — which do report the correct height in edge-to-edge — and
  applies it as bottom padding. Applied everywhere the app takes text input:
  chat, DMs, news detail, compose post, create channel, and the node-selector
  sheet.

  It pads by the keyboard height alone and not by the safe-area inset, so with
  the keyboard closed the padding is exactly 0 and layout is unchanged. That
  keeps the fix to the reported bug and avoids double-padding on screens inside
  the tab navigator, whose tab bar already applies its own inset.

- **Dialogs were bare native OS alerts.** ~90 `Alert.alert` calls rendered the
  system dialog — system font, system colours, ALL-CAPS buttons, no relation to
  the app's theme. `InfoModal`/`ConfirmModal`/`PromptModal` already existed for
  cases a screen could model as local state, but converting 90 call sites into
  per-screen `useState` + JSX would have been a large, error-prone edit.

  Added `AlertHost`: an app-wide themed dialog with the same imperative
  `(title, message, buttons)` shape, callable from anywhere including
  non-component code. Migration was then a call-site rename, `Alert.alert(` →
  `showAlert(`, across 17 files. Multi-button, `cancel` and `destructive` styles
  are all supported, and alerts raised before the host mounts are queued rather
  than dropped.

  A backdrop tap activates a `cancel` button if one exists and otherwise runs
  nothing. It deliberately does not fall back to "the last button", which would
  let a tap outside the dialog silently perform an action the user never chose —
  confirming an unstake, for instance.

- **News posts showed all five reaction emoji whether or not anyone had used
  them.** That implied five reactions existed when the true count was usually
  zero, and cost a row of visual noise on every card. The bar is now collapsed
  by default: only reactions somebody actually used are shown, with their count,
  next to a single trigger that expands the chooser. This is the behaviour web
  and desktop already had via their `ReactionPicker` — mobile was the outlier.

  The chooser expands inline rather than floating above the trigger the way the
  web popup does, because these cards render inside a `FlatList` where an
  absolutely positioned overlay is liable to be clipped.

### Added

- `KeyboardAwareView` (with a `useKeyboardHeight` hook), `AlertHost` +
  `showAlert`, and `NewsReactionBar` components.
- Tests for the alert button rules, including that a backdrop tap never
  activates a non-cancel action.

## [0.36.0] - 2026-08-25

### Fixed

- **The news feed never updated live.** l2-node 0.119.0 fixes the node half of
  this (it previously broadcast no news envelope over the WebSocket at all);
  this is the client half. The feed now refetches when a news envelope arrives
  over the WS, instead of only when something forced a REST refetch.

  On mobile the only thing that refreshed this list was the `useFocusEffect`
  hook, which is precisely why a new post appeared only after leaving the feed
  screen and coming back.

  It refetches rather than splicing the envelope into the list: a WS frame is a
  raw envelope with a MessagePack payload, while the list holds node-decoded
  posts, so the two are not the same shape. Refetching also covers edits,
  deletes, reactions and reposts through one code path, and news volume is far
  too low for the extra request to matter.

  Requires l2-node 0.119.0+ to have any effect; against an older node the
  behaviour is unchanged rather than broken.

### Changed

- Bumped `@ogmara/sdk` to 0.48.0 for `isNewsEnvelope`.

## [0.35.0] - 2026-08-25

Every on-chain action on mobile was failing with "Smart contract address not
configured". Found while verifying the 0.34.0 channel-creation fix, which
depended on the same broken path.

### Fixed

- **The KApp contract address was never set, so no on-chain action worked.**
  `src/lib/kleverTx.ts` exported `setContractAddress()` with a comment saying it
  is "called after fetching node stats" — but nothing in the app ever called it,
  and nothing ever called `networkStats()` either. `scAddress` stayed `''`, and
  `invokeContract()` throws on an empty address, so **every** contract call
  failed: on-chain user registration (from both `WalletScreen` and
  `WalletBalanceScreen`), device delegation and revocation, governance voting,
  public-key updates, and the public/read-public channel registration added in
  0.34.0.

  `ConnectionContext` now fetches `networkStats()` after a successful health
  check and feeds `contract_address` to `setContractAddress()`, which is what
  web and desktop have always done at startup. Mobile does it per-connect rather
  than once at boot, because the node URL — and therefore the network and its
  contract — can change at runtime. Both connect paths go through
  `confirmAndWire()`, so switching or falling back to another node re-resolves
  the address.

  The fetch is deliberately non-fatal: an unreachable stats endpoint leaves
  on-chain actions unavailable but must not tear down an otherwise-healthy
  connection. Both the missing-field and request-failure cases log a warning.

  Plain-transfer operations (tips, transfers, freeze/unfreeze, delegation,
  withdrawals, claims) were never affected — they build native TX types directly
  and do not go through `invokeContract()`.

- **The app could not tell you which version it was running.** Four places
  disagreed: `package.json` said 0.34.0, `app.json` said 0.32.0,
  `android/app/build.gradle` declared `versionName "0.31.2"`, and the Settings
  screen displayed a hardcoded `0.11.1`. The installed APK therefore reported
  itself as 0.31.2 while showing 0.11.1 in the UI, which is why a three-week-old
  build running a retired wire protocol was impossible to identify from the
  device. All four are now 0.35.0, `versionCode` moves 48 → 49, and Settings
  reads the real value from `Constants.expoConfig.version` instead of a literal
  that has to be remembered.

  `versionCode` is now pinned in `app.json` too. `android/` is gitignored and
  regenerated by `expo prebuild`, and with no `expo.android.versionCode` a
  regenerated project would have reset it to 1 — Android refuses to install a
  lower `versionCode` over an existing app, so the next prebuild would have made
  in-place updates fail with a confusing "app not installed" error.

## [0.34.0] - 2026-08-25

Channel creation on mobile was non-functional, and `tsc --noEmit` had a red
baseline hiding it. Both are fixed; the lint gate is clean again.

### Fixed

- **Channel creation never worked.** `CreateChannelScreen` called
  `client.createChannel()` without a `channelId`, which the L2 ChannelCreate
  envelope requires and the node does *not* assign — so the envelope went out
  with `channel_id: undefined`. It also passed `channel_type`, `display_name`
  and a non-existent `content_rating` field, none of which the SDK reads (it
  expects `channelType` / `displayName`), so the channel type was silently
  dropped: **a channel the user selected as Private would have been created as
  Public.**

  The screen now runs the same flow web and desktop already use. Private
  channels derive their ID locally from
  `Keccak-256(creator + slug + timestamp)` truncated to u64, with no on-chain
  call. Public and Read-Public register on-chain via `createChannelOnChain()`
  and take the SC-assigned ID from `getChannelIdFromTx()` — both helpers already
  existed in `src/lib/kleverTx.ts` and were simply never wired up.

  The creator is now derived from `walletAddress`, not `address`. For external /
  delegated (K5) wallets those differ — `address` is the `ogd1…` device key —
  and hashing the device key would have given the same channel a different ID on
  mobile than on every other client.

  New channels are created with `encryptionEnabled: true`, matching web and
  desktop. Without it the node falls back to type-based defaults, which would
  have left mobile-created public channels plaintext while the same channel
  created from web was encrypted.

  The new channel is added to the joined-channels list on success, as the join
  and search screens already do.

- **Channel rename silently did nothing.** `ChannelAdminScreen` passed
  `display_name` to `updateChannel()`, which reads `displayName`, so save-info
  discarded the new name.
- **Newly added moderators got the wrong permissions.** The add-moderator form
  passed `can_delete`, which is not a field on `ModeratorPermissions` (the real
  name is `can_delete_msgs`), so the grant silently resolved to mute/ban/pin
  only. It now grants the same set web and desktop grant from their equivalent
  form: mute, kick, ban and pin, without content deletion or channel-info
  editing.

### Changed

- Creating a Public or Read-Public channel now costs roughly 4.8 KLV, because
  it now actually performs the on-chain registration it always should have.
  Private channels remain free. A progress line reports the transaction and
  confirmation steps, which can take tens of seconds.

### Added

- `channel_create_deriving`, `channel_create_onchain`,
  `channel_create_confirming` and `channel_create_publishing` strings in all
  seven locales (de, en, es, ja, pt, ru, zh). The locale files also gained a
  trailing newline, which six of them were missing.

## [0.33.0] - 2026-08-25

Pre-mainnet dependency-security pass. `npm audit` goes 18 → 17; the residual
17 are analysed below. No app-source changes.

### Security

- **Pinned `postcss` to ^8.5.26 via `overrides`** — `@expo/metro-config` 54.x
  ships `postcss` 8.4.49, which carries four advisories (GHSA-6g55-p6wh-862q,
  GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849 — attacker-controlled
  `sourceMappingURL` leading to arbitrary `.map` file read / path traversal —
  and GHSA-qx2v-qp2m-jg93, XSS via unescaped `</style>` in stringify output).
  **Build tooling only** — `postcss` is reached only through Expo's *web* CSS
  pipeline, and this app does not enable the web platform (no `react-dom` /
  `react-native-web`), so it is not reachable in our builds at all and never
  enters the shipped bundle. Same-major bump, so it does not require the
  Expo SDK 57 migration. **Verified:** `expo export --platform android`
  produces a byte-identical Hermes bundle before and after
  (`index-f6acd905d6751b541c2269fb9793f041.hbc`); `npm test` and the existing
  `tsc --noEmit` baseline are unchanged.

  Remove this override once Expo ships a `metro-config` on `postcss` ≥8.5.23.

### Known issues (17 residual `npm audit` findings)

All 17 are **build/dev tooling only** — none of this code is bundled into the
APK. They reduce to exactly two root causes, and neither has a clean fix today:

- **`image-size` (2 high) — GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq.** Infinite
  loops in the ICNS and JXL/HEIF parsers. Reached via `metro`.
  **No patched version exists at any release** — the advisory's affected range
  is `*`, including the current 2.0.2.
  Note that `npm audit` reports `fixAvailable: expo@57.0.16`, but **that claim is
  wrong**: `metro@latest` still depends on `image-size` `^1.0.2`, exactly as our
  `metro@0.83.3` does. The Expo SDK 57 migration will *not* clear these two.
  They can only be closed upstream, in `image-size` or by Metro dropping it.
- **`uuid` <11.1.1 (1 moderate) — GHSA-w5hq-g745-h8pq.** Missing buffer bounds
  check in v3/v5/v6. Reached via `@expo/config-plugins` → `xcode` → `uuid@7.0.3`,
  i.e. the **iOS prebuild path only**. `xcode` 3.0.1 is the latest release and
  still pins `uuid` `^7.0.3`, so there is no parent to bump; forcing an override
  to 11.x would cross a breaking ESM/named-export change and break
  `expo prebuild`. Deferred per the project's "never force an override newer
  than the parent supports" rule.

The remaining 14 findings are `npm audit` cascade entries — packages flagged
solely because they "depend on vulnerable versions of" the two roots above
(`metro`, `metro-config`, `@expo/cli`, `expo`, `expo-constants`, `expo-asset`,
`expo-notifications`, `@expo/config`, `@expo/config-plugins`,
`@expo/prebuild-config`, and friends). They carry no distinct advisory and will
clear automatically when the two roots do.

## [0.32.0] - 2026-08-17

### Security

- **Cross-network envelope replay (l2-node final pre-mainnet audit C1) —
  coordinated wire-format cutover.** Bumped `@ogmara/sdk` to 0.42.0, which
  binds every signed envelope's msg_id/signature to the target Klever
  network — matches l2-node 0.83.0's `PROTOCOL_VERSION` 1 → 2 hard cutover.
  No app-level call-site changes needed for the normal `OgmaraClient` path;
  `src/lib/deviceEnc.ts`'s two direct `buildDeviceEncBinding`/
  `buildDeviceEncRevoke` calls (built-in-wallet device-key binding/revoke —
  these build wallet-authored envelopes outside `OgmaraClient`) now pass the
  new required `network` parameter via the SDK's new
  `OgmaraClient.getNetwork()`.
- **Breaking:** hard wire-format cutover — this build only works against
  l2-node 0.83.0+; a pre-0.83.0 node rejects every envelope it sends. Ships
  together with matching bumps in `web` and `desktop`.

### Fixed

- `npm audit`: fixed 4 of the 27 flagged advisories (`ws` DoS, `js-yaml`
  quadratic-CPU) via the non-breaking `npm audit fix`. The remaining 23 are
  a previously-tracked set — all build-tooling-only, all gated behind an
  Expo SDK 57 / RN 0.86.0 major bump that needs its own dedicated migration
  session; left untouched per the no-blind-`--force` policy (unverifiable
  in this session).

## [0.31.2] - 2026-08-02

### Fixed

- **Preventive: the node's per-IP media-concurrency cap could be tripped by a
  channel with many attachments.** Found and fixed live on desktop (a
  channel with several encrypted images froze the app, see desktop
  CHANGELOG 1.50.2) — `fetchCipherWithRetry` fired one ciphertext GET per
  attachment/thumbnail with no concurrency limit, and any non-200/404 status
  (including `429 too many concurrent media requests` from the node's
  per-IP limiter, `l2-node api/media_limiter.rs`, default 4 concurrent)
  failed immediately instead of retrying. RN's `fetch` has no implicit
  per-origin concurrency cap either, so the same mismatch applies here.
  Added a `MAX_CONCURRENT_MEDIA_FETCHES = 3` slot queue, and 429 is now
  retried (honoring the node's `Retry-After` header, clamped to the
  remaining retry budget) instead of failing immediately.

### Security

- The `Retry-After` value the node returns is untrusted input; the retry
  wait is now clamped to the remaining `MEDIA_FETCH_MAX_WAIT_MS` budget so a
  large or malformed value can't stall a single attachment past the
  documented wait window (audit finding).

## [0.31.1] - 2026-08-02

### Fixed

- **Cross-node media retry budget (45s) was sometimes shorter than the
  node's own worst-case fallback.** l2-node's cross-node media fallback
  (spec 03-l2-node §3.3.1) dials up to 3 candidate peers at 5s connect / 30s
  total each — up to ~90s server-side before it even reports a miss. A 45s
  client retry budget could give up before the node's own fallback had a
  realistic chance to land, permanently failing an attachment for the rest
  of that screen's lifetime (confirmed live on desktop with the same retry
  logic — an image 404'd through the full retry window, then decoded fine
  after navigating away and back). Raised the budget to 3 minutes and the
  poll interval to 5s in `src/lib/mediaCrypto.ts`.

## [0.31.0] - 2026-08-02

### Security

- **Media encryption gate failed OPEN: private/encrypted-channel images
  could upload to IPFS as plaintext.** Found while checking mobile for the
  same class of bug just fixed on web/desktop. `ChannelMessagesScreen`'s
  `isEncrypted` was computed as `chanMeta.encryptionEnabled || isPrivate`,
  where `chanMeta` starts at hardcoded plaintext-shaped defaults
  (`{ encryptionEnabled: false, channelType: 0 }`) before the async
  channel-metadata fetch resolves — and on a fetch failure, the code
  explicitly kept those defaults ("keep defaults — plaintext path"). An
  image attached to a private channel during either window uploaded
  unencrypted. Extracted the decision into `src/lib/channelEncryption.ts`'s
  `resolveIsEncrypted()`, which fails CLOSED via a new `chanMetaResolved`
  flag: `false` until the fetch succeeds, reset on every channel switch, and
  — unlike before — never set on a fetch failure either (stays fail-closed
  for the rest of that mount rather than falling back to defaults). Also
  disabled the attach button (and guarded `handlePickMedia` itself) until
  `chanMetaResolved`, as belt-and-suspenders alongside the fail-closed
  check. DMs were verified independently: `DmConversationScreen`'s
  `handlePickMedia` calls the encrypted upload path unconditionally, no
  channel-metadata dependency at all.
- Added the first regression tests in this repo:
  `src/lib/channelEncryption.test.ts` (5 cases, `node --test`, no new
  dependency — Node 24 strips simple TS syntax natively). New `npm test`
  script; `tsconfig.json` excludes `*.test.ts` (careful to preserve Expo's
  base `exclude` list — `android`/`ios`/`node_modules`/config files — which
  a naive override would have dropped).
- **Known gap, not yet fixed (same as web/desktop):** `isPrivate` itself
  still fails open the same way while unresolved, and separately still
  drives `encFloor` (the P2d member-removal rotation-floor check) and
  `canEstablishKey`. Does **not** leak plaintext (`isEncrypted` still forces
  encryption); tracked as a follow-up across all three clients.

## [0.30.3] - 2026-07-29

### Changed

- **Shortened the public-encrypted-channel header badge** from "🔒 Encrypted
  (public by design — any member can read)" to "🔒 Encrypted · public by
  design" — matching the wording web/desktop already use
  (`channel_encrypted_public`), which mobile's longer badge had drifted from.
  The full explanation ("any member can read") now lives in the channel
  admin/settings screen instead, shown once under the channel name rather
  than repeated in the header on every visit.

## [0.30.2] - 2026-07-29

### Fixed

- **Channel name wrapped across multiple lines when the encryption badge
  text was long.** The channel header laid out the name and the encryption
  badge (`ChannelMessagesScreen`'s "🔒 Encrypted (public by design — any
  member can read)" text for public encrypted channels) side by side in one
  row, both sharing the title's `flex: 1` — a long badge squeezed the
  remaining width down until the channel name itself wrapped mid-word. Name
  and badge now stack in their own column (each `numberOfLines={1}`), so the
  name always gets the header's full width and the badge sits on its own
  line below it.

## [0.30.1] - 2026-07-29

### Fixed

- **Pinch-to-zoom didn't work at all.** `ImageViewerModal` rendered its
  `GestureDetector` inside a plain `Modal` — RN's `Modal` opens a separate
  native window on Android, outside the app's main view hierarchy, so the
  top-level `GestureHandlerRootView` (in `App.tsx`) never covered it and
  every gesture silently no-op'd. Fixed by nesting a second
  `GestureHandlerRootView` scoped to the modal's own content.
- **Native `Alert.alert()` dialogs didn't match the app's theme.** The
  project already has themed `ConfirmModal`/`PromptModal` components for
  exactly this reason. New `InfoModal` (single message + OK) fills the gap
  for simple info/error alerts. Converted the message/chat-related ones:
  `ImageViewerModal`'s save-result alert, `MessageBubble`'s delete
  confirmation (→ themed `ConfirmModal`, danger-styled), and all the
  info/error alerts in `ChannelMessagesScreen` and `DmConversationScreen`.
  Wallet/settings/news screens still use `Alert.alert` in places — left for
  a separate pass.
- **Decrypted attachments weren't cached across app restarts**, forcing a
  full re-fetch + re-decrypt of every image/video the first time a
  previously-visited conversation was reopened after a cold start (the old
  cache was an in-memory `Map`, gone on restart). New
  `src/lib/mediaDiskCache.ts` persists decrypted plaintext to a cache
  directory with a 7-day TTL (checked/enforced lazily on read via
  `expo-file-system`'s file modification time); `loadDecryptedMedia` checks
  it before hitting the network. Also folded in the same 404-retry-with-
  backoff web/desktop already had for cross-node media (was missing on
  mobile), and strengthened the cache-key fingerprint from "cid + first/last
  byte of key" to a full "cid + hex(key) + hex(nonce)" (matching web/
  desktop) — the weak version was an acceptable risk for an in-memory,
  single-session cache, but not once it became load-bearing for a
  persistent, cross-session one. `clearMediaCache()` (called on logout /
  wallet switch) now wipes the disk cache too, so a different identity never
  inherits another wallet's already-decrypted plaintext.

### Security

- Persisting E2E-decrypted plaintext to disk (even TTL-bounded, even
  app-private) is a deliberate, real tradeoff for the offline-cache feature
  above — flagging it explicitly rather than burying it in the Fixed
  section. Mitigations: app-private cache directory (not shared/world-
  readable, same location already used for user-initiated save/share),
  7-day TTL, and a full wipe on logout/wallet switch.
- **Disk-cache filename collision caught before release.** The cache
  filename was initially derived by running the full `cid:hex(key):hex(nonce)`
  fingerprint through the existing `sanitizeFilename` helper, which caps
  length at 100 chars — for a CID + 64 hex key chars + 48 hex nonce chars
  (~170 chars total), that silently truncated away the entire nonce and part
  of the key, re-collapsing the exact cross-context collision the
  full-fingerprint upgrade above was meant to close (a sender who reuses a
  CID with a key sharing the surviving prefix could make a stale cached
  plaintext resurface under a new message, skipping decryption of the actual
  new ciphertext entirely). Fixed by hashing the full tag (SHA-256) for the
  cache filename instead of truncating it — collision resistance no longer
  depends on the tag's length.

## [0.30.0] - 2026-07-29

### Added

- **Pinch-to-zoom image viewer + save-to-device / share attachments.** The
  fullscreen image viewer (tap an image in a chat) was a plain fit-to-screen
  `Modal` with no zoom and no way to save. New `ImageViewerModal`
  (`src/components/ImageViewerModal.tsx`) adds pinch-to-zoom, double-tap to
  toggle zoom, and drag-to-pan once zoomed (via `react-native-gesture-handler`
  + `react-native-reanimated`, running on the UI thread), plus a download
  button that saves the image straight to Photos (`expo-media-library`,
  write-only/photo-only permission scope). Non-image attachments (file chips
  in both plaintext and encrypted messages) were previously inert — tapping
  one now writes it to a cache file and opens the native share sheet
  (`expo-sharing`), so "Save to Files" / share-elsewhere is one tap away for
  any file type, not just images.
- New native dependencies: `react-native-gesture-handler`, `react-native-reanimated`
  (+ babel plugin, `App.tsx` now wraps the tree in `GestureHandlerRootView`),
  `expo-media-library` (new `expo-media-library` config plugin entry in
  `app.json`, photo-only granular permission), `expo-sharing`,
  `expo-file-system` (writes the temp file both features share). Required an
  `expo prebuild --clean` to regenerate `android/` — anyone building locally
  needs to re-run prebuild before the next Gradle build picks these up.

### Security

- **Attacker-controlled filenames sanitized before touching the filesystem.**
  Both new save/share paths build a real cache-file path from peer-supplied
  data — a `MediaDescriptor.name`/attachment `filename`, or a MIME string used
  as a file extension — none of which `expo-file-system` sanitizes on its own.
  New `src/lib/sanitize.ts` (`sanitizeFilename`) strips path separators and
  control characters, caps length, and rejects a name that cleans down to a
  bare `.`/`..` (which would otherwise resolve to the cache directory itself
  or its parent). Applied in both `fileShare.ts` and `ImageViewerModal`'s
  `saveImageToDevice`.
- **`expo-media-library` requests write-only photo access, not full read.**
  `app.json`'s plugin config sets `photosPermission: false` (suppresses iOS's
  `NSPhotoLibraryUsageDescription`, full read access) since the app only ever
  calls `requestPermissionsAsync(true)` (add-only) — `savePhotosPermission`
  (`NSPhotoLibraryAddUsageDescription`) is the only one actually needed.
- Temp cache files from a save-to-Photos are deleted immediately after
  `saveToLibraryAsync` resolves (safe — it only resolves once the OS has made
  its own library copy). Share-sheet temp files are intentionally left for
  the OS's normal cache eviction instead of deleted eagerly, since
  `shareAsync` can resolve before a slower receiving app finishes reading the
  file — deleting on that timing would risk breaking the share.

npm audit: 30 pre-existing/incidental advisories, all build-tooling-only
(unchanged category from the already-tracked Expo SDK 57 migration item);
no new advisory introduced by the added runtime dependencies themselves.

## [0.29.2] - 2026-07-29

### Fixed

- **Couldn't send an attachment-only message in a channel.** The channel
  composer's send button (`ChannelMessagesScreen`) only checked
  `pendingAttachments` (the plaintext-upload queue) to decide whether to
  enable itself, never `pendingEncryptedMedia` (the encrypted-upload queue)
  — so in an encrypted channel, attaching an image with no text left the
  button disabled and unpressable. `handleSend` itself already accounted for
  both queues correctly; only the button's `disabled`/color logic was
  missing the encrypted-media check. DM composer was unaffected (it only
  ever uses the encrypted queue, so it already checked the right one).

## [0.29.1] - 2026-07-29

### Fixed

- **Attaching a file in an encrypted DM/channel crashed with "Creating blobs
  from 'ArrayBuffer' and 'ArrayBufferView' are not supported."**
  `encryptAndUploadFile` (`src/lib/mediaCrypto.ts`) built a `new Blob([cipher])`
  to carry the encrypted bytes in the upload `FormData` — React Native's `Blob`
  polyfill only accepts strings/other Blobs as parts, not an `ArrayBuffer`/
  `Uint8Array`, so every encrypted attachment attempt threw. There's no
  on-disk file for the in-memory cipher (unlike the plaintext upload paths in
  `ChannelMessagesScreen`/`ComposePostScreen`, which pass the picked asset's
  real `file://` uri), so the fix instead hands RN's networking layer a
  `data:application/octet-stream;base64,...` URI via the same
  `{ uri, type, name }` FormData shape the plaintext paths already use —
  no Blob construction at all. Plaintext attachments (public channels, news
  posts) were never affected; only encrypted-channel/DM attachments were
  broken.

## [0.29.0] - 2026-07-27

### Added

- **Delete a DM conversation** — matching the web/desktop feature shipped in
  this same release. Long-press a conversation in the DM list for a "Delete
  conversation" action (via the same `QuickMenu`/`ConfirmModal` components
  built for channel leave/delete). Per-user "hide from my list" only — DMs
  are two-wallet, so the peer's copy is untouched, and the conversation
  reappears automatically if they message again. New `src/lib/dmHide.ts`
  (AsyncStorage port of web/desktop's `dm-hide.ts`), wired into the existing
  encrypted `SettingsSync` blob exactly like `channelOrg` — no new server
  endpoint, SDK method, or protocol message type needed.

### Fixed

- **DM unread badge never cleared until app restart.** `DmListScreen.tsx`
  had no `useFocusEffect` refetch (unlike `ChatScreen.tsx`'s working
  channel-list pattern), so returning from a conversation you'd just read
  (which does correctly mark it read server-side) never refreshed the
  list's stale local `unread_count`. Added the same `useFocusEffect` →
  `onRefresh()` pattern already proven on the channel list.

## [0.28.1] - 2026-07-27

### Fixed

- **Confirm dialogs (leave/kick/ban/delete channel, delete group) now use a
  themed modal instead of the bare native OS `Alert.alert`**, which ignored
  the app's dark theme and accent colors entirely. New
  `src/components/ConfirmModal.tsx` (styled like the existing `PromptModal`)
  replaces the confirm-with-buttons usage of `Alert.alert` in
  `ChatScreen.tsx` and `ChannelAdminScreen.tsx`. Plain one-button
  notifications (save success, invite sent, error messages) are unchanged —
  only actual "are you sure?" confirmations were converted.

## [0.28.0] - 2026-07-27

### Added

- **Leave a channel** (any member) and **organize joined channels into groups
  with custom ordering** — closing a long-standing gap with web/desktop.
  Long-press a channel row for a context menu: move to group, move up/down
  within its group, leave (self-service, any member), delete (owner only,
  reusing the existing `deleteChannel` flow). A toolbar above the channel
  list adds "+ Group" and "Sort A–Z"; each group header gets a "..." menu
  (rename, move up/down, delete group). The non-mod "no access" dead end on
  the channel-settings (gear icon) screen now shows a "Leave channel" action
  instead of a blank message.
  - New `src/lib/channelOrg.ts`: port of web/desktop's `channel-org.ts` data
    model (groups + per-channel group/order placement), so the structure
    round-trips byte-for-byte with the existing cross-device sync. Backed by
    an in-memory cache hydrated once from AsyncStorage (mirroring the
    `prices.ts` memory-cache pattern), since AsyncStorage is async unlike
    web's synchronous `localStorage`.
  - `src/lib/settingsSync.ts`: `channelOrg` now rides the existing encrypted
    SettingsSync blob (LWW merge + auto-join channels placed by another
    device), matching web/desktop exactly.
  - New `src/components/PromptModal.tsx` (cross-platform name/rename dialog
    — `Alert.prompt` is iOS-only) and a bottom-anchored `anchor` variant of
    `QuickMenu` for the new per-row/per-group context menus.
  - `client.leaveChannel()` (message type `ChannelLeave`, already supported
    server-side and by the bundled SDK) is now actually called from mobile
    for the first time.

### Fixed

- **Settings sync was completely broken on mobile** — `settingsSync.ts`'s
  `uploadSettings()`/`downloadSettings()` called `getClient()` (which
  returns a `Promise`) without `await`, so every sync attempt silently threw
  and was swallowed by `SettingsScreen`'s try/catch. This affected the
  pre-existing theme/lang/notificationSound/compactLayout/fontSize sync too,
  not just the new `channelOrg` feature added in this release. Also fixed
  `encryptSettings()`'s return type (`number[]` → `Uint8Array`), which the
  Promise bug had been masking — the SDK's `syncSettings()` requires
  `Uint8Array` for `encrypted_settings`/`nonce`.
- Guarded against a cross-device data-loss race: `channelOrg`'s in-memory
  cache is now explicitly hydrated (`ensureChannelOrgLoaded()`) before every
  settings-sync upload/download, not just on first `ChatScreen` mount — the
  app's default start screen is News, so a user could otherwise open
  Settings and sync before Chat ever loaded the real on-disk state,
  uploading an empty org or letting a remote copy wrongly "win" an LWW
  comparison against the untouched default.

## [0.27.2] - 2026-07-27

### Security

- Ran `npm audit` before build; applied the non-breaking `npm audit fix` (patch/minor bumps only,
  e.g. expo 54.0.35→54.0.36, plus internal `@expo/*`/babel/metro-config/ws/tar/js-yaml/
  brace-expansion patches) and re-verified the release build succeeds. 29 advisories remain, all
  gated behind a major bump (Expo SDK 57 or React Native 0.86.0) and all in build/dev tooling
  (Metro codegen, dev-middleware, babel-jest, prebuild config-plugins) — none shipped to the
  device. Deferred: needs its own dedicated, testable upgrade session, not a blind `--force`.

### Added

- **Multi-currency wallet display.** New "Display currency" setting (USD, EUR, BRL, GBP, JPY, CNY)
  drives fiat formatting across the wallet screens. Rates are USD→currency via a keyless CoinGecko
  lookup (`tether` as a USD proxy, cached 1h in `AsyncStorage`, stale-tolerant with in-flight
  dedup), added to `src/lib/prices.ts` (`loadForex`, `formatFiat`). `formatUsd` is now a thin
  wrapper over `formatFiat(..., 'usd', 1)` for backwards compat.
- **Per-asset logos on the token detail screen** (`TokenDetailScreen.tsx`), falling back to the
  Klever assets API (`fetchAssetMeta` in `src/lib/klever.ts`) when the bitcoin.me price feed
  (`price.iconUrl`) doesn't carry a given token (it only lists traded tokens).

### Fixed

- **Asset precision from the account/assets APIs could silently become `NaN`** if either endpoint
  ever returned a non-numeric `precision` field, mangling the decimal point in displayed balances
  instead of falling back safely. `src/lib/klever.ts` now guards both `Number(...)` casts with
  `Number.isFinite`, defaulting to `0` on a bad value like the existing null-handling.
- **Wallet screen no longer shows a stray "Settings" header above a large empty gap.**
  `WalletBalanceScreen` (and the other `MoreStack` screens with their own native header —
  Bookmarks, Addressbook, Receive, TokenDetail) were nested under the "More" bottom tab, whose
  outer `Tab.Navigator` header always displayed the fixed `MoreTab` title ("Settings") regardless
  of which nested screen was focused, stacking on top of the screen's own back-arrow header.
  `TabNavigator.tsx` now computes `headerShown` for `MoreTab` from the focused nested route
  (`getFocusedRouteNameFromRoute`), hiding the outer header whenever one of those sub-screens is
  active so each renders as a clean standalone screen with only its own header.

## [0.27.1] - 2026-07-27

### Fixed

- **Channel deletion + kick/ban removal now work app-wide**, closing the limitation noted in
  0.27.0: previously `ChannelMessagesScreen`'s WS listener only reacted while that exact channel
  was the open screen, so a removal arriving while the user was elsewhere never updated the
  local joined-channels list until they happened to reopen it. New global listener in `App.tsx`
  (`AppContent`, wired to the same `navigationRef` already used for notification-tap navigation)
  handles both `channel_deleted` and kick/ban regardless of what screen is active, and still
  bounces back to the channel list if the affected channel happens to be the one currently open.
  `ChannelMessagesScreen`'s own now-redundant handling was removed to avoid a double-navigation
  when both would otherwise fire for the same event.

## [0.27.0] - 2026-07-27

### Added

- **React to channel deletion while viewing it.** New `channel_deleted` WS handler in
  `ChannelMessagesScreen` (bundled SDK 0.41.0) drops a deleted channel from the local
  joined-channels list and navigates back if the user has it open. Narrower than web/desktop:
  mobile has no app-wide persistent WS listener (unlike their always-mounted `Sidebar`), so a
  deletion that arrives while the user is elsewhere won't remove it from the channel list until
  they happen to reopen it — the same pre-existing limitation kick/ban already has here. A full
  fix needs a navigation ref + a global listener; tracked as a follow-up, not done in this pass.

## [0.26.1] - 2026-07-26

### Fixed

- **Private-channel "waiting for the channel key" could stick forever after a cross-node
  join.** Same fix as web 0.61.2 / desktop 1.46.2: `ChannelMessagesScreen`'s late-key-arrival
  poll gave up after ~36s (12 ticks × 3s) with no way to resume short of leaving and
  reopening the channel. Live testnet diagnosis (darkw0rld + freeweb) confirmed the node-side
  federation stack delivers the key correctly, but the full cross-node round trip can take
  longer than that. Extended the give-up budget and renewed it on the existing
  `channel_members_changed` WS event, which the screen already handles.

### Security

- **Dependency scan (`npm audit`) — 19 advisories found (1 critical, 6 high, 11 moderate, 1
  low), all in the Expo/React Native/Metro dev-and-build toolchain (`tar`, `undici`, `uuid`
  transitively via `xcode`/`@expo/config-plugins`, `ws`), none in runtime app code shipped to
  the device. A plain `npm audit fix` (no `--force`) was tried and made things WORSE — it
  reshuffled the lockfile, raised the count to 29, and pulled in `react-native@0.86.0`
  transitively, a breaking bump. Reverted immediately. Per the project's mobile dependency
  policy, this toolchain can't be build-verified in this session (no Expo/Metro dev server or
  device available), so no fix was force-applied. **Deferred to a session where the mobile
  build can be tested end-to-end** — flagging explicitly rather than leaving unmentioned.

## [0.26.0] - 2026-06-15

### Added

- **P5 encrypted media (spec 04 §9).** Attachments in encrypted DMs, private channels,
  and public encrypted channels are now end-to-end encrypted: the file bytes are
  encrypted with a fresh per-file key BEFORE the IPFS upload, so the node only ever
  stores opaque ciphertext. The per-file key + nonce ride INSIDE the message ciphertext
  as a `MediaDescriptor`; only a stripped `{ cid, size }` reaches the wire.
  - New `src/lib/mediaCrypto.ts`: `encryptAndUploadFile` (read bytes → SDK `encryptFile`
    → upload the cipher with an `encrypted=1` form field), `loadDecryptedMedia`
    (fetch ciphertext → SDK `decryptMedia` → `data:` URI, cached by cid), and Hermes-safe
    base64 codecs.
  - `MessageBubble` renders encrypted attachments via a new `EncryptedAttachment` view:
    a placeholder while decrypting, the decrypted image/file on success, and a
    "🔒 encrypted attachment" fallback on failure.
  - `ChannelMessagesScreen` and `DmConversationScreen` now encrypt-on-send (passing
    `media` descriptors to the encrypted builders) and decrypt-on-render. The DM screen
    gains its first attachment picker. The plaintext upload path is preserved for
    non-encrypted channels.
  - `buildEncryptedChannelMsg` / `buildEncryptedDm` accept `media`; the decrypt wrappers
    (`decryptChannelMessage` / `decryptDmMessage`) surface the content `media[]`.
  - i18n: `e2e_decrypting` + `e2e_attachment` strings added for all 7 languages.

### Notes

- Files are buffered fully in memory and capped at 50 MB (`MAX_ENCRYPTED_MEDIA_BYTES`);
  streaming encryption is post-MVP.
- Upload of the encrypted bytes uses a `Blob` built from the cipher in a multipart
  `FormData` (no `expo-file-system` dependency was added). Rendering uses `data:` URIs
  rather than temp files. Both paths are typecheck-clean but **device runtime
  verification is still pending** (Expo/Metro device build not runnable in this session) —
  consistent with the existing mobile E2E "device runtime-verify pending" status.

## [0.26.0] - 2026-06-15

### Changed

- **Wallet hero + actions redesign ("Minimal premium").** The hero card is now a subtle
  dark gradient with a thin accent top-glow and a hairline border (no more flat blue block);
  Send / Receive / Manage are airy **outline "ghost" pills** with accent icons instead of
  filled circles.

### Added

- **24h portfolio change %** — value-weighted ▲/▼ indicator next to the balance (from
  bitcoin.me 24h data).
- **Currency switcher** — `USD ▾` chip opens a picker (USD/EUR/BRL/GBP/JPY/CNY); fiat values
  convert via keyless CoinGecko forex rates (`loadForex`/`formatFiat`), persisted in settings.
- **Tap balance to hide** — tap the balance to blur all amounts (`••••`) for shoulder-surfing
  privacy; an eye icon shows the state.

(Localized across all 7 languages. The token-detail/staking screen still displays USD.)

## [0.25.3] - 2026-06-15

### Fixed

- **Non-KLV token precision was wrong.** `fetchAccountData` defaulted precision to `6`
  (`|| 6`), which both mis-defaulted absent values AND turned a real precision of `0`
  (e.g. FLIPPY) into `6` — mis-scaling balances by 10⁶. Now uses the API precision verbatim,
  defaulting to `0` only when truly absent (per the "always check precision via API" rule).
- **Non-KLV token logos were missing.** The Klever account endpoint carries no logo and
  bitcoin.me only lists traded tokens. Added `fetchAssetMeta` (`/v1.0/assets/{id}` → logo +
  authoritative precision), used as the logo source for tokens lacking a bitcoin.me icon
  (wallet hub + staking hub).

### Changed

- **Recent Activity icons** drop the colored circle backgrounds — the type symbol is shown
  on its own in the type's accent color, for a cleaner look.

## [0.25.2] - 2026-06-15

### Changed

- **Recent Activity labels transactions by type** instead of generic "Sent"/"Received".
  Stake/Unstake/Delegate/Undelegate/Withdraw/Claim/Contract-call each get their own label,
  glyph and accent (from the native Klever contract type), so staking actions are no longer
  confusingly shown as "Sent". `txHistory` now captures the contract type. Localized (7 langs).

## [0.25.1] - 2026-06-15

### Fixed

- **KLV delegation failed with "could not create reward address from provided param."**
  The Delegate contract used `toAddress` for the validator, but the Klever `/transaction/send`
  API uses `receiver` for the address field (same convention as Transfer). Switched the
  Delegate payload to `{ bucketID, receiver }`.

## [0.25.0] - 2026-06-15

### Added

- **Staking, delegation & rewards hub.** Tapping a token in the wallet opens a new
  `TokenDetailScreen` where users can:
  - **Stake (freeze)** an asset, and **claim** staking/delegation rewards
    (`/address/{addr}/allowance` → claimable amount).
  - For **KLV**: **delegate** a bucket to a validator (picked from `/validator/list`,
    shown with logo, name, commission, total stake), **undelegate**, **unstake**
    (unfreeze), and **withdraw** matured funds.
  - Per-bucket status (staked / delegated to <validator> / unfreezing).
  - All actions are native Klever contracts via `kleverTx` (Freeze/Unfreeze/Delegate/
    Undelegate/Withdraw/Claim = types 4/5/6/7/8/9), built+signed+broadcast through the
    verified `/transaction/send` → decode → sign → broadcast flow. `klever.ts` gained
    `StakeBucket`/`Validator` types, bucket parsing, `fetchAssetRewards`, `fetchValidators`.
  - Fully localized across the 7 languages.

> Note: tested against Klever **testnet**. Verify on testnet before mainnet use — the node
> simulates and rejects malformed contract payloads on `/transaction/send`, so a bad action
> fails safely (nothing is broadcast).

## [0.24.0] - 2026-06-15

### Changed

- **Explorer links now use Ogmara's own explorer (kleverchain.org)** instead of kleverscan.
  All deep links use the documented query-param routes: transactions
  (`/transactions?hash=`), wallet (`/wallet?address=`), staking (`/staking?address=`),
  reconciliation (`/reconciliation?address=`), contracts (`/contracts?address=`).
  `&network=testnet` is appended on testnet. New helpers `getExplorerAddressUrl` /
  `getExplorerStakingUrl` / `getExplorerReconciliationUrl` / `getExplorerContractUrl`.

### Added

- **Staked balances in the wallet hub.** Frozen/staked amounts (KLV freeze + per-KDA
  staking) are now included so the **total portfolio value sums correctly**: the hero card
  shows "🔒 incl. \$X staked", and each asset row shows its 🔒 staked amount under the
  available balance. New Manage actions: **Staking overview** and **View on explorer**
  (deep-link to kleverchain.org for the connected address). Fully localized (7 languages).

## [0.23.2] - 2026-06-15

### Fixed

- **Root cause of the dark/unscannable QR (and washed-out cards): platform force-dark.**
  The Android `DayNight` theme had no `forceDarkAllowed` override, so on a dark system
  (notably MIUI's aggressive force-dark) the OS auto-inverted light surfaces — turning the
  white QR card gray (unscannable) and desaturating the accent hero card. Added
  `android:forceDarkAllowed=false` to the app theme (the app ships its own Modern dark
  theme); white renders true white and accents render at full saturation. Status-bar color
  updated to the Modern dark `#0E1621`.

### Changed

- **Wallet hero card now uses a top→bottom gradient** (lighter accent → accent → deeper),
  rendered dependency-free via a pure-JS `Gradient` component (flex colour bands), with a
  subtle elevation shadow and a pill-style copy-address chip.
- **Send / Receive / Manage actions** redesigned with filled accent circles and proper
  Ionicons (arrow-up / qr-code / settings) instead of plain text glyphs.

## [0.23.1] - 2026-06-15

### Fixed

- **Receive QR was dark/smeared and hard to scan.** The QR cells used a fractional pixel
  size, so adjacent modules overlapped (black bled over white) with no clean quiet zone.
  `QrCode` now uses integer cell sizes, centers the grid, and renders a proper 4-module
  white quiet zone — crisp black-on-white, reliably scannable.

## [0.23.0] - 2026-06-15

### Added

- **Redesigned wallet — "Portfolio Hero" hub.** The wallet is now a single modern screen:
  - Gradient hero card showing **total portfolio value in USD** + KLV balance + tappable
    (copy) address, with circular **Send / Receive / Manage** actions.
  - **Assets list** with token logos, balances, **USD value**, and a **7-day sparkline** per
    token — sourced from the keyless `api.bitcoin.me/tokens` feed (`src/lib/prices.ts`,
    AsyncStorage-cached). Sparklines render with plain Views (`Sparkline.tsx`, no chart dep).
  - **Receive screen** with a scannable QR of your address + copy/share (`ReceiveScreen.tsx`,
    `QrCode.tsx` using the pure-JS `qrcode-generator` — no native module).
  - **Recent activity**: last on-chain transactions from the Klever API
    (`src/lib/txHistory.ts`), each linking to the explorer.
  - **Inline management** behind Manage: on-chain register, export private key (with warning),
    disconnect — no longer a separate screen. The Settings wallet row now opens this hub when
    a wallet is connected.

## [0.22.4] - 2026-06-15

### Fixed

- **CRITICAL: wallet failed to load on launch ("no wallet" despite the key being present).**
  The vault was never changed and the key was never lost (`getVaultDiagnostics` confirmed
  `rawKey: true` in SecureStore). Root cause: a **duplicate `@noble/ed25519`** got installed
  in `sdk-js/node_modules` (via an `npm install` in the SDK), and `metro.config`'s
  `extraNodeModules` only dedupes when no local copy exists. The SDK then loaded an
  **unpatched** ed25519 instance (missing the Hermes `sha512Async` polyfill), so
  `WalletSigner.fromHex` → `getPublicKeyAsync` threw and `vaultInit` silently returned null
  on restore. Fix: `metro.config` now forces `@noble/*` + `@msgpack/msgpack` to a single
  shared instance via a `resolveRequest` override (no longer dependent on manually deleting
  the SDK's copy), guaranteeing the polyfill applies to the instance the SDK uses. Reinstall
  over the top (same signing key) and the existing wallet loads again — no re-import needed.

## [0.22.3] - 2026-06-15

### Fixed

- **Keyboard overlapped the channel composer.** `ChannelMessagesScreen` used
  `KeyboardAvoidingView behavior="padding"` on Android (broken under edge-to-edge); now
  uses the same `behavior="height"` + offset as the working DM screen, so the input rises
  above the keyboard.
- **Channel/DM delete (and edit/react) failed silently.** These caught the error and only
  logged it, so a node rejection looked like "nothing happened". They now show an alert,
  with a clear message when the node requires a **verified wallet** or is busy with
  **proof-of-work** (`verify_wallet_required` / `pow_busy`), via a shared `chatErrors` mapper.
- **"Too many pending challenges" (503) when sending in a channel.** Root-caused in the SDK
  (bumped to **@ogmara/sdk 0.39.0**): a burst of writes each solved its own PoW challenge on
  slow Hermes. The SDK now dedupes/serializes the solve so a burst collapses to one
  challenge — sends/edits/deletes go through reliably instead of erroring after a long wait.

## [0.22.2] - 2026-06-15

### Fixed

- **Search results were dead — tapping a channel did nothing.** `SearchTab` was registered
  as a bare screen, not a stack, so every `navigate()` from search (channel, post, profile)
  silently failed. Wrapped Search in its own stack navigator (`SearchHome` + `ChannelMessages`
  + `ChannelJoin` + `NewsDetail` + `UserProfile` + `FollowList`).
- **Join from search.** Tapping a channel in search now joins it (adds it to the Chat list
  via `addJoinedChannel`) and opens it.

### Added

- **Channel logos in search results** (`logo_cid` → circular avatar, channel-initial
  fallback instead of `#`), matching the chat list; member count shown in the subtitle.

## [0.22.1] - 2026-06-15

### Added

- **Channel logos in the chat list.** `ChatScreen` now renders the channel's `logo_cid`
  (node-enriched IPFS image) as a circular avatar, falling back to the channel's initial
  instead of a generic `#`. Matches the desktop Modern look.

### Fixed

- **Always connect to the fastest node, not a stale slow one.** After connecting to the
  saved node (fast cold start), `ConnectionContext` now runs a background best-ping pass
  (`maybeOptimizeNode`) and silently switches to a meaningfully-faster reachable node
  (≥120 ms better) — unless the user explicitly pinned one in the picker. Previously a
  slow node persisted across upgrades was kept forever, making the whole app feel slow.
  An explicit pick in the node picker now pins the choice (`connectToNode(url, pin=true)`)
  so the optimizer won't override it.

## [0.22.0] - 2026-06-15

### Changed

- **Decentralized (SC-driven) node discovery — removed the last static seed.** Mobile now
  bootstraps nodes the same way web/desktop do: from the on-chain Klever KApp registry
  (`getActiveNodes`/`getNodeMetadata` via `discoverNodesViaSc`), unioned with peers the
  current node advertises and the user's previously-used nodes — no hardcoded seed.
  - `src/lib/api.ts`: rewrote `getAvailableNodes()` to that 3-source union (staleness-filtered
    to a 7-day anchor window, hostname-deduped, reachable-first); added
    `bootstrapNodeSelection()` (best-ping landing on a fresh install), known-node memory
    (`getKnownNodes`/`recordKnownNode`/`removeKnownNode`, persisted in `ogmara.known_nodes`),
    and `discoveryNetwork()`/`rememberNetwork()` (persists the connected node's
    `/health.network` into `ogmara.klever_network`, default testnet, so the next cold boot
    queries the right registry).
  - `src/context/ConnectionContext.tsx`: boot now runs `bootstrapNodeSelection()` when no node
    is saved, and falls back to SC discovery when a saved node is unreachable; persists the
    network from `/health`. Default node URL is `''` (the dead `node.ogmara.org`/`DEFAULT_NODE_URL`
    seed is gone).
  - `src/components/NodeSelector.tsx`: no longer injects the empty default node; shows the
    SC-discovered list with a "no nodes found" empty state, and **switches the live connection
    via `connectToNode`** (previously the picker only updated a setting, so a node change needed
    an app restart and didn't rebind device keys).

## [0.21.0] - 2026-06-15

### Added

- **End-to-end encryption (E2E P0–P4) — desktop parity, mainnet gate.** Ported the
  full encryption stack to mobile (built-in wallets):
  - **P0 device keys** (`src/lib/deviceEnc.ts`): per-install X25519 enc keypair stored in
    `expo-secure-store` under a separate `ogmara.e2e.*` namespace (the wallet vault's
    `ogmara.vault.*` keys are never touched); wallet-signed binding published + verified
    on every login (idempotent, best-effort), stale-key revoke on rotation.
  - **P1 encrypted DMs** (`src/lib/dmCrypto.ts` + `DmConversationScreen`): per-sender
    `conv_key`s wrapped to every device of both participants; encrypt-on-send,
    decrypt-on-render with "waiting for key" / "can't decrypt" states; encrypted edits;
    late-device cover on incoming DMs; distinct messaging when a recipient hasn't enabled
    encryption.
  - **P2 private + P4 public encrypted channels** (`src/lib/channelCrypto.ts` +
    `ChannelMessagesScreen`): group epoch keys, mod-gated seeding for private / any-member
    seeding for public, auto-join encrypted public channels, key rotation on
    `channel_members_changed` (P2d/P4 floor), 🔒 indicators.
  - **P3 key recovery vault** (`src/lib/keyVault.ts` + Settings → "Encryption & Key
    Backup"): symmetric content keys sealed under a wallet-derived backup key and synced
    to the node; restore-before-backup ordering; auto-restore on decrypt-miss; manual
    back-up / restore / self-check. Wallet private keys are NEVER placed in the vault.
  - New `src/lib/cryptoEnv.ts` exposes the live signer/client to the React-free crypto
    libs; `src/lib/e2eDebug.ts` is an on-device trace recorder.
  - **K5 (external wallet) E2E is intentionally gated off** for now (the delegated device
    key can't sign wallet-bound claims); DMs fall back with a clear message. Fast-follow.
- **Cross-node federation** for private channels: new `ChannelJoinScreen` previews a
  channel from an invite's `?node=` host hint and federates it to the user's home node on
  join (no node switch); `src/lib/share.ts` builds canonical invite links matching
  web/desktop; "Share invite link" action in channel admin; `join/:channelId` deep-link
  route (hash-URL tolerant via `getStateFromPath`).

### Changed

- **Modern design is now the only mobile style.** Color tokens (`src/theme/tokens.ts`)
  switched to the desktop "Modern" Telegram-blue palette (light + dark); message bubbles
  use the Modern tail-corner treatment; splash/adaptive-icon and Android notification
  channel colors realigned. Spacing/typography/radius scales unchanged (project rule).
- Channel deletion now drops the channel from the local joined set and returns to the
  channel list immediately after the gossiped `ChannelDelete` succeeds.

### Security

- New E2E key material lives in an isolated `ogmara.e2e.*` SecureStore/AsyncStorage
  namespace; the tested wallet vault format/keys are untouched (no `VAULT_VERSION` change).
- **Dependency audit:** no new runtime dependencies were added in this release. Ran
  `npm audit fix` (non-breaking, lockfile-only) which cleared the **critical** (`shell-quote`)
  and **high** (`@xmldom/xmldom`) advisories plus 2 moderates (`ws`, `brace-expansion`) —
  16 → 12 advisories, release APK rebuilt + verified afterward. The remaining **12 moderate**
  advisories are all in the **Expo SDK 54 build/dev toolchain** (`@expo/*`, `expo`,
  `expo-asset`/`-constants`/`-notifications`, `postcss`, `uuid`, `xcode`); npm gates every fix
  behind an `expo` 54→56 **major migration** (RN bump + native-module updates + `android/`
  regen) which is out of scope here and can't be done by a blind `--force`. **Deferred** to a
  dedicated Expo-SDK-upgrade pass per the project's "never fix-force blind on an untestable
  mobile toolchain" rule. Real-world severity is low: all are build-time tooling except the
  `uuid` bounds check, whose vulnerable `buf` code path the app never calls.

### Known issues

- Pre-existing TypeScript errors (not introduced here) in `src/lib/settingsSync.ts` (stale
  SDK method names / `getClient()` await) and snake_case-vs-camelCase channel payloads in
  `ChannelAdminScreen`/`CreateChannelScreen` — flagged for a follow-up SDK-alignment pass.

## [0.20.0] - 2026-06-08

### Security

- **Host-bound auth (audit 2026-06-07, fix-plan B1.3/B1.2).** Adopted sdk-js
  ≥0.25.0. Media uploads now obtain auth headers via the new public
  `OgmaraClient.authHeaders()` (host-bound + nonced); `vaultSignRequest` takes a
  `NodeBinding`. Push-gateway registration now signs a `signPushClaim`
  (gateway-host + nonce bound) and the register/unregister helpers take a
  `WalletSigner`. **Requires l2-node ≥0.61.0 and push-gateway ≥0.5.0.**

## [0.19.2] - 2026-04-06

### Fixed
- New users no longer see all public channels — only the default "ogmara"
  channel is shown. Added joined-channel tracking via AsyncStorage so other
  channels appear only after joining via Search.

## [0.19.1] - 2026-04-05

### Fixed
- K5 delegation cache key now uses `signer.deviceAddress` (ogd1...) instead of
  vault address (klv1...), matching the L2 node's device identity format

## [0.19.0] - 2026-04-05

### Added
- **Settings sync** (`settingsSync.ts`) — Cross-device encrypted settings sync
  via L2 node. Uses HKDF-SHA256 + AES-256-GCM from `@noble/hashes` and
  `@noble/ciphers` (Hermes-compatible, no `crypto.subtle` needed). Syncs
  theme, language, notification sound, compact layout, and font size.
  Upload/Download buttons in Settings screen.
- **Enhanced search** — SearchScreen rebuilt with filter tabs (All / Posts /
  Channels). Uses i18n for all strings including placeholder and empty states.
  Tab selection filters results client-side after searching.
- **Media upload in chat** — Attachment button (📎) in channel message input
  bar. Pick images/videos via `expo-image-picker`, upload to IPFS via
  `client.uploadMedia()`, attach CID to outgoing messages. Attachment preview
  chips with remove button above the input bar.

### Changed
- **SettingsScreen** — New "Settings Sync" section with Upload/Download buttons
  (visible when wallet is connected). Downloads refresh local settings state.
- **ChannelMessagesScreen** — Input bar now has 📎 (media) and 😀 (emoji)
  buttons. Attachments passed to `client.sendMessage()` options. Upload
  progress indicated by dimmed attachment button.
- **SearchScreen** — Complete rewrite with filter tab bar, i18n strings,
  cleaner result rendering.

## [0.18.0] - 2026-04-05

### Added
- **Emoji picker** — New EmojiPicker component with 7 categories (Smileys,
  Gestures, Hearts, Objects, Nature, Food, Flags) matching desktop. Slide-up
  modal with category tabs and tap-to-insert. Emoji button added to chat
  input bar in ChannelMessagesScreen.
- **Unread message counts** — ChatScreen now fetches per-channel unread counts
  via `client.getUnreadCounts()` and displays badges (1-99+) on channel rows.
  Refreshes on each channel list load.
- **Appearance settings** — New "Appearance" section in SettingsScreen with:
  - Font size selector (Small / Medium / Large) with visual "A" size indicators
  - Compact layout toggle (ON/OFF)
  - Media auto-load selector (Always / Wi-Fi / Never)
  All settings persisted to AsyncStorage via existing settings keys.

### Changed
- **SettingsScreen** — "Security" and "Preferences" section headers now use
  i18n `t()` calls. New Appearance section between Preferences and Security.
- **ChatScreen** — Channel rows now show unread badge and use i18n for member
  count label.

## [0.17.0] - 2026-04-05

### Added
- **Klever transaction builder** (`kleverTx.ts`) — Full standalone TX building,
  signing, and broadcasting ported from desktop. Supports: build/sign/broadcast
  flow via Klever node API, local nonce tracking to prevent TX collisions,
  2-second rate limiting, smart contract invocation, and user-friendly error
  parsing. All on-chain operations now work directly from the mobile app.
- **On-chain user registration** — WalletScreen now has "Register On-Chain"
  button that calls the Ogmara smart contract's `register` function (~4.4 KLV).
  Shows confirmation dialog with cost, broadcasts TX, and links to Kleverscan.
- **KLV tipping** — New TipDialog component for sending KLV tips to message
  authors. Amount input with validation, optional note, transaction broadcast
  with Kleverscan link. Wired into ChannelMessagesScreen via MessageBubble's
  `onTip` callback.
- **Token transfers** — WalletBalanceScreen now has "Send" buttons on the KLV
  balance card and each token row. Modal dialog for recipient address and amount
  input. Broadcasts transfer TX and links to explorer.
- **Smart contract operations** — All Ogmara SC functions available:
  `registerUser`, `createChannelOnChain`, `getChannelIdFromTx`, `sendTip`,
  `sendTransfer`, `delegateDevice`, `revokeDevice`, `voteOnProposal`,
  `updatePublicKey`. Ready for UI wiring in future phases.
- **Kleverscan integration** — `getExplorerUrl()` and `getExplorerTxUrl()`
  generate correct links for testnet/mainnet. Used in tip confirmations,
  registration success, and transfer receipts.
- **26 new i18n keys** across all 7 languages for tipping, registration,
  and transfer UI (182 translations total).

### Changed
- **WalletScreen** — Added on-chain registration button with ActivityIndicator
  and confirmation flow. "View Balance" button label now uses i18n.
- **WalletBalanceScreen** — Added send functionality with modal dialog for each
  token. Address validation (klv1...) before broadcast.

## [0.16.0] - 2026-04-05

### Added
- **Follow list screen** — New FollowListScreen with Followers/Following tab
  switcher. Shows user avatars, display names, and follow/unfollow toggle
  buttons. Accessible by tapping follower/following counts on any profile.
- **Notifications screen** — In-app notification center showing mentions,
  replies, follows, and DMs. Polls every 30 seconds for new notifications.
  Tapping a notification navigates to the relevant screen. Accessible via
  the quick menu (bell icon).
- **Personal feed toggle** — NewsFeedScreen now shows All/Following toggle
  when wallet is connected. "Following" mode fetches posts only from
  followed users via `client.getFeed()`.
- **Real follower/following counts** — UserProfileScreen now fetches actual
  counts from the API instead of showing hardcoded zeros.
- **Unfollow support** — Follow button on UserProfileScreen now toggles
  between Follow/Unfollow with optimistic count updates.
- **Follow status detection** — UserProfileScreen checks if current user
  is already following the viewed profile and shows correct initial state.

### Changed
- **UserProfileScreen** — Stats row (followers/following) now tappable,
  navigating to FollowListScreen. Follow button supports toggle. Hardcoded
  "Edit Profile" and "No posts yet" strings replaced with i18n `t()` calls.
- **QuickMenu** — Items now use i18n labels. "Followed" entry replaced with
  "Notifications" entry pointing to the new NotificationsScreen.
- **TabNavigator** — FollowListScreen registered in News, Chat, DM, and
  More stacks. NotificationsScreen registered in More stack.

## [0.15.0] - 2026-04-05

### Added
- **News post editing** — ComposePostScreen now accepts edit params via navigation.
  When `editMsgId` is provided, pre-fills title/content/tags and calls
  `client.editNews()` instead of `client.postNews()`. Submit button shows "Save"
  in edit mode. Media attachments disabled during edit (protocol limitation).
- **News post deletion** — NewsDetailScreen shows edit/delete buttons for own posts.
  Edit button visible within 30-minute window, delete always available for author.
  Delete shows confirmation dialog, then calls `client.deleteNews()`.
- **Channel admin screen** — New ChannelAdminScreen with full moderation controls:
  edit channel info (name/description), add/remove moderators, kick/ban members,
  unban users, unpin messages, invite users, and delete channel (owner only).
  Accessible via ⚙ icon in channel message header.
- **Private channel creation** — CreateChannelScreen now supports type 2 (Private)
  channels alongside Public (0) and Read-Public (1). Three-button type selector
  with hint text for private channels explaining invitation-based access.
- **Channel admin navigation** — Settings gear icon in channel header navigates to
  ChannelAdminScreen. Only visible when wallet is connected.

### Changed
- **CreateChannelScreen** refactored from raw envelope building + fetch to using
  `client.createChannel()` SDK method. Cleaner, consistent with other screens.
- **ComposePostScreen** converted from `useNavigation()` to typed screen props
  (`NativeStackScreenProps`) for proper route param typing.
- **All hardcoded UI strings** in ComposePost and CreateChannel replaced with
  i18n `t()` calls. 29 new translation keys added across all 7 languages.

## [0.14.0] - 2026-04-05

### Added
- **Chat message actions** — Edit (30-min window), delete, reply-to with context
  bar, and emoji reactions (👍 👎 ❤️ 🔥 😂) on channel messages. Full long-press
  action sheet with platform-native presentation (ActionSheetIOS / Alert).
- **DM message actions** — Edit, delete, and emoji reactions on direct messages,
  matching channel message functionality.
- **Reaction badges** — Inline reaction count display below messages with tap-to-add
  and "+" button for adding new reactions.
- **Reply context UI** — Tappable reply preview bar above message bubbles showing
  the original author and message preview. Reply composition bar above input with
  dismiss button.
- **Edit mode UI** — Warning-colored context bar above input showing original content
  when editing a message. Send button changes to "Save" label during edit mode.
- **Message date grouping** — Date separator labels (Today / Yesterday / full date)
  inserted between message groups from different days.
- **Author grouping** — Consecutive messages from the same author within a 2-minute
  window are grouped, hiding the duplicate author name for cleaner display.
- **Deleted message state** — Deleted messages render as italicized "[This message
  was deleted]" placeholder instead of being removed from the list.
- **Edited indicator** — Messages that have been edited show "(edited)" label next
  to the timestamp.
- **WebSocket edit/delete handling** — Real-time ChatEdit, ChatDelete,
  DirectMessageEdit, and DirectMessageDelete events update messages in-place.
- **Optimistic updates** — Edit, delete, and react operations update the UI
  instantly before server confirmation.
- **Mark channel/DM read** — Automatic read marking on channel/DM entry and
  on receiving new messages while viewing.

### Changed
- **MessageBubble** rewritten with full action support — now accepts structured
  props for content, author label, reply context, grouping state, and all action
  callbacks. Decoding moved to parent screen for consistency.
- **ChannelMessagesScreen** rebuilt with FlatList section items (date separators +
  message items), proper message deduplication, optimistic message filtering,
  and bounded local message array (200 max).
- **DmConversationScreen** rebuilt with same architecture as ChannelMessagesScreen
  including date grouping, author grouping, and edit/delete/react support.

### Fixed
- **Unbounded message arrays** — Both chat and DM screens now cap local messages
  at 200 entries to prevent memory growth in long sessions.

## [0.13.1] - 2026-04-02

### Fixed
- **Private channels not visible on mobile** — ChatScreen fetched channels
  before the wallet signer was restored, so auth headers were never sent.
  Now depends on `signer` signal to re-fetch after wallet restoration.

## [0.13.0] - 2026-04-01

### Added
- **Device-to-wallet identity mapping** (Phase 7) — ConnectionContext now supports
  external wallet binding via `registerExternalWallet()`. When K5 provides a wallet
  signature over the device claim, the device key is registered on the L2 node.
  Wallet source (`builtin` / `k5-delegation`) and address persisted to AsyncStorage.
  Registration cached to avoid re-submission. `walletAddress` and `walletSource`
  exposed in context for UI consumption.

## [0.12.0] - 2026-03-31

### Added
- **Russian Language** — 7th language (Русский) added to i18n
  - Full translation of all 100+ UI strings
  - Language selector updated with Русский option
  - Auto-detection from OS locale for Russian-speaking users

## [0.11.1] - 2026-03-31

### Fixed
- Bookmarks page shows error details when load fails (was silently empty)
- Back navigation from Bookmarks/Addressbook now shows header with back
  button instead of being trapped in the screen
- All tabs reset to root screen on tap (News→NewsFeed, Chat→ChannelList,
  DMs→DmList, More→Settings) — previously got stuck on sub-screens
- Profile avatar now shows on news feed cards (useUserDisplay loads local
  avatar URI from settings for own posts)
- Channel creation sends envelope via /messages endpoint (node's /channels
  POST returns 405, but process_message handles ChannelCreate)

### Changed
- News card layout: reactions row right-aligned, action buttons (Reply,
  Repost, Bookmark) on separate row below, left-aligned

## [0.11.0] - 2026-03-31

### Added
- **Reply system** — news detail has reply input that sends proper `NewsComment`
  (msg_type 0x23) envelopes with `post_id` reference to parent post. Reply
  button added to news feed cards.
- **User profile improvements** — shows avatar, display name, bio, post count,
  follower/following stats. Lists user's posted news below profile info.
  Own profile loads from local settings; edit button navigates to Settings.
- **Profile picture** — tap avatar in Settings (edit mode) to pick image from
  gallery. Stored locally as URI (IPFS upload when node supports it).
- **Channel creation** — FAB on Chat tab opens create channel screen with slug,
  display name, description, type (public/read-only). Sends ChannelCreate
  envelope to L2 node. TODO: integrate SC call for on-chain channel_id.
- **User cache** — local address-to-profile mapping in AsyncStorage. Resolves
  own display name on news posts. Foundation for showing other users' names
  when /users/:address endpoint is deployed.
- **Username on news posts** — own posts show display name with mini avatar
  instead of truncated wallet address.

### Fixed
- Keyboard overlapping input in channel messages — changed to `behavior="padding"`
  with increased offset
- Channel list shows "0 members" label instead of bare "0"

## [0.10.2] - 2026-03-31

### Added
- **Reply input** on news detail screen — text input with "Send Reply" button
- Repost/bookmark now show success/failure alert feedback
- Channel header shows #channelName at top of message view
- Chat messages display as bubbles (own = right/purple, peer = left/grey)

### Fixed
- "More" tab landing on Bookmarks instead of Settings — added tab press
  listener to reset MoreStack to Settings when tab is tapped
- **Channel messages showing raw bytes** — same payload decoding issue as
  news feed. Messages now properly decoded from MessagePack.
- **DM messages showing raw bytes** — same fix applied to DmConversation
- **Keyboard overlapping input** on Android — both channel and DM screens
  now use `behavior="height"` with proper offset on Android
- Channel list now shows "0 members" label instead of just "0"
- WebSocket message handler now decodes msgpack payloads (was trying
  JSON.parse on binary data)
- Bookmark/repost errors shown to user instead of failing silently

## [0.10.1] - 2026-03-31

### Fixed
- App crash on startup — `getSetting('displayName')` used a key not in
  the KEYS map, causing `AsyncStorage.getItem(undefined)` which crashes
  with "bind value at index 1 is null". Added `displayName` to settings
  KEYS map.

## [0.10.0] - 2026-03-31

### Added
- **Addressbook** — local contact list (AsyncStorage). Add contacts with
  klv1 address + display name, tap to open DM, long-press to remove.
  Accessible from quick menu.
- **Username in header** — display name shown next to burger menu icon
  when the user has set one in Settings profile
- **User profile page** — shows avatar, address (tap to copy), bio,
  follower/following/post counts (when API available), Follow + DM buttons.
  Gracefully handles missing /users/:address endpoint (no crash).

### Fixed
- **Bookmarks not loading** — missing `signer` dependency in useApi hook.
  Added signer, useFocusEffect refresh, payload decoding, envelope
  normalization. Bookmarks now properly sync with the node.
- **Tapping author address crashed** — UserProfile tried API fetch that
  returned 404. Now catches and shows address-only fallback view.
- **Repost/react/bookmark error handling** — errors logged to debug
  console instead of crashing with hex validation error.
- Profile save now persists display name to local settings for header

## [0.9.0] - 2026-03-31

### Added
- **Quick menu** (burger icon, top-right) — fast access to Followed (feed),
  Bookmarks, Addressbook (DMs), and Wallet balance from any tab
- **Search functionality** — search news by tag, channels by name/slug,
  or enter a klv1 address to navigate directly to user profile
- **New DM flow** — FAB on Messages tab opens address input modal to
  start a conversation with any klv1 address
- Conversations in DM list now tappable (navigate to DmConversation)

### Fixed
- News detail 404 — post data now passed from feed (avoids single-post
  endpoint which is not deployed). Shows title, content, tags, reactions.
- Chat channels not loading on first visit — added `useFocusEffect` to
  refresh when tab gains focus (fixes timing issue with async connection)
- News detail now decodes MessagePack payload and shows proper title,
  content, tags, author, and date instead of raw bytes

## [0.8.3] - 2026-03-31

### Fixed
- "Invalid hex string" error on reactions/bookmarks/reposts — L2 node API
  returns `msg_id` as a JSON number array `[74,2,122,...]` (serialized
  `[u8; 32]`), not a hex string. Added `envelopeNormalizer.ts` to convert
  byte arrays to hex strings when loading envelopes from the API.
- Media upload now catches "Network request failed" in addition to 404
  (the endpoint doesn't exist yet, so fetch fails at network level)
- Reactions, bookmarks, reposts now log errors to debug console instead
  of silently swallowing them — debug logs screen will show failures

## [0.8.2] - 2026-03-31

### Added
- Payload decoder (`payloadDecoder.ts`) — decodes MessagePack bytes from
  API envelope responses into human-readable title/content/tags
- News feed auto-refresh on screen focus (loads new posts after composing)

### Fixed
- News posts showed raw payload bytes as decimal numbers instead of the
  actual title and content text. Now properly decodes MessagePack payload.
- News card now displays title (bold, large) separately from body text
- Media upload gracefully handles 404 (node endpoint not deployed yet) —
  shows "Media upload unavailable" and submits post without attachments
- Reaction errors silently swallowed for 404 (endpoint not deployed yet)

## [0.8.1] - 2026-03-31

### Fixed
- "crypto.subtle must be defined" on wallet import/create — adding
  @msgpack/msgpack to SDK caused npm to reinstall @noble/ed25519 in
  sdk-js/node_modules, creating a duplicate unpatched instance. Removed
  SDK's @noble copies and added @msgpack/msgpack to Metro extraNodeModules.
- "signature verification failed for both formats" on post/message send —
  SDK v0.6.1 fix: msg_type sent as variant name string ("NewsPost") instead
  of numeric discriminant (0x20) to match rmp-serde enum deserialization.

## [0.8.0] - 2026-03-31

### Added
- **Media attachments in Compose Post** — pick images/videos from gallery
  (expo-image-picker), preview thumbnails, upload via SDK, attach to post
  - Multi-select up to 10 files, remove individual attachments
  - Automatic upload before post submission
  - Image thumbnails and video icon previews

### Changed
- Updated to SDK v0.6.0 — all write endpoints now send proper MessagePack
  Envelope bytes instead of JSON (fixes "expected struct Envelope" error)
- `postNews` call updated for new SDK signature (no channelId parameter)

## [0.7.8] - 2026-03-31

### Fixed
- Default node was hardcoded to `localhost:41721` in ConnectionContext
  instead of using SDK's `DEFAULT_NODE_URL` (`node.ogmara.org`). This
  caused permanent "Reconnecting..." status on fresh installs.
- WebSocket disconnect no longer overrides "connected" status when the
  health check already confirmed the node is reachable. WS is for
  real-time events, not the connection status authority.

### Changed
- Node URL section in Settings now shows "Connected to node.ogmara.org"
  (with actual URL) instead of generic "Connected" text.
- Connection context exposes `nodeUrl` for display purposes.

## [0.7.7] - 2026-03-31

### Fixed
- Node ping false positives — `pingNode` now validates the health response
  body (must contain `version` field), not just HTTP 200. Prevents any
  random web server from appearing as a valid node.
- Default node (`node.ogmara.org`) always shown in NodeSelector even when
  node discovery fails or returns no results.
- Manual URL input auto-strips trailing `/api` suffix (SDK appends
  `/api/v1/...` automatically, so double-path was breaking connections).
- Unreachable nodes now shown in list (greyed out, sorted to bottom)
  instead of being silently filtered out.

### Changed
- Error message for invalid nodes: "Not an Ogmara node (no valid
  /api/v1/health response)" instead of generic "Node unreachable".

## [0.7.6] - 2026-03-31

### Changed
- Node selector repositioned from bottom sheet to centered modal —
  keyboard no longer overlaps the URL input field
- KeyboardAvoidingView wraps the modal for proper input visibility
- "Node unreachable" error shown when entering a dead/invalid URL

### Added
- Delete node: tap ✕ button or long-press any non-active node to remove it
  (confirmation dialog). Active node cannot be deleted (switch first).
- Hint text at bottom of node list ("Long-press or tap ✕ to remove")

## [0.7.5] - 2026-03-30

### Fixed
- Balance screen crash — React hooks violation: `useState` was called after
  conditional early returns, causing "Rendered more hooks" error. Moved all
  hooks before conditional returns.
- PIN verification took ~83 seconds — PBKDF2 600k iterations in pure-JS
  Hermes is far too slow for mobile. Reduced to 10,000 iterations (~1.4s).
  Security maintained by SecureStore hardware backing + escalating cooldowns.
- PIN verification on lock screen appeared frozen — added "Verifying PIN..."
  loading screen during key derivation.

### Security
- Vault format v2: PBKDF2 iterations 600k → 10k (mobile-appropriate).
  Auto-migration on first successful PIN unlock after update — re-derives
  key with new count, re-encrypts verify token and vault key. One-time
  slow unlock (~83s) with "Upgrading security..." message, then fast forever.
- Iteration count now stored in SecureStore (`ogmara.app_lock.kdf_iterations`)
  for forward-compatible migration.

## [0.7.4] - 2026-03-30

### Added
- "Balance" link in Settings profile card (next to Edit) for quick access
- Tap-to-copy wallet address on Balance screen ("Copied!" feedback)

## [0.7.3] - 2026-03-30

### Fixed
- PIN setup froze the app — PBKDF2 600k iterations ran synchronously on
  the JS thread. Now wrapped in setTimeout to yield to UI first, with
  a "Securing your PIN..." loading screen during key derivation.
- Settings PIN status not updating after setup — used `useFocusEffect`
  to refresh security state when returning from PinSetup screen.

## [0.7.2] - 2026-03-30

### Security
- Private key clipboard wiped on "Hide Key" and after 60s auto-hide (W1)
- Revealed key state + timer cleared on component unmount (W2)
- Mainnet switch requires confirmation dialog (W6)

### Fixed
- Klever API fetch now has 10s timeout (W4, prevents infinite spinner)
- Token balance formatting uses string-based decimal shift instead of
  floating-point division (W5, correct for large balances)

## [0.7.1] - 2026-03-30

### Added
- Wallet Balance screen — displays KLV balance, frozen balance, and all
  token holdings from the Klever blockchain API
  - Purple balance card with KLV amount and address
  - Token list with asset names, IDs, and formatted amounts
  - Pull-to-refresh, loading indicator, network error banner
- Klever API client (`klever.ts`) — fetches account data from Klever API
  - Supports testnet and mainnet endpoints
  - `fetchAccountData()`, `formatTokenAmount()`
  - Network preference persisted in AsyncStorage
- Testnet/Mainnet switcher in Debug screen
  - Toggle buttons: yellow (Testnet) / green (Mainnet)
  - Persists selection, affects wallet balance queries
  - Default: Testnet (per testnet-first development rule)
- "View Balance" button on Wallet screen navigates to WalletBalance

## [0.7.0] - 2026-03-30

### Added

- **Node Anchor Verification Badges** — Ionicons checkmark-circle badge for
  nodes that anchor L2 state on-chain
- `AnchorBadge` component — renders green checkmark for verified/active nodes
- Anchor badge shown in NodeSelector modal next to each node URL
- Anchor badge shown in Settings connection row when connected
- 2 new i18n keys across all 6 languages (`anchor_verified`, `anchor_active`)

## [0.6.1] - 2026-03-30

### Fixed
- Connection row in Settings was not tappable (used View instead of
  TouchableOpacity) — now opens NodeSelector modal on tap
- Section label changed from "Connected" to "Node URL" for clarity

## [0.6.0] - 2026-03-30

### Added
- **Message Rendering**
  - FormattedText component — renders bold, italic, underline, code, strikethrough
  - Auto-detected URLs open in system browser via Linking
  - Inline image display for IPFS attachments
  - Non-image attachments as tappable file links
- **Formatting Toolbar**
  - FormatToolbar component — floating bar for B/I/U/Code/Strikethrough
  - Applies Markdown markers around selected text
- **Node Selector**
  - NodeSelector modal (bottom sheet) with discovered nodes and ping latency
  - Manual "Add custom node" input field
  - Auto-sorts by latency, persists user selection
- **Default Node**
  - Changed from localhost:41721 to node.ogmara.org

## [0.5.0] - 2026-03-30

### Added
- **News Engagement**
  - Reaction buttons on news feed cards (👍 👎 ❤️ 🔥 😂) with live counts
  - Repost button with visual feedback on news feed and detail screens
  - Bookmark/save button with toggle state on both screens
  - NewsCard component with full engagement action bar
- **News Detail**
  - Large reaction buttons with counts
  - Repost and bookmark actions below post content
- **Bookmarks Screen**
  - New BookmarksScreen accessible from More tab
  - Pull-to-refresh, tap-to-navigate to detail
- **Chat Enhancements**
  - Reply-to indicator bar above input with cancel button
  - Reply state management in ChannelMessagesScreen
- **i18n**
  - 15+ new translation keys for engagement and channel admin features (en locale)
- **Navigation**
  - Bookmarks route added to MoreStack
  - ChannelAdminParamList type for future channel admin screen

## [0.4.9] - 2026-03-29

### Changed
- Settings: Start Screen, Theme, and Language all use compact dropdown
  modals (one row each with current value + arrow, tap opens picker)
- Settings: grouped Start Screen, Theme, Language under "Preferences" card
- Profile edit placeholder changed from "Address" to "Username"

## [0.4.8] - 2026-03-29

### Added
- User profile section in Settings (visible when wallet connected)
  - Avatar with initial letter, display name, address
  - Edit mode: name + bio text inputs, save to L2 node via SDK
- Language picker as modal dropdown (clean single-row selector)
  - Shows current language name (e.g., "Deutsch" not "DE")
  - Tap opens modal with all 6 languages

### Changed
- Language selection replaced from full list to compact dropdown
- Settings sections reordered: Profile → Start Screen → Theme →
  Language → Security → Wallet → Connection → About

## [0.4.7] - 2026-03-29

### Added
- Private key backup: "Reveal Private Key" button on wallet screen
  - Warning dialog before reveal (never share, never enter on websites)
  - Key displayed in monospace with selectable text
  - Copy to clipboard button with "Copied!" feedback
  - "Hide Key" button to dismiss
  - Auto-hides after 60 seconds for safety
- `vaultExportKey()` — controlled export function in the vault module

## [0.4.6] - 2026-03-29

### Fixed
- Wallet creation STILL failing with crypto.subtle — root cause was Metro
  bundling two separate copies of @noble/ed25519 (mobile's + SDK's).
  Our sha512 patch only applied to one copy. Fix:
  1. Removed SDK's node_modules/@noble copies (Metro resolves from mobile's)
  2. Moved ed25519 config from import-time to runtime (`patchEd25519()`)
     called in init(), after all modules are loaded
  3. Downgraded @noble/hashes to v1.8.0 (v2 uses package exports that
     Metro can't resolve via file-based fallback)

## [0.4.5] - 2026-03-29

### Fixed
- Wallet creation "crypto.subtle must be defined" — root cause was
  `@noble/ed25519` v2.x uses `crypto.subtle` for SHA-512 internally.
  Fixed by configuring `ed.etc.sha512Sync` and `ed.etc.sha512Async`
  to use `@noble/hashes/sha512` (pure JS) at app startup, before
  any ed25519 operations occur.

## [0.4.4] - 2026-03-29

### Fixed
- Wallet creation crash "crypto.subtle must be defined" — `randomBytes`
  was imported from `@noble/ciphers/webcrypto` which requires SubtleCrypto.
  Replaced with `crypto.getRandomValues` (available via polyfill).
  Audited all imports to confirm no remaining webcrypto dependencies.

## [0.4.3] - 2026-03-29

### Fixed
- Tab bar icons were missing (placeholder rectangles) — added Ionicons
  from @expo/vector-icons: newspaper, chatbubbles, mail, search, ellipsis

## [0.4.2] - 2026-03-29

### Fixed
- **CRITICAL: App crash on startup** — `crypto.subtle` (SubtleCrypto) is not
  available in React Native Hermes engine. Replaced PBKDF2 and AES-256-GCM
  with `@noble/hashes` (pbkdf2) and `@noble/ciphers` (gcm) which are pure JS
  and work in all environments.
- Global error handler now wrapped in try/catch — won't crash if ErrorUtils
  is unavailable. Removed `promise/rejection-tracking` require (fragile).

### Changed
- `deriveKeyFromPin()` now returns `Uint8Array` instead of `CryptoKey`
- `encryptWithKey()` / `decryptWithKey()` accept `Uint8Array` keys
- Vault `vaultUnlockWithPin()`, `vaultEncryptWithPin()`, `vaultDecryptToRaw()`
  all updated to use `Uint8Array` key type

## [0.4.1] - 2026-03-29

### Added
- Concept-3 logo (purple-blue monogram "O") for all icon assets:
  app icon (1024px), adaptive icon, splash screen, favicon
- Debug mode with in-app log viewer
  - Captures info/warn/error logs in memory (500 entries max)
  - Debug Logs screen accessible from Settings → About
  - Toggle on/off, export logs via share sheet, clear logs
  - Global error handler catches unhandled JS errors and promise rejections
  - Default: ON in development, OFF in production
- Version number displayed in Settings (0.4.1)

### Fixed
- App crash on first start when no L2 node is running — now starts
  gracefully in offline mode with "disconnected" status
- Node health check failure is non-fatal (app works without node)
- Wallet restore failure is non-fatal (app works without wallet)
- WebSocket connect wrapped in try/catch (no crash on connection error)
- All init paths logged to debug console for diagnostics

### Changed
- ConnectionContext: all async operations wrapped with individual
  try/catch blocks and debug logging (no single failure crashes the app)

## [0.4.0] - 2026-03-29

### Added
- Reusable UI components:
  - `SkeletonLoader` — animated pulsing placeholder with configurable rows/avatar
  - `ErrorState` — error message with retry button
  - `MessageBubble` — chat message with long-press context menu
    (Reply, Tip, Delete for own messages) using ActionSheet (iOS) / Alert (Android)
- DM Conversation screen — bubble-style E2E message view with real-time
  WebSocket updates, send input, own/peer message alignment
- Compose Post screen — title, content, tags input with submit to SDK
- Deep link handling (`ogmara://` URL scheme):
  - `ogmara://channel/{id}` → ChannelMessages
  - `ogmara://news/{msgId}` → NewsDetail
  - `ogmara://dm/{address}` → DmConversation
  - `ogmara://user/{address}` → UserProfile
  - React Navigation linking config integrated in App.tsx
- EAS build configuration (`eas.json`):
  - Development: APK with dev client
  - Preview: APK for internal distribution
  - Production: AAB for Play Store, iOS auto-increment
- FAB on NewsFeed now navigates to ComposePost screen

### Changed
- DmTab navigator now includes DmConversation screen (was missing)
- NewsTab navigator now includes ComposePost screen

## [0.3.1] - 2026-03-29

### Added
- Vault migration system (`vaultMigration.ts`) — versioned storage format
  with forward-migration on every app launch
  - `VAULT_VERSION` constant tracks storage format
  - `runVaultMigrations()` runs safely on every launch
  - `verifyVaultIntegrity()` checks stored data health on startup
  - `getVaultDiagnostics()` for support/debugging (never exposes keys)
  - Documents all SecureStore key names per version
  - Documents encryption parameters per version (KDF, cipher, IV size)
- App.tsx runs vault migration + integrity check before any vault access
- Spec update (05-clients.md 5.5.2): Update Safety & Vault Migration rules
- CLAUDE.md: "Wallet Safety (CRITICAL)" section — mandatory rules for
  vault storage changes (never rename keys, always version, always migrate)

### Security
- Vault format versioned (v1) — future updates can safely migrate
- Integrity check on every launch warns on corrupt data (never crashes)
- Migration pattern: write new → verify → delete old (never data loss)

## [0.3.0] - 2026-03-29

### Added
- App lock with PIN code (spec 05-clients.md 5.6.1)
  - 6-digit PIN setup with confirm step
  - PIN hash stored in SecureStore (never plaintext)
  - Lock screen with number pad UI
  - Escalating cooldowns after 5 failed attempts (30s → 600s)
  - Enable/disable from Settings
- Biometric authentication (spec 05-clients.md 5.6.2)
  - Face ID (iOS) and Fingerprint (Android) support
  - Biometric prompt on lock screen (falls back to PIN)
  - Enable/disable toggle in Settings (requires PIN first)
  - Uses expo-local-authentication
- Auto-lock on app background (spec 05-clients.md 5.6.3)
  - Configurable timeout (default: 5 minutes)
  - Tracks time in background, locks if timeout exceeded
- Push notification infrastructure (spec 05-clients.md section 6)
  - FCM (Android) and APNs (iOS) device token retrieval
  - Push gateway registration with wallet auth headers
  - Android notification channels: mentions + DMs
  - Notification tap handler with deep navigation
  - Foreground notification display configuration
- PIN setup screen with number pad and confirm flow
- Security section in Settings (PIN toggle, biometric toggle)
- Push notification data parser for mention/DM navigation

### Changed
- App.tsx now manages lock state with auto-lock on background
- Settings screen includes Security and push sections

### Security
- PIN hashing uses PBKDF2-SHA256 with 600,000 iterations (not plain SHA-256)
- Private key encrypted with PIN-derived AES-256-GCM key before storage
  (vault supports raw and encrypted modes)
- Vault encrypts key on PIN setup, decrypts back to raw on PIN removal
- Biometric auth limited to 3 attempts before requiring PIN (spec 5.6.2)
- Failed PIN attempts + cooldown stored in SecureStore (not AsyncStorage)
- Notification tap navigation deferred while app is locked (pending nav queue)
- PIN removal requires current PIN verification

## [0.2.0] - 2026-03-29

### Added
- ConnectionProvider context — manages L2 node connection, WebSocket,
  and wallet auth state across the entire app
  - Auto-connects to saved node URL on launch
  - Health check with peer count
  - WebSocket with exponential backoff, auto-pause on app background
  - Wallet restoration from SecureStore on launch
- Built-in wallet (WalletScreen)
  - Create new Ed25519 key pair
  - Import from 64-char hex private key
  - Private key stored in expo-secure-store (Keychain/Keystore)
  - Disconnect with confirmation dialog
- Stack navigators inside each tab for drill-down navigation
  - News → NewsDetail → UserProfile
  - Chat → ChannelMessages → UserProfile
  - DMs → (DM conversation) → UserProfile
  - More → Settings → Wallet / UserProfile
- NewsFeedScreen connected to SDK (listNews, pull-to-refresh, card layout)
  - Tap post → NewsDetail, tap author → UserProfile
- ChatScreen connected to SDK (listChannels, channel list with member counts)
  - Tap channel → ChannelMessages with real-time WS updates
  - Message input bar with send button (requires wallet)
- DmListScreen connected to SDK (getDmConversations)
  - Unread count badges, peer avatars, wallet required prompt
- NewsDetailScreen — single post view with comments
- ChannelMessagesScreen — inverted message list, real-time via WebSocket,
  keyboard-avoiding input bar
- UserProfileScreen — avatar, display name, bio, follower/following/post
  counts, follow and DM action buttons
- useApi hook — lightweight data fetching with loading/error/refresh states
- Wallet and connection status sections in Settings screen
- Navigation type definitions for all stack param lists

## [0.1.0] - 2026-03-29

### Added
- Expo SDK 54 project with React Native 0.81 (New Architecture enabled)
- Bottom tab navigation: News (default), Chat, DMs, Search, More
  - Default start screen configurable via settings (`ogmara.default_start_screen`)
  - React Navigation v7 (bottom tabs + native stack)
- Theme system matching web/desktop design tokens
  - Light, dark, and system (auto) modes
  - Persisted via AsyncStorage (`ogmara.theme`)
- Internationalization (i18n) with 6 languages
  - English, German, Spanish, Portuguese, Japanese, Chinese (Simplified)
  - Auto-detect from OS locale, fallback to English
  - react-i18next + i18next
- Core screen shells: NewsFeed, Chat, DmList, Search, Settings
- Settings screen with start screen picker, theme selector, language selector
- SDK integration layer with polyfills (crypto.getRandomValues, TextEncoder)
- Local settings persistence via AsyncStorage (spec 06-frontend.md section 4.1)
- Deep link scheme registered (`ogmara://`)
- Android package: org.ogmara.app, iOS bundle: org.ogmara.app

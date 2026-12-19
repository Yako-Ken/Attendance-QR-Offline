# Research findings — offline data channel from student phones to the TA device

## Question

> By what channel does a check-in made on a student's own phone reach the TA's
> device during a lecture, with **no internet**, for ~100 students at once,
> inside a browser PWA?

Settled constraints (from the Wayfinder map): fully offline at lecture time
(no WAN dependency); ~100 students; browser/PWA only, no native app; TA
ideally sees check-ins live; the screen code rotates every 5 seconds and the
scan moment is the proof moment.

Codebase baseline (verified in repo): static Vite build, service-worker PWA,
IndexedDB storage on whichever device runs the app (`src/state/useAttendanceSession.ts`,
`src/services/storage/repository.ts`); Student Pass QR rotates every 5 s and is
rejected after 6 s (`src/types/qr.ts:18-21`); deployment is static hosting
(GitHub Pages), no server component exists today.

Date of research: 2026-12-19. Numbers not in a source are labelled **ESTIMATE**.

---

## Verdict (up front)

**One direction can satisfy every settled constraint at once: a lecture-time
local network served by the TA device — but NOT over a built-in laptop/phone
hotspot, which cannot take 100 clients. The viable form is a TA-hosted local
server reached over an access point that can actually serve ~100 clients
(a travel router the TA brings, or the hall WLAN if peer reachability tests
pass there). Two gates must be prototyped in the real hall before any build
commitment. Deferred sync remains only as a fallback direction, and choosing
it means accepting a cloud backend plus delayed absence finalisation — a
constraint change that belongs to the user in the channel-decision ticket,
not a silent pick.**

---

## Option A — lecture-time local network (TA device hosts server)

Shape: the TA's laptop (the device driving the projector) runs a small local
server that (1) serves a plain student check-in page and (2) receives
submissions into the session, which the TA dashboard (same laptop, `localhost`)
reads live. The projected Screen Check-in Code encodes a short local URL
carrying the current rotating token, e.g. `http://<ta-lan-address>:<port>/c?t=<token>`.
Students scan it with their **native camera app**, which opens the local page;
the token's validity is judged by the server clock when the submission arrives
(arrival a few seconds after the scan is expected under load — the grace window
is for the protection-stack ticket to set).

### A.1 The access point is the hard gate — built-in hotspots fail at 100 clients

- **Windows Mobile Hotspot (laptop): 8 simultaneous devices** on Windows 10/11
  with the default setup; multiple current sources agree and note Microsoft
  does not publish a blanket figure (so: widely reported, treat as the default
  ceiling to verify on the actual TA laptop).
  https://connectify.me/blog/virtual-router/windows-hotspot-device-limit
  https://windowsforum.com/news/windows-11-mobile-hotspot-vs-ics-choose-wi-fi-or-ethernet-sharing.441380
- **Android phone hotspot:** the configurable "Maximum connections" setting is
  commonly capped around **10** (e.g. Verizon's TCL support doc: "Up to 10
  devices can connect to the Mobile Hotspot at one time"); some devices allow
  more, but 100 is not a safe assumption for a phone-as-AP.
  https://verizon.com/support/knowledge-base-234273
- **iPhone Personal Hotspot:** Apple states the number "depends on your carrier
  and iPhone model" and publishes no fixed limit — i.e. it cannot be counted on
  for 100.
  https://support.apple.com/en-us/111785
- **Travel/pocket router brought by the TA:** commodity APs are built for
  hundreds of associations; the practical limits become RF congestion and
  submit latency, not the association table. **ESTIMATE:** a decent travel
  router on 5 GHz in a lecture hall sustains 100 low-rate clients submitting a
  few hundred bytes each — but this is exactly what the prototype must measure,
  in the hall, before anyone commits.
- **Hall/institution WLAN:** capacity is fine (enterprise APs serve hundreds),
  but peer reachability is the open question: enterprise WLANs commonly enable
  **client isolation / peer-to-peer blocking**, where clients may talk only to
  the gateway/AP, not to each other — a laptop server on the same SSID is then
  unreachable from student phones (Cisco/Arista/Ruckus documentation below).
  Whether the lecture halls here allow it can only be answered by an in-hall
  test (phone on hall Wi-Fi → open a page on the TA laptop's LAN address).
  https://cisco.com/en/us/td/docs/wireless/controller/9800/17-13/config-guide/b_wl_17_13_cg/peer-to-peer-client-support.pdf
  https://arista.my.site.com/AristaCommunity/s/article/Managing-Inter-Client-Communication-on-WiFi-Access-Points

### A.2 The student page lives on a plain-HTTP LAN origin — with hard consequences

- `getUserMedia` (in-page camera scanner) exists **only in secure contexts**:
  HTTPS, `file://`, or `localhost`/`127.0.0.1`. A page served from
  `http://192.168.x.x` has **no `navigator.mediaDevices`** — an in-app camera
  scanner on a LAN-IP page is impossible (MDN, below). This is survivable by
  design: the student's **native camera** performs the scan (that is how the QR
  gets opened), and the local page only confirms presence — no camera needed.
  https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
  https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts
- **Geolocation is also secure-context-only** (MDN Geolocation API): an
  HTTP-LAN student page **cannot** request GPS position. The GPS anti-relay
  layer (separate research ticket) is therefore unavailable under Option A
  unless the local server presents a browser-trusted HTTPS origin, which a
  mass of student phones will not trust. The protection-stack decision must
  treat "GPS layer" and "local HTTP channel" as coupled, near-mutually-exclusive
  choices.
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation
- **Service workers are secure-context-only** too: no PWA install/cache from a
  LAN-IP origin. The student page must work as a plain web page (the current
  build's core logic is plain web code; IndexedDB is available on HTTP origins
  for what little the student page needs to persist — in practice the
  confirmation flow needs almost no persistence).
  https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register
- **Origin mismatch trap:** a student who opens the *installed* PWA from its
  HTTPS origin (GitHub Pages) while sitting on the TA's LAN **cannot** fetch
  `http://<lan-ip>` — browsers block HTTPS→HTTP fetches as mixed content
  (MDN, below). So under Option A the projected code must point at the locally
  served page itself; the installed PWA must not be the thing talking to the
  LAN server. Two origins, one job each: installed PWA = Student Pass / TA-scan
  fallback; local page = screen check-in confirmation.
  https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content
- The **TA dashboard is unaffected**: served at `http://localhost` it *is* a
  secure context, so the existing TA camera scanner keeps working on the same
  laptop that hosts the server.

### A.3 Join friction and failure modes (Option A)

- Students join the TA network once per lecture hall/session: press the SSID +
  password shown next to the projected code (or scan a second, static
  join-the-network QR — a build-ticket detail, not a research blocker).
- Failure modes to prototype around: students joining the wrong SSID; the
  server process dying / laptop sleeping mid-lecture; phone browsers cached an
  old token page; 100 clients hammering association + DHCP at once (the
  rehearsal must include the burst, not one phone).
- Recent iOS/Android "local network" privacy prompts may appear when a browser
  first talks to a LAN address — **unverified for current Safari/Chrome
  versions; must be observed in the prototype**, not assumed either way.

### A.4 Verdict on A

Feasible and the only option meeting all settled constraints (offline, live,
records reach the TA inside the session, browser-only) — **conditional** on
two in-hall prototype gates: **(G-A)** the chosen AP sustains ~100 associated
clients submitting within the session window; **(G-B)** the native-camera →
local-page → submit flow lands records in the TA session, including token
grace under load. Built-in Windows/Android/iPhone hotspots fail G-A on
published limits; a TA travel router or a reachable hall WLAN is the realistic
AP. Rogue-AP / hall network policy is a real-world gate the prototype must
check with the venue, not just the technology.

---

## Option B — deferred sync (record offline on the phone, sync later)

Shape: the student's already-installed PWA (cached service worker — requires
having opened the app online at least once, which is today's usage model)
opens from the projected code's deep link, captures the live token as proof,
stores the check-in in the phone's IndexedDB, and syncs it later.

- **Where does it sync to?** With no backend there is nowhere: records stay on
  100 phones. Deferred sync therefore *requires* a receiver — a cloud backend
  (new infrastructure: hosting, an anonymous-but-authenticated-by-session-token
  write endpoint, and student names/IDs stored off-device, with the privacy
  and retention questions that follow) or a later rendezvous with the TA
  device, which is operationally absurd for 100 students. Choosing B is
  choosing to build/operate a backend.
- **Absence cannot be finalised at lecture time.** A Roster session's Absent
  list is only true after the sync deadline passes; students who clear app
  data, use a browser that evicts storage, or never come back online become
  false absents. The TA export is delayed by however long the tail takes.
- **No live view.** The TA watches nothing arrive during the lecture — this
  breaks the settled live-screen expectation (count/names while check-in runs).
- **Proof decays.** The scan-moment token was captured in good faith by the
  phone at scan time, but by sync time the only witness is the student's own
  device storage and clock; tampering resistance is weaker than server-arrival
  validation under Option A.
- What B genuinely offers: works on any network the student eventually gets,
  no AP capacity gate, no hall policy issue. As a **fallback layer** for phones
  that fail to join the local network it is coherent; as the *primary* channel
  it violates two settled constraints (live TA view; fully-offline finality).

**Verdict on B:** viable only by accepting a backend and delayed finalisation.
Not a silent substitute if Option A's gates fail — that trade must come back
to the user explicitly.

---

## Option C — other offline transports: rejected on browser reality

- **Bluetooth LE via Web Bluetooth:** MDN lists the API as limited-availability
  experimental, secure-context-only, and the compatibility table shows
  **Safari (iOS/macOS) and Firefox do not support it** — Chromium-family only.
  A student population containing iPhones cannot be served; the advertising
  side (student phones broadcasting) is even narrower (Chromium/Android).
  https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getAvailability
- **Wi-Fi Direct / mDNS / DNS-SD discovery from a browser page:** no web APIs
  exist for these; unreachable from a PWA.
- **NFC / Web NFC:** Chromium/Android only, secure-context, and tap-range —
  100 students tapping toward one device recreates the walking problem.
- **Acoustic (sound) channels:** no standard browser channel, hall noise,
  negligible throughput. Not serious at this scale.
- **Reverse QR (student shows a personal code, TA scans):** that is today's
  Student Pass flow — kept as fallback, but 100 sequential scans are the
  original problem this map exists to remove.

---

## Comparison table

| Criterion | A: local network (TA server) | B: deferred sync | C: BLE etc. |
|---|---|---|---|
| Offline at lecture time | Yes — no WAN involved | Yes at scan; no at finalisation | Yes |
| Records reach TA during session | Yes | **No** | Partial (platform gaps) |
| Live TA view | Yes | **No** | Unreliable |
| Browser coverage | All (native camera + plain page) | All with cached PWA | **No iOS Safari/Firefox** |
| 100-client gate | AP capacity (built-in hotspots FAIL; travel router / hall WLAN to prove) | Sync tail (no burst limit) | Scan/advertising duty cycle |
| New infrastructure | Tiny local server on TA laptop (+AP decision) | **Cloud backend to operate** | — |
| Student-page powers | No camera/geolocation/SW (HTTP LAN origin) | Full PWA powers (HTTPS origin) | Secure-context + Chromium only |
| Absent final at lecture end | Yes | **No — after sync deadline** | Yes where it works |

---

## Recommendation for the follow-up ticket ("Decide the offline data channel")

Adopt **Option A (TA-hosted local server)** as the direction, gated on two
in-hall prototypes before build commitment:

- **G-A (capacity):** the access point the TA will actually use (travel router
  or hall WLAN) associating ~100 phones and absorbing the submission burst
  inside a lecture-start window, in the real hall RF environment.
- **G-B (reachability + origin flow):** hall-Wi-Fi variant only — a student
  phone on the hall SSID can open the TA laptop's LAN page (tests client
  isolation); plus the native-camera → HTTP-LAN confirm page → TA session
  landing, including token arrival grace under load, observed on iOS Safari
  and Android Chrome (local-network permission prompts included).

Accepted costs to record in the decision: TA laptop runs the server and stays
awake/foreground; students join a lecture network once; student page has no
camera/geolocation/service-worker powers (so the GPS layer, if wanted at all,
needs the protection-stack ticket to reconcile it — likely a later/flag-only
feature on a different origin, or dropped); a phone that cannot join falls
back to manual exception entry or TA-scan, never blocks the room.

If G-A/G-B fail in the real hall, the remaining direction is B — and the
decision ticket must surface the backend + delayed-finality trade to the user
as an explicit constraint change, not absorb it silently.

## Residual risks / fog for the map

- Venue policy on personal routers/APs and 2.4 GHz congestion in the hall.
- Actual TA hardware (laptop model, OS hotspot quirks, whether the projector
  machine can run the server while presenting).
- iOS/Android local-network permission behaviour for browser-origin LAN pages
  in current versions (prototype observation needed).
- Token-grace sizing under burst latency (protection-stack ticket owns the
  number; G-B produces the measurements).
- Students with phones that refuse the lecture network (captive-portal
  hangovers, private-DNS/VPN apps) — exception path exists by design; its
  load in practice is a prototype measurement.

## Sources

- MDN, `getUserMedia` — secure-context requirement:
  https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- MDN, Secure contexts: https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts
- MDN, Geolocation API — secure context:
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation
- MDN, ServiceWorkerContainer.register — secure context:
  https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register
- MDN, Mixed content: https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content
- MDN, Bluetooth `getAvailability()` — limited availability, secure context, compatibility:
  https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getAvailability
- Windows 11 Mobile Hotspot 8-device ceiling (secondary, concordant):
  https://connectify.me/blog/virtual-router/windows-hotspot-device-limit ,
  https://windowsforum.com/news/windows-11-mobile-hotspot-vs-ics-choose-wi-fi-or-ethernet-sharing.441380
- Android hotspot maximum connections ~10 (carrier device doc example):
  https://verizon.com/support/knowledge-base-234273
- Apple, Personal Hotspot device count depends on carrier/model:
  https://support.apple.com/en-us/111785
- Cisco, peer-to-peer blocking on WLAN:
  https://cisco.com/en/us/td/docs/wireless/controller/9800/17-13/config-guide/b_wl_17_13_cg/peer-to-peer-client-support.pdf
- Arista, inter-client communication / isolation:
  https://arista.my.site.com/AristaCommunity/s/article/Managing-Inter-Client-Communication-on-WiFi-Access-Points
- Android source, Wi-Fi hotspot (Soft AP) overview:
  https://source.android.com/docs/core/connect/wifi-softap
- Repo baseline: `src/types/qr.ts`, `src/state/useAttendanceSession.ts`,
  `src/services/storage/repository.ts`, `package.json`.

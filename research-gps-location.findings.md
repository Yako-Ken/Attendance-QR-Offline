# Research findings — GPS position at check-in as an anti-relay layer

## Question

> Can asking the student phone for its GPS position at check-in time work as an
> anti-relay layer against attendance fraud — and at what granularity?

Context assumed (from the ticket): an offline-first university QR attendance
PWA (React + Vite, static GitHub Pages deploy, no backend). A Screen Check-in
Code rotates every 5 seconds on a lecture projector; ~100 students scan it with
their own phones and confirm presence. The 5 s rotation stops delayed screenshot
sharing but not a live relay (filming/streaming the screen to an absent student
inside the window). Candidate extra layer: the student phone reports its GPS
position at check-in; the system checks it is plausibly inside the campus/hall.

Evidence discipline: primary sources first (MDN / W3C Geolocation, Apple and
Android developer documentation, GPS.gov, Chrome DevTools docs, peer-reviewed
indoor-GNSS studies). Numbers that are not in a source are labelled **ESTIMATE**.

Date of research: 2026-12-19 (system date in this environment).

---

## Verdict (up front)

**Viable now — only as a soft, coarse, campus-area sanity signal. Not viable as
a hard gate, and not viable at building/room granularity indoors.**

- **Viable now (soft layer):** a one-shot browser geolocation fix at check-in,
  judged against an *expanded* campus area using the reported accuracy radius
  (three-state: consistent / unproven / clearly elsewhere), pre-granted at
  enrollment rather than in the check-in burst, and used to *flag for lecturer
  review* — never as the sole reason to refuse attendance. This raises the cost
  of a casual live relay (the absent student now has to actively fake a
  location instead of just watching a stream) without falsely rejecting honest
  students indoors.
- **Not viable now (hard layer):** rejecting check-in because the fix falls
  outside a tight building radius / strict campus polygon. Indoor error,
  iOS/Android "approximate location" grants, permission denial, timeouts and
  no-GPS devices would produce false rejections at an unacceptable rate
  (evidence below), and a hard client-side check in a no-backend PWA is
  trivially bypassed by a motivated student.
- **Later (only if a hard guarantee is required):** a hard anti-relay guarantee
  needs something a browser PWA cannot provide — e.g. a native app that can
  detect mock locations on Android, platform attestation, and a server to
  verify against. That is a different product decision, not a PWA tweak.

Granularity summary:

| Granularity | Feasible from a browser? | Why |
|---|---|---|
| Country / city sanity ("not abroad / not in another city") | Yes, soft | Even iOS reduced-accuracy fixes are usually within 1–20 km and preserve city (Apple, below); GPS city-level fixes easily separate "another city" from campus in most cases. |
| Campus area (expanded polygon + accuracy buffer) | Yes, soft / flag-only | Indoor fused-fix errors are typically tens of metres, occasionally worse; a generous buffer absorbs most honest error while still catching a relay from home/another district. |
| Specific building radius (e.g. ≤30–50 m from hall centre) | **No (hard)** | Deep-indoor fixes routinely err by tens of metres and sometimes more; approximate-location grants are kilometres off. False rejects guaranteed. |
| Room / seat level | **No** | orders of magnitude beyond what indoor GNSS + browser APIs deliver. |

---

## 1. Indoor GPS accuracy in lecture halls

### What a fix outdoors guarantees vs indoors

- The U.S. GPS Standard Positioning Service performance (GPS.gov, 2024 metrics)
  is ≤8 m horizontal error at 95% global average, ≤15 m at the worst site —
  for the satellite service under normal (open-sky) conditions, not for a phone
  inside a concrete lecture hall.
  https://www.gps.gov/gps-performance
- A browser/phone fix is not raw GPS: the user agent "will use the best
  available functionality on the device" (GPS, Wi-Fi, cell), and
  `enableHighAccuracy: true` asks for the best result at the cost of slower
  responses and more power (MDN).
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
- Android's fused provider distinguishes coarse levels explicitly:
  `PRIORITY_BALANCED_POWER_ACCURACY` ≈ 100 m ("city block", Wi-Fi/cell),
  `PRIORITY_LOW_POWER` ≈ 10 km ("city level"), `PRIORITY_HIGH_ACCURACY` =
  most precise possible, more likely to use GPS. Even Google's own framing
  treats ~100 m as the normal non-GPS accuracy class.
  https://developer.android.com/develop/sensors-and-location/location/change-location-settings

### Measured indoor performance (the load-bearing evidence)

- **Aarhus indoor measurement campaign** (multiple building types incl.
  schools/malls): indoor GPS availability was good in many buildings, with
  RMS accuracy **below 5 m in wooden buildings and below 10 m in most brick
  and concrete buildings** investigated — but lower accuracy was linked to low
  signal-to-noise ratio, multipath and poor satellite geometry, performance
  depended heavily on local properties (walls, floors, surrounding buildings),
  and **embedded phone receivers provided lower availability and accuracy**
  than the state-of-the-art receivers used.
  https://pure.au.dk/ws/portalfiles/portal/19694179/pervasive2010demo.pdf
- **Shopping-mall study** (steel-reinforced concrete, GPS tracked through up
  to two layers): aggregated median error ≈9.7 m (hot start), ≈12.9 m (cold
  start), and errors "can be expected to not exceed ~14 m at median confidence
  even for difficult locations" — but with large variance, signal loss/
  reacquisition jumps, and fixes sometimes taking minutes after a (re)start.
  Median figures hide the tail that matters for a hard gate.
  https://pure.au.dk/ws/files/20039647/ion2009.pdf
- **MobiCom 2024 lecture-room/office study (current phones, no assistance
  infrastructure):** without special aid, average indoor GNSS error in a
  lecture room was **7.25 m / 19.3 m / 6.82 m** by seating region (nearer/
  farther from windows), and in an office floor error degraded from ~2.3 m
  near windows to **17.8 m, 38.1 m, and 64.2 m** with distance from windows —
  i.e. deep-interior seats in a real hall are exactly the bad case.
  https://doi.org/10.1109/wpnc.2009.4907798 is the older ray-tracing analysis;
  the lecture-room numbers are from:
  https://doi.org/10.1145/3636534.3690702 (GPMS, MobiCom 2024)
- Root cause is structural: indoor GNSS suffers signal attenuation (up to
  ~30 dB reported) plus multipath reflections causing fading and "considerable
  measurement errors" (University of Calgary, ION GNSS 2012).
  https://plan.geomatics.ucalgary.az/papers/ion%20gnss12_sadrieh_sep12.pdf
  (URL as retrieved: https://plan.geomatics.ucalgary.ca/papers/ion%20gnss12_sadrieh_sep12.pdf)

### The accuracy radius itself is soft

`coords.accuracy` is a **68% confidence** radius (1 standard deviation), in
metres (MDN GeolocationCoordinates.accuracy; same definition in Android's
`Location.getAccuracy()`).
https://developer.mozilla.org/en-US/docs/Web/API/GeolocationCoordinates/accuracy
https://developer.android.com/reference/android/location/Location#isMock()

Consequences for geofence logic (**ESTIMATE** reasoning from the 68%
definition, not a measured study):

- Even with a perfectly honest fix, ~32% of fixes fall *outside* the reported
  circle. A strict "point inside polygon" test therefore false-rejects a
  large minority near any boundary.
- Correct logic is circle-vs-area overlap: PASS only if the accuracy circle
  lies inside the (expanded) campus area; FAIL-for-review only if the circle
  lies entirely outside it by a margin; everything in between is UNPROVEN.
- Realistic planning figure for a deep lecture hall: expect honest fixes to
  scatter over **tens of metres**, occasionally **50–100 m+**, and sometimes
  to time out entirely (**ESTIMATE**, synthesised from the studies above; the
  actual halls must be surveyed — see follow-up decisions).

### Wi-Fi / cell fallbacks and their accuracy

- Fused providers blend GPS with Wi-Fi access points, cell towers and sensors
  specifically to help "in areas where GPS aren't available or obscured, like
  indoors" (Google support, Location Accuracy).
  https://support.google.com/android/answer/15157297
- But the coarse classes above (~100 m balanced, ~10 km low-power) show what
  those fallbacks deliver when GPS is weak. Wi-Fi RTT ranging can reach 1–2 m
  but requires RTT-capable access points and a native API — not something a
  browser page can invoke.
  https://developer.android.com/develop/connectivity/wifi/wifi-rtt
- **Building-level vs campus-level conclusion:** campus-level (hundreds of
  metres of slack) is compatible with indoor error; building-level (tens of
  metres) is not, as a hard rule, indoors.

---

## 2. Permission prompt: friction, denial, HTTPS, iOS Safari

### Secure context (HTTPS) — satisfied by GitHub Pages, not by LAN testing

- Geolocation is exposed **only in secure contexts (HTTPS)** in supporting
  browsers, and may additionally be blocked by the `geolocation`
  Permissions-Policy (MDN, on both the API overview and `getCurrentPosition`).
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
- A secure context is, to first approximation, HTTPS delivery or loopback
  (`https://…`, `http://localhost`, `file://`); plain `http://` on a LAN
  address is **not** secure (MDN Secure Contexts).
  https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts

Implication: the production static GitHub Pages deployment (HTTPS) satisfies
the requirement, but demos/tests served over `http://192.168.x.x` from a
lecturer's laptop/phone hotspot will silently lose geolocation. Field testing
must use the real HTTPS origin (or localhost + tunnelling).

### The prompt itself

- Users "must grant explicit permission via a prompt" when
  `getCurrentPosition()`/`watchPosition()` is called, unless the state is
  already `granted` or `denied`; how long a grant lasts depends on the user
  agent (time-based, session-based, or permanent), and state is queryable via
  the Permissions API as `granted` / `denied` / `prompt`.
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API
- The W3C spec likewise stresses express permission, urges user agents to
  limit default lifetime to a single browsing session, and notes a second
  OS-level permission layer can still deny location even if the browser-level
  grant exists.
  https://www.w3.org/TR/geolocation/

### Friction in a 100-student burst (**ESTIMATE** — no primary study of this exact burst exists)

- **Network/GPS side:** each phone obtains its own fix independently and in
  parallel; there is no shared server/GNSS contention in a no-backend design.
  100 simultaneous one-shot fixes are not, in themselves, a bottleneck.
  (**ESTIMATE** — reasoned from the architecture: satellite reception is
  receive-only per device.)
- **Human side:** the cost is the first-grant prompt + waiting for a fix,
  landing on every student at the same moment, mid-burst, with a code that
  rotates every 5 s. A realistic per-student overhead is tens of seconds on
  first-ever use (**ESTIMATE**). If permission is requested *at check-in
  time*, the lecturer must hold the check-in window open far longer than 5 s
  and accept codes from earlier rotations — widening the very replay window
  the rotation exists to close.
- **Mitigation (design recommendation):** ask for location permission once,
  at enrollment/first-open (with a plain-language explanation of why), days
  before any lecture. Check-in then becomes a silent one-shot fix for
  returning students. This converts the burst problem into a one-time,
  supervised setup problem.

### Denial and failure handling

MDN `GeolocationPositionError` codes:
https://developer.mozilla.org/en-US/docs/Web/API/GeolocationPositionError

| Code | Meaning | Check-in consequence |
|---|---|---|
| 1 `PERMISSION_DENIED` | no permission (incl. Permissions-Policy block) | Cannot prove location. Must be a supported path (manual/lecturer override), not a dead end. |
| 2 `POSITION_UNAVAILABLE` | internal position source error (e.g. location services off, no fix indoors) | Same: unproven, not fraud. |
| 3 `TIMEOUT` | no position within `timeout` | Long indoors (below). A short timeout manufactures false "absent" results. |

Denial is also a legitimate privacy choice, not evidence of fraud. Any design
that makes denial = absent will punish honest students and create disputes
the lecturer cannot adjudicate from the data alone.

### iOS Safari specifics (load-bearing)

- iOS has two gates: OS Location Services for Safari Websites, and a per-site
  browser prompt; granting the browser access does not equal the OS granting
  the *site* precise data.
  https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/WKGeolocationProviderIOS.mm
  (WebKit iOS geolocation provider: CoreLocation authorisation is requested
  per frame origin before any fix is served.)
- **Precise vs Approximate:** on iOS 14+, users can turn Precise Location off
  for an app/site and share only approximate location; Apple Support describes
  this as an explicit per-app choice.
  https://support.apple.com/guide/iphone/control-the-location-information-you-share-iph3dd5f9be/ios
  https://support.apple.com/en-us/102647
- Apple's own numbers for reduced accuracy: the approximate location
  "preserves the user's country or region, typically preserves the city, and
  is **usually within 1–20 kilometers** of the actual location", reduced "in
  both space and time", updating "at most a few times per hour"
  (`kCLLocationAccuracyReduced`).
  https://developer.apple.com/documentation/corelocation/kcllocationaccuracyreduced
- WebKit is actively changing the iOS prompt to offer Approximate vs Precise
  choices explicitly (merged change describing Allow Approximate / Allow
  Precise alerts and remembered answers), so behaviour here is still moving
  across iOS versions — do not hard-code assumptions about it.
  https://github.com/WebKit/WebKit/pull/85288
- Android 12+ has the analogous coarse/approximate choice: the user may force
  coarse location (obfuscated, approximate area, throttled) even if the app
  requested fine location (FusedLocationProviderClient docs).
  https://developers.google.com/android/reference/com/google/android/gms/location/FusedLocationProviderClient

**Practical consequence:** a substantial minority of students may present a
fix whose *honest* accuracy radius is kilometres (iOS approximate) or ~100 m–
3 km² area (Android coarse). The reported `accuracy` value is the only signal
the web app gets to distinguish these cases — geofence decisions must be
accuracy-aware, or approximate-grant students will be systematically failed
for exercising a privacy toggle.

---

## 3. Does position work fully offline? Time-to-first-fix and battery

### What needs a network and what doesn't

- Satellite positioning itself needs no network: the receiver computes
  position from broadcast satellite signals. Network assistance (A-GPS)
  exists to speed acquisition by delivering ephemeris/almanac/time data over
  Wi-Fi/cellular instead of decoding them from the slow satellite broadcast.
- The broadcast bottleneck is real: GPS L1 C/A navigation frames last 30 s
  (1500 bits at 50 bps) and a cold-start receiver must track each satellite
  for about half a minute to decode its ephemeris; almanacs spread over
  2.5–12.5 minutes (GNSS-SDR technical summary of the signal spec).
  https://gnss-sdr.org/supl-lpp
- Typical time-to-first-fix (TTFF) classes (secondary synthesis, labelled as
  such): hot start (recent ephemeris) ≈ seconds; warm start ≈ tens of
  seconds; cold start ≈ 30 s to several minutes standalone, cut to seconds
  with A-GPS — and offline/indoor conditions push toward the slow end.
  https://ignion.io/blog/time-to-first-fix-ttff
  https://webiano.digital/knowledge-base/mobile/mobile-hardware/assisted-gps
- Android's own docs warn location updates "may be somewhat faster or slower…
  or there may be no updates at all (if the device has no connectivity, for
  example)" when optimising for battery — i.e. no-network is an expected
  degraded case for fused updates, not an edge case.
  https://developer.android.com/develop/sensors-and-location/location/change-location-settings
- Wi-Fi/cell fused positioning depends on mapping observed access points /
  cell IDs to known coordinates, which on Android/iOS is a network-backed
  location service (Google Location Accuracy "periodically collects
  information about the locations of wireless signals… to crowdsource
  location estimates"; with it off, only GPS + sensors are used and "it
  becomes harder" indoors).
  https://support.google.com/android/answer/15157297

### Offline-first PWA implications (**ESTIMATE** synthesis)

- **GPS-only fix offline: works, but slower and weaker indoors.** (**ESTIMATE**
  from the TTFF/A-GPS evidence above.) A phone that has been moving/used
  recently likely holds recent ephemeris (hot/warm start, seconds); a phone
  off for days, or newly arrived, may need 30 s–minutes — inside a concrete
  hall, possibly never (→ `TIMEOUT`/`POSITION_UNAVAILABLE`).
- **Wi-Fi/cell indoor fallback offline: largely lost.** Without network
  lookups the fused provider falls back toward GPS/sensors, which is weakest
  exactly where the check happens (deep indoors). Expect *more* timeouts and
  larger accuracy radii in a no-signal hall than in a campus-with-bars demo.
- **Cached positions are a trap:** `maximumAge` permits returning a cached
  fix. With `maximumAge > 0` an absent student at home could present this
  morning's campus fix. Any anti-relay use must set `maximumAge: 0` (force a
  fresh attempt) and check the fix `timestamp` for freshness — accepting the
  longer wait that implies.
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
- **Battery:** MDN warns `enableHighAccuracy: true` "can result in slower
  response times or increased power consumption (with a GPS chip on a mobile
  device for example)".
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
  A single one-shot fix per lecture is a negligible battery cost (**ESTIMATE**);
  continuous `watchPosition` polling during a lecture would not be. Use
  one-shot only.

---

## 4. Mock-location / spoofing exposure from a browser context

This is where the layer's ceiling is set.

- **The spec itself disclaims trust:** the W3C Geolocation spec states common
  sources include GPS "and location inferred from network signals such as IP
  address, RFID, WiFi and Bluetooth MAC addresses, and GSM/CDMA cell IDs, as
  well as user input", and "**no guarantee is given that the API returns the
  device's actual location**".
  https://www.w3.org/TR/geolocation/
- **The web API exposes no mock flag.** Native Android can identify faked
  fixes: `Location.isMock()` "Returns true if this location is marked as a
  mock location… Applications… should use this API" to distinguish the real
  position from "a fake location coming from another application or the
  user" — and Android explicitly allows apps to submit mock locations through
  `LocationManager`.
  https://developer.android.com/reference/android/location/Location#isMock()
  The browser `GeolocationCoordinates` object (latitude, longitude, accuracy,
  altitude, heading, speed — MDN interface list) has **no equivalent field**.
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API
  A PWA therefore *cannot* ask "is this fix mocked?" the way a native Android
  app can. (**Load-bearing asymmetry.**)
- **Spoofing a browser fix is a documented, mainstream capability:**
  - Chrome DevTools' Sensors panel lets any user "Override geolocation" with
    preset or **custom longitude/latitude coordinates** (Google's own docs).
    https://developer.chrome.com/docs/devtools/sensors
  - Widely distributed browser extensions rewrite the coordinates reported
    through the browser geolocation API to arbitrary chosen values with
    tunable accuracy, no root/jailbreak required (Chrome Web Store listings,
    e.g. "Geolocation Spoofing - Mock GPS": "websites that use the browser
    geolocation API will receive the coordinates you set").
    https://chromewebstore.google.com/detail/geolocation-spoofing-mock/iaabgkddomdcadbckjlbokelincmocjd
  - On Android, a mock-location app (developer options) feeds chosen
    coordinates into the system location provider, whence browsers/apps read
    them. (Mechanism per Android's mock-location API above; app-level
    instructions are commodity knowledge in the store listings.)
- **Client-side-only enforcement in a no-backend PWA is worse:** with no
  server, the check runs (and its verdict is recorded) on the student's own
  device, on data the device itself supplies. A motivated student does not
  even need a spoofer app — patching the page's JavaScript or submitting
  hand-written coordinates to the local record defeats a purely client-side
  check. (Reasoned from the architecture; no citation needed as it is a
  property of where the code runs, cf. the spec's no-guarantee statement.)
- **What can still be detected (weak heuristics, not proof):**
  - Implausible accuracy (e.g. exactly 0–5 m deep indoors, repeatedly),
    identical coordinates across many "different" students, a fix exactly on
    the campus centroid, timestamps inconsistent with the check-in moment,
    impossible travel between lectures. These can *flag* for review; none
    proves fraud, and honest fused indoor fixes can look odd too. (**ESTIMATE**
    / design judgement — no primary source validates these heuristics; treat
    as review signals only.)
- **Device relay defeats GPS entirely:** if the absent student's *phone* (or
  logged-in session) is physically in the hall — left with a friend — every
  location check passes honestly. GPS proves "the device was near campus",
  never "the enrolled student was in the seat". Credential/session sharing is
  likewise untouched by location.
- **Threat-model conclusion:** GPS raises the bar from *passive relay*
  (watch a stream, type the code) to *active spoofing* (install a spoofer or
  mock-location app and set campus coordinates). That deters casual fraud and
  creates *some* review signals, but a motivated student defeats it in
  minutes. It must not be represented as proof of presence.

---

## 5. Recommendation: granularity and decision rule

Recommended rule (design proposal, to be confirmed by field survey):

1. One-shot fix at check-in: `enableHighAccuracy: true`, `maximumAge: 0`,
   generous `timeout` (tens of seconds; the check-in *window*, not the 5 s
   code rotation, must accommodate this — see follow-up decisions).
2. Record: latitude/longitude, `accuracy` (m), fix timestamp, error code if
   any. Prefer storing a campus-consistent *verdict + accuracy bucket* over
   raw coordinates (data minimisation — decision for the grilling ticket).
3. Three-state verdict against an **expanded campus polygon** (campus boundary
   buffered by a margin; **ESTIMATE**: start with a few hundred metres of
   slack, then tune from a real in-hall survey of the actual buildings):
   - **CONSISTENT:** accuracy circle inside the expanded campus area.
   - **UNPROVEN:** circle overlaps the campus area, or `accuracy` is large
     (e.g. iOS approximate 1–20 km), or permission denied / unavailable /
     timeout. → attendance stands; optionally queued for lecturer spot-check.
   - **CLEARLY ELSEWHERE (flag only):** small accuracy circle lying entirely
     outside the expanded campus by a clear margin (e.g. >1 km, and accuracy
     small enough to trust, e.g. ≲100–200 m — **ESTIMATE** thresholds).
     → attendance stands pending lecturer review; never auto-reject.
4. Never use the verdict alone to mark absent. Its job is to catch the easy
   live-relay case (absent student at home, honest phone, clearly elsewhere)
   and to give the lecturer a short review list — replacing "trust everyone"
   with "trust, plus check the obvious anomalies".

Why not a tighter rule: §1 (indoor error tail), §2 (approximate grants,
denial, timeouts) and §4 (spoofability, no mock flag on web) each independently
break a hard building-level gate; together they make false rejections of
honest students a certainty rather than a risk.

---

## 6. Residual risks

1. **Motivated spoofing** (DevTools/extension/mock-location/client patching)
   — undetectable in principle from a browser; GPS is a deterrent, not proof.
2. **Device/session relay** — absent student's phone or login physically in
   the hall passes every location check honestly.
3. **False flags on honest students** — deep-indoor error tails, stale cached
   fixes if `maximumAge` is mishandled, iOS/Android approximate grants,
   location-services-off phones, Wi-Fi-only tablets with coarse/no GPS.
4. **Permission fatigue / refusal** — students who deny location (privacy or
   confusion) must have a working manual path or attendance becomes
   system-dependent on a browser prompt.
5. **Offline degradation** — in a no-signal hall, expect more timeouts and
   larger radii than any desk test suggests; A-GPS and Wi-Fi positioning are
   network-assisted.
6. **Privacy / retention** — storing precise student coordinates (even briefly)
   creates sensitive-data obligations; purpose limitation, retention and
   deletion must be decided before collection, not after.
7. **Platform drift** — iOS Safari precise/approximate prompting is actively
   changing (WebKit, §2); a rule tuned to one iOS version may misjudge the
   next. Accuracy-aware logic (§5) is the mitigation.
8. **Arms-race signalling** — publishing exact thresholds/rules lets spoofers
   aim just inside them; keep review criteria partly lecturer-side.

---

## 7. What the follow-up grilling ticket ("Lock the anti-fraud protection stack") must decide

1. **Hard vs soft:** is GPS ever allowed to *block* attendance, or is it
   flag-for-review only? (This research recommends flag-only; the ticket must
   own the false-reject consequences if it chooses hard.)
2. **Granularity & geometry:** campus polygon source, buffer margin, minimum
   trusted accuracy, "clearly elsewhere" distance — and the field survey of
   the actual lecture halls (deep seats, basements, reinforced concrete)
   whose measured error distribution sets these numbers. No desk research
   substitutes for this survey.
3. **Check-in window vs code rotation:** how long a fix may take (timeout),
   and how long ago a 5 s code may be and still count — the direct trade-off
   between GPS latency and replay window.
4. **Pre-grant design:** when/where permission is first requested (enrollment?
   first open?), the exact explanation wording, and what happens for students
   who join mid-term or switch phones/browsers.
5. **Denied/unavailable/timeout path:** manual roll, lecturer override, audit
   trail — who can override, how overrides are recorded and reviewed.
6. **Approximate-location policy:** how iOS/Android approximate grants
   (accuracy in kilometres / ~100 m+) are graded — UNPROVEN, or does the
   lecturer prompt the student to enable Precise Location on the spot?
7. **Data minimisation & retention:** store raw coordinates or only verdict +
   accuracy bucket? How long kept, who can see flags, deletion schedule.
   (Legal review for student-location data is outside this ticket's evidence
   but must be scheduled.)
8. **Threat model sign-off:** explicitly accept that GPS stops casual relays
   only, and decide what (if anything) addresses motivated spoofing and
   device relay (native app + attestation? spot checks? seating photos?) —
   or accept those residuals in writing.
9. **Fallback equity:** students without GPS phones, location off, or using
   browsers/OS versions without precise geolocation — guaranteed equivalent
   path to attendance.
10. **Metrics & review loop:** flag rate, override rate, dispute rate per
    lecture; thresholds for tuning buffers; periodic re-survey as iOS/Android
    prompting changes.

---

## Sources

Primary / vendor / standards:

- MDN Geolocation API — secure context, explicit permission, lifetimes:
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API
- MDN `getCurrentPosition()` — HTTPS, Permissions-Policy, `enableHighAccuracy`
  cost, `maximumAge`/`timeout` semantics:
  https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
- MDN `GeolocationCoordinates.accuracy` — 68% confidence radius:
  https://developer.mozilla.org/en-US/docs/Web/API/GeolocationCoordinates/accuracy
- MDN `GeolocationPositionError` — codes 1/2/3:
  https://developer.mozilla.org/en-US/docs/Web/API/GeolocationPositionError
- MDN Secure Contexts — HTTPS/localhost/file only:
  https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts
- W3C Geolocation spec — express permission; "no guarantee… actual location":
  https://www.w3.org/TR/geolocation/
- GPS.gov GPS Performance (2024 SPS metrics, ≤8 m / ≤15 m 95%):
  https://www.gps.gov/gps-performance
- Android Developers — location request priorities (~100 m balanced, ~10 km
  low-power), no-connectivity degradation:
  https://developer.android.com/develop/sensors-and-location/location/change-location-settings
- Android Developers — `Location.isMock()` / mock locations API; `getAccuracy()` 68%:
  https://developer.android.com/reference/android/location/Location#isMock()
- Android Developers — Wi-Fi RTT 1–2 m (native only, needs RTT APs):
  https://developer.android.com/develop/connectivity/wifi/wifi-rtt
- Google Support — Location Accuracy uses Wi-Fi/cell/GPS/sensors, helps indoors:
  https://support.google.com/android/answer/15157297
- Google Play services — coarse permission obfuscation/throttling (Android 12+):
  https://developers.google.com/android/reference/com/google/android/gms/location/FusedLocationProviderClient
- Apple Support — Precise Location on/off per app:
  https://support.apple.com/guide/iphone/control-the-location-information-you-share-iph3dd5f9be/ios
  https://support.apple.com/en-us/102647
- Apple Developer — `kCLLocationAccuracyReduced`: usually within 1–20 km,
  updated a few times per hour:
  https://developer.apple.com/documentation/corelocation/kcllocationaccuracyreduced
- WebKit — iOS geolocation provider (per-origin CoreLocation authorisation):
  https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/WKGeolocationProviderIOS.mm
- WebKit PR — iOS approximate/precise prompt changes (evolving behaviour):
  https://github.com/WebKit/WebKit/pull/85288
- Chrome DevTools — Sensors panel geolocation override (custom lat/lng):
  https://developer.chrome.com/docs/devtools/sensors
- GNSS-SDR — 30 s navigation frames, cold-start decoding cost:
  https://gnss-sdr.org/supl-lpp

Studies / secondary (labelled where used):

- Aarhus indoor GPS measurement campaign (Pervasive 2010 demo paper):
  https://pure.au.dk/ws/portalfiles/portal/19694179/pervasive2010demo.pdf
- Indoor GPS in a concrete shopping mall (ION 2009):
  https://pure.au.dk/ws/files/20039647/ion2009.pdf
- Indoor GNSS attenuation/multipath (ION GNSS 2012):
  https://plan.geomatics.ucalgary.ca/papers/ion%20gnss12_sadrieh_sep12.pdf
- GPMS lecture-room/office errors by region (MobiCom 2024):
  https://doi.org/10.1145/3636534.3690702
- TTFF classes synthesis (Ignion, citing ESA Navipedia):
  https://ignion.io/blog/time-to-first-fix-ttff
- Browser geolocation spoofing extension (capability evidence):
  https://chromewebstore.google.com/detail/geolocation-spoofing-mock/iaabgkddomdcadbckjlbokelincmocjd

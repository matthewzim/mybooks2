# TinyShelves — App Store submission checklist

Prepared 2026-12-07 against the App Review Guidelines and App Store Connect
requirements in effect on that date. Read with `docs/PRE_RELEASE_AUDIT.md`
(backend and security) — this document covers App Review and App Store
Connect only.

Legend: 🔴 **blocker** (rejection or broken promise if skipped) · 🟠 **strongly
recommended** · ⚪ nice to have.

---

## Part 1 — What was fixed in code (this branch)

| Guideline | Problem | Fix |
|---|---|---|
| 1.2 UGC | No step where users agree to Terms that state zero tolerance for objectionable content (the most common UGC rejection). | Welcome screen now states that continuing means agreeing to the Terms (zero-tolerance wording) and Privacy Policy, with working links. Covers both "Get started" and "Skip setup". |
| 1.2 UGC | Community spine photos (other users' images) appeared in the spine picker with no way to report them or block the uploader; blocked users' photos still appeared in the picker and community browse. | Long-press (and a VoiceOver action) on another user's spine photo → Report Photo / Block Uploader. Blocked uploaders are filtered from the spine picker and community browse. Reports record the book and image path in `content_reports.details`. |
| 1.2 / 3.1.2 | Terms of Use link pointed at Apple's standard EULA, which has no UGC rules. | Points at the app's own Terms (`legal/terms-of-use.md`), which include all of Apple's minimum EULA terms. |
| 5.1.2(i) | Shelf/spine photos were sent to Google Cloud Vision (a third-party ML service) without explicit permission. | One-time consent prompt before the first upload. Declining falls back to manual entry. Consent is cleared by Reset Data / Account Deletion. |
| 2.3.1 / 3.1.2 | Premium benefits listed "No ads" (the app has no ads) and "Priority book scanning" (not implemented). | Benefits list now shows only gated features. **Also check the RevenueCat paywall copy (item B5).** |
| 5.1.1 / Privacy manifest | No app-level `PrivacyInfo.xcprivacy` declarations. | `ios.privacyManifests` in `app.json`: no tracking, the four required-reason API categories React Native uses (plus App Group UserDefaults for the widget), and collected data types that match the nutrition label below. |
| 5.1.1(ii) | Generic permission purpose strings; image-picker plugin could add a microphone string. | Specific camera/photo purpose strings; microphone explicitly disabled. |
| 2.3 | Settings showed a hard-coded "1.0.0". | Version and build read from the app config. |
| Legal | Privacy Policy and Terms were out of date: said Google Books instead of ISBNdb, described Vision as used for auto-fill only, omitted the shelf scanner, Goodreads import and AI spine art, and said shelves were private when spine photos are actually shared to the community catalog whatever the shelf setting. Also had a governing-law placeholder and was missing 2 of Apple's 10 minimum EULA terms. | Both rewritten to match the code (see Part 4). |
| CI | — | `tests/app-store.test.js` keeps these gates from going missing again (manifest, purpose strings, legal links, no placeholders in the legal docs, honest premium list, consent before OCR). |

Verification: `npm run typecheck` passes · `npm test` 54/54 pass · `npm run lint`
0 errors (11 existing hook warnings) · `expo config --type introspect` shows
the new Info.plist strings and privacy manifest.

**Not verified here:** no native build, simulator, or device run was possible
in this environment. Test the welcome-screen text, the consent prompt and the
long-press menu on a device (item B12).

---

## Part 2 — Before you submit

### A. Legal pages and URLs

- [ ] 🔴 **A1. Publish both legal documents** at exactly
  `https://matthewzim.github.io/virtual-library-legal/privacy-policy` and
  `.../terms-of-use` (as set in `constants/legal.ts`). I couldn't reach
  github.io from this environment, so I couldn't check whether the existing
  privacy page is live. Copy the **new** text from `legal/`. Then open both on
  a phone **on cellular** (not on your Wi-Fi) and check they load without a
  login. A dead link here gets the app rejected.
- [ ] 🔴 **A2. Support URL** in App Store Connect must be a **web page**, not
  `mailto:`. A simple page on the same site with your support email works.
- [ ] 🔴 **A3. Privacy Policy URL** → App Store Connect → App Privacy.
- [ ] 🔴 **A4. Terms of Use (EULA) in metadata** (3.1.2). Do one of these:
  (a) App Information → License Agreement → paste `legal/terms-of-use.md`, or
  (b) add the line `Terms of Use: https://matthewzim.github.io/virtual-library-legal/terms-of-use`
  to the end of the App Description. Doing both is safest.
- [ ] 🟠 **A5. Developer address.** Apple's minimum EULA terms ask for the
  developer's name **and address**. The Terms give your name and email. Add a
  mailing address (a P.O. box is fine) to Terms §13.8 if you have one.
- [ ] ⚪ **A6. Governing law.** Terms §12 says "the jurisdiction in which the
  developer resides". Name your state or province if you'd like it to be
  more specific.
- [ ] 🟠 **A7. DMCA agent.** For US safe harbour on user uploads, register a
  designated agent with the U.S. Copyright Office (dmca.copyright.gov, $6)
  and add the agent's details to Terms §4(e).

### B. Subscriptions (Guideline 3.1)

- [ ] 🔴 **B1. Paid Apps Agreement** is active, with tax and banking forms
  complete (Business section of App Store Connect). Without it, products
  don't load and the paywall comes up empty in review.
- [ ] 🔴 **B2. Subscription products.** In one subscription group, create
  `monthly` and `yearly` to match `PRODUCT_IDS`. Each needs a display name,
  a description, a price, and a **Review screenshot** of the paywall. Status
  must be "Ready to Submit".
- [ ] 🔴 **B3. Attach the subscriptions to the app version.** On the version
  page, under "In-App Purchases and Subscriptions", select both. A first
  subscription has to be submitted together with an app version.
- [ ] 🔴 **B4. RevenueCat:** add the products to the current Offering and
  attach them to the `Virtual Library Pro` entitlement. The production build
  needs the `appl_` public SDK key (`EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` in
  EAS production env). The app refuses to start purchases without it.
- [ ] 🔴 **B5. RevenueCat paywall content** (set in the dashboard, not in
  code). It must show:
  - the subscription name, the period, and the **full billed price as the
    most prominent price** (show any per-month equivalent smaller);
  - free-trial length and what is charged after it, if you offer a trial;
  - that the subscription auto-renews until cancelled;
  - working **Terms of Use** and **Privacy Policy** links, and **Restore
    Purchases**.

  Remove "No ads" and "Priority scanning" if they appear in the paywall
  copy, because neither exists in the app. Describe only unlimited
  bookshelves and the home-screen widget.
- [ ] 🔴 **B6. Sandbox test in TestFlight:** buy, restore on a second device,
  cancel and expire, check the widget unlocks and locks with the
  subscription, and confirm the paywall close button works.

### C. App Privacy "nutrition label" (App Store Connect → App Privacy)

Answer **"Yes, we collect data"**. None of it is used for tracking.

| Data type | Collected | Linked to user | Tracking | Purpose |
|---|---|---|---|---|
| Identifiers → **User ID** | Yes | Yes | No | App Functionality |
| User Content → **Photos or Videos** | Yes | Yes | No | App Functionality |
| User Content → **Other User Content** (shelf names, display name/username, reviews, ratings, reports) | Yes | Yes | No | App Functionality |
| Purchases → **Purchase History** | Yes | Yes | No | App Functionality |
| Everything else (Contact Info, Location, Search History, Usage Data, Diagnostics, Health, Financial, Contacts, Browsing History, Sensitive Info) | **No** | — | — | — |

Why some things are "No":
- **Search History:** book searches and OCR text are processed in real time
  and not stored, which Apple does not count as collection.
- **Name:** the app generates the display name and never asks for a real
  one. If you'd rather be conservative, also declare Contact Info → Name
  (linked, App Functionality). Either way, update `app.json` →
  `privacyManifests` to match.

- [ ] 🔴 **C1.** Enter the answers above. They must match
  `ios.privacyManifests` in `app.json`.
- [ ] 🟠 **C2.** After the first EAS build, open Xcode → Product → Archive →
  "Generate Privacy Report" (or check the archived `PrivacyInfo.xcprivacy`)
  and confirm the SDK manifests (RevenueCat, Expo, React Native) don't add
  anything the label is missing.

### D. Age rating, content rights, and regional requirements

- [ ] 🔴 **D1. Age rating questionnaire** (the updated 2025 questionnaire):
  answer **User-Generated Content: Yes**, Messaging/Chat: No,
  Advertising: No, Unrestricted web access: No, all mature themes: None.
  If the calculated rating comes out below 13+, use the higher-rating option
  to set **13+**, which matches the Terms (§1) and Privacy Policy (§12).
- [ ] 🔴 **D2. Content Rights:** answer "Yes, it contains third-party
  content" (ISBNdb covers and user uploads). Confirm your **ISBNdb plan
  allows displaying cover images in a commercial app**.
- [ ] 🔴 **D3. EU Digital Services Act trader status** (needed to be listed
  in EU storefronts). Selling subscriptions almost certainly makes you a
  **trader**: your address, phone, and email will be shown on the EU product
  page. If you don't want that, remove EU storefronts in Pricing and
  Availability.
- [ ] 🟠 **D4. Export compliance:** `ITSAppUsesNonExemptEncryption=false`
  is already set (HTTPS only), so App Store Connect won't ask. No action.

### E. Build and device requirements

- [ ] 🔴 **E1. SDK:** since April 2026, uploads must be built with Xcode 26
  / the iOS 26 SDK. Confirm the EAS `sdk-55` image in `eas.json` uses
  Xcode 26.x (shown in the build log) before you upload.
- [ ] 🔴 **E2. Decide on iPad now** (`ios.supportsTablet: true`). The built
  Info.plist allows **all four orientations on iPad**, so this portrait UI
  will rotate to landscape there. App Review tests on iPad, and a broken
  iPad layout gets rejected under 2.1/4.0. Choose one:
  - keep iPad: test every screen in landscape and Split View on an iPad,
    and upload 13" iPad screenshots; or
  - **set `supportsTablet: false` before the first release** (recommended
    unless you've tested iPad). Removing iPad support after launch is much
    harder.
- [ ] 🟠 **E3. Widget extension:** the App Group
  `group.com.matthewzimmerman.tinyshelves` must be registered on both the
  app ID and `…tinyshelves.widgets`. EAS credentials normally handle this;
  check the widget renders from a TestFlight build.
- [ ] ⚪ **E4.** `expo-dev-client` adds `NSLocalNetworkUsageDescription`
  and Bonjour keys to the Info.plist. The prompt never appears in release
  builds, but if a reviewer asks about it, it comes from the dev client.
  `NSSupportsLiveActivities` (from expo-widgets) is also harmless.

### F. Backend and operations the policies promise

The Privacy Policy and Terms make specific promises. Make sure they're true
before launch.

- [ ] 🔴 **F1. Deploy the backend** per `docs/PRE_RELEASE_AUDIT.md` §"Backend
  deployment requirements": migrations, the four Edge Functions, and the
  server secrets. Enable anonymous sign-ins and rate limiting.
- [ ] 🔴 **F2. Schedule `storage-cleanup`.** The policy says deleted photos
  are removed within 30 days. That's only true if the job runs (daily is
  fine).
- [ ] 🔴 **F3. A 24-hour moderation process.** The Terms and the in-app
  confirmation promise action within 24 hours. Right now reports just sit
  in `content_reports`. At minimum:
  - set up a Supabase **Database Webhook** (or a pg_net trigger) on
    `content_reports` INSERT that emails you;
  - write down how you'll respond: delete the offending `books.image_url`
    or shelf, and **ban** the user (Supabase Auth → user → ban, or delete
    them through `delete_my_account` run as that user).

  App Review may file a test report. Answer it.
- [ ] 🟠 **F4. Check the retention claims:** your Supabase plan's backup
  retention is ≤30 days, its log retention is ≤90 days, and your project
  region is what you expect.
- [ ] 🟠 **F5. Google Cloud:** confirm the Cloud Data Processing Addendum
  applies to your project (it's part of Google Cloud's terms by default)
  and that the Vision API key is restricted to the Vision API.
- [ ] ⚪ **F6.** On account deletion, also delete the RevenueCat customer
  (`DELETE /v1/subscribers/{app_user_id}` from an Edge Function), so the
  policy can say RevenueCat data is removed too.

### G. App Store listing (metadata, Guideline 2.3)

- [ ] 🔴 **G1. Screenshots:** a 6.9" iPhone set (1320×2868 or 1290×2796),
  plus 13" iPad (2064×2752) if you keep iPad. Show real app screens, not
  just marketing art. If a screenshot shows Premium features, say so.
- [ ] 🔴 **G2. Name, subtitle, and keywords:** no competitor or trademark
  names in the keywords (for example, don't put "Goodreads" in keywords;
  describing a "Goodreads CSV import" in the description is fine). No
  prices, "free", or "best" in the name or subtitle.
- [ ] 🔴 **G3. Description:** describe only what's in this build. Mention
  that Premium is an auto-renewing subscription and add the Terms link
  (A4).
- [ ] 🟠 **G4. Privacy "choices" URL:** optional. You can reuse the
  privacy policy URL.
- [ ] ✅ **G5. App icon:** 1024×1024 with no alpha channel. Already correct.

### H. App Review Information

- [ ] 🔴 **H1. Sign-in required: No.** Accounts are anonymous, so no demo
  account is needed.
- [ ] 🔴 **H2. Contact:** a phone number and email you'll answer during
  review.
- [ ] 🔴 **H3. Review notes.** Paste and adjust:

> TinyShelves needs no sign-in: an anonymous account is created on first
> launch. The Terms of Use (zero tolerance for objectionable content) are
> agreed to on the first screen.
>
> **Subscriptions:** Settings → "Go Premium" opens the paywall. Restore is
> in Settings → Restore Purchases and on the paywall. Premium unlocks
> unlimited bookshelves (free accounts get 3) and the home-screen widget.
>
> **User-generated content (1.2):** public shelves appear in the Community
> tab. To report or block a user, open their profile (tap a shelf owner)
> and tap ••• in the top right. To report or block the uploader of a
> community spine photo, open any book → Edit → long-press a photo in the
> Spine row. We review reports within 24 hours.
>
> **Account deletion (5.1.1(v)):** Settings → Danger Zone → Account
> Deletion.
>
> **Photo text recognition:** "Scan shelf" and spine scanning send the photo
> to Google Cloud Vision to read titles. The app asks permission first;
> declining falls back to typing.
>
> **Widget:** add the "My Bookshelf" widget from the Home Screen widget
> gallery (Premium).

- [ ] 🟠 **H4.** Make sure the Community tab has a few **public shelves with
  real spine photos** in production when you submit. Reviewers reject UGC
  features that look empty or unmoderated.

### I. Final pre-flight in TestFlight (one build, every flow)

- [ ] 🔴 **I1.** Fresh install → the welcome-screen legal links open →
  onboarding → shelf created.
- [ ] 🔴 **I2.** Scan a shelf: the consent prompt appears; "Not Now" leads
  to manual entry; "Allow" leads to books being found.
- [ ] 🔴 **I3.** Second test account: make a shelf public → from the first
  account, report and block it from the profile ••• menu; long-press a
  spine photo → Report/Block → the photo disappears.
- [ ] 🔴 **I4.** Purchase, restore, and widget (B6).
- [ ] 🔴 **I5.** Account Deletion → the app returns to onboarding with a
  fresh account, and the old shelves are gone from Community.
- [ ] 🔴 **I6.** Airplane mode on first launch: an error screen with retry
  appears, not a crash or a blank screen (2.1).
- [ ] 🟠 **I7.** Smallest supported iPhone (SE / 4.7") and largest: nothing
  is clipped, and Dynamic Type at the largest size doesn't break the
  paywall or settings.

---

## Part 3 — Guideline-by-guideline status

| Guideline | Status |
|---|---|
| 1.2 User-generated content: terms, filter, report, block, contact | ✅ in code · F3 (operations) pending |
| 2.1 App completeness | ⏳ I1–I7 on device; B1–B4 so the paywall has products |
| 2.3 Accurate metadata | ✅ benefits fixed · B5, G1–G3 pending |
| 3.1.1 IAP for digital goods | ✅ RevenueCat / StoreKit only, no external payment links |
| 3.1.2 Subscriptions: value, terms, links, restore | ✅ in app · A4, B5 pending |
| 4.2 Minimum functionality | ✅ |
| 4.8 Sign in with Apple | ✅ not required (no third-party login) |
| 5.1.1(i) Privacy policy | ✅ rewritten · A1, A3 pending |
| 5.1.1(ii) Permissions and purpose strings | ✅ |
| 5.1.1(v) Account deletion | ✅ in app · F2 pending |
| 5.1.2(i) Consent for third-party AI | ✅ Google Vision consent |
| 5.1.2 App Tracking Transparency | ✅ not required (no tracking) |
| 5.2 Intellectual property | ✅ terms, takedown, AI-art disclaimer · D2, A7 pending |
| Privacy manifest and required-reason APIs | ✅ app-level · C2 verify after build |
| iOS 26 SDK | ⏳ E1 |

---

## Part 4 — Summary of legal document changes

**Privacy Policy**
- Effective date set to Dec 7, 2026. Summary section added at the top.
- Spells out that spine photos are shared to the community catalog **even
  on private shelves**, with the uploader's display name, at public URLs.
- Google Cloud Vision is described accurately: used for spine and shelf
  scanning, only with consent, routed through our server, processor terms.
- Added: Goodreads import, reports and blocks, service logs and IP
  addresses, ISBNdb cover downloads (IP), AI spine artwork, and on-device
  storage (Keychain, widget App Group, consent flag).
- Removed avatar uploads, which the app doesn't have.
- Table of service providers.
- GDPR legal bases, CCPA "no sale/share", rights process for anonymous
  accounts, response times, international transfers.
- Retention: immediate database deletion, photos within 30 days, backups
  30 days, logs 90 days, RevenueCat/Apple transaction records. Notes that
  deleting the account does not cancel the Apple subscription.
- Children: under 13 (16 where applicable).

**Terms of Use**
- Age requirement of 13+. Anonymous-account recovery limits.
- Explicit zero-tolerance list, in-app reporting and blocking (including
  spine photos), 24-hour action commitment.
- Ownership warranty for photos; DMCA-style notice now includes the
  signature element.
- Fixed "Google Books" → ISBNdb. Added AI artwork and no-affiliation
  disclaimer, and an OCR accuracy note.
- Subscription section matches the actual product: free limit of 3
  shelves, what Premium includes, auto-renew terms, how to cancel, trial,
  refunds, restore.
- All 10 of Apple's minimum EULA terms, adding the two that were missing:
  developer contact for claims, and third-party terms.
- Governing law placeholder replaced; consumer-protection carve-outs added.
- Severability and entire-agreement clauses.

These documents were drafted to match the app and Apple's requirements. They
are not a substitute for advice from a lawyer in your jurisdiction,
particularly on the governing law, the DMCA, and EU trader obligations.

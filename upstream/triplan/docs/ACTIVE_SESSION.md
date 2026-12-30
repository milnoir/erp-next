# Customer videos: faster, thumbnail choice, new player (production) — #1851 — 2026-12-29

- Issue #1851 (`v1`), user request of 2026-12-29 for production. Why, measures, checks and limits:
  [release note](releases/2026-12-29-programme-client-videos-improvements.md).
- Live since 2026-12-29 (PR #2021, `e5ee09992`; rollback `72ef51cd2`) and on staging (PR #2022, `b6bedd856`).
- The three live files were replaced with their light versions on 2026-12-30, on the user's request (« replace them for me »). Left: a look on a real iPhone.

# Customer videos on programme pages, and in CRM Next — #1851 — 2026-12-29

- Issue #1851 (`v1`): section « Ils racontent leur voyage » on programme pages, with a video library. Live since 2026-12-29 (PR #2002, `e47fef1f5`; rollback `275f65375`), without any video yet.
- Staging: PR from `feature/1851-client-videos-crm-next-20261229` (`23b81c50e`), then `fix/1851-open-trip-follows-library-20261229`: open record follows changes made outside its save, and the improvements below. Same service and public section, plus the library and the section « Vidéos d’avis clients » built in CRM Next. Production does not change.
- Rules, screens and limits: [PROGRAMME-CLIENT-VIDEOS.md](PROGRAMME-CLIENT-VIDEOS.md). Staging note: [releases/2026-12-29-programme-client-videos-crm-next.md](releases/2026-12-29-programme-client-videos-crm-next.md).

# Lead lists: new search and faster rows — #2005, #2006 — 2026-12-29

- Issues #2005 and #2006 (`v1`), live since 2026-12-29 (PRs #2009 and #2010), then on staging the same evening (PR #2011, `1b8bc19d8`; server tests passed on `6a7fb96ae`; rollback `79f25ae47`).
- Same code as v1 (`Support/LeadSearchIndex`, `Support/LeadListReads`). Differences: the restore from history goes through `CrmNextApp/History::restored()`, and the lists read the
  `_tp_booking_blocked` mark (#1751). CRM Next and the app's lead pages use the same list; the app keeps its own search (`AppLeads::found()`).
- A bulk write of a searched field must call `LeadSearchIndex::checkSoon()` after its `COMMIT`, as `DeparturePoints` does (#1859). Rules:
  [data-model.md](data-model.md#lead-search-table-2026-12-29-2005).
- Checked on staging: `ready` at 21:22 UTC, 17,219 lines; in CRM Next « ben ali » 3 → 46 leads, « 06 61 » 1,206. On an invented lead put back as it was: normal save, cancelled transaction,
  bulk write (followed after 46 s), emptied lead, restore from history.
- Before account deletion (#1751) is switched on, the option `triplan_lead_search` must be `ready`: see [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md).

# Evaluation: invitation to leave a Google review — #1850 — 2026-12-29

- Issue #1850 (`v1`), live since 2026-12-29 (PR #1991, `abd44cc3f`; server tests passed on `032014e96`) and on staging (PR #1990, `f1bc03049`). Rollback on the live site: revert that merge
  (previous revision `46935c996`).
- After an evaluation, a client whose recommendation is 7 to 10 is invited to leave a Google review; 6 or less gets the thank-you message alone and the link is never sent to the browser. Rule:
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).
- User decision of 2026-12-29, « Only 7 to 10 »: it replaces « no Google review request » of 2026-12-25 (#991), Google's rule being known. The referral programme of #991 still waits.
- Parity: the public page is the same code in v1 and v2, and the text is fixed in the code, so CRM Next needs no screen. The low-score bell (#991) stays v2 only.
- Checked on staging: the real submission with invented bookings, in cancelled transactions (trip 10, 9, 8, 7, 6, 5, 1; activity 8, 4), always saved, link from 7 only, nothing left behind; the
  deployed page at 375, 768, 1024 and 1440 px and with the keyboard, its sending replaced by the server's answer.
- Checked on the live site, read-only: the three files served are the merged ones, the evaluation page answers, and the Google place is the same as on staging. Left: one real evaluation from the
  WhatsApp link on a phone.

# Departure points: one list to manage — #1859 — 2026-12-29

- Issue #1859 (`v1`), asked by Mohammed Boujnah. In production since 2026-12-29 (PR #1998, `275f65375`; rollback: `48026685c`), page `/CRM/departure-points`.
- Corrections made there the same day: « Beni-Mellal » removed (used nowhere), « fes » renamed « Fès » (2 destinations, 4 bookings, 1 customer). The page can undo the latest one.
- Staging: `fix/1859-departure-points-develop-20261229`. The same service `DeparturePoints` now holds the departures of `DestinationCatalogues`; the dialog of a
  destination's « Lieux de départ » shows the use of each name, merges, deletes with a replacement and undoes. Rules: [DEPARTURE-POINTS.md](DEPARTURE-POINTS.md).

# « Suppressions de compte »: the team's page (v2) — #1751 — 2026-12-29

- Asked by the mobile app session, built by the project owner session. The user approved the drawing on 2026-12-29, the permanent deletion of a conversation included.
  Rules: [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md#the-teams-page).
- The page says what stops a customer's deletion, opens the record to correct, restarts it, and lets the team judge the records, bookings and conversations left to it. Restarting a
  deletion and deleting a conversation are for administrators.
- On staging (PR #1982, `8a9f702c8`; server tests passed on `838c9bb11`; read by the mobile app session). Rollback: `1d9146bbd`.
- Empty there: `tp_account_deletion_enabled` is OFF and its table is not made. Its new column `seen` comes with the table: nothing to migrate.
- Checked on staging: the page at 375, 768, 1024 and 1440 px, its four lists at 0, an unknown number, no error in the browser, no table made by opening it. With invented customers, on
  a local preview only: every state, both themes, the keyboard.
- Left: a trial on staging with invented rows (the user's yes); lifting the online-payment block of a kept booking, until when `office` stays in `$undecided`; a « C'est réglé » button on
  payment lines, if the user wants it.

# Shop: cart on an old page, sold-out item, last item, limited promo code — #1987, #1978, #1997, #2000 — 2026-12-29

- Four `v1` bugs, user decisions of 2026-12-29 (« fix the two other shop problems on staging », « Fix it », « Fix it too »), on staging only; shop owner session. The live site keeps
  them until the user agrees to a `hotfix/*`. The shop stays closed on both sites.
- #1987 (PR #1993, `744a3f8be`): the cart renews a refused security code once and sends the action again, so « Ajouter au panier » works on a page kept for days. Live needs #1980
  first, which is on `main` (PR #1992).
- #1978 (PR #1996, `2f72c207b`): the order is the one the customer saw. When an item is sold out or a quantity changed since, nothing is ordered and the page shows the order as it is.
- #1997 (PR #1999, `df6f6a05d`): under the stock lock, the stock is read from the database, not from the request's own memory: two customers no longer both get the last item.
- #2000 (PR #2003, `23d964820`): the same for the uses of a limited promo code. Rules of all four: [native-commerce.md](native-commerce.md).
- Server tests passed on the four head commits; the last three were read by the project owner session. Before each one, newest first:
  `df6f6a05d`, `2f72c207b`, `d9fc832ae`, `3419fada5`.
- Checked on staging with the installed code: the real product and order pages with the test account, no order created; stock and promo cases with real products, everything cancelled
  in the database. The other customer's purchase was simulated: two real orders in the same second were not tried.
- Left, before the shop opens: a price changed since the page was opened is charged without a word (question asked to the user); a promo code used on a trip and in the shop can be
  used again, because both sides write the same customer field differently (#2004, not started).

# Shop: an interrupted order cancelled by the team, or a cart changed since — #1946, #1947 — 2026-12-29

- Issues #1946 and #1947 (`v1`, bugs), user decisions « Fix them », then « Put them live » of 2026-12-29; shop owner session. On staging, and with #1921 in production since
  2026-12-29 (PR #1989, `719cbfe83`; rollback there: `5f1ae2c97`).
- When the server stops in the middle of an order: cancelled or trashed by the team, it gives its stock back once, and the customer who sends it again gets another order; a changed
  cart, promo code or address replaces it instead of letting the old one through; an order the team already handled is never trashed; the cart keeps the items its own order holds.
  Rules: [native-commerce.md](native-commerce.md).
- On staging (PR #1977, `a277240a5`; server tests passed on `dd3786758`; read by the project owner session). Rollback: `b02ac47cb`.
- Checked there with real products and an invented customer, everything cancelled in the database: twelve cases of the two faults, the checkout lock held by another connection, and
  the cases of #1916 and #1921 again. The full order was not clicked in the browser: it would create a real order.
- Found by the project owner session's reading and fixed before the merge: the same page sent twice at once gave two orders when an item had sold out since. The cart is now read again
  after the wait. An outside memory cache was only covered by a test: staging has none.
- Left, before the shop opens: see #1978 and #1987 above; the equipment offer after a hike booking (project owner).

# Triplan app, team side: an organiser changes a trip (v2) — #1805, #1808 — 2026-12-30

- Epic #1631, tasks 10 and 13 of 16, built by the Terrain owner session. Rules: [field-module.md](field-module.md#the-organiser-changes-a-trip-1805-2026-12-30-staging-only).
- First part on staging since 2026-12-29 (PR #1975): places, remarks, team, sale and publication of the planning. Its iPhone pages are in the app's `develop` since 2026-12-30.
- Second part: the transport, hébergement and guide lines that exist (status, places, cost, paid, driver), agreed by the user on 2026-12-30 (« Yes, all five »). Branch
  `feature/1805-trip-providers-20261230` from `develop`; PR to `develop` only. Cost and paid are money: tried on staging's real data before the merge.
- Left: the iPhone page of these lines, then Android. Dates are #1806, the price #1807; choosing rooms is in no task yet.

# Shop: right stock and promo code after an interrupted order — #1921 — 2026-12-28

- Issue #1921 (`v1`, bug), user decision « Fix it » of 2026-12-28; shop owner session. On staging, and in production since 2026-12-29 (PR #1989, `719cbfe83`;
  rollback there: `5f1ae2c97`).
- When the server stops in the middle of an order, the next try with the same cart now takes the stock once or is refused with everything given back: a refused order
  is marked `failed` before any stock moves and is never resumed; it returns every line it holds and its promo code, once; an order that took the last item keeps it.
  What cannot be given back is noted on the order. Rules: [native-commerce.md](native-commerce.md).
- On staging (PR #1945, `664e533d2`; server tests passed on `11a38aa72`; read by the project owner session). Rollback: `65f195b55`.
- Checked there on the installed code with real products and an invented customer, everything cancelled in the database: seven interruptions, plus the ordinary order, its repeat and
  its cancellation. Not clicked in the browser.
- Left, before the shop opens: see the shop entries above.

# A cancelled booking can no longer be paid online (production hotfix) — #1937 — 2026-12-28

- Issue #1937 (`v1`), user decisions « prepare it », then « go live ». A page or link opened before the cancellation could still reach the bank, and an accepted payment put the
  booking back to « Confirmé ». Now: payment refused with `booking_canceled`, places released, no expiry email; a payment that arrives late is recorded, changes no status, and
  the team gets an email and a flag. Rule: [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md), « Canceled bookings ».
- On staging (PR #1938, `35bc2ef8c`) and in production (PR #1939, `cc6599750`), 2026-12-28. Rollback in production: `1a06f758a`; on staging: `0ed887476`.
- Checked on staging with real data and invented bookings (undone), and in the browser at 1024 and 375 px. On the live site only the public pages and the served script were
  checked: no booking, no payment.
- Known limits: one cancelled traveller stops the online payment of the whole group (24 of 1,009 groups on staging's copy), and the team records it by hand; a refusal at the
  click is a white page without a way back, as for the other refusals; the customer's page still says « Paiement confirmé » after a late payment; the new CRM does not show the
  payment flag (parity, #621); what the Google Sheet receives for a cancelled and paid booking was not observed.

# Deleting an account: Marketing's part (v2) — #1751 — 2026-12-28

- On staging since 2026-12-28 (PR #1913, `c23aab97e`; server tests passed on `ebc1b56cc`), behind `tp_account_deletion_enabled` (OFF): nothing is deleted.
  Rules: [MARKETING.md](MARKETING.md#deleting-a-persons-marketing-data-1751). Rollback: `38ad2277b`.
- Checked there on real rows and on two invented customers, each in a cancelled transaction, email and outside calls blocked: campaign, journey, waiting-list
  alert, trip group, WhatsApp cost, conversation, newsletter, late Amazon report, traveller's record, the customer's other record, team member, blacklisted
  customer who comes back. Nothing of the person is left except what the rules keep; one call takes less than a second. Row by row, staging was the same afterwards.
- Found there: the address of a campaign's test stayed (now cleared), and two small limits on past campaigns' figures (« What stays »).
- The logs and the customer's other record: on staging since 2026-12-28 (PR #1952, `410450ba9`; server tests passed on `be09c1ab1`; rollback `e9e881335`). An
  emptied message empties its row in the email or WhatsApp log, and a sent email leaves the queue. A conversation about the customer's other record is no longer
  deleted with a confirmed phone: the office decides. Checked there in the same way: 134 log rows of 134 lose the number, both kinds of conversation about the
  other record stay and are listed for the office, a message about it stays whole, and the tables compared were the same afterwards.
- The newsletter sign-ups and the change history: on staging since 2026-12-29 (PR #1958, `bbd37e851`; server tests passed on `fbe835aeb`; rollback `a69b253ce`).
  `messages` notes in the trace the sign-ups that it is about to delete. Checked there with an invented address that signed up after the step `logs`, old and new
  way compared, everything cancelled: the two versions holding the address stayed before, none stays now. The versions were deleted by the core's `HistoryErasure`
  from the trace, not by the step `history` itself.
- Someone who is back without an account (2026-12-29): the later passes no longer search by an address given to us again since, by the newsletter or a waiting
  list. Checked on staging, everything cancelled, deployed and corrected code compared: before, the later pass broke the new unsubscribe link, cancelled a campaign
  under way and took the key that keeps an alert from leaving twice; now all three stay, and somebody who is not back is still emptied. Rules: « Someone who is back ».
- The old newsletter forms (user decision « Yes, save them », 2026-12-29): on staging since 2026-12-29 (PR #1974, `01a26f65b`; server tests passed on `030ac365e`;
  rollback `7cdafdaba`). A deletion removes these forms, and for the old list they were the only proof of the real sign-up date. The takeover now writes that date and
  the page in the proof of the consent. The 48 people of staging, taken over before, were corrected once by a script with the same code: 48 of 48, 21 May 2025 to
  13 June 2026. Only their proof changed, and their history got a line on the real day; the launch writes no such line, the date is in the proof. The same 19 people can
  receive a campaign: with the real date as the date of the consent, none would. A rollback of the code leaves these 48 proofs, which harms nothing.
- Checked there with an invented subscriber, everything cancelled: takeover, then the steps `consent`, `logs` and `messages`, the closing and a later pass. The form, the
  record and the readable address are gone; the history keeps the date and the page under the fingerprint.
- Not checked: a whole deletion run by the service, with the switch on. Before the switch: the fingerprint key in the server's backups.

# Shop: settings save and refused orders — #1915, #1916 — 2026-12-28

- User decisions of 2026-12-28: « Fix them », then « Put them live »; shop owner session. On staging and in production (PR #1934, `1a06f758a`; rollback there:
  `5bd792865`); `develop` already had both, so nothing to port. The shop stays closed. On the live site only the public pages were checked: no save, no order.
- #1915: a running shop is no longer checked again at each save, and an archived product is no longer a conflict when the shop is switched on. A real price or
  reference difference still blocks that switch.
- #1916: the stock key of an order carries its lead ID, so an order refused at the last step can be sent again. A resumed order still uses its saved keys.
  Rules: [native-commerce.md](native-commerce.md).
- On staging (PR #1918, `5e19f7586`; PR #1917, `db294502b`). Checked there with real products and settings, old and new code compared, everything cancelled in the
  database. Not clicked in the browser. Rollback of both: `709f028fa`.
- Left: the equipment offer after a hike booking has the weakness of #1916 (project owner). Stock after a server stop in the middle of an order: see #1921 above.

# The team is told when the bank stops answering (production hotfix) — #1907 — 2026-12-28

- Issue #1907 (`v1`), user decision « go live ». Branch `hotfix/1907-payment-silence-alert-20261228` from `main`, then the `develop` port. Every ten minutes,
  read-only: one email to the site's administrator when five different bookings opened the bank's page more than 21 minutes ago and nothing has come back
  since, and one more when the bank answers again. No payment, booking or link is changed. Rule:
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md), « When the bank stops answering ».
- Live on staging (PR #1909, `e62c4b6d6`) and in production (PR #1908, `5bd792865`), 2026-12-28. Rollback: `58267b5d4`.
  First check on the live site at 16:00:11 that day, without error, and the next one planned.
- Known limit: a fault that keeps the bank's page from opening at all, or hours without customers, is not seen.
- The 25 unanswered attempts of 26 December (18 bookings): none was charged. Payzone was asked one by one on 2026-12-28, read only, with the user's OK,
  and knows none of them (HTTP 404, its answer for a page opened and never paid). Customers could not pay; why is not known.

# Payment links refused by the bank: the trip's name leaves in plain text (production hotfix) — #1890 — 2026-12-28

- Issue #1890 (`v1`, bug), user decision « fix them ». Branch `hotfix/1890-payment-link-signature-20261228`, on top of the #1887 hotfix, then the
  `develop` port. WordPress writes « & » and « – » in a title as codes (`&#038;`). A payment link opened from the CRM or the customer's account could carry
  them: the browser decoded them, so Payzone received another text than the one signed and refused it (401). No amount, signature rule or callback changed. Rule:
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md), « What is signed for Payzone ».
- Live site, read on 2026-12-28 (totals only): none of the 332 card attempts left unfinished since 1 October carries such a code. The fault is real but
  had blocked nobody there; it does not explain the unfinished attempts of 26 and 27 December.
- Live on staging (PR #1894, `778174f42`) and in production with #1887 (PR #1895, `58267b5d4`), 2026-12-28. Rollback of both: `de964d3c7`.
  Checked on staging with the bank's test page, no card entered: the refused link, an app link, an ordinary name and an activity all open.

# Customers who came with Apple go to no advertising platform (v2) — #1879 — 2026-12-28

- User request of 2026-12-28, tracking owner session; needed before Apple sign-in (#1874) is switched on. Branch `feature/1879-apple-ads-exclusion-20261228`
  from `develop`; PR to `develop` only.
- `AppleOrigin` finds them from the booking, its contact or the signed-in account: no Meta or TikTok event, no pixel, not in Meta's customer
  lists. GA4 stays. No effect today: no account was opened with Apple. Rule:
  [META-MARKETING.md](META-MARKETING.md#customers-who-came-with-apple-v2-2026-12-28-1879).
- On staging since 2026-12-28 (PR #1891, `93d02ce7e`). Checked there with invented bookings and payments, sends intercepted and everything
  rolled back: an account opened with Apple (signed in, signed out, another address typed, hidden address) sends nothing to Meta or TikTok, and GA4
  receives no trace of the person; a visitor, a Google account and an account that only added Apple are sent as before. The counts and the
  customer lists of today do not change. The pages were checked with a pretend pixel only: staging has no Meta or TikTok key.
- Accepted by the user (2026-12-28): the pixel stays on for a customer who came with Apple but is signed out, until their
  booking is saved, and again on their next page. Only turning off Meta's automatic matching, for everybody, would close it: it stays on. Not checked: with a real Apple account, which needs the company's Apple account (#1874).

# Deleting an account: advertising stops (v2) — #1751, Tracking's part — 2026-12-28

- Asked by the mobile app session once the user had approved the pages of [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md). Branch `feature/1751-deletion-ads-20261228` from `develop`; PR to `develop` only.
- `AccountDeletionAds::plan()`, `callOff()` and `erase()`: rule in [META-MARKETING.md](META-MARKETING.md#customers-who-delete-their-account-v2-2026-12-28-1751). **No effect today:** nothing calls them, so no mark
  exists. Every place that sends to Meta or TikTok now asks `NoAds::reason()`, which also holds the Apple rule (#1879), unchanged.
- Checked on staging's data with the branch's code, sends intercepted and everything rolled back: a whole deletion (plan, bookings made meanwhile, called off, planned again, erased, account and contact gone, later payment), the
  shared phones, and 108 real bookings given a click: reports by source, campaign returns and event counts are identical before and after.
- Left to others: the service that calls these three functions (mobile app session). Not checked: Meta's lists in production.

# Back from Payzone with the browser: « Paiement annulé » shown again (production hotfix) — #1887 — 2026-12-28

- Issue #1887 (`v1`, bug). Branch `hotfix/1887-payzone-cancel-message-20261228` from `main`, then the `develop` port. Payzone adds
  `?cancelled=true&…` to our return address when the customer goes back with the browser; the page now reads only what stands
  before it, so the message and the `payment_failed` event come back. No price or payment code changed. Rule:
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md), « Payzone failure and cancel URLs ».
- Live on staging (PR #1889, `168903d06`) and in production (PR #1895, `58267b5d4`), 2026-12-28. What a refused card adds to the address is still unseen.

# CRM history: a person's data can be erased or masked (v2) — #1903 — 2026-12-28

- Issue #1903, for the deletion of a customer account (#1751). Branch `feature/history-erasure-20261228` from `develop`; PR to `develop` only.
- `HistoryErasure` and `HistoryRecorder::unrecorded()` in the CRM Next core: delete the versions of a record, mask them except named fields,
  replace an author's name. Approved by the user as the one exception to « history is never deleted ». **Nothing calls them yet**: no data
  changes. See [OBJECT-HISTORY.md](OBJECT-HISTORY.md#erasing-a-persons-data-1903).
- Live on staging (PR #1905, `8ca62829b`), 2026-12-28. Checked there on the test customer's bookings 211027–211030, in a cancelled
  transaction: 53 versions held personal values, none after `mask()`; a second run changed nothing; no masked field was restorable; data
  identical after the cancel. `renameActor()` and a real contact's `delete()` are covered by the automatic tests only.
- Follow-up found by ERP Next: the core refuses a masked value before it asks the application's restore policy, so a project's own policy
  cannot put one back. Test in the portable suite (`tests/phpunit/CrmNext/HistoryRestoreTest.php`).
- Not covered: customer names in the team's tab groups, tasks and comments.

# Triplan app: sign in with Google and with Apple (v2) — #1874 — 2026-12-27

- User request of 2026-12-27, after the decision and the drawings of 2026-12-25; mobile app owner session. `develop` only.
- Google, server part: **live on staging, switched on there since 2026-12-28** (PR #1875, `402d930b2`). Before the switch, the site's Google button and the 19 sign-in checks answered as before.
  The user created the identifier at Google (type iOS, in the project of staging's Web client) and saved it on staging (`TRIPLAN_GOOGLE_IOS_CLIENT_ID`). Production has none: off there.
- Apple, server part: `ClientApple`, **live on staging, switched off** (PR #1876, `1d2ab58d0`, 2026-12-28), tested with invented keys only, never with Apple. Off until `config/secrets.php` has the four `TRIPLAN_APPLE_…` values of the company's Apple Developer account. The Meta and TikTok events
  and customer lists leave these accounts out since 2026-12-28: #1879, above.
- Rules: [Google](CLIENT-APP.md#continuer-avec-google-in-the-app-1874), [Apple](CLIENT-APP.md#continuer-avec-apple-in-the-app-1874). The site's button and its code do not change.
- iPhone: Google's button is written and tried on the simulator with a pretend Google (2026-12-28); merged the same day into the app's `develop` (`triplan_mobile` PR 28, `1629b4e`), and the shared contract into `v2` (PR 63). **First real sign-in on 2026-12-28 at 10:22 UTC, from an iPhone, minutes after this version was installed on the user's: staging checked Google's token against the iOS identifier and opened an account that already existed.** After Google, « Passer à l'espace équipe » asks for the password, then opens the team side.
- Left: a new customer who signs up with Google, linking and unlinking with the real Google, Android, Apple's button.

# Triplan app: one sign-in for the customer side and the team side (v2) — #1870 — 2026-12-27

- User request and approved drawings of 2026-12-27; built by the mobile app owner session. **Server part live on staging** (PR #1872, `fe3acdbb6`), checked
  there the same day. `develop` only. Behind the two switches of the app (`tp_client_app_enabled`, `tp_mobile_app_enabled`): on for staging only.
- `POST /client/session` with `team: true` gives a member of the team both keys; `POST /client/session/code` takes the second step. The site, the CRM's
  sign-in page and `POST /app/session` answer as before. Rule: [CLIENT-APP.md](CLIENT-APP.md#one-sign-in-for-both-sides-of-the-app-1870).
- iPhone pages merged into the app's `develop` (`triplan_mobile` PR 27) and the contract into `v2` (its PR 60) on 2026-12-28, with the user's yes. Tried that day on the
  simulator against staging with invented accounts: each reached the right side, and one sign-out ended both keys on the server.
- Left: this version on a real iPhone, Android.

# Customer records and transfer receipts closed to visitors (production hotfix) — #1862 — 2026-12-27

- Issue #1862 (`v1`, bug), user decision « go live » once staging passes. Two hotfixes from `main`, each ported to `develop`:
  1. Office records leave the public site, and favourites accept only its pages: `hotfix/customer-records-private-20261227`.
     Rule: [TECHNICAL.md](TECHNICAL.md#office-records-are-not-pages-of-the-site-1862);
     [release note](releases/2026-12-27-private-records.md). Live on staging (PR #1864, `ec55864d9`)
     and in production (PR #1863, `3bca062ee`), 2026-12-27. Rollback: `4fa7ae605`.
  2. Transfer receipts leave the public uploads folder for the private one, and the receipts already saved are moved:
     `hotfix/1862-receipts-private-20261227`. Rule:
     [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#instant-transfer);
     [release note](releases/2026-12-27-private-transfer-receipts.md). Live on staging (PRs #1867 to #1869, `2417d1a6f`)
     and in production (PR #1866, `de964d3c7`), 2026-12-27; the 302 old live receipts are moved. Rollback: `3bca062ee`.
     Left: flush Hostinger's CDN in hPanel, by the owner of the account.

# Triplan app, team side: tasks, server part (v2) — #1810 — 2026-12-28

- Epic #1631, task 15 of 16, built by the Terrain owner session (user, 2026-12-28: « start it »). On staging since that day (PR 1929); iPhone pages (PR 32 of
  `triplan_mobile`) and contract (PR 66) merged with the user's yes, on their iPhone the same day, where they made then finished a task: read back on staging. Left: the notice from a
  colleague, Android.
- Routes under `/tasks` over the CRM's own task service, and three phone alerts. The tasks module of the CRM Next core is not changed. Rules:
  [field-module.md](field-module.md#tasks-on-the-phone-1810-2026-12-28-staging-only).
- No real task is made, answered or changed on staging without the user's yes: it reaches people's bells and phones.

# Triplan app, team side: an organiser validates a report and closes the trip (v2) — #1809 — 2026-12-28

- Epic #1631, task 14 of 16. On staging since 2026-12-28 (PR 1902); iPhone pages (PR 31 of `triplan_mobile`) and contract (PR 65) merged with the user's yes, on the user's iPhone the same
  day, where they validated then closed a test trip: read back on staging, the amounts did not move and the task ended. Left: Android.
- Contract and rules: [field-module.md](field-module.md#the-organiser-validates-a-report-and-closes-the-trip-1809-2026-12-28-staging-only).
- « Valider » acts at once, without a question (user, 2026-12-28). No real report is validated or closed on staging without the user's yes: closing cannot be undone.

# Triplan app, team side: a guide's own days (v2) — #1798 — 2026-12-27

- Epic #1631, task 3 of 16, built by the Terrain owner session (user, 2026-12-27: « Mes disponibilités », as the next iPhone page). Branch `feature/1798-my-availability-20261227`
  from `develop`; PR to `develop` only. No change to the availability rules (agreed with the HR owner session).
- Three routes under `/guide/` for the app's key: read one's month, save one's days, withdraw one's request. See
  [field-module.md](field-module.md#a-guides-own-days-1798-2026-12-27-staging-only).
- iPhone page (PR 24 of `triplan_mobile`) and contract (PR 58) merged, used on the user's iPhone on 2026-12-27. Left: Android.

# Triplan app, team side: the organiser's sign-in, day, trips and team, server part (v2) — #1803 — 2026-12-26

- Epic #1631, task 8 of 16, built by the Terrain owner session (user, 2026-12-26: « Organiser, iPhone »). Branch `feature/1803-organiser-server-20261226` from
  `develop`; PR to `develop` only. An organiser may sign in to the app and gets the view `organisateur`.
- Routes under `/organiser/`, read only except the answer to an availability request. See
  [field-module.md](field-module.md#the-organisers-day-trips-and-team-1803-2026-12-26-staging-only).
- Read on staging before the merge: 175 trips, no difference with the CRM's own table on dates, state, travellers, places and team.
- On staging since 2026-12-26 (PR 1848). Shared contract merged into `v2` (triplan-shared-context PR 57, user's yes, 2026-12-27).
- iPhone part of #1804 merged into `develop` of triplan_mobile (PR 22, user's yes, 2026-12-27): the organiser's « Aujourd'hui », « Voyages », a trip, « Équipe » by week and by month, « À pourvoir »,
  a person, and the answer to a request. The app's rules read staging's real answers in full (175 trips, 28 trip pages, 29 people). Checked on the simulator with invented data.
- Installed on the user's iPhone and answered from it on 2026-12-27 (staging): the user accepted the test guide's request 3; the CRM's « Disponibilités » shows « Acceptée » by the same
  person at 16:10, both days changed, no request left waiting, and the guide's notification was created.
- Left for #1804: Android.

# Triplan app, team side: each person's views, and the app's frame (v2) — #1796, #1797 — 2026-12-26

- Epic #1631, tasks 1 and 2 of 16, built by the Terrain owner session (user, 2026-12-26). Branch `feature/1796-app-views-20261226` from `develop`; PR to
  `develop` only.
- The sign-in and `GET /app/session` give `views` beside `parts`. See [field-module.md](field-module.md#staff-app-sign-in-and-phone-keys-1634-2026-12-23-staging-only).
- #1796 on staging since 2026-12-26 (PR #1838, `8ea2c5da5`), checked through the app's own sign-in: an administrator gets two views, a guide one.
  Shared contract: triplan-shared-context PR 54 into `v2`.
- iPhone part of #1797 merged into `develop` of triplan_mobile (PR 17): the menus of the team side, « Changer de vue », « Apparence », « Espace client » and the guide's « Aujourd'hui ». Left: Android.
- iPhone part of #1800 merged there too (PR 18, user's yes of the day): the commercial's « Aujourd'hui », « Leads », a lead, « Départs », and « + » for a new lead. No change on the server.
  Checked on the simulator with invented data only: no lead made on staging, no real iPhone. Left: Android, and an install on a real iPhone.
- The leads of a departure and the departure of a lead (user's yes, 2026-12-26): `GET /leads/departures/<id>` and `departure` in `GET /leads/<id>`, read only, on staging and checked there
  (PR 1845). Contract: triplan-shared-context PR 56 into `v2`. On the iPhone: triplan_mobile PR 19, merged into `develop`; not installed. Left: Android.

# Triplan app, customer side: its bookings and payments go to no advertising platform (v2) — #1752 — 2026-12-26

- Epic #1749, step 3 of 9, tracking part: goes before the app's booking and payment code. Branch
  `feature/1752-app-tracking-exclusion-20261226` from `develop`; PR to `develop` only.
- `AppOrigin` recognises a booking or a payment of the app: no Meta, TikTok or GA4 event, not in the event counts, not in
  Meta's customer lists. No effect until the app writes the marks. See
  [META-MARKETING.md](META-MARKETING.md#bookings-and-payments-made-in-the-triplan-app-v2-1752).
- On staging since 2026-12-26 (PR #1835, `921747577`). Checked there on real bookings and payments, sending intercepted and everything
  rolled back: once marked, nothing goes to Meta, TikTok or GA4, and the counts drop by exactly those; unmarked, the same ones go out.
  Without marks, the counts and the customer lists are the same as before.
- 2026-12-26, branch `fix/1752-app-payment-linked-bookings-20261226`: a payment made in the app stays recognised after the team links or
  unlinks its booking (`LeadLinks`). The counts look for the payment's reference alone.
- Open: whether GA4 should count the app's payments (user's decision, asked by the mobile app session).

# Triplan app, team side: a new lead from the phone, server part (v2) — #1799 — 2026-12-26

- Epic #1631, task 4 of 16. PR 1830, merged into `develop` and on staging since 2026-12-26.
- `GET /leads/new`, `POST /leads/clients` and `POST /leads`: the CRM's own creation, then the departure and its price, computed by the server (user decision
  of the day). See [field-module.md](field-module.md#a-new-lead-from-the-phone-1799-2026-12-26-staging-only).
- Amounts checked on staging with real departures and four invented leads (`_tp_test_1799`: leads 211575, 211578, 211579 and 211582, contact 211577):
  see « Checked on staging » there.
- Shared contract merged into `v2` (triplan-shared-context PR 52). The form is on the iPhone since #1800 (PR 18 of triplan_mobile).

# Triplan app, team side: the salespeople's day and departures, server part (v2) — #1799 — 2026-12-26

- Epic #1631, task 4 of 16. Branch `feature/1799-sales-day-20261226` from `develop`; PR to `develop` only.
- `GET /leads/day` counts the leads to call, without an answer and in progress; `GET /leads/departures` lists the departures on sale with
  their price and places. See [field-module.md](field-module.md#the-salespeoples-day-and-departures-1799-2026-12-26-staging-only).
- On staging since 2026-12-26 (PR #1823), checked through the app's routes. Shared contract merged into `v2` (shared-context PR 51).
- The search on the phone finds the name, the phone and the company shown (PRs #1825 and #1826), on staging and checked the same way: 59
  searches out of 59. The CRM's own list is unchanged.
- Lead creation from the phone: see the entry above.

# Marketing: a late preview no longer reaches the next message, and two Jest tests made reliable (v2) — #990 — 2026-12-25

- Epic #957. Branch `fix/journeys-test-timing-20261225` from `develop`; PR to `develop` only.
- « Campagnes » drops the preview still on its way when another message is opened. Before, an email's answer could reach the
  WhatsApp panel (an error in the console, then the right preview) or a campaign could briefly show the previous one's message.
- `crm-next-journeys.test.js` runs on fake timers and closes its page after each test, even a failed one: it failed at random
  in `server-tests` when the machine was busy.

# Triplan app, team side: received notifications, server part (v2) — #1801 — 2026-12-25

- Epic #1631, task 6 of 16. Branch `feature/1801-received-notifications-20261225` from `develop`; PR to `develop` only.
- `GET /notifications` gives a title, a text, a date and « read » per notice; `POST /notifications/read` marks all as read. See
  [field-module.md](field-module.md#received-notifications-1801-2026-12-25-staging-only).
- On staging since 2026-12-25 (PR #1812, then #1819: a notice is listed for its recipient only), checked with the two test accounts. The
  contract is merged (shared-context PR 49, branch `v2`).
- iPhone page merged in the app on 2026-12-27 (`triplan_mobile` PR 26), used on the user's iPhone on 2026-12-28: a notice read there is read on staging.
- « Lead toujours non traité » and « Bilan à valider »: on staging since 2026-12-28.
- The iPhone app opens `bilan` since 2026-12-28 (`triplan_mobile` pull request 29). Remaining in #1801: the page on Android.

# Travel promo codes: « première réservation » accepted for new clients (production hotfix) — 2026-12-25

- No issue. Branch `hotfix/promo-first-order-20261225` from `main`, then the `develop` port. The booking being paid counted as an
  earlier order, so these codes were refused for every new client. User decision: only a booking confirmed, travelled or paid makes
  a returning client. See the [release note](releases/2026-12-25-promo-first-booking.md).
- Live on staging (PR #1792, `999316111`), 36 of 36 steps right on real ACF data, and in production (PR #1793, `e4199268e`),
  2026-12-25. Rollback: `1aaa002ce`.

# Customer accounts: the record opens after the email is confirmed (production hotfix) — #1775 — 2026-12-25

- Issue #1775 (`v1`, bug). Branch `hotfix/1775-account-email-proof-20261225` from `main`, then the `develop` port. Signing up
  with an existing customer's name and email no longer shows their record before the email is confirmed. Rule:
  [PUBLIC-ACCOUNT-SECURITY.md](PUBLIC-ACCOUNT-SECURITY.md#customer-record-and-email-proof--2026-12-25);
  [release note](releases/2026-12-25-account-email-proof.md).
- Live on staging (PR #1777, `76182fbd0`) and in production (PR #1778, `c9f18c4b3`), 2026-12-25. Rollback: `7af62aeae`.

# Public `error_log` refused on both sites (server configuration) — #1767 — 2026-12-25

- Issue #1767 (`v1`, bug). One block at the top of each site's root `.htaccess` answers 403 for `error_log`, on staging and in
  production since 2026-12-25. No plugin code changed. Rule, place and check:
  [TECHNICAL.md](TECHNICAL.md#private-error_log-site-root-htaccess).

# Triplan app, customer side: trips, activities, dates, places and prices (v2) — #1750 — 2026-12-25

- Epic #1749, step 1 of 9. Branch `feature/1750-client-catalogue-20261225` from `develop`; PR to `develop` only.
- User decisions, 2026-12-25: one public app with a customer side and a team side; customers book and pay in it; no account needed to
  book. The screens are native on iPhone and Android.
- Public read-only routes `triplan/v1/client/…` (seven, then `accueil` for the home, #1755), behind a new switch `tp_client_app_enabled` (default OFF). They read through the public
  pages' own code; the site's pages do not change. See [CLIENT-APP.md](CLIENT-APP.md).
- On staging since 2026-12-25 (PR #1761), switch on there only; 1,125 checks against the public pages, no difference. The contract
  (shared-context PR 48, branch `v2`) is merged since 2026-12-26.
- User rule, 2026-12-25: Apple's and Google's current terms are read before any app decision. See [MOBILE-STORE-RULES.md](MOBILE-STORE-RULES.md).
- User rule, 2026-12-25: two looks (website for customers, CRM for the team), native parts first and smooth movement on both sides. iPhone first; the
  drawings (#1755) were approved by the user on 2026-12-25, light and dark; the first screens (trips, activities) can be coded. See [MOBILE-APP-DESIGN.md](MOBILE-APP-DESIGN.md).
- Step 2 (#1751), server part: on staging since 2026-12-25 (PR #1817, reviewed by the project owner), tried with an invented customer. Email and
  password, « Mes réservations », points, coupons, favourites, profile. See [CLIENT-APP.md](CLIENT-APP.md#customer-accounts-1751).
- Step 2, iPhone screens: merged into `develop` of `triplan_mobile` on 2026-12-26 (its PR 16) and installed on the user's iPhone, on staging. Tried on the
  simulator; the contract (shared-context PR 50, branch `v2`) is merged since 2026-12-26.
- Step 3 (#1752), booking and payment: chosen by the user on 2026-12-26. The plan is written and reviewed by the owners of the project, tracking and marketing
  (summary in #1752); the missing pages are approved. **Code allowed by the user on 2026-12-26, on staging only**: first the booking services shared with the website (`TripBooking`, `ActivityBooking`), then the app's routes, the card, the transfer and the screens. Settled: the app uses the site's own services for bookings, places and
  prices; the card is typed on Payzone's page, opened by a link that works once; no second payment while the bank is confirming (21 minutes at most), nor after a « success » it never confirmed (the team checks); nothing about
  app bookings goes to Meta or TikTok.
  **Transfer:** started on 2026-12-28 (user's OK, on staging only), after the site's own fix of receipts (#1862). Server part on branch `feature/1752-app-transfer-20261228`:
  the app's route `…/virement` and one service shared with the site. Checked on staging the same day in cancelled transactions. Reviewed by the project owner and on staging since 2026-12-28 (PR #1892); the refusals were tried over the network. Contract: triplan-shared-context PR 64, merged into `v2` on 2026-12-28.
  iPhone pages: written and tested on a local branch, tried by the user on their iPhone on 2026-12-28 (a transfer with a photo reached staging), with a camera button they asked for that day; merged into the app's `develop` the same day (triplan_mobile PR 30, `916a833`), on their OK. Still to see: a receipt photographed with a real iPhone's camera and received by staging, the app after the team approves a receipt, and the Android pages.
  Progress on 2026-12-26: the services (PR #1836) and the booking and payment-step routes (PR #1839) are on staging, the routes behind `tp_client_booking_enabled`
  (OFF); they take no payment. The card (PR #1840, on staging too): a link that works once opens the site's own launcher, whose behaviour for the
  site does not change. No card test before a person confirms that staging uses the bank's test settings. The iPhone screens are merged into the app's `develop` (`triplan_mobile` PR 20) and the contract's precisions into `v2` (PR 55), 2026-12-26; the app is now called « Triplan », white logo on cyan. Booking is switched on, on staging only, since 2026-12-27 (user's OK), and was tried from the simulator up to the payment step. Not tried yet: a booking from a real iPhone, a real card. The user confirmed the bank's test settings on 2026-12-27; the bank's test page then refused every payment of staging (401 « payload signature invalid »), the app's and the site's. **It works again since 2026-12-28: the user paid a test booking from their iPhone, recorded as paid.** On staging since that day (PRs 1882 and 1883): the app's window shows one page of ours before the bank's, instead of two, and a payment left without an end is recognised both ways. Next: the transfer. See [CLIENT-APP.md](CLIENT-APP.md#booking-and-the-payment-step-1752).
- Step 4 (#1753), Business and « 100% Sur mesure » requests: drawings and start of the work approved by the user on 2026-12-27, on staging only. PR 1858 is on staging. Two pages and their form in `triplan/v1/client/demandes/…`, behind their own switch
  `tp_client_requests_enabled` (default OFF); the leads are made by the site's own functions, whose code does not change. Switched on, on staging only, and one request of
  each kind checked there on 2026-12-27. The iPhone pages are merged into the app's `develop` (`triplan_mobile` PR 25) and the contract into `v2` (its PR 59), 2026-12-27. See [CLIENT-APP.md](CLIENT-APP.md#business-and-100-sur-mesure-requests-1753).
- Google and Apple sign-in: #1874, first part of this page. Deleting an account (#1751), which Apple requires before a public build: pages approved by the user on 2026-12-28; first part of the service on staging since then (PR #1911, `2f2dc5810`), behind `tp_account_deletion_enabled` (OFF): no table, job or option exists, the public pages are unchanged. The second part (the mark that stops automatic messages, a person's other addresses, the travellers' records) is there too since the same day (PR #1919, `ea64d2ac9`). Advertising too (PR #1924, `0fba9b25a`). In review: the office's Google Sheet with the bookings made for friends (#1930), whose script must be published by hand before the switch, and the closing of the account (`doors`, #1931). Next, on its own branch: the open requests are cancelled and their places given back (`requests`, [rules](ACCOUNT-DELETION.md#the-open-requests)); then the bank is asked about card payments it never answered ([rules](ACCOUNT-DELETION.md#asking-the-bank), production only, never tried yet). HR's part is on staging too (PR #1920, `38ad2277b`): who counts as a member of the team, and the cash lines of the kept bookings. Nothing deletes yet, and no page or route leads to it. [Design](ACCOUNT-DELETION.md) with the user's decisions, reviewed by the project owner, Marketing, Tracking, HR and ERP Next core.

# Public booking forms: identity from the session, no technical details in errors (production hotfix) — #1746 — 2026-12-25

- Issue #1746 (`v1`, bug). Branch `hotfix/1746-booking-identity-errors-20261225` from `main`, then the `develop` port. The
  group trip, activity, YouVIP and Business forms no longer trust the user number sent by the page, and an unexpected
  failure shows one sentence. See the [release note](releases/2026-12-25-public-booking-identity.md).
- Live on staging (PR #1747, `06b0337b9`), 31 of 31 checks right, and in production (PR #1748, `d7eae04af`) since
  2026-12-25. Nothing open.

# Marketing: the team is told when a trip is rated badly (v2) — #991 — 2026-12-25

- Epic #957. Branch `feature/991-low-score-alert-20261225` from `develop`; PR to `develop` only.
- A client's recommendation or overall score of 6 or less rings the CRM's bell once. See
  [MARKETING.md](MARKETING.md#trips-rated-badly-991).
- On staging since 2026-12-25 (PR #1740), checked with invented scores, undone.
- User decisions, 2026-12-25: no Google review request; the friend's gift of the referral programme is not decided, so the
  rest of #991 waits.

# Marketing: emails to companies from business.triplan.ma (v2) — #1311 — 2026-12-25

- Epic #957. Branch `feature/1311-business-sender-20261225` from `develop`; PR to `develop` only.
- « Expéditeur » in an email campaign: « Entreprises » leaves as « Triplan Business <equipe@business.triplan.ma> », to B2B
  contacts that accept the Business topic only, with its own daily cap and its own pause (user decisions, 2026-12-25). See
  [MARKETING.md](MARKETING.md#email-campaigns-975), « Emails to companies ».
- On staging since 2026-12-25 (PR #1738): the SES configuration set `triplan-staging-b2b` and the sender are in place. Checked:
  a test email to Amazon's test address, its delivery recorded in a second. A delay now keeps the server's answer (PR #1739).
- Not checked: an open and a click. Test 41 and campaign 41 wait for the @triplan.ma mailbox: on 2026-12-25 the connection from SES to
  Hostinger's mail server is cut each time (« 421 4.4.2 Connection closed unexpectedly »), for `news.triplan.ma` too, which arrived
  in seconds on 2026-12-23. That server answers other senders. Ask Hostinger. Production's set and sender at the launch (#622).

# CRM Next: the dashboards' figures in symmetrical tiles, with a count-up (v2) — #1780 — 2026-12-25

- On staging since 25 December (PR #1783), on ERP Next since `18c739d`. Drawings approved by the user on 25 December.
- « Performance » has three tiles (Acquisition, Ventes double, Budget) and « Performance commerciale » three equal ones; the other
  number blocks follow the same style. Payload hints `lead` and `share`; no figure is computed differently. See
  [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md#figures-1780).
- Follow-up on staging since 25 December (PR #1789): a loading block keeps its height, so the blocks below no longer move; a long
  amount keeps its unit beside it. The local demo passes `skeleton` to the page too (PR #1795).
- Standing rule U82 in [RULES.md](crm-ui-evolution/RULES.md), wording approved by the user on 25 December (PRs #1794 and #1795).

# CRM Next: automatic layout of the dashboard boxes (v2) — #1772 — 2026-12-25

On staging since 25 December (PR #1774), on ERP Next since `18c739d`. « Configurer » on the four dashboards has a
« Disposition automatique » button: it sizes every box for the current screen and content, in the same order and
without gaps, as a draft of the selected device. `arrange()` in `vendor/dashboard-layout.js`, `autoLayout()` in
`dashboards.js`; see [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md).

Follow-up on staging since 25 December (PR #1776): with the new button the French bar was wider than a phone of
375 px or less and « Ordinateur / Mobile » was cut on the left. Under 400 px the bar now takes two lines. Found by the ERP
Next sync.

# CRM Next: a dashboard box keeps its filters on the title's line (v2) — #1759 — 2026-12-25

- On staging since 25 December (PR #1762), on ERP Next since `5343b1b`.
- Asked by the user: filters that fit sit beside the title, otherwise the filter button and its popup; no second row.
  The choice was a fixed 620 px and the filters always took a new line; now the header's real width decides. See
  [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md). « Leads reçus vs départ » needs a box of about 850 px, so on the Leads
  and Marketing pages it shows the filter button at 1440 px.
- Standing rule U81 in [RULES.md](crm-ui-evolution/RULES.md), wording approved by the user on 25 December.

# CRM Next: one « Actions » column for every table, and evaluations open from their row (v2) — #1743, #1742 — 2026-12-25

- On staging since 25 December (PRs #1744 and #1745), on ERP Next since `9a4e0a6`.
- Asked by the user: the same icon buttons as the bar above the table, header and cells of the same width. Used by team
  evaluations, loyalty, promo codes, shop products, email outbox and WhatsApp, then WhatsApp templates and advertising
  costs, which are plain tables. How to use it: [DESIGN-CRM.md](DESIGN-CRM.md#row-actions-in-tables--25-december-2026).
- « Évaluations équipe »: only the member's name opened the record; the row does too. On a phone the name
  still opens it, as in the other lists.

# CRM Next: « Se déconnecter » in red in the account menu (v2) — #1735 — 2026-12-25

- On staging since 25 December (PR #1736), on ERP Next since `3447dab`.
- Asked by the user. Text and icon use `--danger`, the hover `--danger-surface`, so both themes follow.

# CRM Next: the copy button beside the number in the tasks list (v2) — #1732 — 2026-12-24

- On staging since 24 December (PR #1734), on ERP Next since `a697e99`.
- The button wrapped under the number, so a task row was 60 px tall instead of 43. A table cell with a number and its
  copy button uses `.cell-copy-value`, now styled once in `styles.css`; users, employees, cash and equipment each had
  their own copy.

# Field app: a missing date shows nothing (v2) — 2026-12-24

- Branch `fix/field-notice-own-expense-20261224` from `develop`, no issue; PR to `develop` only. « Ma caisse » and the
  closure showed « 01/01 à 01:00 » for an entry without a date.
- Also reported: « Le bureau a modifié ce voyage · Reste à payer… » after the guide's own expense. Not a CRM fault: the
  server never takes field expenses off that amount (checked on staging). The demo server of `triplan_mobile`
  (`scripts/demo-trips.mjs`) does, and must stop. The notice rule is unchanged, now covered by tests. See
  [field-module.md](field-module.md), « Office changes ».

# Marketing: lead score, « À rappeler en priorité » (v2) — #992 — 2026-12-24

- Epic #957. Branch `feature/992-lead-score-20261224` from `develop`; PR to `develop` only.
- Each open group-trip or activity request has a score from 0 to 100 with its reasons, in the list, on the record and in the
  audiences; points and delay in « Réglages marketing ». Nothing is stored on leads. See
  [MARKETING.md](MARKETING.md#lead-score-992).
- Shared core, to be synced to ERP Next: `.quick-label` in the toolbar block of `styles.css` (a quick button becomes a square
  icon when the row is tight). The « score » line of `responsive-workspace.js` is Triplan's only.
- On staging since 2026-12-24 (PR #1728). Read on production's data the same day: 93 % of the requests at 60 or more were paid
  over 90 days, 77 % of the others, with « Se dit déjà client » moved from +8 to 0 (user decision).

# CRM Next: one heading for every record (v2) — #1727 — 2026-12-24

- On staging since 24 December (PR #1729). Follow-up on `fix/1727-role-heading-20261224`: a created role shows « Autres
  actions » and a saved contact its new name as soon as the save ends. Shared core and modules: on
  ERP Next since `b3c01a5`.
- Asked by the user, who prefers the lead's heading: the 19 record types now draw the same card. See
  [DESIGN-CRM.md](DESIGN-CRM.md#record-heading--24-december-2026) and
  [crm-next-core.md](crm-next-core.md#record-heading-1727).
- Agreed changes: the lead's payment step turns teal only once paid (display only); « Lier un lead » joins the contact
  buttons; a provider shows its phone and email; an object shows its number. Moved to « Autres actions »: an evaluation's
  KPI exclusion and revisions, an object's details, a user's archive, the refresh of a task and of a task type.
- The agenda's « Nouvel événement » has the height of the other controls.

# Marketing: satisfaction question of a resolved conversation (v2) — #995 — 2026-12-24

- Epic #957. Branch `feature/995-satisfaction-20261224` from `develop`; PR to `develop` only.
- Two minutes after « Résolue », the client rates the exchange from 1 to 5, on WhatsApp or by email; scores show in « Délais » by
  agent, channel and week. Off until an administrator turns it on. See [MARKETING.md](MARKETING.md#satisfaction-question-995).
- On staging since 2026-12-24 (#1725), switched off, checked there without any real send. Left: the trial on the test phone and a
  test address (the user's OK first).

# CRM Next: link and unlink leads from the record (v2) — #1697 — 2026-12-24

- Branch `feature/1697-lead-linking`, PR #1710 to `develop` only. Triplan's own files (`Services/Leads/LeadLinks`,
  `lead-links.js`): nothing to sync to ERP Next. No new field, no migration.
- Rules: [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md), « Linking and unlinking leads from the CRM ».
- The website refuses payment for a booking that is partly paid (`partially_paid`) and for an activity whose number of
  participants changed. The user approved this for staging on 2026-12-24.
- On staging since 2026-12-24, and checked there with real ACF data on eight invented leads, since deleted: links, money
  choices, forced failures, history, second editor, partly paid booking. See the
  [release note](releases/2026-12-24-lead-linking.md).
- Fixed after these checks (#1723, on staging): the keyboard focus after the last traveller is unlinked.
- Tracking: a traveller unlinked less than 48 h after creation can show as « lead manquant ».

# CRM Next: one row and one height above every table (v2) — #1714 — 2026-12-24

- Shared core, synced to ERP Next and pushed on 2026-12-24 (`c7b94af`). Branch `fix/collection-bar-heights-20261224` from `develop`; PR to `develop` only.
- Asked by the user: the controls above the table and the tab bar always have the same height, and the table always starts
  level with the record. Before, 22 of the 32 table pages started 2 or 4 px lower than the record, and a long status
  wrapped in a narrow list pushed the table 39 px down.
- One row at every width; what does not fit goes behind « … ». See
  [DESIGN-CRM.md](DESIGN-CRM.md#collection-controls-and-loading-order--23-november-2026). Rule U80 is in
  `docs/crm-ui-evolution/RULES.md`, a shared file: merged into `develop` (#1717) and `main`
  (#1718) on 2026-12-24, with the user's permission.
- On staging since 2026-12-24 (#1716), measured there on 31 pages: one height, table level with the record, except where a
  page keeps figures or notices above its table (promo codes, stock, WhatsApp templates).

# CRM Next: a closed record leaves the address, for every kind (v2) — #1713 — 2026-12-24

- Shared core, synced to ERP Next and pushed on 2026-12-24 (`c7b94af`). Branch `fix/1713-closed-record-address-20261224` from `develop`; PR to `develop` only.
- Closing the record the address names removes it from the address, so a reload does not open it again. #1388 did this for
  users and roles only; `workspace-host.js` now does it for all, from each page's `opens(query)`. See
  [crm-next-core.md](crm-next-core.md#application-contract-1094), step 2.
- Triplan's leads and contacts pages keep the list the server took from the record (`tab`, `segment`).
- On staging since 2026-12-24 (#1715), checked there with a lead link without `tab`, a provider contact without `segment`, an
  edition and a task. Staging has no company contact to try.

# Marketing: request form inside WhatsApp (v2) — #994, part 2 — 2026-12-24

- Epic #957. On staging since 2026-12-24 (PR #1719), switched off with part 1.
- « Groupe privé » and « Entreprise » open a short form in WhatsApp; sent, it completes the person's « Nouveau » request or makes a
  new lead, tied to the conversation. See [MARKETING.md](MARKETING.md#request-form-inside-whatsapp-994-part-2).
- Both forms exist as drafts on Meta's test account, valid. Left: the trial on the test phone, with part 1 (the user's OK
  first); at the launch (#622), « Créer chez Meta » on production.

# Marketing: first automatic answer on WhatsApp (v2) — #994, part 1 — 2026-12-24

- Epic #957. On staging since 2026-12-24 (PR #1709), switched off.
- Whoever starts a WhatsApp conversation is welcomed within seconds with five choices; the next departures and the activities
  come from the catalogue. Off until an administrator turns it on in « Réglages marketing ». See
  [MARKETING.md](MARKETING.md#first-automatic-answer-on-whatsapp-994).
- Left: a trial on the test phone (the user's OK first).

# CRM Next: a role created in the CRM can save again (v2) — #1705 — 2026-12-24

- Branch `fix/custom-role-edit-lease-20261224` from `develop`; PR to `develop` only. Triplan's registration only
  (`includes/CrmNextApp/Presence.php`): nothing to sync to ERP Next except the note on `presence.can_edit`.
- Seen on staging with a test role that opens « Contacts »: the lease is granted, then every poll answers 403, so the editor
  refuses the save after 3 seconds as after 55. Adding the roles to `presence.roles` is not enough: the poll then answers,
  but renews nothing, and the save is refused after 45 seconds. See [RECORD-PRESENCE.md](RECORD-PRESENCE.md).

# CRM Next: no « Aucune tâche » before the tasks arrive (v2) — #1694 — 2026-12-24

- Shared core, synced to ERP Next (`062f9bc`). Branch `fix/tasks-empty-flash-20261224` from `develop`; PR to `develop` only.
- The Tasks page drew its own empty message as soon as it was laid out, before asking for the tasks, and also after a
  failed load. It now uses the shared table's message, which waits for an answer and stays away after a failed one. See
  [DESIGN-CRM.md](DESIGN-CRM.md#collection-controls-and-loading-order--23-november-2026).
- On staging since 2026-12-24 (#1695), checked there with slow answers and a failed load.

# CRM Next: shared core, five parallel changes (v2) — 2026-12-24

Synced to ERP Next with #1694 and pushed on 2026-12-24 (`062f9bc`, `6bb9aa0`).

- **Route keys and contacts (#1454, #1299).** The core merges its route keys with the project's (`renderer.query_keys`), so
  `CrmNextApp\Shell::QUERY_KEYS` lists only Triplan's own; `contact_id` is a core key. [crm-next-core.md](crm-next-core.md)
  says what `presence.roles` must contain. New portable test `CommentMentionsTest`. On staging (#1699): a comment's address
  and a contact's address open them there; a real bell link was not clicked.
- **Shell lines in the core manifest (#1304).** Each module of `core-manifest.json` lists the files its shell loads and the
  `shell.html` line they follow, so a project's shell is composed without Triplan's `index.html` (`compose_project()` in
  `scripts/build-crm-next.py`). Triplan's shell is byte-identical. On staging (#1700). ERP Next still has to switch
  `composeShell()` in its `kit/scripts/crm-next.mjs`.
- **Core colours (#1301).** Chart palette, account avatar, switches, tabs and the nine status label tones are `--crm-…`
  variables of `styles.css`, with the same values as before; tones have neutral names and Triplan's statuses are aliases. See
  [Theme colours](crm-next-core.md#theme-colours-1301). On staging (#1703), light values checked there. Open: the core modules
  still write the old names, to change with a colour check in the leads pipeline menu and the provider status.
- **Users and roles pages (#1388).** The heading, browser tab, list label, skip link and address follow the tab shown, and a
  closed user or role leaves the address. The guides' role shows « Couleur du repérage ». On staging (#1701), checked there.
  Open: the « Affectation aux éditions » block of a role is Triplan's but sits in the shared page (#1707).
- **Preview (#1302, #1303).** With `?locale=en`, page titles and the default menu are in English and checked by the dictionary
  test. Generic samples are neutral; Triplan's live in `scripts/crm_next_triplan_samples.py` and
  `crm_next_triplan_dashboards.py`. Local demo only, nothing to see on staging (#1702).

# CRM Next: the leads of one booking open together (v2) — #1687 — 2026-12-24

- Follows #1677. Shared core (`companions` of a record kind), to sync to ERP Next, and Triplan's lead kind. Branch
  `feature/1687-family-tab-group-20261224` from `develop`; PR to `develop` only.
- Opening a lead with linked travellers opens them all in one group named after the main lead, « Sara et 3 autres ». The
  travellers come from the lead's own answer (`related_records`), without those in the trash. See
  [crm-next-core.md](crm-next-core.md#groups-of-open-tabs), « Opened together ».
- Staging, 2026-12-24: 1,008 bookings with linked travellers, 815 of two people, the largest of nine.
- On staging since 2026-12-24 (#1689).

# CRM Next: groups of open tabs (v2) — #1677 — 2026-12-24

- Shared core, to sync to ERP Next. Branch `feature/1677-tab-groups-20261224` from `develop`; PR to `develop` only.
- Open records can be grouped, named, coloured and folded; the groups are saved to the account. Mockup approved by the user
  on 2026-12-24. See [crm-next-core.md](crm-next-core.md#groups-of-open-tabs).
- After a reload the page starts on its list; the groups are behind « Revenir aux fiches ouvertes ».
- On staging since 2026-12-24 (#1679, #1681). Names after a reload: leads, contacts, editions, destinations, activities,
  providers, products, tasks, task types, users and roles. Cash, employees, equipment, evaluations (three kinds), promo codes
  and shop discounts show their kind and number until opened: each needs its own permission check in `tabs.names`.

# Staff app: notifications on the phones (v2) — #1638 — 2026-12-24

- Epic #1631. Branch `feature/1638-android-push-20261224` from `develop`; PR to `develop` only. Android first, iPhone after the Apple account.
- Server side: a phone's address follows its key, one notice per booking, a choice of lead types per person. See
  [field-module.md](field-module.md#notifications-of-the-staff-app-1638-2026-12-24-staging-only).
- On staging since 2026-12-24 (#1672, `b0217f718`). The test app « Triplan essai » is in the Firebase project of staging, and
  real messages reached the Android emulator the same day. Its code is on `develop` of `triplan_mobile`.
- A request sent from the public site reached the Android emulator in 8 seconds on 2026-12-24, and the tap opened its lead.
  Found there and fixed: with 12 office accounts, only the first 3 were told at once, the others up to 5 minutes later (`NotificationService::emit()`).
- Open: a real Android phone, the iPhone (#1636), production.
- Alerts of the guides, decided with the user on 2026-12-24: branch `feature/1638-guide-alerts-20261224`, same name in `triplan_mobile` (#8) and
  shared-context (#47), all merged. See [field-module.md](field-module.md#alerts-of-the-guides-1638-user-decisions-of-2026-12-24).
  On staging since 2026-12-24 (#1684, #1688), checked there on the Android emulator, a real 1 MAD advance included.
- To decide with the user: what a notice of the inbox opens (#982); reminders of untreated leads.

# Field app: the ticket scanner always reads on Android (v2) — 2026-12-24

- Found while building the Android app (#1633): on an Android 16 emulator, the browser's own QR reader said it knew QR
  codes and never read one. The web page had the same path; not seen on a real phone. Branch
  `fix/field-qr-scanner-jsqr-20261224` from `develop`, no issue. jsQR now reads the tickets and is downloaded with the
  trips. See [TICKETS.md](TICKETS.md#the-scanner-on-présences-1284) and the
  [release note](releases/2026-12-24-ticket-scanner-android.md).
- `triplan_mobile` copies `field-app.js`: its next copy brings this, and it can then drop its own removal of
  `BarcodeDetector`.
- On staging since 2026-12-24 (#1670), checked there with both broken readers and the network cut.
- Open: a scan with a real Android phone.

# Campaigns: automatic journeys (v2) — #990 — 2026-12-24

- Marketing epic #957. Branch `feature/990-journeys-20261223` from `develop`; PR to `develop` only.
- « Parcours automatiques » in « Campagnes »: birthday, anniversary of a trip, former travellers and the newsletter's welcome,
  each with its switch, its ready-made message and its results. Marketing consent, caps and the emergency stop apply; one
  message per person and occasion. All off by default. See [MARKETING.md](MARKETING.md#automatic-journeys-990).
- User decisions (2026-12-23): no loyalty points; the return journey only for those who reach the delay once it is on; WhatsApp
  when accepted, else email.
- First by email. Not built: the visual editor.
- On staging since 2026-12-24 (#1668), all off. Checked there, changes rolled back: the two unique keys refuse a second message; the four
  ready-made messages have nothing left to write; reading the data takes about a second. Over 30 days: 490 birthdays (none
  accepts marketing emails), 312 anniversaries and 280 returns (one reachable each). It also showed the 48 subscribers of the old newsletter list,
  who carry the date they entered the consent register, as new ones: the welcome now leaves them out.
- Real test on staging on 2026-12-24, email through Amazon SES for its duration, with Amazon's test addresses: the welcome left
  at 07:53, 11 minutes after the sign-up; the birthday, the trip's anniversary and two returns at 10:13; all delivered, and nothing more when the
  same day was looked at again. Then all four turned off and the email service put back. Left there: messages 34 to 37, five sends,
  contacts « TEST parcours 990 » 208951, 208952, 208954, 208956, trips 208953 and 208955, newsletter sign-up 208957.
- It showed two emails at the same minute one year after a trip: « Retour » now waits 18 months, and never leaves on the day of
  « Anniversaire du voyage » (user decision, 2026-12-24; branch `fix/990-return-18-months-20261224`).
- WhatsApp (branch `feature/990-journeys-whatsapp-20261224`): the birthday, the trip's anniversary and the return are written on
  WhatsApp to who accepts it, else by email. Their three texts are in the code; Meta approved them on staging on 2026-12-24.
- Real WhatsApp test on staging, started on 2026-12-24 (the user agreed): each text sent once to the test phone. The birthday and the
  trip's anniversary arrived; Meta refused the third one seconds later (131049, its limit of marketing messages per person).
  Both arrived ones were then turned on with a click, for one test contact (208972, trip 208973): on 2026-12-25 each
  left by itself at 10:02, once, to that contact only, and Meta reported both delivered 26 seconds later. Both are off again (the
  switch's own function, run on the server: the test account's sign-in had expired). The user tapped « Voir les départs » in one of
  them: the site counted one visit from `msg_wa`. As decided, the CRM shows no click figure for WhatsApp, only the requests.
- That refusal still counted as a test that worked (branch `fix/990-whatsapp-refused-20261224`): a WhatsApp test or a journey's message
  refused after it left now counts as failed. The refused test of 2026-12-24 predates it, so « Retour » needs a new test.
- « Arrêter les promotions » leaves every WhatsApp template and nothing replaces it (user, 2026-12-24; branch
  `feature/990-no-stop-button-20261224`): the CRM's own texts no longer have it, and a campaign no longer needs a way to
  unsubscribe. Editing a template sends it back to review and changes its buttons' numbers, so the message that uses it is
  chosen, saved and tested again. On staging the last two of six, the birthday's and the trip's anniversary, were edited and
  approved again on 2026-12-25: no template has it any more.
- Not checked: openings and clicks by a real reader of an email; the figures on « Parcours » for WhatsApp, read in the database only.

# Campaigns: departures to fill (v2) — #988 — 2026-12-23

- Marketing epic #957. Branch `feature/988-fill-departures-20261223` from `develop`; PR to `develop` only.
- « Campagnes » lists the departures too empty for the days left (under 10 % at 21 days, 20 % at 14, 40 % at 7, changeable, also by
  destination) and prepares, for one, the audience and the email or WhatsApp draft; it then says the places each campaign
  filled. Nothing is sent without the usual test and launch. See [MARKETING.md](MARKETING.md#departures-to-fill-988).
- Audiences gain « Intéressés par la destination » and « Ou déjà partis vers ». The paid occupancy rule is unchanged; it can now
  also say which requests hold the places.
- On staging since 2026-12-23 (#1665). Checked there the same day, in transactions rolled back: 9 of the 23 departures on sale are
  under their step; 12 email drafts and a WhatsApp one had nothing left to write; a departure of 19 places left the list at
  its 8th paid place; a campaign counted its own 2 places. A test draft prepared from the page the same day (Imilchil, 8 January 2027) stays there, unsent; it showed that
  the other cards could be trips leaving before the campaign's own, now chosen last. Not done: a real send.
- Not covered: the pages each person viewed (the CRM does not keep them) and WhatsApp's limited-time offer template.

# Leads: exact times of status changes, confirmation without a client (production hotfix) — #1657 — 2026-12-23

- Issue #1657 (`v1`, bug). Branch `hotfix/1657-lead-status-history-20261223` from `main`, then the `develop` port. A status
  change no longer damages the time of the older ones, and a group trip lead without a client can be confirmed. Rows
  already damaged were repaired on 2026-12-24 where the time could be proven. See the [release note](releases/2026-12-23-lead-status-history.md).
- Live on staging (PR #1658, `a5ded7137`) and in production (PR #1661, `d7274b598`) since 2026-12-23. Checked on staging with
  invented leads, since deleted.
- Repair of the old rows, 2026-12-24: 14,588 of 22,012 damaged times in production (10,155 leads), 7,445 on staging (7,387
  leads), all read back right. Script: `scripts/wp-cli/repair-lead-status-times.php` (PR #1673 and PR #1674); its `undo` puts
  the old values back. The other times are lost. Nothing open.

# Waiting lists: automatic alerts (v2) — #989 — 2026-12-23

- Marketing epic #957. Branch `feature/989-waitlist-alerts-20261223` from `develop`; PR to `develop` only.
- When a full date has a free seat again or a trip gets a new date, the « Me prévenir » registrants are told by WhatsApp and
  email, all at once, at any hour; the history and the bookings show in « Listes d'attente », now a page of the new
  interface. Booking and capacity rules are unchanged. See [MARKETING.md](MARKETING.md#waiting-list-alerts-989).
- The public « Me prévenir » form refuses a date that still has a bookable seat and offers to book it.
- Off until a marketing manager turns it on with an approved template that fits. On staging: « liste_attente_place », approved
  by Meta on 2026-12-23 on the test account. Production needs its own, linking to triplan.ma, at the v2 launch (#622).
- On staging since 2026-12-23 (#1655). Real test the same day: booking cancelled at 21:40:58 UTC, WhatsApp sent at 21:45:18
  and delivered (4 min 20 s); the history shows it. Staging data restored, alert off again.
- Not checked with a real message: the alert's email, checked with a simulated send only.

# Staff app: leads for the sales team (v2) — #1637 — 2026-12-23

- Epic #1631. Branch `feature/1637-app-leads-20261223` from `develop`; PR to `develop` only.
- From the app, a commercial finds a lead, calls or writes on WhatsApp, changes its status and writes the note, through the
  CRM's own services. Screens in `triplan_mobile` (`develop`). See
  [field-module.md](field-module.md#leads-in-the-staff-app-1637-2026-12-23-staging-only).
- On staging since 2026-12-23 (#1654, #1656). Checked there the same day with ten invented leads: the app and the CRM
  leave the same status, reason, steps and note, and an open CRM page loses nothing. The app's screens checked on the
  iPhone simulator against staging. « Confirmé » on a test trip gives the same points, client status, seat and trip steps
  from both. Since then the app also asks before confirming on a past, full or off-sale departure (branch
  `feature/1637-app-departure-question-20261223`). Left: a real iPhone, a real Android phone, and the Google Sheet row
  (staging's receiver refuses every row).

# Inbox: answering emails, part 2 (v2) — #978 — 2026-12-23

- Marketing epic #957. Branch `feature/978-inbox-emails-reply-20261223` from `develop`; PR to `develop` only.
- An agent answers an email from « Boîte de réception »: it leaves as `contact@triplan.ma` through Amazon SES, signed with
  their name, in the client's thread, with a file if needed. A refused or bounced reply says why and the client counts as
  waiting again. See [MARKETING.md](MARKETING.md#emails-978).
- The Amazon and DNS resources of staging exist since 2026-12-23:
  [EMAIL-DNS.md](EMAIL-DNS.md#receiving-emails-for-the-inbox-978). First real email received the same day.
- On staging since 2026-12-23 (#1651). Real emails the same day: three received (photo and PDF identical), two replies
  delivered in 1 to 2 seconds, one with a PDF.
- Not checked with a real email (skipped by the user): the client's answer coming back to the CRM, checked with test data
  only, and the thread as the client sees it. To check at the v2 launch (#622).

# Staff app: guides' screens (v2) — #1635 — 2026-12-23

- Epic #1631. Branch `feature/1635-guides-screens-20261223` from `develop`; PR to `develop` only. The screens stay the
  web's; the app (`triplan_mobile`, same branch name) adds the keyboard, portrait and restart handling. See
  [field-module.md](field-module.md#guides-screens-in-the-staff-app-1635-2026-12-23-staging-only).
- Checked on the iPhone simulator: a whole group trip without network, a forced close, then sending and closure, with a demo
  server and on staging (test trip 208808). On a real iPhone the same day (test trip 208854): sign-in, a scanned ticket and five entries, one with its photo.
  Left for the pilot: waiting entries through a phone restart, the closure, the call and WhatsApp buttons; a real Android phone.
- Branch `fix/1635-payments-once-20261223`: a payment whose answer was lost no longer shows twice before its resend.

# Inbox: emails received, part 1 (v2) — #978 — 2026-12-23

- Marketing epic #957. Branch `feature/978-inbox-emails-receive-20261223` from `develop`; PR to `develop` only.
- Emails sent to the shared address and the website's contact form open a conversation in « Boîte de réception »: subject,
  text, files, quoted messages folded. Junk and automatic replies go to « Emails filtrés » for 30 days, and anyone puts a
  real one back. Schema 1.13.0 (table `wp_triplan_inbox_emails`, several files per message). See
  [MARKETING.md](MARKETING.md#emails-978).
- Off without the Amazon storage and its reading key, created on 2026-12-23. See
  [EMAIL-DNS.md](EMAIL-DNS.md#receiving-emails-for-the-inbox-978). The contact form part works at once.
- Next: part 2, answering from the CRM as `contact@triplan.ma` (above).

# Staff app: sign-in form and phone keys (v2) — #1634 — 2026-12-23

- Epic #1631. Branch `feature/1634-app-login-20261223` from `develop`; PR to `develop` only. User decision of the day: the
  app has its own form, not the CRM's sign-in page in a window.
- `CrmLoginFlow` decides once for the page and for the app (`checkPassword()`, `checkCode()`); `includes/Mobile/` holds the
  routes, the keys and what a key opens. Switch `tp_mobile_app_enabled`, default OFF. See
  [field-module.md](field-module.md#staff-app-sign-in-and-phone-keys-1634-2026-12-23-staging-only).
- Users page: « Téléphones connectés » in a user's « Sécurité » section, with
  « Couper l’accès » (core hook `users.devices`). The form itself is in `triplan_mobile`.
- On staging since 2026-12-23 (#1644, #1646), switch on; evidence and limits in the
  [release note](releases/2026-12-23-staff-app-sign-in.md). Left: real phones and Android.

# Inbox: notice of a client who writes and cost of a reply, part 3 (v2) — #982 — 2026-12-23

- Marketing epic #957. Branch `feature/982-inbox-notices-cost-20261223` from `develop`; PR to `develop` only.
- One bell notice per client who waits: the commercial in charge, or every commercial present when nobody can answer. It
  leaves the bells once someone replies, takes or resolves the conversation. Off production, the two test accounts only.
- The conversation and the template dialog say what the next WhatsApp message costs. See
  [MARKETING.md](MARKETING.md#inbox-977).
- User decision, 2026-12-23: on phones, these notices come with the staff application (#1638), not before.

# Inbox: response times, targets, waiting alert, weekly report, part 2 (v2) — #982 — 2026-12-23

- Marketing epic #957. Branch `feature/982-inbox-response-times-20261223` from `develop`; PR to `develop` only.
- Each wait of a client is recorded (schema 1.12.0, no backfill). Targets per channel in « Réglages marketing »; the bell
  tells the commercial in charge, then administrators; « En retard » and the red waiting time in the list; « Délais de
  réponse » by agent and by channel. New Action Scheduler job `triplan_inbox_delay_alerts`, every 5 minutes; off
  production it tells only the two test accounts. See [MARKETING.md](MARKETING.md#inbox-977).

# Mobile app: what the shell needs from the field files (v2) — #1633 — 2026-12-23

- Epic #1631. Branch `feature/1633-field-app-shell-options-20261223` from `develop`; PR to `develop` only.
- `field-sync.js` accepts `origin` (only with its own `fetch`) and `photos`. The « Terrain » page passes neither and
  behaves as before. The shell itself is on `develop` of `triplan_mobile`.

# Mobile app: native shell instead of Flutter, documentation (v2) — #1632 — 2026-12-23

- Epic #1631, parts #1632 to #1639. Branch `docs/1632-native-shell-20261223` from `develop`; the shared files (AGENTS,
  NEW-MACHINE, `triplan-crm-ui`) also go to `main` by PR. Documentation only.
- User decisions of 2026-12-23: Capacitor shell around `field-app.js` and `field-sync.js`; accompagnateurs and
  commerciaux; unlisted App Store link and Android APK; an early submission to Apple. Shared contract updated on its
  `v2` branch. Pending mobile acknowledgments are checked on a phone in #1635 (lead entries in #1637).

# Inbox: quick replies, channel filter, group actions, part 1 (v2) — #982 — 2026-12-23

- Marketing epic #957. Branch `feature/982-inbox-quick-replies-20261223` from `develop`; PR to `develop` only.
- « Réponses rapides »: texts shared by the team (user, 2026-12-23: everyone in the inbox may change them), with the first
  name, the payment link and the trip link filled for the conversation. A channel filter. Several conversations
  resolved or assigned at once; one that changed meanwhile is left as it is. Schema 1.11.0. See
  [MARKETING.md](MARKETING.md#inbox-977).
- Left in #982: response times, targets per channel, the waiting alert and the weekly report (part 2); notices of new
  conversations and the cost of a reply (part 3).

# CRM Next: a page that does not load no longer blames « Module des éditions » (v2) — #1628 — 2026-12-23

- Found while checking #1625. Branch `fix/script-error-text-20261223` from `develop`; PR to `develop` only.
- Triplan's `scriptError` setting in `assets/crm-next/app.js` gave every page the editions wording. It is removed: the
  core's « Module indisponible. Réessayez. » suits every page. `crm-next-app-retry.test.js` checks it on each of them.
- Triplan's own file: nothing to sync to ERP Next.

# CRM Next core: « Réessayer » no longer says « Action en cours de raccordement » (v2) — #1625 — 2026-12-23

- Found while updating the launch dossier (blocker B3 of [V2-LAUNCH.md](V2-LAUNCH.md)). Branch
  `fix/1625-retry-buttons-20261223` from `develop`; PR to `develop` only. Label « ERP Next »: synced to ERP Next after staging.
- 59 « Réessayer » buttons and the search's « Effacer la recherche » worked, but the workspace also handled the same click
  and showed the message of an action nobody registered. Each page now registers its button with
  `CrmNextWorkspace.extend({actions})`; a listener on one element stops the click. An action that is really not
  connected still shows the message.
- Two new test suites: every page is opened with its scripts failing, then retried; no listener may read an action by hand
  without stopping the click. Contract in [crm-next-core.md](crm-next-core.md), « Workspace part ».

# Marketing: pause, resume and budget of a Meta campaign (v2) — #1602 — 2026-12-22

- Issue #1602 (`v2 — 2027`), asked by the user. PR #1621 is on staging (`ebf30d125`), checked there against the
  simulated Meta; it stays there until the v2 launch (#622). In the « Campagnes » table, each Meta campaign shows its status and budget; an
  administrator can pause it, turn it back on or change its daily budget, up to 100 USD. Every action is confirmed,
  followed by a new reading in Meta and kept in a history.
- Only the production site reaches Meta. Staging and the local preview simulate it. No real campaign was changed.
- Production's Meta key was checked read-only on 2026-12-22 (user's OK): it already has `ads_management` and the
  advertiser role on the account; no new permission is needed.
- Open: the first real action is the user's, in production after the launch, compared with Ads Manager.
  See the [release note](releases/2026-12-22-campaign-actions.md) and [TECHNICAL](TECHNICAL.md), `CampaignControls`.

# Marketing: associate a campaign with its products (v2) — #1601 — 2026-12-22

- Issue #1601 (`v2 — 2027`), asked by the user. Branch `feature/1601-campaign-products-20261222` from `develop`. The
  « Campagnes » table flags a campaign whose name gives no product; an administrator chooses its products or
  « Aucun produit ». Figures other than « Même destination » do not change. PR #1606 is on staging (`b1a38ee34`),
  with a follow-up that shows the products by full title. Stays there until the v2 launch (#622).
  See the [release note](releases/2026-12-22-campaign-products.md).

# CRM Next: a section's fullscreen emptied the record (v2) — #1600 — 2026-12-22

- Reported by the user on a prestataire record. Branch `fix/1600-section-fullscreen-20261222` from `develop`; PR to `develop`
  only. Label « ERP Next »: the fix is in the shared core and is then synced to ERP Next.
- `responsive-workspace.css` listed three record wrappers and hid all the others: prestataires, activities, tasks, task
  types, users, roles and the edition pane of « Mon calendrier » went blank. The controller now marks the path to the
  grid instead. In « Mon calendrier », Escape restores the section before it closes the pane. See the
  [release note](releases/2026-12-22-section-fullscreen.md) and [crm-next-core.md](crm-next-core.md#application-workspace-sections).

# Dashboard Marketing: time from first contact to booking (production hotfix) — #1588 — 2026-12-22

- Issue #1588 (`v1`). Branch `hotfix/1588-first-contact-delay-20261222` from `main`, then the `develop` port with the CRM Next
  Dashboard Marketing. New block after « Campagnes »: bookings by time since the first contact, the share within 7 days and
  later, last 30 days by default. Read only; no schema or lead change. Definitions:
  [DASHBOARD-METRICS](DASHBOARD-METRICS.md#first-contact-to-booking--1588); [release note](releases/2026-12-22-first-contact-delay.md).
- CRM Next: block `mkt_first_contact` with its own renderer, and generic chart options in the shared
  `dashboard-charts.js` ([CRM-NEXT-DASHBOARDS](CRM-NEXT-DASHBOARDS.md)). ERP Next can take them with its next core sync.
- Live in production (PR #1594, `e40bfde21`) and on staging (PR #1597 and PR #1604, `e465f8a04`) since 2026-12-22. The user chose
  that date over mid-January, so « 30 derniers jours » is fully covered only from mid-January 2027.
- Production figures compared with a separate read-only count on 2026-12-22: identical on every bar.
- Open: a look at the block in the production CRM with a real account.

# Leads: transfer a payment to another lead (production hotfix) — #1574 — 2026-12-22

- Issue #1574 (`v1`). Branch `hotfix/1574-lead-payment-transfer-20261222` from `main`, then the `develop` port. The payment
  panel moves money to another lead: emptied sender « En attente », receiver « Payé », no sale or refund tracked, no email.
  Also fixes #1586: a lead stayed « Payé » after its last payment was deleted.
  Live in production (`3d5660678`) and on staging (`c80d0f7b2`) since 2026-12-22.
  See the [release note](releases/2026-12-22-lead-payment-transfer.md).

# CRM Next core: a busy linked record no longer locks the record being edited (v2) — #1596 — 2026-12-22

- Branch `fix/1596-linked-record-lock-20261222` from `develop`; PR to `develop` only. Found while checking #1574.
- `record-editor.js` `runAction`: when a linked record (`ids`) cannot be leased, nothing is sent and the record stays
  editable (status 422, the #645 rule). A linked record open read-only in the same page is asked for again instead of
  being reported as a draft. A lost connection still locks. Lead wording in `record-types.js`.
- Core file: to copy to ERP Next.

# Emails: alert on a blocked mail account, seven days of retries (production hotfix) — 2026-12-22

- Asked in chat after 310 production emails were given up, 292 of them while Hostinger blocked the account (7–11 September).
  A blocked account now shows a banner in the CRM and its emails wait up to seven days. Live on staging (PR #1576, with a
  bell notice) and production (PR #1575). See the [release note](releases/2026-12-22-email-outage-alert.md).
- Open: ask Hostinger why it blocked the account. The 310 old emails are not sent again.

# Triplan's equipment and who holds it (v2) — #1587 — 2026-12-22

- HR epic #1367 (D-62 to D-72). PR #1598 merged into `develop` as 69f262db and deployed on staging; #1614 only shows a price's
  centimes. Card « Sur staging ».
- « RH › Matériel » (administrators and organisers), « Mon matériel » (every staff account), the « Matériel » card of an
  employee file, the « Matériel à récupérer » task at a departure and one late-return reminder. New table
  `triplan_equipment`, permission `rh.equipment`. Bell only, nothing in the field app. See
  [HR.md](HR.md#equipment-1587) and the [release note](releases/2026-12-22-hr-equipment.md).
- Checked signed in as an organiser too: test account `qa-hr-organisateur`, kept on staging ([HR.md](HR.md)).

# Six HR rules changed after the review (v2) — #1568 — 2026-12-22

- HR epic #1367 (D-56 to D-61). PR #1570 merged into `develop` as 5f9bf5f84 and deployed on staging. Card « Sur staging ».
- Dated salaries in the employee file, « Rouvrir » on an approved month until it is paid, payslips in « Ma paie » once paid,
  a Team accompagnateur's commission in the month of return, « SPÉCIMEN » payslips for the accountant, 0 paid days for Freelance
  office staff. See [HR.md](HR.md#decisions) and the [release note](releases/2026-12-22-hr-rule-changes.md).
- Next for HR, last by the user's choice (D-21): the staff import (#1370, needs the spreadsheet's headers, and fills each
  salary's start date) and the sheet comparison (#1435, needs the link).

# Leave and absences of the office staff (v2) — #1377 — 2026-12-22

- HR epic #1367 (RH-34 to RH-43, D-23 to D-39). PR #1533 (with #1529) and the address fix #1554 merged into `develop`
  and deployed on staging. Card « Sur staging ».
- « Mes congés », « RH › Congés » with the settings, the « Congés » card of the employee file, « Absent · Nom » in
  « Agenda » (now open to the office roles) and the unpaid days on « Paie des salariés », with no deduction. See
  [HR.md](HR.md#leave-and-absences-1377) and the [release note](releases/2026-12-22-hr-leave.md).
- Settings are empty: the user or the accountant gives the yearly days, the counted weekdays and the family events.
- Derived rules reviewed with the user on 2026-12-22: rule 2 changed (D-56: paid days start at 0 for a Freelance contract,
  built in #1568); the others stay as built. For the inbox (#981): `Leaves::absentOn()` and `absentAmong()`.

# Salaried payroll and payslips (v2) — #1375, #1376 — 2026-12-22

- HR epic #1367 (RH-13 to RH-17). PRs #1526 (b73c2880) and #1545 (d79ff226) are on `develop` and staging. Both cards
  « Sur staging ». See [HR.md](HR.md#salaried-payroll-1375) and the release notes
  [payroll](releases/2026-12-22-hr-salaried-payroll.md) and [payslips](releases/2026-12-22-hr-payslips.md).
- The settings ship empty (D-22). A month with a missing value can't be approved, and no payslip opens before an administrator
  records the accountant's sign-off. The choices were reviewed with the user; the changes are in #1568.
- Waiting on the accountant: every value and rule in [HR-LISTE-COMPTABLE.md](HR-LISTE-COMPTABLE.md), and a test month. The
  criterion of #1375 (the test month matches exactly) can't be checked before.
- The invented settings and test pay of the staging checks are deleted: staging holds no payroll settings.

# Payzone: a second refund on one payment is confirmed (production hotfix) — 2026-12-22

- Reported in chat (lead 116867). Production Payzone repeats one `gatewayProvidedId` on every operation of a charge, so the
  second refund was taken for the first and dropped. `PayzoneRefundService::refundOperations()` now keeps each refund.
- Live on staging (PR #1543) and production (PR #1542); the reported group is repaired and no other payment was stuck. See
  the [release note](releases/2026-12-22-payzone-second-refund.md).

# Auto-entrepreneur status on accompagnateurs' files (v2) — #1528 — 2026-12-22

- HR epic #1367 (RH-09). PR #1530 merged into `develop` as 2f14ccd6 and deployed on staging. Card « Sur staging ».
- « RH › Employés », file of an account with the Accompagnateur role: section « Statut fiscal » with
  « Auto-entrepreneur » (Oui or Non), the ICE and the IF, both required with « Oui » and cleared otherwise. No effect
  on pay. See [HR.md](HR.md#employee-file--as-built-1368).
- Checked on staging with test accompagnateur 10927 (put back to empty) and test commercial 10929: refusals, save and
  reload, « Non », no section for office staff, 375, 768, 1024 and 1440 px.

# Team evaluation: transport questions for the whole team (production hotfix) — 2026-12-22

- Asked in chat, no issue. With one confirmed transport everyone answers the transport and driver questions; « Équipe
  affectée » only decides who receives the driver. Several confirmed transports split the questions by assignment; a
  member assigned to none answers for all of them (user decision, PR #1552 and `develop` port #1553). See
  [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#who-answers-about-a-transport) and the
  [release note](releases/2026-12-22-transport-feedback-everyone.md).
- PRs #1541 and #1552 deployed to production (4543f9ea); #1540 and #1553 checked on staging (c5f74b81). Shared contract:
  milnoir/triplan-shared-context#40, waiting for a person to merge it.

# Campaign results (v2) — #964 — 2026-12-22

- Marketing epic #957. Part 1, merged as a423cf3af (PR #1620) and on staging: « Résultats » on a launched campaign's follow-up
  (requests, bookings, payments, money, cost), by link and by reply. Links of real sends carry `utm_id=crm-<number>`, and
  such a request is never matched to a Meta campaign by its name. See [MARKETING.md](MARKETING.md#campaign-results-964).
- User decision, 2026-12-22: a booking counts within 30 days of a click on the link or of a reply, shown separately.
- Part 2, merged as bd13aa14c (PR #1623) and on staging: « Désinscriptions » on the follow-up, and « Comparer les
  campagnes » (each channel, then each campaign, as rates, over 3, 6 or 12 months).
- Real email test on staging, 2026-12-23: campaign 5 sent to one team address, opened, clicked, a booking made on the public
  form (it kept `crm-5`), then a test payment written straight to the ledger, not through the payment page. The campaign and « Rentabilité des campagnes » both gave 1 request, 1 paid,
  1 290 MAD, under « E-mail » and not as an ad. The request is in the trash, so campaign 5 shows 0 again.
- Left in #964: the clicks on WhatsApp cards, and the same real test for a reply on WhatsApp.

# Inbox: colleagues on leave (v2) — #981 — 2026-12-22

- Marketing epic #957. Merged as bc8e3cf3b (PR #1612), on staging, tested there with a real approved leave: the assignment rules pass over whoever has an approved
  leave (#1377), a present colleague takes over, and the client's first message after the return gives the conversation
  back. « Attribuer » names who is away. See [MARKETING.md](MARKETING.md#inbox-977).
- User decisions, 2026-12-22: a present colleague covers; the conversation goes back by itself, unless someone assigned it
  by hand during the leave. Only the language rule is left in #981 (the CRM records no language).

# Email campaigns: a test the mailbox refuses (v2) — #975 — 2026-12-22

- Marketing epic #957. Branch `fix/975-refused-test-email-20261222`. Found by the first real campaign on staging: a test email
  refused by the recipient's mailbox stayed « Testé » and opened the launch. It now reads « Test échoué » with the reason and
  the launch waits for another test. See [MARKETING.md](MARKETING.md#email-campaigns-975).
- Merged as f13fdf629 (PR #1595) and on staging, read back there on the real refused test.

# Email campaigns, part 5 (v2) — #975 — 2026-12-22

- Marketing epic #957. Branch `feature/975-email-destination-interest-20261222`: each person's destination of interest in
  the texts (`{{destination}}`) and the « Départs » blocks, with a default (`DestinationInterest`, `EmailDestinations`).
  See [MARKETING.md](MARKETING.md#email-campaigns-975).
- Owner's rule (2026-12-22): a favourite of the website first, else the latest request, never a trip already booked or made.
- Merged as 6c475e54 (PR #1560) and on staging. Follow-up `feature/975-email-destination-names-20261222`: names stored in
  capitals are written normally by `{{destination}}`.
- Last part of #975. Run for real once on staging on 2026-12-22 (« TEST réel #975 », with Amazon SES switched on for the
  test only): 6 emails, 5 delivered, 1 bounced on purpose. Not seen for real: a click in a sent campaign, the pause (needs
  100 emails) and the approval of large audiences.

# Email campaigns, part 4 (v2) — #975, #973 — 2026-12-22

- Marketing epic #957. Branch `feature/975-email-warmup-cap-20261222`: the marketing emails' daily cap and the pause on
  bounces or complaints (`EmailSendingLimits`). See [MARKETING.md](MARKETING.md#email-campaigns-975).
- Owner's choices (2026-12-22): a number set by hand in Réglages marketing, empty for none, none at first; over 2 % of
  bounces or 0.1 % of complaints in 7 days (from 100 emails) a campaign pauses until a person resumes it.
- #973 stays open: the warm-up itself runs before the v2 launch with the sending service's own tool.
- Not run for real: no email campaign can launch on staging until Amazon SES carries its email.

# Lead panel: « Groupe WhatsApp » hidden in v1 (production hotfix) — 2026-12-22

- Asked in chat after #1469. `develop` port of `hotfix/hide-lead-wa-group-20261222`.
  The section stays in the DOM in a hidden wrapper so the header status, « Organisateur » and the copy button keep
  working. See the [release note](releases/2026-12-22-hide-lead-whatsapp-group.md).

# Email campaigns, part 3 (v2) — #975 — 2026-12-22

- Marketing epic #957. Branch `feature/975-email-ab-subject-20261222`: the A/B test of an email's subject
  (`EmailSubjectSplit`, `CampaignStore` schema 1.2.0). See [MARKETING.md](MARKETING.md#email-campaigns-975).
- Owner's rules (2026-12-22): the subject opened by the larger share of its recipients wins and leaves by itself after
  the wait (4 hours first), subject A on a draw; a person with the send right may choose before.
- Not run for real yet: on staging Amazon SES does not carry the site's email (« Serveur actuel du site »), so no email
  campaign can launch there.

# Email campaigns, part 2 (v2) — #975 — 2026-12-22

- Marketing epic #957. Branch `feature/975-email-dynamic-blocks-20261222`, after part 1 (PRs #1499 and #1508, on
  staging; one test email from staging to Amazon's simulator went through SES and came back « Remis »).
- Three blocks read when the email is built, once a batch: « Départs » (a destination's next departures with places),
  « Cartes » (one to three departures, destinations or activities) and « Code promo » (an active travel code, shown
  only, never applied; only a code the payment page accepts). A departure sold out or a code no longer accepted
  pauses the campaign before anyone is claimed; a code's offer is part of what was tested. See [MARKETING.md](MARKETING.md#email-campaigns-975).
- Owner's decision: the personalisation by each person's destination of interest is part 5, after the A/B subject
  (part 3) and the warm-up cap (part 4, #973).
- Checked on staging with test code `TEST-EMAIL975` (owner's OK; staging only, left active): the code now stays on
  one line on phones (#1520). Email photos are light JPEG copies (`EmailPhoto`, about 200 KB instead of 1.3–1.7 MB).

# « Campagnes » compared with Meta, small samples, 25 October (production hotfix) — #1534 — 2026-12-22

- Issue #1534 (`v1`). Branch `hotfix/1534-campagnes-meta-bookings-20261222` from `main`, then the `develop` port (CRM Next
  « Coûts publicitaires » and « Campagnes »). Each campaign also shows its bookings and the bookings Meta credits to a
  click (7 days); the CPL is grey under 5 leads; « Meta : mis à jour à hh:mm » says when Meta was last read and whether that
  day is still partial. New hourly frequency for the Meta sync, with a growing wait after failures. Leads and CPL are unchanged. Schema `triplan_ad_spend` 1.3.0. See the [release note](releases/2026-12-22-campagnes-meta-bookings.md).
- In production since 22 December 2026 (PR #1537, 286b1de6). First full sync: 305 rows, no duplicate. With the user's OK:
  « Fréquence » is on « Toutes les heures » (first run at 15:18 UTC succeeded) and 25 October is corrected (October totals
  $2,552.86, no other month changed). Meta bookings show « — » before 22 November, days not read again. The production
  page itself has not been checked in a browser.

# Private trip linked to a group-trip destination (v2) — #1442 — 2026-12-21

- HR epic #1367 (RH-26). PR #1501 merged into `develop` as 479c5afa. PR #1507 merged as 0d854f9b: focus and name of
  the dropdown, spacing. PR #1514 merged as ad285193: a phone tap on ✓ is no longer lost, and a failed save keeps the
  pick. All three deployed on staging.
- A YouVIP or Business request has « Même expérience que » (a group-trip destination). Its private trip, once ended
  and not cancelled, counts in its accompagnateurs' experience for that destination: the team picker, the
  « Expérience » card and « Mon expérience ». Decisions D-17 to D-20 are in [HR.md](HR.md). The field app part (D-19)
  is #1500, owned by the field app owner. Shared contract: milnoir/triplan-shared-context#38 (into `v2`), mobile
  acknowledgment pending.
- Checked on staging with Business trip 208167 and YouVIP trip 208134, then in the browser at 375, 768, 1024 and
  1440 px; test data restored ([release note](releases/2026-12-21-private-trip-destination.md)). Card « Sur staging ».
- The tap the record host could drop (a held update rendered on a field's blur) is fixed in the CRM Next core: #1516,
  PR #1518. That PR removed the block's own guard from #1514; the kept pick after a failed save stays.

# Email campaigns, part 1b (v2) — #975 — 2026-12-21

- Marketing epic #957. Branch `feature/975-email-campaign-send-20261221`, after part 1a (PR #1499, merged as d9188c43
  and deployed on staging; checked there at 375, 768, 1024 and 1440 px).
- An email campaign launches once Amazon SES carries the site's email, keeps its layout as it was at the launch and
  is sent in batches like a WhatsApp one: consent right before each email, a log row « queued » before it leaves so
  it never leaves twice, a routing refusal pauses the campaign. The follow-up counts sent, delivered, opened, clicked
  and bounced from SES's events. An image block takes its picture from the media library (scope `campaign`).
- Staging's email provider is still « Serveur actuel du site »: a campaign launch there is refused until an
  administrator chooses Amazon SES. See [MARKETING.md](MARKETING.md#email-campaigns-975).

# « Confirmés » and places left count travellers on the trip (develop port) — #1504 — 2026-12-21

- Port of the production hotfix PR #1505 (`hotfix/1504-edition-traveller-counts-20261221`). The classic edition page
  and `Edition::get_group_trip_lead_stats()` (editions list, calendar, record panel and the CRM Next edition screen)
  count `Edition::TRAVELLING_STATUSES` (confirmed, current_trip, past_trip); « Non payés » and the booking capacity
  are unchanged. See the [release note](releases/2026-12-21-edition-traveller-counts.md). Rooming history: #1503.
- Port PR #1506 merged as 8d3034c0, deployed and checked on staging edition 208655 (confirmed 18, available 2).
  Production: PR #1505 merged as 93b6e9b2 and deployed on 2026-12-21; #1504 closed.

# Email campaigns, part 1a (v2) — #975 — 2026-12-21

- Marketing epic #957. Branch `feature/975-email-campaigns-20261221`. Owner's split: part 1 a basic campaign (1a draft,
  preview and test; 1b send in batches, pause, stop, results), part 2 dynamic blocks, part 3 A/B subject, part 4 the
  warm-up cap (#973).
- « Campagnes » prepares an email campaign: subject, preview text, layout, default first name and blocks (title, text,
  image link, button), `{{prenom}}`, UTM `newsletter` / `email` on every link, a sandboxed preview at computer and
  phone widths, a test to one address (only @triplan.ma off production) and the approval. Its launch waits for 1b.
  `CampaignStore` schema 1.1.0. See [MARKETING.md](MARKETING.md#email-campaigns-975).

# Inbox: internal notes and mentions, part 3 (v2) — #981 — 2026-12-21

- Marketing epic #957. PR #1493 (branch `feature/981-inbox-notes-mentions-20261221`) merged as ce289592 and deployed
  on staging; checked there with a note mentioning only QA Commercial (10934), then deleted.
- The composer switches between « Répondre » and « Note interne »; a note has its own draft and request, never the
  reply's, and can be written when the window is closed. Notes show between the messages, plain text, neither edited
  nor deleted. « @ » suggests the active administrators and commercials who read the inbox; each one still mentioned
  gets a bell notice that opens the conversation. Schema 1.9.0. See [MARKETING.md](MARKETING.md#inbox-977).
- Before it, the same day: PR #1490 (merged 50b986f1, on staging, checked) holds a reply when a colleague replied
  meanwhile, names each reply's sender and shows « … est en train de répondre ».
- User decisions on 2026-12-21: a held reply can still be sent; anyone who reads the inbox can be mentioned, a mention
  never gives access; notes show in the thread. Defaults stated: plain-text notes, no files, no edit or deletion.
- Availability and absences (user, 2026-12-21): the inbox waits for HR leave and absences (#1377, deferred) instead of
  keeping its own status. The language rule waits for a recorded language. All of #981 that can be built is on
  staging; card « Sur staging ».

# Team dialog: a refusal shows « Pas libre » at once (v2) — #1464 — 2026-12-21

- Bug #1464 (`v2 — 2027`, HR follow-up of #1433). PR #1492 merged into `develop` as 2dccaf04 and deployed on staging.
- `linkTeam` (`provider-link.js`, classic and CRM Next copies) reads the team context again after a refused add, so the
  person shows « Pas libre », greyed and not selectable, next to the kept message (D-13 in [HR.md](HR.md)).
- Checked on staging: edition 202053, `smoke_accB` marked not free while the dialog was open, keyboard only, 375–1440 px;
  test data restored ([release note](releases/2026-12-21-team-dialog-refresh.md)). Card « Sur staging ».
- PR #1496 (merged as 62cf37e1, deployed): the refused row, which moves to the end of the list, is scrolled into view.
  Checked unfiltered at 1024 and 375 px.

# CRM Next edition header shows the trip's last day (v2) — #1463 — 2026-12-21

- Bug #1463 (`v2 — 2027`, HR follow-up of #1433). PR #1491 merged into `develop` as 5d06046c and deployed on staging.
- `edition-data.js` sets `lastDay` to the day before the exclusive calendar `end` for every trip kind (it did so only
  for private trips), so a 3-day trip leaving on 7 January reads « 7 → 9 janvier » (D-16 in [HR.md](HR.md)).
- Checked on staging: edition 208470 reads « 20 → 22 décembre 2027 », like the availability grid; private trip 208166
  keeps 12–14 January; calendars unchanged; 375–1440 px. Card « Sur staging ».

# Cancellation policy page reads the CGV (production hotfix) — #1468 — 2026-12-21

- Issue #1468 (`v1`, bug). Branch `hotfix/1468-cancellation-from-cgv-20261221` from `main`, then the `develop`
  port. `/politique-annulation/` no longer has its own text: it shows the CGV article whose heading contains
  « annulation » (`BookingTerms::cancellationArticle()`), so editing the CGV in the CRM updates both pages. See
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#4-traveler-forms-and-consent) and the
  [release note](releases/2026-12-21-cancellation-policy-from-cgv.md).
- Develop port PR #1479 merged as 35bc9427 and deployed on staging, checked there (same text as the CGV, a CGV edit
  shows at once, 375–1440 px). PR #1478 merged as 9894427e and deployed to production on
  2026-12-21: triplan.ma `/politique-annulation/` matches `/cgv/` article 5; #1468 closed, card « En prod ».

# Inbox: conversations assigned by rules, part 2 (v2) — #981 — 2026-12-21

- Marketing epic #957. Branch `feature/981-inbox-auto-assign-20261221` from `develop`; PR to `develop` only.
- When a person writes and their conversation has no one who can answer it, the rules choose: the lead's responsible
  commercial, then the commercial set for the lead's product, then for the channel (each WhatsApp number, Instagram,
  Messenger), then turns among the ticked commercials; a cap skips a full person (not the lead's own commercial).
  Off until an administrator switches it on in « Réglages marketing › Attribution des conversations ». History lines
  name their rule (schema 1.7.0); the person gets a bell notice. See [MARKETING.md](MARKETING.md#inbox-977).
- User decisions on 2026-12-21: any unassigned conversation (and one whose person left) is assigned when someone
  writes; turns among the people an administrator ticks; cap setting, empty = none, the lead's commercial exempt;
  product and channel rules now, language later (the CRM records no language); administrators edit the rules.
- Still open in #981: availability and absences, internal notes and mentions, the « un collègue répond » signal.

# Lead panel: « Groupe WhatsApp » at the bottom (develop port) — #1469 — 2026-12-21

- Issue #1469 (`v1`): port of `hotfix/1469-wa-group-last-20261221` (PR #1476 to `main`). The group-trip lead panel
  template puts `leadWhatsAppGroup.php` after Métadonnées, and `TriplanWhatsAppGroups.mount` re-appends the lead's
  section last. See the [release note](releases/2026-12-21-lead-whatsapp-group-last.md).
- #1477 and #1484 merged and on staging; PR #1476 merged as 5f37ea4f and deployed to production; #1469 closed.

# Inbox: conversations assigned to the team, part 1 (v2) — #981 — 2026-12-21

- Marketing epic #957. Branch `feature/981-inbox-assignment-20261221` from `develop`; PR to `develop` only.
- « Attribuer » in a conversation's header gives it to a commercial, to someone else or to no one, with a note; the
  change is checked against the assignee the person saw (409 when it changed), kept in the history, and the new person
  gets a bell notice. The list shows « Toute l’équipe », « À moi » or « Non attribuées » with the assignee's initials.
  Schema 1.6.0. See [MARKETING.md](MARKETING.md#inbox-977).
- User decisions on 2026-12-21: only active commercials can be assigned; availability and absences are decided later.
- On staging since 2026-12-21 (PR #1475), checked with the staging-only « QA Commercial » (user 10934, role
  « Boîte de réception (QA) »). The layout fix `fix/981-inbox-assignment-layout-20261221` gives the contact's name and
  the search their room at 768 and 1024 px. On staging only one real commercial can open the inbox today: giving
  « Boîte de réception » to the Commercial role's menu is an owner setting.
- Still open in #981: automatic rules, availability, internal notes and mentions, the « un collègue répond » signal.

# Rooming keeps its travellers during and after the trip (production hotfix, develop port) — 2026-12-21

- No issue; found on staging edition 208655 (field app tutorial). Hotfix `hotfix/rooming-on-trip-travellers-20261221`
  from `main` (PR #1473); this port `fix/rooming-on-trip-travellers-develop-20261221` to `develop`.
  `get_edition_confirmed_lead_ids()` keeps `confirmed`, `current_trip` and `past_trip` leads, so the classic free
  rooms, the CRM Next « Chambres » count and « Placement » (#1165, #1166) and the field « Chambres » (#1167) keep the
  travellers once the lifecycle moves them on. See the [release note](releases/2026-12-21-rooming-on-trip-travellers.md).
- Port PR #1474 merged as 9b1cd153, deployed and checked on staging edition 208655 (board, field « Chambres » screen
  and packet, office save, free rooms). Production: PR #1473 merged as 72e3d0fb and deployed on 2026-12-21.

# HR availability window, late-change requests and reminders (v2) — #1434 — 2026-12-16

- Sub-issue of the HR epic #1367, P1, on top of #1432. Merged into `develop` (PR #1461) and on staging since
  2026-12-16, checked there ([release note](releases/2026-12-16-hr-availability-window.md)).
- Each month closes on the closing day of the month before it (setting, 15 by default). After it an accompagnateur's
  change is one request to all organisers (bell notice naming the trip); the first to answer accepts (days change,
  person stays on the trip) or refuses. Organisers decide and set the closing day in « Demandes en attente » on
  « Disponibilités ». Reminders once each from the daily HR job: on the 1st, and 3 days before closing to those with
  unanswered days. Details in [HR.md](HR.md#availability-window-and-requests-1434).
- User decisions on 2026-12-16: #1432's derived rules confirmed, D-11 kept, D-14 (each month closes on the closing day
  before it), D-15 (closing reminder 3 days before). Core hook `tasks.notice_links` added with the ERP Next core
  owner's review; shared-context `v2` entry with the mobile acknowledgment pending.

# HR team picker by availability and month grid (v2) — #1433 — 2026-12-16

- Sub-issue of the HR epic #1367, P1, on #1431 and #1432. PR #1460 merged into `develop` (`1ce96892`) and deployed on
  staging, checked there ([release note](releases/2026-12-16-hr-team-availability.md)).
- The team pickers (table and record, classic and CRM Next) label each accompagnateur « Libre », « Sans réponse » or
  « Pas libre · date » over the trip's days and order them free, no answer, on another trip, not free last (most
  trips to the destination first within each). Someone not free cannot be added, and every assignment path refuses
  them on the server with 422 (team editor, the move from a clashing trip, the classic planning move, the edition
  form and its weekly series). A member already on the trip who became not free stays, with a warning on their chip.
- « Disponibilités » without `user_id` is now the organisers' month grid (`GET triplan/v1/hr/disponibilites/grille`):
  one row per accompagnateur, one column per day, trips included, and who still has days to fill in.
- User decision on 2026-12-16: D-13 (some days free and the others without an answer reads « Sans réponse »). Details
  in [HR.md](HR.md#team-picker-and-month-grid-1433).

# Inbox: Instagram and Messenger ads give a lead its origin (v2) — #980 — 2026-12-16

- Marketing epic #957. Branch `feature/980-social-ad-referrals-20261216` from `develop`; PR to `develop` only.
- Meta's ad referral on an Instagram or Messenger message, on a Messenger postback or alone is kept on the
  conversation (`first_referral` / `last_referral`, same JSON as WhatsApp, `Inbox::socialReferral`), so a lead created
  from it reads `paid` with the ad id. See [MARKETING.md](MARKETING.md#instagram-and-messenger-979).
- Owner step: the Meta app must subscribe `messaging_referrals` (`page`) and `messaging_referral` (`instagram`), and
  the Page `messaging_referrals` ([INSTAGRAM-MESSENGER.md](INSTAGRAM-MESSENGER.md)); staging has not yet.
- Still open in #980: leads have no destination or edition.

# « Bibliothèque FAQ » address in CRM Next (v2) — #1455 — 2026-12-16

- Parity epic #621, found while preparing the launch (#622). Branch `fix/1455-faq-library-route-20261216` from
  `develop`; PR to `develop` only. `/CRM/faq-library` was refused to everyone on develop: its production page right
  (`'faq-library'=>'destination'`) was missing from `CrmNextApp\Access::pagePermission()`. Restored there (classic
  page and saved menu links); with CRM Next on, `Shell::redirectMovedPage()` (template_redirect 0, after the guard)
  sends the address to `/CRM/destination`, whose editors hold « Questions globales ». See
  [PROGRAMME-FAQ-LIBRARY.md](PROGRAMME-FAQ-LIBRARY.md#staging-crm-next).

# HR accompagnateur availability, « Mes disponibilités » (v2) — #1432 — 2026-12-16

- Sub-issue of the HR epic #1367, P1. PR #1451 merged into `develop` (`eaaf13aa`) and deployed on staging, checked
  there ([release note](releases/2026-12-16-hr-availability.md)). Card « Sur staging ». Shared-context PR
  milnoir/triplan-shared-context#35 (base `v2`, mobile acknowledgment pending).
- Accompagnateurs (Team and Freelance) mark days free or not free in « Mes disponibilités » (`/CRM/my-availability`),
  from today to three months ahead; organisers (`organisateur` and `administrator` roles) change anyone's days in
  « Disponibilités » (`/CRM/availability?user_id=`); every change is kept with its author. App-ready REST routes
  `triplan/v1/hr/disponibilites` (uuid per write, 409 on a stale version), append-only table `triplan_availability`.
  Details in [HR.md](HR.md#availability-1432) and the [release note](releases/2026-12-16-hr-availability.md).
- User decisions on 2026-12-16: D-10 (organisers by role), D-11 (rest of this month and three months ahead), D-12
  (not related to leave for now). #1433 (picker, month grid) and #1434 (window, requests, reminders) build on it.

# Inbox « Nouveau contact » and « Nouveau lead » (v2) — #980 part 3 — 2026-12-16

- Marketing epic #957. Branch `feature/980-inbox-new-contact-lead-20261216` (on top of the records' « Ouvrir la
  conversation » branch); PR to `develop` only.
- In « Associer »: « Nouveau contact » (CRM Next contacts module, first name enough, the WhatsApp number, origin
  shown) and « Nouveau lead · <pipeline> » (shared creation service) tie the conversation to what they create. The
  new lead takes the conversation's origin through the tracking contract (`ConversationLeadOrigin::apply`, #993).
  The WhatsApp profile name is the conversation's label; Meta's referral is kept on the conversation (schema 1.5.0).
  See [MARKETING.md](MARKETING.md#inbox-977).
- The dialog is a custom form rather than the shared `CrmCreate` wizard: an exception to U63 the user granted on
  2026-12-16, because the wizard's contact needs a last name and an e-mail a WhatsApp prospect rarely gives.
- Open in #980: leads have no destination or edition (booking-workflow territory); Instagram and Messenger ad
  referrals followed the same day (the #980 entry above).

# Records open a message's inbox conversation (v2) — #980 — 2026-12-16

- Marketing epic #957. Branch `feature/980-record-open-conversation-20261216` from `develop`; PR to `develop` only.
- On the lead's and the contact's « Messages » cards, a message of an inbox conversation shows « Ouvrir la
  conversation » under its steps (`conversation_url` in `triplan_message_events`), for those who may open the inbox.
  See [MARKETING.md](MARKETING.md#message-journal-962).

# v2 launch dossier (v2) — #622 — 2026-12-16

- Launch epic #622 (parity #621: all 50 sub-issues on staging). Branch `docs/622-v2-launch-dossier-20261216` from
  `develop`; PR to `develop` only. [V2-LAUNCH.md](V2-LAUNCH.md) maps the launch: steps, scope, blockers (no
  production switch yet, untested fallback and team host, day-one defects, write paths never run on staging),
  changes that go live without a switch, production configuration, contracts, branch reconciliation and rollback.
  The pinned session « Parity & v2 launch — owner » keeps it current.
- Updated 2026-12-23 (branch `docs/622-launch-dossier-20261223`): the week's HR, marketing and core work, the trial merge
  and gap check on fresh refs. New findings: HR and marketing links join the menus even with the switch off, and 60 « Réessayer »
  buttons also show a wrong « Action en cours de raccordement » message (the retry itself works; fixed by #1625).

# HR: accompagnateur experience per destination (v2) — #1431 — 2026-12-16

- HR epic #1367. Branch `feature/1431-hr-experience-20261216` from `develop`; PR to `develop` only.
- `Hr/Experience` counts each person's past, non-cancelled group trips per destination from the CRM's teams
  (repérage apart, unpublished planning counted). The team picker shows the trip destination's counts next to each
  name, most experienced first within the same availability (#1433 replaces that rank in `teamOrder`); the
  Accompagnateurs record has an « Expérience » card; each person sees theirs in « Mon expérience »
  (`/CRM/my-experience`). See [HR.md](HR.md#experience-1431).
- Private YouVIP/Business trips are left out: linking one to a group-trip destination is #1442 (filed 2026-12-16).
- Staging check (PR #1446, then the follow-up fix): the index matches an independent count through the `Edition`
  model for all 28 people once trips to deleted destinations are left out (6 trips of one person pointed to two
  deleted destinations); about 150 ms per request. No cancelled edition with a team exists on staging; upcoming
  ones are not counted.

# Comment tags notify in the CRM bell (production hotfix, develop port) — #1411 — 2026-12-16

- Issue #1411 (`v1`). Hotfix `hotfix/1411-mention-notification-20261216` from `main` (PR #1429, b60fe1dd, in
  production); this port `feature/1411-mention-port-develop-20261216` to `develop`. There the generic delivery lives
  in the CRM Next tasks module (`CrmNext\Modules\Tasks\CommentMentions`, hooks `comments.created` and
  `tasks.mention_threads`); Triplan registers its lead, contact, edition and provider threads
  (`CrmNextApp\Comments`). The bell link opens the record on the comment (`comment_id`), in CRM Next through
  `comments.js`. See [CRM-COMMENTS.md](CRM-COMMENTS.md#mention-notifications-1411) and the
  [release note](releases/2026-12-16-comment-mention-notifications.md).

# Inbox « Détacher » and link history (v2) — #980 part 1 — 2026-12-16

- Marketing epic #957. Branch `feature/980-inbox-contact-lead-creation-20261216` from `develop`; PR to `develop` only.
- « Détacher » in the inbox's « Associer » dialog takes the contact and lead off a conversation for good (`detached`,
  conversation schema 1.4.0): the next messages keep none until the team ties it again. Each choice is kept in
  `wp_triplan_conversation_links` and shown under « Historique ». Instagram and Messenger search by the name Meta gave.
  See [MARKETING.md](MARKETING.md#inbox-977).
- Next in #980: create a contact and a lead from a conversation with its origin (field contract asked of the
  tracking session, #993), and « Ouvrir la conversation » from the records' « Messages » cards.

# HR: accompagnateur availability and experience (interview) — #1431 to #1435 — 2026-12-16

- Interview with the user on planning trips' teams: availability entered in advance (each day free, not free or no
  answer; 1st–15th for next month, later changes as requests to organisers; « not free » blocks the pick) and
  experience per destination (past trips, repérage apart). Recorded in
  [HR.md](HR.md#accompagnateur-availability-and-experience-interview-notes) (D-08, D-09, RH-26 to RH-33).
- Issues #1431 (experience), #1432 (« Mes disponibilités »), #1433 (picker and month grid), #1434 (window, requests,
  reminders), #1435 (sheet comparison, needs the link), sub-issues of #1367, « Nouveau », priorities not set.

# Origin of leads created from an inbox conversation — #993 (for #980) — 2026-12-16

- v2 only (`develop`), asked by the Marketing v2 session: `ConversationLeadOrigin::apply($leadIds, $conversation)` writes
  the conversation's channel, first touch, last ad (campaign from `MetaAdCampaigns`), `lead_ctwa_clid`,
  `lead_messaging_channel` and `lead_conversation_id` onto leads the inbox creates; a campaign Meta cannot name yet is
  filled in by a background job. No event is sent yet: the
  `business_messaging` QualifiedLead/Purchase remain #993's next part. Contract in TECHNICAL.md.

# « Clients au départ » excludes cancelled paid leads (production hotfix, develop port) — #1363 — 2026-12-16

- Issue #1363 (`v1`, bug). Hotfix `hotfix/1363-clients-au-depart-20261216` from `main` (PR #1412); this port
  `fix/1363-clients-au-depart-develop-20261216` to `develop`. `paid_departures` in
  `LeadAnalyticsStore::getPerformanceTotals` counts only paid leads with status confirmed, current or past trip (the
  fill-rate statuses), on the classic dashboards and in CRM Next (`Dashboards.php`). Marketing « Clients » /
  « Coût par client », « Leads payés » and the Leads « Clients » filter stay as they are (user, 2026-12-16). See the
  [release note](releases/2026-12-16-clients-au-depart.md) and [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md).
- Port PR #1415 merged as 71ee1d97 and deployed on staging (5 « Clients au départ » on the three CRM Next dashboards
  for October); hotfix PR #1412 merged as 3240ed7b and deployed to production. #1363 closed, card « En prod ».

# Unfilled Meta parameters are no campaign — #1424 — 2026-12-16

- Issue #1424 (`v1`, bug), lead 117091 reported in chat: `hotfix/1424-unfilled-ad-placeholders-20261216` from
  `main`, then the `develop` port. `UnfilledAdParameter` empties « {{campaign.id}} » on new leads (after the
  channel and the last ad are decided) and hides it on older ones (panel, CPL by campaign, campaign returns).
  See the [release note](releases/2026-12-16-unfilled-ad-parameters.md).

# Lead tables: first touch and last ad dates — #1414 — 2026-12-16

- Issue #1414 (`v1`), asked in chat: `hotfix/1414-lead-table-touch-times-20261216` from `main`, then the `develop`
  port with the CRM Next lead list. Columns « Premier contact » and « Dernière pub · date » after « Dernière pub
  cliquée » (`LeadTouchTime`). See the [release note](releases/2026-12-16-lead-table-touch-times.md). The v2
  client timeline up to payment is recorded on #706.

# HR monthly pay statements and « Ma paie » (v2) — #1372 — 2026-12-16

- Sub-issue of the HR epic #1367, P1. PR #1418 merged into `develop` (`0eab8d6b`) with the user's OK and deployed on
  staging, checked there end to end ([release note](releases/2026-12-16-hr-monthly-pay.md)). Card « Sur staging ».
- New « RH › Relevés de paie » in CRM Next (`/CRM/pay-statements?month=YYYY-MM`): one statement per Freelance
  accompagnateur and month of departure (the #1371 trip lines), bonuses and deductions with a reason, « Valider le
  relevé » (a frozen copy; a later difference shows as an écart to carry by hand), then « Marquer payé » with the
  transfer's date and reference. Stored in the user meta `tp_hr_pay_<YYYY-MM>`. Right: page `rh.pay-statements` plus
  action `hr.approve-pay`. « Ma paie » (`/CRM/my-pay`): the person's own approved months, read only. Details in
  [HR.md](HR.md#monthly-pay-statements-1372).
- User decisions on 2026-12-16: Freelance only, frozen after approval, 33.33 shares, CRM page now and field app
  later, and D-07 (a month waits until its trips are back). Other derived rules are listed in HR.md, to confirm.

# Fake-lead AJAX actions removed — #1333 — 2026-12-16

- Issue #1333 (`v1`), found during #1324 and chosen as a hotfix in chat: `hotfix/1333-remove-send-event-to-meta-20261216`
  from `main`, then the `develop` port. Removes the public `send_event_to_meta` and its twin `send_event_to_tiktok`
  (fixed fake Lead from hard-coded personal data). See the [release note](releases/2026-12-16-remove-fake-lead-actions.md).

# HR exit and contract-end reminder (v2) — #1369 — 2026-12-15

- Sub-issue of the HR epic #1367, P1. PR #1398 merged into `develop` (`b0d8f7b4`) and deployed on staging, checked
  there end to end ([release note](releases/2026-12-15-hr-exit-reminder.md)). Card « Sur staging ».
- The employee file's « Départ » card records a date and a reason; on that date the account switches to Former
  (sign-in blocked, sessions revoked): at once for a date already reached, otherwise by the daily check
  `triplan_hr_daily` at 00:01 site time. The file is then read only under « Anciens ». 30 days before a CDD or stage
  ends, the administrators get one « Contrat à renouveler » task per end date. Details in
  [HR.md](HR.md#exit-and-contract-end-reminder-1369).
- User decision (2026-12-15, [HR.md](HR.md#decisions) D-06): the file turns read only and moves to « Anciens » on the
  exit date, not when the exit is recorded.

# HR trip pay of the accompagnateurs (v2) — #1371 — 2026-12-15

- Sub-issue of the HR epic #1367, P1. PR #1401 merged into `develop` (`71d92f01`) and PR #1404 (`?month=` reached
  the page; `43790a80`), both deployed on staging and checked there with real trips and the four cases of the issue
  ([release note](releases/2026-12-15-hr-trip-pay.md)). Card « Sur staging ».
- New « RH › Paie des voyages » in CRM Next (`/CRM/trip-pay?month=YYYY-MM`): per trip, each accompagnateur's and
  repérage member's nights × daily rate (destination rate first, else `EmployeeFiles::pay()`; Freelance contracts
  only) and the commission on the extras margin (Σ `prix` − `prix_achat`) shared by the accompagnateurs; pending
  until the bilan is validated. « Réglages » holds the commission percentage (option `tp_hr_trip_pay`) and the
  destinations' daily rates (meta `tp_hr_daily_rate`). Right: page `rh.trip-pay` plus action `hr.trip-pay`.
  The office « Bilan terrain » names activities without a buy price. Details in [HR.md](HR.md#trip-pay-1371).
- Five rules confirmed by the user the same day (extras left out, rows without buy price left out and named, no
  field app = 0, contract decides Freelance, no bilan = pending until #1372). #1372 adds up `TripPay::month()`.

# Field cash « Ma caisse » and the trip's treasurer (v2) — #1374 — 2026-12-15

- Sub-issue of the HR epic #1367. Branch `feature/1374-field-cash-20261215` from the #1373 branch (PR #1392); PR to
  `develop` only, after #1392 is merged. Refs #1374.
- `FieldCash` maps « Ma caisse » and treasury steps to `Hr\CashLedger` (`GET /field/caisse`,
  `POST /field/caisse/events`); packet `caisse`; `charges[].cloture`; « Clôturer » refused without a treasurer or
  while a member holds trip cash. Details in [field-module.md](field-module.md#cash-of-the-team--ma-caisse--and-the-trips-treasurer-1374-2026-12-15-staging-only).
- Money and closure change: staging check with real ACF data on edition 208470 (smoke_accA/B through
  `rest_do_request`, QA in the browser) and the user's OK before the merge. The gate blocks every closure on staging
  until a treasurer is taken.

# HR cash ledger of the accompagnateurs (v2) — #1373 — 2026-12-15

- Sub-issue of the HR epic #1367, P1. Part 1: PR #1392 merged into `develop` (`ba25c7e5`) and deployed on staging,
  checked there end to end ([release note](releases/2026-12-15-hr-cash-ledger.md)).
- Part 2: PR #1400 merged into `develop` (`f481fde6`), deployed on staging and checked there
  ([release note](releases/2026-12-15-hr-cash-office.md)); the card is « Sur staging ». Content: « RH › Caisses » (balances, a person's cash, record an
  advance, confirm hand-ins), the limit and its task (RH-23), `CashOffice`, `CashLimit`, `CrmNextCash`, and the right
  `rh.cash` + `hr.cash` in `HrAccess` (approved by the HR owner the same day): holders see every balance and record
  advances; hand-in confirmation stays with the named administrator and the limit with administrators.
- Part 1 back end: table `triplan_cash_ledger`, `Hr/CashLedger` (advances, hand-ins, transfers, the trip's
  treasurer, reads) and `CashLedgerSync` (trip cash from field rows, fired by `triplan_field_entries_applied`).
  Rules confirmed by the user the same day: one treasurer per trip, trip balances settled to 0 before « Clôturer ».
  Interface in [HR.md](HR.md#cash-ledger-1373).
- The field side (#1374, PR #1399) is on `develop`; its app calls the same service.

# HR employee file (v2) — #1368 — 2026-12-15

- Epic #1367, P1. Branch `feature/1368-hr-employee-file-20261215` from `develop`; PR to `develop` only. Refs #1368.
- New « RH › Employés » in CRM Next (`/CRM/employees`): every staff account, « Actifs » and « Anciens », and a
  private file per person (personal details, contract, pay details, scanned documents). Right: page `rh.employees`
  from the role's menu plus the « RH » action `hr.files` (`HrAccess`), checked on every operation and download.
  Storage: user meta `tp_hr_file` and `tp_hr_documents`, document bytes in the private directory. Pay tasks read
  `EmployeeFiles::pay()`. Details in [HR.md](HR.md#employee-file--as-built-1368) and the
  [release note](releases/2026-12-15-hr-employee-file.md).
- Staging check uses synthetic values only. The prefill from a linked customer contact stays unconfirmed.

# CRM Next « Rôles » direct page (v2) — #661 — 2026-12-15

- Parity epic #621, last open parity task. Branch `feature/661-crm-next-roles-20261215` from `develop`; PR to
  `develop` only. Refs #661.
- `/CRM/roles` redirected to the dashboard (`access_denied=1`), even for administrators: `roles` had no right.
  `Access::pagePermission()` now maps it to `users` (`configuration.users`), the shell titles it « Rôles », and
  `public/pages/roles.php` lets the router render it. `?role_id=` opens a role; `app.js` marks « Utilisateurs » in
  the menu there. No core change.
- No right changes for anyone: the page admits exactly who `/CRM/users` admits. Module rights stay the assigned
  menu, as in production. See [CRM-ACCESS.md](CRM-ACCESS.md#direct--rôles--page-661-2026-12-15) and the
  [release note](releases/2026-12-15-crm-next-roles.md).
- Staging check stays read-only: open `/CRM/roles` and a role, compare with `/CRM/users?tab=roles`; never save.

# CRM Next « Historique des fiches » (v2) — #668 — 2026-12-15

- Parity epic #621, P3. Branch `feature/668-crm-next-object-history-20261215` from `develop`; PR to `develop` only.
- `/CRM/object-history` opens in CRM Next on staging (`object-history-page.js`, `object-history.css`) over the unchanged
  `triplan_object_history` action: filters, versions, compare, restore preview and restore. The only PHP change is
  `Shell::objectHistory()` (record types, capture flag) and the page title. See
  [CRM-NEXT-OBJECT-HISTORY.md](CRM-NEXT-OBJECT-HISTORY.md) and the
  [release note](releases/2026-12-15-crm-next-object-history.md).
- Staging check stays read-only: browse and compare only, never restore.

# CRM Next « Tâches planifiées » (v2) — #668 part — 2026-12-15

- Parity epic #621, P3. Branch `feature/668-crm-next-cron-audit-20261215` from `develop`; PR to `develop`.
- `/CRM/cron-audit` opens in CRM Next on staging (`cron-audit-page.js`, `cron-audit.css`) over the new read-only
  `triplan_next_cron_audit`; runs post the classic `run_scheduled_action_now`, unchanged. See
  [CRM-NEXT-CRON-AUDIT.md](CRM-NEXT-CRON-AUDIT.md) and the
  [release note](releases/2026-12-15-crm-next-cron-audit.md).
- Staging check stays read-only: never press « Exécuter » or « Tester » there, it runs the real job.
- PR #1354 merged and deployed. Its staging check found the queue and history tables too narrow at 1024 px: branch
  `fix/668-cron-audit-table-width-20261215` stacks them below 900 px of page width (CSS only).

# HR module (v2): requirements brief and epic — #1367 — 2026-12-15

- Branch `docs/1367-hr-brief-20261215` from `develop`; PR to `develop` only. Refs #1367.
- Feature interview with the user: a Triplan-only HR module for office staff and accompagnateurs. The brief
  [HR.md](HR.md) holds the decisions and requirements RH-01 to RH-23 (accompagnateur pay, employee file, salaried
  payroll, accompagnateur cash balance); leave and absences is deferred. Epic #1367, sub-issues #1368–#1377, all in
  « Nouveau » with category « Prestataires & équipe »; priorities are proposals awaiting the user.
- Nothing built yet. Waiting on: the staff spreadsheet's headers (#1370), the accountant's payroll rules (#1375),
  the extras cost rule with the field app owner session (#1371). Owner: the pinned « HR management for Triplan CRM
  v2 » session.

# CRM Next « Docs » (v2) — #668 part — 2026-12-15

- Parity epic #621, wave 3. Branch `feature/668-crm-next-docs-20261215` from `develop`; PR to `develop` only. Refs #668.
- `/CRM/docs` and `/CRM/docs?doc=<slug>` open in CRM Next (`docs-page.js`, `docs.css`) over the new read-only
  `triplan_next_docs` (`CrmNextDocs`), which renders the classic partials unchanged behind each guide's own
  `docs.<slug>` right. The guide texts are not copied; the tracking guide stays the tracking owner's. See
  [CRM-NEXT-DOCS.md](CRM-NEXT-DOCS.md) and the [release note](releases/2026-12-15-crm-next-docs.md).
- Staging check is read-only: open the list, each guide and the SEO page's guide links.

# CRM Next data recovery pages (v2) — #635, #668 part — 2026-12-15

- Branch `feature/635-crm-next-data-recovery-20261215` from `develop`. `/CRM/explicit-sources` and `/CRM/data-recovery`
  in CRM Next over the classic `data_recovery_*` handlers, unchanged. See
  [CRM-NEXT-DATA-RECOVERY.md](CRM-NEXT-DATA-RECOVERY.md) and the
  [release note](releases/2026-12-15-crm-next-data-recovery.md). Pushed; PR to `develop`.
- Staging check stays read-only: open the pages and run analyses only. Opening « Historique » is a read there: the
  archive table and its install flag already exist on staging (checked 2026-12-15).

# Lead without a type opens instead of a 500 (`get_single_lead`) — 2026-12-15

- Found during the #1187 staging checks. Branch `feature/get-single-lead-no-item-type-20261215` from `develop`; PR to
  `develop`. No issue filed. The user confirmed the behavior in chat: a lead with no `item_type` term returns
  `item_type: ''`.
- `AdminAjaxHandler::get_single_lead` read `wp_get_post_terms(...)[0]`, which is null without a term; the status label call
  then threw a TypeError (HTTP 500). Status labels now fall back to the default pipeline (`groupTrip`), and the product,
  activity and group-trip blocks are skipped. Staging leads without a type: 98928 and trashed 208297–208303. Test:
  `tests/phpunit/Classes/GetSingleLeadItemTypeTest.php` (field suite).
- `main` has the same code (lines 2039–2044): a production fix needs a separate `hotfix/*` and the user's permission.

# Options Triplan in the new CRM (v2) — #663 — 2026-12-15

- Parity epic #621, P3. Branch `feature/663-crm-next-triplan-options-20261215` from `develop`; PR to `develop`.
- `/CRM/triplan-options` opens in CRM Next on staging (`triplan-options-page.js`, `triplan-options.css`) over the new
  read-only `triplan_next_triplan_options`. Saves stay classic: `triplan_wa_group_message` and the four admin-post
  forms, posted unchanged. No save, validation or payment code changed. See
  [CRM-NEXT-TRIPLAN-OPTIONS.md](CRM-NEXT-TRIPLAN-OPTIONS.md) and the
  [release note](releases/2026-12-15-crm-next-triplan-options.md).
- To report, not changed: the payment form keeps its `edit_posts` right while the other sections need
  `manage_options`; `triplan_save_booking_terms` and `triplan_save_legal_notice` stay outside the CRM Next page map.

# Inbox « Associer »: a conversation's contact and lead (v2) — #977 — 2026-12-15

- Marketing epic #957. Branch `feature/977-inbox-link-contact-lead-20261215` from `develop`; PR to `develop` only.
- In « Boîte de réception », « Associer » (or the pen) ties a conversation to a contact found by name, e-mail or phone
  and to one of its leads or none (`InboxLinks`). The conversation and its messages take them, the identity register
  remembers the contact for the address, and a later WhatsApp status keeps a message's links. See
  [MARKETING.md](MARKETING.md#inbox-977).

# WhatsApp carousel cards from the catalogue (v2) — #967 — 2026-12-15

- Marketing epic #957. Branch `feature/967-carousel-catalogue-20261215` from `develop`; PR to `develop` only. Refs #967.
- Each carousel card in « Campagnes » takes a content from the catalogue (an upcoming departure, a destination or an
  activity); its photo, name, date, price, places and link with the campaign's UTM are read at each send
  (`CampaignCatalogue`). Anything stale (full, past, unpublished, photo not JPEG/PNG) is a problem: the test and launch
  wait, a running campaign pauses. See [MARKETING.md](MARKETING.md#whatsapp-campaigns-968).
- Staging: PR #1326 lets template writes reach Meta's test account (`TRIPLAN_WHATSAPP_TEST_ACCOUNT_ID`, set);
  `triplan_prochains_departs_carrousel` (3 cards, links `https://staging.triplan.ma/{{1}}`) is approved by Meta.
- Card photos from the media library now go to Meta as media ids (`CampaignMedia`, branch
  `fix/967-carousel-media-ids-20261215`): each new carousel's first send by link had failed with error 131000.

# Tracking simulator: nothing to Meta, TikTok test events only — #1324 — 2026-12-15

- Issue #1324 (`v1`), reported by the Parity session (#667 port) and chosen as a hotfix in chat:
  `hotfix/1324-simulator-test-events-20261215` from `main`, then the `develop` port. The simulator sends nothing to Meta (Meta keeps
  test-coded events for targeting; owner's choice) and sends TikTok a Lead only with the new key
  `TIKTOK_TEST_EVENT_CODE`. See the [release note](releases/2026-12-15-tracking-simulator-test-events.md).

# CRM Next « Finance » — #662 — 2026-12-15

- Issue #662 (`v2 — 2027`, parity epic #621, wave 2). Branch `feature/662-crm-next-finance-20261215` from `develop`,
  PR to `develop`; the parity coordinator lands it.
- `/CRM/finance` in CRM Next: payment methods and targets editor (`finance-page.js`, `finance.css`) over the shell's
  `finance` configuration and the unchanged `save_crm_finance_config`; `Shell::financeEditor()` gives the edit right.
  No change to `CrmFinanceConfig`, payments or Google Sheets. See [CRM-NEXT-FINANCE.md](CRM-NEXT-FINANCE.md) and the
  [release note](releases/2026-12-15-crm-next-finance.md).

# Golden reference: `loading-records` stable — #1187 — 2026-12-15

- Branch `fix/1187-golden-loading-records-20261215` from `develop`; PR to `develop` only. Test harness only, no app change.
- `loading-records` differed when `develop` was compared with itself. Two timers caused it: the 15 s lease heartbeat
  refreshes the comment toolbar to read-only under the skeleton, and the task center's 30 s badge rewrite leaves Chrome
  reporting the header's auto margin as 0px. The scenario now refreshes the editor after each skeleton, and every capture
  lays the page out afresh (`snapshot.js`). See [the golden README](../tests/browser/crm-next-golden/README.md#determinism).
- The committed `reference/` was not re-recorded: it already predates later `assets/crm-next` changes, and
  `--baseline` is the gate. On the same code, a recording with the new snapshot differs from the old one only where the
  old one held a stale state: the `div.header-actions` line of `leads-shell` (`--my-tasks`, `--task-inbox`,
  `--create-menu`, `--row-menu`), `loading-editions--table` and two `create-forms` captures, and the anti-aliasing of
  the dialog title in eight `create-forms` screenshots (repainted after the fresh layout; same boxes and styles).

# Simulateur de tracking in the new CRM (v2) — #667 — 2026-12-15

- Parity epic #621, wave 2. Branch `feature/667-crm-next-tracking-simulator-20261215` from `develop`; PR to `develop`
  only. Refs #667.
- `/CRM/tracking-simulator` in CRM Next: the map of the tracking chain (nine nodes with their live state) and the
  simulation (utm_source, utm_campaign, confirmation, result steps that also mark their node), over the classic
  `tracking_diagnostics` and `tracking_simulate` actions, unchanged. Only server change: the page title. See
  [CRM-NEXT-TRACKING-SIMULATOR.md](CRM-NEXT-TRACKING-SIMULATOR.md) and the
  [release note](releases/2026-12-15-crm-next-tracking-simulator.md).
- Staging check is read-only: never run the simulation (it sends events to Meta and TikTok).

# WhatsApp campaigns send carousels (v2) — #967 part 2 — 2026-12-15

- Marketing epic #957. Branch `feature/967-whatsapp-carousel-sending-20261215` from `develop`; PR to `develop` only.
  Refs #967.
- « Campagnes » sends an approved carousel: each card takes its image or video link and its variables, typed per
  campaign (filling from the catalogue is a later part). The send panel shows the cards. See
  [MARKETING.md](MARKETING.md#whatsapp-campaigns-968).
- Meta documents a media id for card headers; the campaigns send a `link`, as for a media header. The staging test
  with Meta's sample `jaspers_market_media_carousel_v1` checks it.

# Composer security advisories — 2026-12-15

- `composer audit` on `develop` reported 9 advisories (PhpSpreadsheet 5.9.0, Guzzle 8.0.1 via `google/auth`).
  Branch `fix/composer-audit-20261215`: lock-only update to PhpSpreadsheet 5.10.0 and Guzzle 8.6.4 (with
  psr7 3.6.1, promises 3.2.0, deprecation-contracts v3.8.1); audit now clean. See the
  [release note](releases/2026-12-15-composer-audit.md). `main` still locks the vulnerable versions (hotfix needed).

# Ticket PDF with QR code and field app scanning (v2) — #1280 — 2026-12-15

- Owner request: every successful payment email carries a PDF ticket per traveller; its QR code holds the lead id
  (`/CRM/terrain/?billet=<lead>`) and opens the field app, which marks the traveller present for their own trip
  leader or says which trip and leader they are with; a scanner button on Présences. Parts #1281 (PDF), #1282
  (email), #1283 (link in the field app), #1284 (scanner button). Staging only.
- Mockup validated by the owner on 15 December 2026, with the proposed rules (family: one page per traveller;
  every successful payment; group trips only; the booking's money block). Libraries chosen by the owner: dompdf and
  chillerlan/php-qrcode on the server, the browser's reader with a jsQR fallback in the field app.
- #1281 done on `feature/1281-ticket-pdf-20261215`: `TicketData`, `TicketPdf`, brand `.ttf` fonts; see
  [TICKETS.md](TICKETS.md).
- #1282 on `feature/1282-ticket-email-20261215`: the group-trip payment email carries the ticket, built at each
  send (`TicketAttachment`).
- #1283 on staging (PR #1294): `?billet=` in the field app, `GET /field/billets/{id}`, plain page before sign-in;
  shared-context PR #30 merged into the shared contract's branch `v2` on 15 December (with #29 and #31; v2
  contract work never goes to its `main`, #1347). Mobile acknowledgment still requested.
- #1284 on staging (PRs #1306, #1308): scanner button on Présences, `BarcodeDetector` with jsQR 1.4.0 as fallback.
  Follow-up on `feature/1284-scan-toast-20261215`: one read closes the scanner; big toast coloured by outcome
  (green present, cyan another trip, red no ticket); the other-trip dialog becomes the blue toast.

# Field app: counter in the « Ne répond pas » badge (v2) — #1338 — 2026-12-15

- Owner request: when a traveller is marked « Ne répond pas », the badge shows the mark's icon instead of the word,
  with a small counter of the time since. Branch `feature/1338-etat-counter-20261215`.
- The server keeps the mark's time (`etat_terrain_depuis`), the packet sends `etat_depuis`, the `etat` event
  takes an optional `depuis` so « Annuler » keeps the first time. Shared-context PR #31 merged into its branch
  `v2`; mobile acknowledgment requested. See [field-module.md](field-module.md) and the
  [release note](releases/2026-12-15-etat-counter.md).

# Lead tables: « Dernière pub cliquée » column — #1276 — 2026-12-15

- Issue #1276 (`v1`), asked in chat as a hotfix: `hotfix/1276-lead-table-last-ad-20261215` from `main`, then
  the `develop` port with the CRM Next lead list. Column `last_ad` (`LeadLastAd`) next to « UTM Source » in the
  « Voyages de groupe » and « Business » tables and the CRM Next lead list; empty without an ad click. See the
  [release note](releases/2026-12-14-last-ad-click.md).

# GA4 loader and Meta campaign loader in the new CRM (v2) — #666 part 2 — 2026-12-14

- Parity epic #621, wave 1. Branch `feature/666-crm-next-analytics-loaders-20261214` from `develop`; PR to `develop`.
- `/CRM/ga4-loader` and `/CRM/meta-campaign-loader` open in CRM Next on staging (`ga4-loader-page.js`,
  `meta-loader-page.js`, `analytics-loaders.css`) over the classic `triplan_ga4_loader` and
  `triplan_meta_campaign_loader` actions, unchanged. The shell gives their nonces on each page only, to the
  administrators with the page's right (`Shell::ga4Loader()`, `Shell::metaLoader()`). No server logic changed.
  See [CRM-NEXT-ANALYTICS-LOADERS.md](CRM-NEXT-ANALYTICS-LOADERS.md) and the
  [release note](releases/2026-12-14-crm-next-api-keys-part2.md).
- Staging check is read-only: never save or test the GA4 connection, start, resume or stop a load.

# Cycles de vie et workflows in the new CRM (v2) — #664 part 2 — 2026-12-14

- Parity epic #621. Branch `feature/664-crm-next-lifecycles-editor-20261214` from part 1; PR to `develop` only.
  Refs #664.
- « Workflows » now edits the custom workflows in CRM Next: settings and start conditions, a diagram (drag cards,
  connect output points, arrow keys, zoom, « Organiser »), the steps list, the inspector and « Simuler sans exécuter »
  through the classic `triplan_journey` `simulate`, unchanged. See [CRM-NEXT-LIFECYCLES.md](CRM-NEXT-LIFECYCLES.md#workflow-editor-part-2)
  and the [release note](releases/2026-12-14-crm-next-lifecycles-part2.md).
- Not ported: the staging-only diagram of the built-in handlers (`NativeWorkflowMap`); its layout stays in the draft.

# Formulaires d’évaluation in the new CRM (v2) — #650 — 2026-12-14

- Parity epic #621. Branch `feature/650-crm-next-evaluation-forms-20261214` from `develop`; PR to `develop` only.
  Refs #650.
- `/CRM/evaluation-forms` in CRM Next: the six form types as tabs (`?type=`), each with its journey (flow line,
  notes, email and WhatsApp links, the group-trip or activity / YouVIP / team WhatsApp workflow, the shared send
  time with its example), the form editor (texts, questions: edit, hide, require, KPI, « non concerné », team scope,
  reorder, remove, add) and a live preview. Reads through the new staging endpoint `triplan_next_evaluation_forms`
  (`CrmNextEvaluationForms`); saves through the four classic actions unchanged. See
  [CRM-NEXT-EVALUATION-FORMS.md](CRM-NEXT-EVALUATION-FORMS.md) and the
  [release note](releases/2026-12-14-crm-next-evaluation-forms.md).
- #650 then waits for the v2 launch (#622).

# CRM Next asset version computed on the server (v2) — #1271 — 2026-12-15

- Branch `feature/1271-crm-next-asset-version-20261215` from `develop`; PR to `develop` only. Refs #1271.
- `assetVersion` is no longer in `assets/crm-next/bundle-manifest.json`: `CrmNext::config()` hashes the bundle on
  the server (same value as before for the same files), cached by a file fingerprint. The build no longer writes it
  and `build-crm-next.py --stamp` is gone. See [crm-next-core.md](crm-next-core.md#asset-version-1271) and the
  [release note](releases/2026-12-15-crm-next-asset-version.md).

# CRM Next core: « Not yet in the core » after phase 7 (v2, ERP Next phase 7) — #1187 close — 2026-12-15

- Branch `docs/1187-crm-next-not-yet-in-core-20261215` from `develop`; PR to `develop` only. Refs #1187.
- `docs/crm-next-core.md` « Not yet in the core » lists every core file the vocabulary ratchet still counts (713 words
  after #1187), including the files #1187 did not cover, with what each holds. Docs only.

# Cycles de vie et workflows in the new CRM (v2) — #664 part 1 — 2026-12-14

- Parity epic #621. Branch `feature/664-crm-next-lifecycles-20261214` from `develop`; PR to `develop` only. Refs #664.
- `/CRM/lifecycle-workflows` in CRM Next: lead types, « Cycle de vie » (advance states and statuses), the built-in
  automations, the list of workflows and « Journal » (runs, lead filter, stop a waiting run), with the classic draft,
  publication and reset. Reads through the new staging endpoint `triplan_next_lifecycles` (`CrmNextLifecycles`);
  saves, journal and stop through the classic `triplan_journey`, unchanged. See
  [CRM-NEXT-LIFECYCLES.md](CRM-NEXT-LIFECYCLES.md) and the [release note](releases/2026-12-14-crm-next-lifecycles-part1.md).

# CRM Next « Notifications push » (v2, parity) — #659 — 2026-12-14

- Parity epic #621, wave 1. Branch `feature/659-crm-next-push-settings-20261214` from `develop`; PR to `develop` only.
- Configuration → Notifications opens in CRM Next: users × lead types, the devices, the test push and the removal.
  Read through the new staging endpoint `triplan_next_push_settings` (`CrmNextPushSettings`); saves through the
  classic `triplan_set_user_subscriptions`, `triplan_remove_device`, `triplan_send_test_push`, unchanged, via
  `CrmNextTransport`. FCM tokens no longer reach the page (devices by id). No feature flag gates it; only
  administrators save. See [CRM-NEXT-PUSH-SETTINGS.md](CRM-NEXT-PUSH-SETTINGS.md) and the
  [release note](releases/2026-12-14-crm-next-push-settings.md).
- Staging check is read-only: never send a test push, remove a device or change subscriptions there.

# Clés API & intégrations in the new CRM (v2) — #666 part 1 — 2026-12-14

- Parity epic #621. Branch `feature/666-crm-next-api-keys-20261214` from `develop`; PR to `develop` only. Refs #666.
- `/CRM/api-keys` in CRM Next: one tab per provider and « Avis Google », sources and hints as on the classic page,
  secrets never sent to the browser, the Meta keys, sync and audiences, the Payzone test, the reviews per level.
  `triplan_next_api_keys` `read`/`save`; the save goes through `ApiKeysAdmin::apply()`, now shared with the classic
  form. See [CRM-NEXT-API-KEYS.md](CRM-NEXT-API-KEYS.md) and the
  [release note](releases/2026-12-14-crm-next-api-keys-part1.md).
- Next: part 2, the GA4 loader and the Meta campaign loader.

# Instagram et Messenger dans la boîte (v2) — #979 — 2026-12-14

- Marketing epic #957 (#976). Branch `feature/979-inbox-instagram-messenger-20261214` from `develop`; PR to `develop`
  only. Refs #979.
- The Page's Messenger messages and the Instagram account's direct messages join `/CRM/inbox` beside WhatsApp:
  Meta's Page webhook (`MetaMessagingWebhook`, objects `page` and `instagram`), the same journal and conversations
  (channels `instagram`, `messenger`; schema 1.3.0, after #1242's 1.2.0, adds the person's name `label` and the
  media `url`), story replies,
  mentions kept as a link, shared posts, echoes from Business Suite (« Hors CRM (Meta) »), read marks, withdrawn
  messages. Replies through the Page (`SocialReplies`, `MetaMessagingClient`): a response within 24 hours, then the
  « agent humain » tag up to 7 days, text then one file, no templates. Off production only `TRIPLAN_INBOX_TEST_IDS`
  receive. See [MARKETING.md](MARKETING.md#instagram-and-messenger-979) and the Meta setup in
  [INSTAGRAM-MESSENGER.md](INSTAGRAM-MESSENGER.md); keys on staging with `scripts/staging-messaging-key.sh`.
- Meta: standard access reaches only people with a role on the app. The « agent humain » tag and names on Messenger
  need App Review. Staging (user's choice): the real Page « Triplan » and triplan.ma through the « Triplan staging »
  app (Messenger use case added beside WhatsApp), standard access; token of the system user « Triplan CRM staging »,
  60 days (renew by 2027-02-12). See [INSTAGRAM-MESSENGER.md](INSTAGRAM-MESSENGER.md#staging-setup-2026-12-14).
- Staging test passed (2026-12-15): a Messenger message and an Instagram DM from the user reached `/CRM/inbox`; text
  replies on both and an image on Instagram reached them, and Instagram marked them read. The user's two ids are
  `TRIPLAN_INBOX_TEST_IDS`. Follow-up fix: the reply box clears the phone dock (all channels), and the Instagram
  header shows « Instagram · @username » under the name instead of repeating it.
- Next: linking conversations to contacts (#980), channel filters (#982); App Review before production.

# CRM Next core: every core script under the earlier-name check (v2, ERP Next phase 7) — #1187 part 1 (close) — 2026-12-15

- Branch `feature/1187-crm-next-core-refuses-earlier-names-20261215` from `develop`; PR to `develop` only. Refs #1187.
- `build-crm-next.py --check-core` and `tests/jest/crm-next-core.test.js` check every core script for earlier global
  names, not only those listed in `legacyNames`: an unlisted script, a new one included, may name none. Entries at 0
  are removed; since #1268 every count was 0, so `legacyNames.counts` is empty and the check refuses any earlier
  global name in the core. A Python test covers an unlisted script (refused), a listed count and a module file.

# WhatsApp: several numbers, one role each (v2) — #1242 — 2026-12-14

- Marketing epic #957. Branch `feature/1242-whatsapp-numbers-20261214` from `develop`; PR to `develop` only. Refs #1242.
- The « Clés API » number stays the « Automatisations » number with no setting. « Réglages marketing › Numéros
  WhatsApp » adds « Conversations » numbers once Meta confirms the ID in its account. The webhook files each message
  and status under the number that received it; an unknown number is ignored and logged. The inbox tags each
  conversation with its number and replies from it; evaluations, codes, edition groups and campaigns leave from the
  automation number only. Templates (other accounts read only), quality, limits and costs read by number and account.
  See [MARKETING.md](MARKETING.md#whatsapp-numbers-1242).
- Schemas: WhatsApp log 2.1.0, journal 1.1.0, conversations 1.2.0 (unique key with the number), costs 1.1.0.
- On staging since PR #1252. Meta gives one test number per portfolio, so the two numbers were checked with a
  simulated « Conversations » number; setup and findings in
  [WHATSAPP-CLOUD-API.md](WHATSAPP-CLOUD-API.md#two-numbers-chat-and-automations).
- Next: a real second number (spare SIM) to prove sending from a « Conversations » number.

# CRM Next core: no core file names an earlier global (v2, ERP Next phase 7) — #1187 part 1 — 2026-12-15

- Branch `feature/1187-crm-next-neutral-ui-20261215` from `develop`; PR to `develop` only. Refs #1187.
- `ui.js` (motion, copy, skeletons), `record-editor.js` and `create-wizards.js` use the neutral `CrmNext*` names.
  Triplan keeps reading the earlier names through `legacy-names` (tested). Ratchet `legacyNames`: 11 → 0, every core
  file at 0. See [crm-next-core.md](crm-next-core.md#neutral-names-1187).
- Next: `--check-core` refuses earlier names in core files (core owner's last #1187 part 1 PR).

# CRM Next core: the table files read the neutral names (v2, ERP Next phase 7) — #1187 part 1 — 2026-12-14

- Branch `feature/1187-crm-next-neutral-tables-20261214` from `develop`; PR to `develop` only. Refs #1187.
- `collection-table.js` and the `vendor/` table scripts (chrome, framework, export, date presets, range filters,
  reservation dropdown) use the neutral `CrmNext*` names. The classic leads page's adapters they looked for
  (`TriplanMobileLeads`, `TriplanLeadTable`, `TriplanLeadCalendar`), never defined in CRM Next, are the hooks
  `mobileTable`, `tableDecorator` and `departureCalendar`; nothing provides them. The dropdowns' past-departures switch
  is `CrmNextReservationScope` (alias `TriplanLeadEditionFilter`). Ratchet `legacyNames`: 42 → 11.
- Next: `ui.js`, `create-wizards.js` and `record-editor.js` after #1187 part 5.

# CRM Next core: the shell, workspace and controls read the neutral names (v2, ERP Next phase 7) — #1187 part 1 — 2026-12-14

- Branch `feature/1187-crm-next-neutral-shell-20261214` from `develop`; PR to `develop` only. Refs #1187.
- 18 core files switch to the neutral `CrmNext*` names, as readers and as definers: the shell, layout, tabs, records,
  record actions, workspace actions, menu navigation, row menu, responsive workspace, controls, date picker, device
  preview, host, transport, confirmation and the confirmation, pipeline and phone copies. Triplan keeps reading the
  earlier names through `legacy-names` (tested). Ratchet `legacyNames`: 95 → 42.
  See [crm-next-core.md](crm-next-core.md#neutral-names-1187).

# CRM Next core sheet: Triplan rules to `triplan.css` (v2) — #1187 part 5 — 2026-12-14

- ERP Next phase 7. Branch `feature/1187-core-styles-20261214` from `develop`; PR to `develop` only. Refs #1187.
- 85 selectors move from `styles.css` to the top of `triplan.css`, in their order and at-rule blocks: rules for
  markup only Triplan produces that no later core rule can tie with, and rules for Triplan classes nothing produces
  any more (the earlier destination editor, edition switch, …). Triplan words in `styles.css`: 325 → 214 (ratchet).
- No visible change: golden reference identical on every capture (light, dark, mobile). What stays and why:
  [crm-next-core.md](crm-next-core.md#styles).
- Next: the rules that tie with a later core rule only on disjoint regions need a region-by-region review.

# CRM Next core: Triplan's record types out of the core (v2, ERP Next phase 7) — #1187 part 5 — 2026-12-14

- Branches `feature/1187-record-types-*-20261214` from `develop`; PRs to `develop` only. Refs #1187.
- Step 1, loading skeletons: `ui.js` keeps the neutral shapes and gains `CrmNextSkeleton.workspace(blocks)`; Triplan's
  record skeletons move to the new Triplan file `record-types.js`, the editions list ones to `edition-page.js`. Ratchet
  `vocabulary`: `ui.js` 30 → 0. New golden scenarios `loading-records` and `loading-editions`. See
  [crm-next-core.md](crm-next-core.md#record-types-1187).
- Step 2, record fields: `record-editor.js` reads each kind's fields, links, choices, rules and saves from the hook
  `recordEditor:<kind>`; Triplan's types (leads, contacts, editions, consulted kinds) move to `record-types.js`, the
  contacts module gives `contact` a default, and the seat hold becomes `session.write('setSeatBlock', active)`.
  Ratchet `vocabulary`: `record-editor.js` 98 → 0. Its Jest suite splits into a portable core suite
  (`crm-next-record-editor.test.js`, neutral kinds) and Triplan's (`crm-next-record-editor-triplan.test.js`).
- Step 3, creation forms: `create-wizards.js` keeps the dialog, its helpers and the creation request; every form is a
  `CrmCreate.register(kind, form)` (title and submit as text or function, `prepare`, default `load`, `render`,
  `payload` and `create`). Triplan's leads, contacts and drivers, editions, destinations, activities and providers move
  to `record-types.js`. Ratchet `vocabulary`: `create-wizards.js` 124 → 0. New golden scenario `create-forms`; the
  Jest suite splits into a portable core suite (neutral forms) and Triplan's (`crm-next-create-wizards-triplan.test.js`).

# CRM Next core: the compatibility module legacy-names, configuration under its neutral name (v2, ERP Next phase 7) — #1187 part 1 — 2026-12-14

- Branch `feature/1187-crm-next-legacy-names-20261214` from `develop`; PR to `develop` only. Refs #1187.
- The earlier global names leave `hooks.js` for a new compatibility module, `legacy-names.js` (module `legacy-names`,
  loaded right after the dictionaries): each neutral `CrmNext*` name reads and writes its earlier name (38 pairs).
  Modules that name an earlier global list it in `uses` (checked). The bootstrap and the preview set
  `window.CrmNextConfig=window.TriplanNextConfig`. The configuration, assets, format, account menu and workspace
  preferences use their neutral names in the core; six generated copies are renamed by the build. Ratchet
  `legacyNames`: 166 → 116. See [crm-next-core.md](crm-next-core.md#neutral-names-1187).

# CRM Next table core: no earlier global name left (v2, ERP Next phase 7) — #1187 part 1 (table core) — 2026-12-14

- Branch `feature/1187-crm-next-table-core-names-20261214` from `develop`; PR to `develop` only. Refs #1187.
- `vendor/table-core.js` reads the neutral names (`CrmNextTableChrome`, `CrmNextTableRangeFilters`, `CrmNextConfirm`,
  `CrmNextAlerts`) and the hooks `mobileTable`, `tableDecorator` and `recordPanels` instead of Triplan's classic
  adapters (`TriplanMobileLeads`, `TriplanLeadComponents`, `TriplanRecordPanels`), which CRM Next never defined.
  Ratchets: earlier names 20 → 0 in the table core (core 116 → 96), Triplan words 121 → 116.
- Next: the other core files' earlier names (#1187 part 1 PRs B, C, D), then `--check-core` refuses earlier names.

# CRM Next dashboards: block kinds the application draws (v2) — #1238 core part — 2026-12-14

- Branch `feature/1238-crm-next-dashboard-renderers-20261214` from `develop`; PR to `develop` only. Refs #1238.
- `dashboards.js` reads the hook `dashboardRenderers` (`{[kind]: {html(payload, helpers), bind?(content, {id, payload})}}`)
  before its built-in kinds; a renderer's cleanup runs before each repaint, reload, error and on page close. Nothing
  provides it yet, so the dashboards are unchanged. Documented in docs/CRM-NEXT-DASHBOARDS.md and the README hook table.
- Next: the Tracking owner adds the Marketing « Campagnes » block (kind `campaigns`) in Triplan's files only.

# WhatsApp campaigns (v2) — #968 part 1 — 2026-12-14

- Marketing epic #957. Branch `feature/968-whatsapp-campaigns-20261214` from `develop`; PR to `develop` only. Refs #968.
- « Campagnes » (`/CRM/campaigns`): an approved marketing template sent to a saved audience. Each variable takes the
  contact's first name, last name, city, « Mes préférences » link or a fixed text; a test first; approval above 100
  recipients; now or at a date; batches with Action Scheduler within the daily limit; pause, resume, stop; consent
  checked before each message; never sent twice after a crash; follow-up from Meta's reports through the journal.
  Outside production only the test numbers receive. The « Arrêter les promotions » button withdraws the WhatsApp
  consent. See [MARKETING.md](MARKETING.md#whatsapp-campaigns-968).
- #969 part 2 answers the campaigns' cost, daily limit and quality filters; a template or number Meta rates low
  pauses the campaign at its next batch.
- Next: carousels and limited-time offers, click tracking, a small real campaign on staging to the test number.

# CRM Next table core: the Triplan code CRM Next never ran leaves the copy (v2, ERP Next phase 7) — #1187 part 5 (table core) — 2026-12-14

- Branch `feature/1187-crm-next-table-core-triplan-20261214` from `develop`; PR to `develop` only. Refs #1187.
- `vendor/table-core.js` (CRM Next copy) drops the lead pipeline and payment helpers, its fixed status lists, the named
  option sources (`filterConfig.optionsSource`: columns give `filterConfig.options`) and the lead trash change with its
  pending-row filter; `vendor/export.js` drops that filter's guard. CRM Next never ran them (no caller, no column with
  an `optionsSource`, leads trashed through `workspace-actions.js`); the classic CRM keeps its own sources. Debug log
  prefix `[CrmNextTable]`. The English core dictionary drops the 39 entries only that code used; the tasks, users,
  menus and calendar dictionaries now carry the four they had borrowed from it (« En attente », « Annulé », « Livré »,
  « Supprimer »). Triplan words: table core 311 → 121, export 2 → 0 (core total 1,092); earlier names
  29 → 20.
- Next: the table core's last earlier names (the neutral names of #1187 part 1 and the `mobileTable` /
  `tableDecorator` hooks), then `--check-core` refuses earlier names.

# WhatsApp number quality and alerts (v2) — #969 part 2 — 2026-12-14

- Marketing epic #957. Branch `feature/969-whatsapp-quality-alerts-20261214`; PR to `develop` only. Refs #969.
- « Modèles WhatsApp » starts its line with the number's quality and messaging limit, counts templates of low quality
  and those Meta stopped (« N modèles arrêtés » filters them), and lists the alerts of the last 7 days. A drop of the
  number (quality, limit, flagged) or of a template (quality, paused, disabled) mails the team once and fires
  `triplan_whatsapp_quality_drop`. Read after each synchronisation, hourly, and from Meta's
  `phone_number_quality_update` webhook.
- For the campaigns (#968): `WhatsAppQuality::blocker()` and answers to their four filters (daily limit, send
  blocked, cost estimate, campaign cost). See [MARKETING.md](MARKETING.md#number-quality-and-alerts-part-2) and the
  [release note](releases/2026-12-14-whatsapp-quality.md).
- Waiting: a valid WhatsApp token on staging to see real readings, and the webhook field subscribed in Meta's app.

# CRM Next portable tests (v2) — #1187 part 4 — 2026-12-14

- ERP Next phase 7. Branch `feature/1187-crm-next-portable-tests-20261214` from `develop`; PR to `develop` only.
  Refs #1187.
- `crm-next-host.test.js` and `crm-next-i18n.test.js` test only the neutral core and are listed in
  `tests/crm-next-portable.json`; their Triplan cases (Triplan's record kinds from `app.js`, `index.html` against the
  core shell) moved to `crm-next-triplan.test.js` (Jest 23 tests before and after).
- The dashboards module's PHP test is `tests/phpunit/CrmNext/DashboardsModuleTest.php` in the `crm-next` suite, on
  the neutral registration (suite 57 → 61 tests). `LocaleTest` reads core dictionary entries only.
- `scripts/crm-next-portable-tree.py` also runs the `crm-next` PHPUnit suite (with PHP installed), keeps the PHP
  tests whose modules the tree has, and fails if PHP loaded a file from outside the tree.
  See [crm-next-core.md](crm-next-core.md#portable-tooling).

# Field app rooming (v2) — #1167 — 2026-12-14

- Rooming rework #1163, part 4 of 4. Branch `feature/1167-field-rooming-20261214` from `develop`; PR to `develop`
  only.
- The field trip packet gains `rooming` (each hébergement's groups, chosen rooms and who sleeps where, or the free
  rooms until one has chosen rooms). The field app's Présences tab shows it in a second view, « Chambres », by
  hébergement, each traveller with the presence tick, also offline; a change is reported as « Chambres modifiées :
  <hébergement> ». See
  [field-module.md](field-module.md#who-sleeps-where--chambres--1167-2026-12-14-staging-only) and the
  [release note](releases/2026-12-14-field-rooming.md).
- Shared contract: `03-api-contract.md` in shared-context, with the mobile app's acknowledgment pending.

# Programme FAQ library — #1210 — 2026-12-14

- Issue #1210 (`v1`). Production first: PR #1214 (`hotfix/1210-programme-faq-library-20261214`), merged and deployed
  2026-12-14 (`e4db0ecc`): classic `/CRM/faq-library` « Bibliothèque FAQ » and editor picker, copies into `qna`.
- Port: branch `fix/1210-faq-library-develop-20261214` from `develop`, PR to `develop` only. Brings the production
  files (inert on staging) and, in CRM Next « Questions globales », « Ajouter aux destinations » (all others or chosen,
  linked rows) plus a one-time import of the production library. See
  [PROGRAMME-FAQ-LIBRARY.md](PROGRAMME-FAQ-LIBRARY.md) and the
  [release note](releases/2026-12-14-programme-faq-library-staging.md).

# WhatsApp costs (v2) — #969 part 1 — 2026-12-14

- Marketing epic #957. Branch `feature/969-whatsapp-quality-costs-20261214` from `develop`; PR to `develop` only.
  Refs #969.
- Every message Meta accepts is recorded with its category, delivery and Meta's pricing; « Modèles WhatsApp » shows
  the month's estimated cost and free service messages, and « Coûts » details categories, campaigns, months, ad
  conversations, Meta's own figures and the editable rates. `WhatsAppPricing::estimate()` is ready for the campaigns
  (#968). See [MARKETING.md](MARKETING.md#whatsapp-costs-969) and the
  [release note](releases/2026-12-14-whatsapp-costs.md).
- Part 1 is on staging (PR #1213).

# Sending domains and email reputation (v2) — #972 — 2026-12-14

- Marketing epic #957. Branch `feature/972-email-auth-reputation-20261214` from `develop`; PR to `develop` only.
- « Emails marketing » (`/CRM/marketing-emails`) shows each sending sub-domain's reputation from the SES events (rates
  over 7, 30 or 90 days, tones, day by day) and its DNS (DMARC policy, bounce domain). SES events now keep the sending
  domain (`sender_domain`, events table schema 1.1.0). See [MARKETING.md](MARKETING.md#sending-domains-and-reputation-972).
- DMARC reports (owner's choice B, 2026-12-14): received by Amazon SES at `rua@dmarc.triplan.ma`, handed over by the
  SNS intake, stored in `wp_triplan_dmarc_records` and listed per sender on the same page (branch
  `feature/972-dmarc-reports-20261214`).
- Applied 2026-12-15 with the owner (branch `docs/972-ses-dns-setup-20261215`): AWS account, SES identities
  `notifications`, `news` and `dmarc.triplan.ma` verified, 14 DNS records, DMARC step 1 (`p=none`, reports to the CRM),
  receipt rule, Brevo records removed (`mail._domainkey` kept until the reports clear it), staging SMTP user limited to
  `@triplan.ma` and Amazon's simulator. Events reach staging. See [EMAIL-DNS.md](EMAIL-DNS.md). SES production access
  granted the same day. Third sub-domain `business.triplan.ma` (B2B marketing) verified the same day; its CRM
  sender is #1311. Waiting on the owner: records 6–7 (deferred), Google Postmaster Tools.

# Edition placement (v2) — #1166 — 2026-12-11

- Rooming rework #1163, part 3 of 4. Branch `feature/1166-room-placement-20261211` from `develop`; PR to `develop`
  only.
- The CRM Next edition record gains « Placement » after « Voyageurs »: per hébergement with chosen rooms (#1165),
  the travellers and team still to place, the rooms by building or floor, drag and drop or « Déplacer », bookings
  moved together, full rooms refused, « Single partagée » / « Chambre mixte » warnings.
- Storage: edition meta `tp_edition_placement` (`EditionPlacement`). `triplan_next_edition` `placement` /
  `placement_save`, under the edition lease and lock, with a version per hébergement.
- Owner's decisions (2026-12-11): once rooms are chosen, the placement fills the leads' « Dispatching » from the
  first hébergement of the list (same format); the old « Rooming » board stays for hébergements without a plan but
  stops writing it. See [CRM-NEXT-EDITION-ACTIONS.md](CRM-NEXT-EDITION-ACTIONS.md#placement--1166) and the
  [release note](releases/2026-12-11-crm-next-edition-placement.md).
- Staging check done on test edition 208470 (2026-12-14); the field app follows in #1167.

# Référencement (SEO) in the new CRM (v2) — #665 part 4 — 2026-12-12

- Parity epic #621. Branch `feature/665-crm-next-seo-tabs-20261212` from `develop`; PR to `develop` only. Refs #665.
- `/CRM/seo` in CRM Next gains the classic « Sitemap » (frequency, types, save and regenerate), « Backlinks » (cards,
  list, add, edit, delete with confirmation) and « IA / LLM » (llms.txt introduction, AI robots in robots.txt, 30 days
  of AI robot visits and AI referrals) tabs. `triplan_next_seo` `read` gives their data; saves use the six classic
  actions unchanged. See [CRM-NEXT-SEO.md](CRM-NEXT-SEO.md) and the
  [release note](releases/2026-12-12-crm-next-seo-part4.md).
- With part 4, the five classic SEO tabs are in CRM Next; #665 waits for the v2 launch (#622).

# WhatsApp inbox replies (v2) — #977 part 2 — 2026-12-12

- Marketing epic #957. Branch `feature/977-inbox-replies-20261212` from `develop`; PR to `develop` only. Refs #977.
- The inbox replies: a text or a file inside the 24-hour window, an approved template at any time (variables
  prefilled, preview, marketing contract for marketing templates). Opening a conversation marks it read at WhatsApp.
  Outside production only the numbers in « Clés API › Numéros de test de la boîte de réception » receive replies; the
  others stay « Non envoyé ». See [MARKETING.md](MARKETING.md#inbox-977).
- Next: the real-phone check on staging (valid WhatsApp token, tester's number in the test numbers), then received
  emails (#978).

# Référencement (SEO) in the new CRM (v2) — #665 part 3 — 2026-12-12

- Parity epic #621. Branch `feature/665-crm-next-seo-20261211` from `develop`; PR to `develop` only. Refs #665.
- `/CRM/seo` in CRM Next: the classic « Vue d’ensemble » (cards, Search Console readings with a chart per measure,
  completion per type) and « Pages & produits » (static pages, objects by type with a search and a pager, SEO dialog
  with the media library). Reads through the new staging endpoint `triplan_next_seo` (`CrmNextSeo`); saves through
  the classic `triplan_seo_save_meta` and `triplan_seo_kpi_save`. `SeoRepository::objectCounts()` / `objects()` are
  now shared with the classic page. See [CRM-NEXT-SEO.md](CRM-NEXT-SEO.md) and the
  [release note](releases/2026-12-12-crm-next-seo-part3.md).
- Follow-up fix (branch `fix/665-seo-object-titles-20261212`): object titles reach the page as plain text, so
  « Lacs & Sommet » no longer shows as `&#038;`.
- Part 4 (Sitemap, Backlinks, IA / LLM): see above.

# WhatsApp inbox (v2) — #977 part 1 — 2026-12-11

- Marketing epic #957. Branch `feature/977-inbox-whatsapp-20261211` from `develop`; PR to `develop` only. Refs #977.
- « Boîte de réception » (`/CRM/inbox`) shows the WhatsApp conversations: one per number, fed by the message journal,
  with status (Ouverte, En attente, Résolue), unread count, contact and lead, and the 24-hour window. Received photos,
  videos, voice messages and documents are fetched from Meta within its 7 days and kept in the private directory. The
  journal's past received messages become conversations once. Coexistence with the WhatsApp Business app studied. See
  [MARKETING.md](MARKETING.md#inbox-977).
- Next: part 2, replies (text and files in the window, a template outside it), mark as read, real-phone check; it
  needs a valid WhatsApp token on staging.

# CRM Next table core through the shared transport: #1187 part 3 done (v2, ERP Next phase 7) — #1187 part 3k — 2026-12-14

- Branch `feature/1187-crm-next-table-core-transport-20261214` from `develop`; PR to `develop` only. Refs #1187.
  The user approved moving the core's table files, lead behavior included (2026-12-12).
- `vendor/table-core.js` sends its nine requests through `CrmNextTransport.read()` with the table nonce: option
  lists, table preferences, lead trash change (same refusal and « Réponse incertaine » rules) and the built-in row
  loader. Ratchet `ownRequests.counts` is empty: no core or module script sends a request itself.
  `crm-next-table-requests.test.js` gains the table core's tests.
- Next: #1187 part 4 (portable host and i18n suites, dashboards PHP test), then part 5.

# CRM Next table files: export, range filters and edition choices through the shared transport (v2, ERP Next phase 7) — #1187 part 3j — 2026-12-14

- Branch `feature/1187-crm-next-table-files-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
  The user approved moving the core's table files, lead behavior included (2026-12-12).
- `CrmNextTransport.read()` also takes a `URLSearchParams` (a copy is posted form-encoded, repeated keys kept, with
  the action and nonce set on it). `vendor/export.js`, `vendor/table-range-filters.js` and
  `vendor/reservation-dropdown.js` send through it with the table's own payload and nonce. Ratchet `ownRequests`:
  1 script, 9 requests left (`vendor/table-core.js`). New portable suite `crm-next-table-requests`.
- Next: `vendor/table-core.js`, then #1187 parts 4 and 5.

# CRM Next rich editor module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3i — 2026-12-12

- Branch `feature/1187-crm-next-rich-editor-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `vendor/rich-editor.js`, `vendor/mention-cards.js` (CRM Next copies, never regenerated) and `live-rich-editor.js`
  send through `CrmNextTransport.read()` with the rich nonce. Ratchet `ownRequests`: 4 scripts, 12 requests left,
  all in the core's table files. New portable suite `crm-next-rich-requests`.
- Next: the core's table files (ask the user first), then #1187 parts 4 and 5.

# CRM Next dashboards module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3h — 2026-12-12

- Branch `feature/1187-crm-next-dashboards-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `dashboard-transport.js` sends through `CrmNextTransport.read()` (25 s at most) with the same checks, wording and
  rules. Ratchet `ownRequests`: 7 scripts, 15 requests left. `crm-next-dashboard-transport.test.js` gains a wording
  test.
- Next: rich editor, then the core's table files.

# CRM Next personal pages: their requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3g — 2026-12-12

- Branch `feature/1187-crm-next-personal-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `personal-pages.js` (profile, calendar, avatar) sends through `CrmNextTransport.read()` with the same wording and
  rules; a cancelled request stays an abort. Ratchet `ownRequests`: 8 scripts, 16 requests left. New portable suite
  `crm-next-personal-requests.test.js`.
- Next: dashboards, rich editor, then the core's table files.

# CRM Next media module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3f — 2026-12-12

- Branch `feature/1187-crm-next-media-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- The transport posts a `FormData` as it is (multipart, for files). `media-library.js` sends through it with the same
  wording, timeouts (60 s, Drive 120 s) and rules. Ratchet `ownRequests`: 9 scripts, 17 requests left. New portable
  suite `crm-next-media-requests.test.js`.
- Next: personal pages, dashboards, rich editor, then the core's table files.

# CRM Next comments module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3e — 2026-12-12

- Branch `feature/1187-crm-next-comments-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `comments.js` sends through `CrmNextTransport.read()` (60 s at most, as before). A refusal under 500 or a request
  never sent frees the draft; any other failure keeps it with the same request key. A lost or unreadable list now
  shows the core's wording instead of the browser or JavaScript text. Ratchet `ownRequests`: 10 scripts, 18 requests
  left. New portable suite `crm-next-comment-requests.test.js`.
- Next: media, personal pages, dashboards, rich editor, then the core's table files.

# CRM Next tasks module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3d — 2026-12-12

- Branch `feature/1187-crm-next-tasks-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `task-data.js` (task records) and `task-center.js` (« Mes tâches » panel and bell) send through
  `CrmNextTransport.read()`. The records keep their wording and the `confirmed`/`retry` flags; a relaunch left
  without an answer now says « Réponse incertaine : actualisez le suivi avant de réessayer. » instead of the browser
  text. Ratchet `ownRequests`: 11 scripts, 19 requests left. New portable suite `crm-next-task-data.test.js`.
- Next: comments, media, personal pages, dashboards, rich editor, then the core's table files.

# CRM Next menus module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3c — 2026-12-12

- Branch `feature/1187-crm-next-menus-transport-20261212` from `develop`; PR to `develop` only. Refs #1187.
- `menu-data.js` sends through `CrmNextTransport.read()` with the menus' wording: a save or delete without a usable
  answer is uncertain, a refusal never is. The transport marks a request it never sent (no session, another site)
  `confirmed`; the creation wizard no longer counts such a creation as uncertain. Ratchet `ownRequests`: 13 scripts,
  21 requests left. New portable suite `crm-next-menu-data.test.js`.
- Next: tasks, comments, media, personal pages, dashboards, rich editor, then the core's table files.

# CRM Next users module: its requests through the shared transport (v2, ERP Next phase 7) — #1187 part 3b — 2026-12-11

- Branch `feature/1187-crm-next-users-transport-20261211` from `develop`; PR to `develop` only. Refs #1187.
- `user-data.js` sends through `CrmNextTransport.read()` with the users' own wording; an uncertain write stays
  `uncertain` and `saved`, objects and `null` still travel as JSON. Ratchet `ownRequests`: 14 scripts, 22 requests
  left. New portable suite `crm-next-user-data.test.js`.
- Next: menus, tasks, comments, media, personal pages, dashboards, rich editor, then the core's table files.

# CRM Next core: the core's requests through its transport (v2, ERP Next phase 7) — #1187 part 3a — 2026-12-11

- Branch `feature/1187-crm-next-core-transport-20261211` from `develop`; PR to `develop` only. Refs #1187.
- `CrmNextTransport.read()` gains `timeout`, `object` and `messages` (each caller keeps its wording) and marks
  refusals `confirmed`. `workspace-actions.js`, `workspace-preferences.js`, `collection-table.js` and
  `create-wizards.js` send through it. New ratchet `ownRequests` in `core-manifest.json`: 15 scripts, 23 requests
  left. See [crm-next-core.md](crm-next-core.md#requests-1187).
- Next: the modules one at a time (users, menus, tasks, comments, media, personal pages, dashboards, rich editor),
  then the core's table files.

# CRM Next core: the personal calendar's styles in its module (v2, ERP Next phase 7) — #1187 part 2 — 2026-12-11

- Branch `feature/1187-crm-next-calendar-styles-20261211` from `develop`; PR to `develop` only. Refs #1187.
- `personal-pages.css` now holds the personal calendar's dark theme, which it used to get from Triplan's
  `edition-calendar.css` through the `personalPages` hook; Triplan's hook no longer adds styles and its file keeps
  only the editions calendar. Nothing changes on screen. New golden scenario `dark-calendar` (also recorded by
  other CRM Next applications with `--generic`).
- Next: part 3, the shared transport for the modules that still send their own requests.

# CRM Next core: neutral names, phone check in Triplan's part (v2, ERP Next phase 7) — #1187 part 1 — 2026-12-11

- Branch `feature/1187-crm-next-core-names-20261211` from `develop`; PR to `develop` only. Refs #1187. Owned by
  the « ERP Next core — owner » session.
- `workspace-host.js` reads only neutral `CrmNext*` globals; `hooks.js` maps each to its earlier `Triplan*` /
  `Prototype*` name, so the bootstrap, Triplan's code and its tests are unchanged. New part callbacks `prepare`
  (before the shared pickers) and `validate` (stops a save); Triplan's part now fills and checks the lead/contact
  phone, which the core no longer calls. New ratchet `legacyNames` in `core-manifest.json`. See
  [crm-next-core.md](crm-next-core.md#neutral-names-1187).
- Next: part 2 (calendar styles into the personal-pages module), then the shared transport, portable suites and
  the remaining Triplan knowledge in the core.

# Contenu du site in the new CRM (v2) — #665 part 2 rich editors — 2026-12-11

- Parity epic #621. Branch `feature/665-crm-next-website-content-editors-20261211` from `develop`; PR to `develop`
  only. Refs #665.
- `/CRM/website-content` in CRM Next gains the classic rich editors: desktop menu, « À propos » cards, Business
  activities (with card images) and B2B logos (upload, replace, title, description, order, 24 at most).
  `CrmNextWebsiteContent::payload()` serves their data; saves go through the same `WebsiteContent::store()`. See
  [WEBSITE-CONTENT-EDITOR.md](WEBSITE-CONTENT-EDITOR.md#in-the-new-crm-v2-staging--665) and the
  [release note](releases/2026-12-11-crm-next-website-content-part2.md).
- Follow-up fix (branch `fix/665-website-content-page-tab-20261211`): `page_tab` added to
  `CrmNextApp\Shell::QUERY_KEYS`, so `?page_tab=` opens its page on the real server.
- Next: SEO in parts 3 (overview, pages and products) and 4 (sitemap, backlinks, IA / llms.txt).

# Contenu du site in the new CRM (v2) — #665 part 1 — 2026-12-11

- Parity epic #621. Branch `feature/665-crm-next-website-content-20261211` from `develop`; PR to `develop` only.
  Refs #665.
- `/CRM/website-content` in CRM Next: the classic editor's pages, search, blocks, text and image fields, the
  changed-only save and « Réinitialiser », through the new staging endpoint `triplan_next_website_content`
  (`CrmNextWebsiteContent`) over `WebsiteContent::store()` / `resetPage()`, now shared with the classic form. See
  [WEBSITE-CONTENT-EDITOR.md](WEBSITE-CONTENT-EDITOR.md#in-the-new-crm-v2-staging--665) and the
  [release note](releases/2026-12-11-crm-next-website-content-part1.md).
- Next: part 2 (menu, « À propos » collections, Business activities, B2B logos), then SEO in parts 3 and 4.

# Edition rooms (v2) — #1165 — 2026-12-11

- Rooming rework #1163, part 2 of 4. Branch `feature/1165-edition-rooms-20261211` from `develop`; PR to `develop`
  only.
- The CRM Next edition record gains « Chambres » after « Hébergement »: for each linked hébergement, the rooms
  chosen in its plan (#1164), checked by room or by group, and a counter of places against the people to house
  (confirmed travellers and the team assigned to that hébergement).
- Storage: edition meta `tp_edition_rooms` (`EditionRooms`). `triplan_next_edition` `rooms` / `rooms_save`, under
  the edition lease and lock, with a version per hébergement. See
  [CRM-NEXT-EDITION-ACTIONS.md](CRM-NEXT-EDITION-ACTIONS.md#chambres--1165) and the
  [release note](releases/2026-12-11-crm-next-edition-rooms.md).
- On staging (PR #1178): test edition 208470 with the two « Test QA » hébergements; follow-up fix for the sticky
  « Enregistrer » bar on phones (`bottom: 0`).
- Next: #1166 (placement; ask before changing the Sheet « Dispatching » column), #1167 (field app).

# WhatsApp in the new CRM (v2) — #658 part 4 « Test d’envoi » — 2026-12-11

- Parity epic #621. Branch `feature/658-crm-next-whatsapp-test-send-20261211` from `develop`; PR to `develop` only.
  Closes #658.
- `/CRM/whatsapp` « Test d’envoi »: the classic test card (`test_evaluation_whatsapp`, Meta's hello_world or a library
  template with test values), its configuration notice and the « Configuration Meta » / « Simulateur booking » links.
  `Shell::whatsapp()` adds `test`. All of the classic WhatsApp page now exists in CRM Next on staging. See
  [MESSAGING-CONFIGURATION.md](MESSAGING-CONFIGURATION.md#whatsapp-in-crm-next-v2-staging--658) and the
  [release note](releases/2026-12-11-crm-next-whatsapp-part4.md).

# WhatsApp in the new CRM (v2) — #658 part 3 « Modèles » — 2026-12-11

- Parity epic #621. Branch `feature/658-crm-next-whatsapp-templates-20261211` from `develop`; PR to `develop` only.
  Refs #658.
- `/CRM/whatsapp` « Modèles »: the CRM template library (add, edit with variable mapping, remove when unused, under
  the library revision) and the driver-sharing, phone-verification and edition-group invitation templates, on the
  classic endpoints. `Shell::whatsapp()` adds the library; `CrmNextApp\Access` admits `triplan_edition_groups`. See
  [MESSAGING-CONFIGURATION.md](MESSAGING-CONFIGURATION.md#whatsapp-in-crm-next-v2-staging--658) and the
  [release note](releases/2026-12-11-crm-next-whatsapp-part3.md).
- Follow-up `fix/658-whatsapp-group-template-choices-20261211`: the group invitation lists the whole library, as the
  classic form; the server explains a refusal.
- Next: part 4 (test send), which closes #658.

# WhatsApp in the new CRM (v2) — #658 part 2 resends — 2026-12-11

- Parity epic #621. Branch `feature/658-crm-next-whatsapp-resends-20261211` from `develop`; PR to `develop` only.
  Refs #658.
- `/CRM/whatsapp` « Journal »: selectable rows and cards, « Sélectionner les N messages » (classic `op=select`),
  « Renvoyer » with the classic preview, a confirmation that keeps its request ID until the server answers (retry or
  reload never sends twice), and « Mes relances » (classic `op=jobs`, refreshed while a resend runs). Classic
  endpoints unchanged. See [MESSAGING-CONFIGURATION.md](MESSAGING-CONFIGURATION.md#whatsapp-in-crm-next-v2-staging--658)
  and the [release note](releases/2026-12-11-crm-next-whatsapp-part2.md).
- Next: part 3 (templates, driver sharing, OTP and edition groups), part 4 (test send).

# WhatsApp in the new CRM (v2) — #658 part 1 « Journal » — 2026-12-11

- Parity epic #621. Branch `feature/658-crm-next-whatsapp-20261211` from `develop`; PR to `develop` only. Refs #658.
- `/CRM/whatsapp` in CRM Next: « Vue » (Journal / Modèles / Test d’envoi, kept in `?view=`). « Journal » is the
  classic message log on the shared server table with the classic filters, sort, departure calendar hint, Excel filter
  (kept in `?wa_excel=`) and the message's « Détail ». It calls the classic endpoints unchanged.
- `CrmNextApp\Shell::whatsapp()` adds the filter choices, departure days and Excel filter label on that page only. See
  [MESSAGING-CONFIGURATION.md](MESSAGING-CONFIGURATION.md#whatsapp-in-crm-next-v2-staging--658) and the
  [release note](releases/2026-12-11-crm-next-whatsapp-part1.md).
- Next: part 2 (selection, mass resends and their tracking), part 3 (templates, driver sharing, OTP and edition
  groups), part 4 (test send). The marketing session's #966 « Modèles WhatsApp » (Meta templates) is a separate page.

# WhatsApp carousel templates (v2) — #967 part 1 — 2026-12-11

- Marketing epic #957. Branch `feature/967-whatsapp-carousel-templates-20261211` from `develop`; PR to `develop` only.
  Refs #967.
- « Modèles WhatsApp » creates and changes carousels: the message, then 2 to 10 cards sharing one structure (image or
  video, optional text, 1 or 2 buttons), each with its sample and examples, previewed side by side. Writes reach Meta
  only on `triplan.ma`. Study of Meta's limited-time offer template recorded. See
  [MARKETING.md](MARKETING.md#whatsapp-templates-966).
- Next: part 2, filling the cards from the catalogue when sending, with the campaigns (#968).

# WhatsApp templates from Meta (v2) — #966 part 2 — 2026-12-11

- Marketing epic #957. Branch `feature/966-whatsapp-templates-edit-20261211` from `develop`; PR to `develop` only.
  Closes #966.
- « Modèles WhatsApp » creates, changes and deletes templates: editor beside a live WhatsApp preview, variables linked
  to CRM data with Meta's examples, header samples, Meta's rules and change limits, and the template joins the CRM
  library once approved. Writes reach Meta only on `triplan.ma`; staging and the preview simulate them. See
  [MARKETING.md](MARKETING.md#whatsapp-templates-966).

# WhatsApp templates from Meta (v2) — #966 part 1 — 2026-12-11

- Marketing epic #957, chosen by the user in chat. Branch `feature/966-whatsapp-templates-20261211` from `develop`; PR
  to `develop` only.
- « Marketing › Modèles WhatsApp » lists the account's templates as Meta holds them (status, quality, reason, message,
  use in the CRM), synchronised on demand or when over an hour old, and kept current by Meta's template webhook fields.
  It checks the token and its rights first. New key `META_WHATSAPP_BUSINESS_ACCOUNT_ID`. Read-only: nothing is created
  or sent. See [MARKETING.md](MARKETING.md#whatsapp-templates-966).
- Staging's WhatsApp token is refused by Meta (session invalidated); a system user's token is needed before the page
  can show real templates. Next: part 2 (create, edit, delete with a phone preview).

# Emails in the new CRM (v2) — #657 part 3 « Mise en page » — 2026-12-11

- Parity epic #621. Branch `feature/657-crm-next-email-layouts-20261211` from `develop`; PR to `develop` only. Closes #657.
- « Mise en page » in `/CRM/emails`: the layouts, « Nouvelle mise en page » (empty or copied), the open layout's name,
  description, HTML envelope, « Mise en page active », preview and the emails that use it, and « Supprimer » for an
  unused layout other than the default.
- `CrmNextEmails` adds `layouts`, `save_layout`, `create_layout` and `delete_layout`; saves and deletions check the version
  they read (409 otherwise). `EmailCatalogStore::forget()` lets template and layout saves read fresh rows under their
  lock. See [email-trigger-map.md](email-trigger-map.md#emails-in-crm-next-v2-staging--657) and the
  [release note](releases/2026-12-11-crm-next-emails-part3.md).

# Room plan on accommodation records (v2) — #1164 — 2026-12-11

- Rooming rework #1163, part 1 of 4. Branch `feature/1164-provider-room-map-20261211` from `develop`; PR to
  `develop` only.
- The CRM Next hébergement record gains « Plan des chambres »: groups and rooms with places, a description and a
  team thread each, edited as one section with drag and drop, arrow keys and bulk room creation.
- Storage: private `tp_room` posts (`RoomMap`), threads `triplan_room_comments` (`RoomComments`). Saved through
  `triplan_next_provider` `section=rooms` under the record lease, with its own plan version. See
  [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md#plan-des-chambres--1164) and the
  [release note](releases/2026-12-11-crm-next-room-map.md).
- Next: #1165 (edition rooms), #1166 (placement), #1167 (field app; the shared field contract PR waits for it).

# Emails in the new CRM (v2) — #657 part 2 « Modèles » — 2026-12-11

- Parity epic #621. Branch `feature/657-crm-next-email-templates-20261211` from `develop`; PR to `develop` only.
- « Modèles » in `/CRM/emails` (now the page's first view, as the classic page): Clients / Équipe, the classic
  navigation, each variant's fields on the shared rich editor, the level picker of layered client emails
  (« Personnaliser ici », « Revenir au contenu hérité »), the saved preview and « Envoyer un test ».
- `CrmNextEmails` adds `templates`, `template`, `save`, `save_layer`, `reset_layer` and `test` over `EmailCenter`; each
  save checks the version it read (409 otherwise). Trigger names written by later features now read in French in
  « Suivi des envois ». See [email-trigger-map.md](email-trigger-map.md#emails-in-crm-next-v2-staging--657) and the
  [release note](releases/2026-12-11-crm-next-emails-part2.md).
- Not done yet: « Mise en page » (part 3). Template and category names keep the registry's unaccented French, as on
  the classic page.

# Emails in the new CRM (v2) — #657 part 1 — 2026-12-11

- Parity epic #621. Branch `feature/657-crm-next-emails-20261211` from `develop`; PR to `develop` only.
- `/CRM/emails` in CRM Next: the « Vue » choice (Modèles / Mise en page / Suivi des envois, kept in `?view=`), the
  classic « Envois actifs / suspendus » switch, and « Suivi des envois »: the outbox on the shared server table with the
  classic filters, the message as sent with its attempts, « Renvoyer » and « Annuler », each confirmed first.
- New endpoint `triplan_next_emails` (`CrmNextEmails`: `list`, `system`), staging only, permission
  `configuration.emails` plus the administrator or commercial role. Resend, cancel and the message body reuse the
  classic actions. See [email-trigger-map.md](email-trigger-map.md#emails-in-crm-next-v2-staging--657) and the
  [release note](releases/2026-12-11-crm-next-emails-part1.md).
- Not done yet: « Modèles » (part 2) and « Mise en page » (part 3) show the « coming » message.

# Email hygiene: one-click unsubscribe, bounces, domains, inactivity (v2) — #974 — 2026-12-11

- Marketing epic #957, chosen by the user in chat. Branch `feature/974-email-hygiene-20261211` from `develop`; PR to
  `develop` only.
- `EmailRouting`: a marketing email has one recipient (`marketing_recipients` otherwise) and gets its `List-Unsubscribe`
  / `List-Unsubscribe-Post` headers and a visible « Mes préférences » link.
- Three temporary SES bounces in a row suppress an address (`soft_bounce`); a later delivery lifts it.
- `EmailDomains` (MX check, cached, safe on a DNS outage) refuses newsletter signups and import lines on domains without
  mail. Audiences leave out email addresses with a consent over 180 days old and no click in that time.
- See [MARKETING.md](MARKETING.md#email-hygiene-974). Not done: a screen to lift suppressions; Gmail's DKIM check of the
  headers waits for the authenticated subdomains (#972) and the AWS account.

# Empty tables in the new CRM (v2) — #1158 — 2026-12-11

- Branch `fix/1158-crm-next-empty-tables-20261211` from `develop`; PR to `develop` only.
- Found by the #654 staging check: a wide table with no row showed only its headers and « Total : 0 ». The shared
  table now shows the page's empty message under the header, or the table's own text. See
  [DESIGN-CRM.md](DESIGN-CRM.md#collection-controls-and-loading-order--23-november-2026).
- Pages with a card message pass it (`empty`): Boutique, Codes promo, Newsletter, Blacklist, Fidélité, Mes
  évaluations, Évaluations équipe, Favoris. Leads and Tasks keep their own (`empty: false`).

# Boutique in the new CRM (v2) — #654 part 3 — 2026-12-11

- Branch `feature/654-crm-next-shop-promotions-settings-20261211` from `develop`; PR to `develop` only.
- « Promotions »: list, promotion record tab (« Règle », « Validité et limites »), « Nouvelle promotion » and
  « Archiver ». `discount_save` gains an optional `version` (409 on a promotion changed since it was read) and
  `request_key` (one creation per form). Saving a promotion as active clears its archived flag (classic page too).
  « Paramètres »: the classic form, with the migration report on a refused activation. See
  [native-commerce.md](native-commerce.md#boutique-in-crm-next-v2-staging--654) and the
  [release note](releases/2026-12-11-crm-next-shop-part3.md).
- Staging checks: read real promotions and settings only; create, edit and archive one labelled, inactive test
  promotion, left archived. Never save « Paramètres » on staging with native commerce on: it runs the real migration.

# Boutique in the new CRM (v2) — #654 part 2 — 2026-12-10

- Branch `feature/654-crm-next-shop-catalogue-20261210` from `develop`; PR to `develop` only.
- « Catalogue »: product list, product record tab (five sections, each with its pen), shared media library
  (`product` scope), « Nouveau produit » and « Archiver ». `product_save` gains an optional `version` (409 on a
  product changed since it was read) and `request_key` (one creation per form). See
  [native-commerce.md](native-commerce.md#boutique-in-crm-next-v2-staging--654) and the
  [release note](releases/2026-12-10-crm-next-shop-part2.md).
- Found on staging (PR #1155): page links need their key in `CrmNextApp\Shell::QUERY_KEYS` (`product_id`, and
  `promotion_id` for #653); Jest tests that set the route directly miss it. Category names are decoded.
- Next: part 3 (« Promotions » and « Paramètres »).
- Staging checks: read real products only; create, edit and archive one labelled, hidden test product, left
  archived.

# Boutique in the new CRM (v2) — #654 part 1 — 2026-12-09

- Issue #654 (`v2 — 2027`, Parité v2). Branch `feature/654-crm-next-shop-20261209` from `develop`; PR to
  `develop` only.
- `/CRM/commerce` in CRM Next: the « Vue » choice with a menu entry per tab, « Vue d’ensemble » and « Stock » with
  « Ajuster le stock », over the unchanged `triplan_commerce_*` actions. `stock_adjust` gains an optional
  `request_key` so a retry records one movement. See
  [native-commerce.md](native-commerce.md#boutique-in-crm-next-v2-staging--654) and the
  [release note](releases/2026-12-09-crm-next-shop-part1.md).
- Next: part 2 (« Catalogue »: product record, images, prices, stock, creation, archive), then part 3 (« Promotions »
  and « Paramètres »).
- Staging checks: read real data only; adjust stock only on a labelled, hidden test product, archived afterwards.

# Audiences (v2) — #963 part 1 — 2026-12-09

- Branch `feature/963-audiences-20261209` from `develop`; PR to `develop` only.
- `/CRM/audiences`: saved dynamic audiences (requests, contact and exclusion criteria), their preview per channel and
  `Audiences::recipients()` for the campaigns (#968, #975). See [MARKETING.md](MARKETING.md#audiences-963).
- Staging check (PR #1149): create, preview, topic, save and delete one test audience, left deleted. Follow-up
  layout fix: three columns from a 1100px page (1440px with the menu open), the last trip with its months on two
  cells, and the preview's end above the mobile dock.
- Part 2 (branch `feature/963-audience-lists-20261209`): fixed lists (« Liste importée », « Figer ») with their
  members table, and the engagement criteria « Dernier clic » and « Dernière réponse » from the message journal.
  Staging check: a test number shared with a real contact brought that person into an import; a shared address now
  goes first to a contact already in the list through another address.

# Travel promotion codes in the new CRM (v2) — #653 — 2026-12-09

- Issue #653 (`v2 — 2027`, Parité v2). Branch `feature/653-crm-next-promos-20261209` from `develop`; PR to
  `develop` only.
- `/CRM/travel-promotions` in CRM Next: indicators, states, list, record tab, « Nouveau code » and « Archiver », over
  the new `triplan_travel_promotions`, which reuses the classic `TravelPromotionAdmin` validation, save and archive.
  Discounts are unchanged. See
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#crm-next-codes-promo-v2-staging--653) and the
  [release note](releases/2026-12-09-crm-next-travel-promotions.md).
- Staging checks: read real codes only; create, change and archive one labelled, inactive test code, left archived.

# Contact identity register (v2) — #961 — 2026-12-09

- Branch `feature/961-contact-identities-20261209` from `develop`; PR to `develop` only.
- New table `wp_triplan_contact_identities` (`includes/Marketing/Identity/`): every email and phone of every contact,
  kept in step with the contact's fields, with a one-time WP-Cron backfill. An address finds its contact by the
  conversation, the team's choice or uniqueness; a shared one stays unattached and is reported.
- The message journal uses it for received WhatsApp messages and sent messages without a lead. The contact record
  gets an « Identités » card with « Rattacher ici ». See [MARKETING.md](MARKETING.md#contact-identities-961).
- Follow-up (branch `fix/961-layout-focus-20261209`): the record layout (`responsive-workspace.js`) keeps the focused
  control and inner scroll when it wraps a card a module redrew; « Rattacher ici » used to drop the focus to the page.

# Loyalty register in the new CRM (v2) — #652 — 2026-12-09

- Issue #652 (`v2 — 2027`, Parité v2). Branch `feature/652-crm-next-loyalty-20261209` from `develop`; PR to
  `develop` only.
- `/CRM/loyalty` in CRM Next: the journal, the spending entries and the ranking with expiries, over the new read-only
  `triplan_loyalty_register`. Cancellations, with a reason, use the unchanged `tp_loyalty_manage`. See
  [LOYALTY.md](LOYALTY.md#crm-next-register-v2-staging--652) and the
  [release note](releases/2026-12-09-crm-next-loyalty.md).
- Staging checks only read: a cancellation changes a real contact's points. No cancellation on staging without the
  owner's OK.

# « Coûts & publicités » in the new CRM (v2) — #651 — 2026-12-09

- Issue #651 (`v2 — 2027`, Parité v2). Branch `feature/651-crm-next-ad-costs-20261209` from `develop`; PR to
  `develop` only.
- `/CRM/dashboard-marketing-costs` in CRM Next with the four classic blocks over the unchanged `dashboard_*` actions,
  and the « Détails » link of the Performance blocks. See
  [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md#costs-page-651) and the
  [release note](releases/2026-12-09-crm-next-ad-costs.md).
- Staging checks: read, plus one labelled test spend entry removed afterwards. No real Meta sync without the owner's OK.

# Unified message journal, part 2 (v2) — #962 — 2026-12-09

- Branch `feature/962-message-timeline-20261209` from `develop`; PR to `develop` only.
- The contact record gets a « Messages » card (`contact-messages.js`) with every message of the contact; a click on a
  message of the lead's or contact's card opens its steps (`message-timeline.js`, AJAX `triplan_message_events`).
  See [MARKETING.md](MARKETING.md#message-journal-962).

# Unified message journal, part 1 (v2) — #962 — 2026-12-08

- Branch `feature/962-message-journal-20261208` from `develop`; PR to `develop` only.
- New tables `wp_triplan_messages` and `wp_triplan_message_events` (`includes/Messaging/Journal/`), fed by the email
  log, SES events, the WhatsApp log and Meta's webhook. Received WhatsApp messages now keep their text and are tied to
  the lead of the message they answer.
- A WP-Cron takeover copies the old logs once; CRM Next's « Messages » card reads the journal when it is done.
  Retention 24 months. See [MARKETING.md](MARKETING.md#message-journal-962).

# « Mes évaluations » in the new CRM (v2) — #649 — 2026-12-08

- Issue #649 (`v2 — 2027`, Parité v2): the accompagnateur's anonymous customer evaluations in CRM Next. Branch
  `feature/649-crm-next-my-evaluations-20261208` from `develop`; PR to `develop` only. One part, no PHP change.
- Local list with one column per question, filters and export; a read-only anonymous record (no number, copy, link
  or menu). See [MY-EVALUATIONS.md](MY-EVALUATIONS.md#crm-next-page-v2-staging--649) and the
  [release note](releases/2026-12-08-crm-next-my-evaluations.md).
- Staging checks only read: the test administrator sees the evaluations of the editions assigned to that account,
  possibly none.

# Contacts module: the list, record and request (v2) — #1117 part 2 — 2026-12-08

- ERP Next phase 6, part 4 of 4. Branch `feature/1117-crm-next-contacts-list-20261208` from `develop`; PR to
  `develop` only.
- The `contacts` module gets its own « Contacts » page, record and request for an application without contacts:
  `CrmNext\Modules\Contacts\CrmNextContacts` (`crm_next_contacts`, post type `crm_next_contact`, hook
  `contacts.statuses`) and `contact-host.js`, `contact-data.js`, `contact-record.js`; the list `contacts-page.js`
  moves to the module and Triplan's columns to `contact-segments.js` (hook `contactsPage`). Triplan does not boot it
  and replaces its kind and page; its contacts pages are unchanged. Application duties: see
  [crm-next-core.md](crm-next-core.md) (contacts module).
- Shared card fixes (Triplan too): the first click in an open channel editor is no longer lost to a record
  re-render; the phone pattern is valid under the `v` flag. Preview: module fixtures `contacts`; golden scenario
  `contacts-module` (generic capture only).
- Next: the ERP Next sync of phase 6, in an ERP Next session with the owner's OK.

# Team evaluations in the new CRM (v2) — #648 — 2026-12-08

- Issue #648 (`v2 — 2027`, Parité v2): « Évaluations équipe » list and record in CRM Next. Branch
  `feature/648-crm-next-team-evaluations-20261208` from `develop`; PR to `develop` only. One part, no PHP change.
- List (Toutes / En attente / Remplies), record (answers, scores, moderation with the version), copy link, delete,
  and « Rappel WhatsApp » through the edition's resend limited to one member. See
  [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#crm-next-list-and-record-v2-staging--648) and the
  [release note](releases/2026-12-08-crm-next-team-evaluations.md).
- Staging checks read real evaluations only: no moderation or deletion of a real one, and the WhatsApp preview is
  closed with « Retour », never sent.

# Contacts module: the channels engine and card (v2) — #1117 part 1 — 2026-12-08

- ERP Next phase 6, part 3 of 4. Branch `feature/1117-crm-next-contact-channels-20261208` from part 2; PR to
  `develop` only.
- New generic module `contacts`: `CrmNext\Modules\Contacts\ContactChannels` (hooks `contacts.*`) and the card
  `contact-channels.js` (`CrmNextContactChannels`, English dictionary). Triplan's values are
  `TriplanCRM\CrmNextApp\Contacts`; the old class name is an alias; `lead-contact-link.js` keeps the lead's picker.
  Triplan's behaviour and captures are unchanged. See [crm-next-core.md](crm-next-core.md) and
  [CONTACT-CHANNELS.md](CONTACT-CHANNELS.md).
- Next: part 4, the generic contacts list, record and endpoint.

# Agenda sources: tasks and « Mes éditions » (v2) — #1116 part 2 — 2026-12-08

- ERP Next phase 6, part 2 of 4. Branch `feature/1116-crm-next-calendar-sources-20261208` from `develop`; PR to
  `develop` only.
- The `tasks` module adds « Tâches » to « Agenda » (`TaskCalendar`, `TaskStore::due()`): tasks due in the period,
  canceled ones aside, linked to `tasks?task_id=`. Triplan adds « Mes éditions » (`Personal::agendaItems()`): the
  account's assigned editions, linked to `calendar?edition_id=`. Both are read-only. See
  [crm-next-core.md](crm-next-core.md) (calendar module paragraph).
- Preview: the generic preview bridges the task fixture into the agenda when both modules are in the bundle;
  Triplan's preview adds its personal editions. The golden `agenda` capture is re-recorded.
- Next: parts 3 and 4, the contacts module (#1117).

# Marketing preferences page, one-click unsubscribe and newsletter double opt-in, part 2 (v2) — #960 — 2026-12-08

- Branch `feature/960-marketing-preferences-20261208` from `develop`; PR to `develop` only.
- Public page `/mes-preferences/`, opened by a personal link (`PreferenceLinks::url()`): the key moves to a cookie and
  leaves the address bar. The person chooses email and WhatsApp, the topics, or unsubscribes from everything.
  Its WhatsApp box is the first WhatsApp consent.
- The same link accepts RFC 8058 one-click unsubscribe posts; the email headers stay with #974.
- Newsletter signups are double opt-in: `pending` until the button of the confirmation email page is clicked.
  « En attente » shows in both newsletter lists.
- See [MARKETING.md](MARKETING.md#personal-link-and--mes-préférences--part-2).

# Accompagnateurs directory in the new CRM (v2) — #646 — 2026-12-08

- Issue #646 (`v2 — 2027`, Parité v2): the accompagnateurs and content creators directory in CRM Next. Branch
  `feature/646-crm-next-field-team-20261208` from `develop`; PR to `develop` only. One part.
- The users module gains a directory mode (hook `usersDirectory`, see [crm-next-core.md](crm-next-core.md)); Triplan's
  `field-team-data.js` serves it from the unchanged `triplan_field_team`. See
  [ACCOMPAGNATEURS.md](ACCOMPAGNATEURS.md#new-crm-crm-next-v2-646) and the
  [release note](releases/2026-12-08-crm-next-accompagnateurs.md).
- Staging checks change roles or status only on a test member created for the check (« Test — »), put back to Former
  afterwards. Real members are only read.

# Calendar module in the CRM Next core (v2) — #1116 — 2026-12-08

- ERP Next phase 6, part 1 of 4 (owner approved the design in the chat, 2026-12-08). Branch
  `feature/1116-crm-next-calendar-module-20261208` from `develop`; PR to `develop` only.
- New generic module `calendar`: the « Agenda » page (route `agenda`), its own events (post type
  `crm_next_event`, author or administrator edits over a version) and the request `crm_next_calendar`. Other
  modules add read-only items through the PHP hook `calendar.sources`. See
  [crm-next-core.md](crm-next-core.md) (module paragraph and hook row) and the protocol.
- Triplan: `organisation.agenda`, administrators only, no menu entry (owner's default); the classic route file
  `public/pages/agenda.php` answers 404. FullCalendar moved from the personal-pages module to the core manifest.
- Next: part 2, the tasks source and Triplan's « Mes éditions » source; parts 3 and 4, the contacts module (#1117).

# Marketing consent and suppression list, part 1 (v2) — #960 — 2026-12-08

- Branch `feature/960-marketing-consent-20261208` from `develop`; PR to `develop` only. Part 1 is the register
  and the rules. Part 2 is the « Mes préférences » page, one-click unsubscribe and newsletter double opt-in.
- `TriplanCRM\Marketing\Consent\MarketingConsent`:
  - consent per channel (email, WhatsApp) and topic, with source and proof;
  - the shared suppression list: unsubscribe, blacklist, hard bounce, complaint, WhatsApp 131050;
  - `check()` and `recordTouch()` for every marketing sender, and the weekly cap (`MarketingGate`, default 2).
- Fed by the booking forms (returning customers' ticks were lost until now), the newsletter, the contact record's
  switch, SES events and the Meta webhook. A one-time backfill copies existing consents, email only.
- `EmailRouting` refuses a marketing email to anyone without consent. The contact record has a card
  « Consentements marketing »; Réglages marketing has the card « Plafond de sollicitations ». See
  [MARKETING.md](MARKETING.md#consent-and-suppression-list-960).
- Finding for the owner: no form names WhatsApp, so no one has a WhatsApp marketing consent yet.

# Destination PDF export accepts AVIF photos — 2026-12-08

- Found during the #644 staging check: a destination with an `.avif` photo could not be exported (502 from
  `triplan_destination_pdf_images`, then « Impossible de generer le PDF »), in production too: 4 of 50 destinations,
  one published. Branch `hotfix/destination-pdf-avif-20261208` from `main`, then the same fix on `develop`.
  `DestinationPdfImages::dataUrl()` accepts `image/avif`, still detected from the bytes (host PHP 8.3).
  [Release note](releases/2026-12-08-destination-pdf-avif.md).

# Destination actions in the new CRM (v2) — #644 — 2026-12-08

- Issue #644 (`v2 — 2027`, Parité v2): restore, duplicate, PDF export, provider applicability and bulk visibility
  for destinations in CRM Next. Branch `feature/644-crm-next-destination-actions-20261208` from `develop`; PR to
  `develop` only. The card stays « En cours » until the last part.
- Part 1, restore, duplicate and bulk visibility: « Dupliquer » and « Restaurer » in the record's « Autres actions »,
  the « Corbeille » filter and « Visibilité » in the list selection. New `operation=restore` in `CrmNextDestinations`
  (lease, version, the status recorded at trash time) and role action key `destination.restore`. Duplicate uses the
  unchanged `triplan_create_object`; bulk visibility saves each destination's publication under its lease. See
  [CRM-NEXT-DESTINATION-ACTIONS.md](CRM-NEXT-DESTINATION-ACTIONS.md) and the
  [release note](releases/2026-12-08-crm-next-destination-actions.md).
- Part 2, PDF export (branch `feature/644-crm-next-destination-pdf-20261208`): « Exporter PDF » in « Autres actions »
  runs the classic generator (`destination-expo.js`, copied to `vendor/destination-pdf.js`) on the classic markup from
  `operation=pdf`. `DestinationPdfImages::allowed()` is the shared rule. See the
  [release note](releases/2026-12-08-crm-next-destination-pdf.md).
- Part 3, provider applicability (branch `feature/644-crm-next-destination-providers-20261208`): a list button in the
  « Prestataires » section writes each box on the provider through the unchanged `triplan_prestataire_applicability`.
  The activity list became the shared `product-providers.js`; `canEditProviders` (`PrestataireWorkspace::allowed()`)
  gates both records. See the [release note](releases/2026-12-08-crm-next-destination-providers.md).
- Staging checks use test destinations only (« Test — » or a copy made for the check), trashed afterwards. An
  applicability check ticks then unticks a box, leaving the provider's rule as it was.
- After part 3 the card moves to « Sur staging ».

# Email delivery through Amazon SES, slice 1 (v2) — #971 — 2026-12-08

- Owner decision in chat (2026-12-08): « our system + Amazon SES ». Triplan keeps campaigns, lists, consents
  and tracking. SES only delivers, behind a switchable provider. Branch `feature/971-ses-delivery-20261208` from
  `develop`; PR to `develop` only.
- `TriplanCRM\Messaging\Email\EmailRouting` routes every `wp_mail()`:
  - the site's server by default (no change until configured), or Amazon SES over SMTP;
  - two streams (automatic, marketing) with their own senders and configuration sets;
  - a fallback to the site's server for automatic messages only;
  - marketing refused at the pipe when the module is off, stopped, or without SES;
  - health lines on the card.
- Card « Service d’envoi des emails » in Réglages marketing, for administrators. See
  [MARKETING.md](MARKETING.md#email-delivery-service-971).
- Owner's part: the AWS account, SES production access for production, the DNS for #972, and the CNDP check.
  Staging stays in the SES sandbox.
- Slice 1 on staging (PRs #1108, #1112). Slice 2 (owner's « yes, build part 2 »), branch
  `feature/971-ses-events-20261208`:
  - SES events through SNS: `SesEventsWebhook` at `admin-post.php?action=triplan_ses_events`, with a signed topic
    only.
  - The table `wp_triplan_email_events`.
  - The outbox correlation id as an SES tag (internal header, removed before sending).
  - The lead's Messages card shows « Remis », « Ouvert », « Cliqué », « Rebond » or « Plainte ».
  - The card shows the SNS topic and 30-day counts.
  - See [MARKETING.md](MARKETING.md#delivery-events-971-part-2). Suppression after bounces and complaints stays with #974.

# CRM Next record lifecycle in the shared core (v2) — #1094 — 2026-12-08

- ERP Next phase 5 (owner's decision 2026-12-08). Branch `feature/1094-crm-next-lifecycle-core-20261208` from
  `develop`; PR to `develop` only. Runs next to #1095 (dashboards) and #1096 (portable checks).
- The lifecycle moved from `app.js` to the core `workspace-host.js` (`CrmNextWorkspace`): tabs and chrome,
  open/close/render/save, module mounting, guarded actions, the row context menu, navigation, the create menu,
  the home and pending pages and click delegation. `CrmNextHost` gained `lifecycle`, `defaultKind`, `pageSpec`
  and `start()`. Triplan's kinds and pages stay in `app.js` as registrations.
- Each generic module registers its kinds and pages in its own entry file: `task-host.js`, `user-host.js`,
  `personal-host.js`, `dashboard-host.js`, `menu-host.js`. The page registry carries the list label, pane width and
  the route keys that open a tab, so an unlisted page no longer reads « Liste des leads ».
- `shell.html` is the neutral core shell; `scripts/build-crm-next.py` composes Triplan's `index.html` from it.
  Triplan's shell texts left the core English dictionary (Triplan is French only, #1047).
- Contract and minimal example: [crm-next-core.md](crm-next-core.md#application-contract-1094); test
  `tests/jest/crm-next-generic-app.test.js` opens a task, a user and a role without any Triplan file.

# CRM Next portable checks, tests and preview (v2, ERP Next phase 5) — #1096 — 2026-12-08

- Started by the ERP Next session; owner approved the design on 8 December 2026. Branch
  `feature/1096-crm-next-portable-20261208` from `develop`; one PR to `develop` only. Siblings #1094 (record
  lifecycle, neutral core shell) and #1095 (dashboards PHP module) run in parallel.
- Another CRM Next application copies the files of `tests/crm-next-portable.json` and runs the build and PHP
  checks, Jest, Python, PHPUnit (`crm-next` suite) and the generic preview on its own tree; see
  [crm-next-core.md, Portable tooling](crm-next-core.md#portable-tooling) and the
  [release note](releases/2026-12-08-crm-next-portable-tooling.md).
- Triplan's preview data and actions are now `scripts/crm_next_application.py`; edit Triplan fixtures there.
- `python scripts/crm-next-portable-tree.py [--modules tasks]` proves the list on a tree without Triplan files.

# « Remplissage des éditions à venir »: Voir plus, filters, titles — #1100 — 2026-12-08

- Issue #1100 (`v1`). Requested in chat: « Voir plus » with every on-sale upcoming edition in a scrolling list,
  departure-period and destination filters, and the title display fix. Choice in chat: production first
  (`hotfix/1100-upcoming-fill-filters-20261208` from `main`, PR to `main`), then a port to `develop` that also
  brings the features to the CRM Next block.
- Titles in production showed `&#038;` (texturized `get_the_title()` written as text), were centered by the
  widget body and cut at ~230 px. [Release note](releases/2026-12-08-upcoming-fill-filters.md).
- Port `port/1100-upcoming-fill-filters-develop-20261208`: the CRM Next blocks get an optional period
  (empty defaults, calendar from today), destinations (sales included), and `more`/`total` behind « Voir plus ».
  See [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md).

# Marketing section, rights, switch and emergency stop (v2) — #959 — 2026-12-08

- First task of the Marketing epic #957 (owner's choice in chat). Branch `feature/959-marketing-section-20261208`
  from `develop`; PR to `develop` only.
- « Marketing » section in `CrmMenu` with six pages (`marketing.<page>`): Campagnes, Audiences, Modèles WhatsApp,
  Emails marketing, Boîte de réception and Réglages marketing. It is reserved for administrators until a role's menu shows these pages.
  `CrmNextApp\Marketing` adds the group to menus without changing saved menus.
- « Marketing » rights in the role action catalogue: prepare, approve, send, templates, settings.
- `TriplanCRM\Marketing\MarketingGate`: module switch (off by default) and emergency stop. The Réglages page uses
  the AJAX action `triplan_marketing_settings`. Every future sender follows the
  [sender contract](MARKETING.md#contract-for-every-marketing-sender).
- Email service for #971: the owner asked about building our own. Answer given in chat: keep campaigns, lists,
  consents and tracking in Triplan, and deliver through a switchable provider (Amazon SES recommended).
  Decided 2026-12-08: Amazon SES (see the #971 entry).

# CRM Next dashboards module in the shared core (v2) — #1095 — 2026-12-08

- ERP Next phase 5 (owner's approval 2026-12-08). Branch `feature/1095-crm-next-dashboards-module-20261208` from
  `develop`; PR to `develop` only. Runs next to #1094 (record lifecycle) and #1096 (portable checks).
- The generic half of the dashboards backend is the PHP module `includes/CrmNext/Modules/Dashboards/` (hooks
  `dashboards.pages`, `dashboards.definitions`, `dashboards.filters`, `dashboards.context`, `dashboards.block`);
  Triplan's pages and indicators are `TriplanCRM\CrmNextApp\Dashboards`. The request code moved from Triplan's
  `dashboard-live-data.js` to the module's `dashboard-transport.js`; pages come from `TriplanNextConfig.dashboards`.
  Action, nonce and stored names unchanged. See [crm-next-core.md](crm-next-core.md#php-hooks) and
  [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md#code-ownership-1095).
- Left in the front-end module: `dashboards.js` names the `destinations` and `year` controls and the
  `edition/?edition_id=` link of upcoming rows.

# Edition record actions in the new CRM (v2) — #642 — 2026-12-07

- Issue #642 (`v2 — 2027`, Parité v2): cancellation and réorientation, duplication, rooming and the team evaluation
  resend, from the CRM Next edition record. Branch `feature/642-edition-actions-20261207` from `develop`; PR to
  `develop` only.
- Part 1, cancellation and duplication: « Annuler l’édition » and « Dupliquer » in the record's « Autres actions », over
  the unchanged `triplan_cancel_edition` and `triplan_create_object` requests. No PHP change. Core
  `create-wizards.js` gains two generic adapter options. See
  [CRM-NEXT-EDITION-ACTIONS.md](CRM-NEXT-EDITION-ACTIONS.md) and the
  [release note](releases/2026-12-07-crm-next-edition-cancel-duplicate.md).
- Part 1 on staging (PR #1087): test trip 208269's cancellation preview was read and closed with « Retour », without
  any change. Its copy 208324 (10 March 2027) was cancelled, then moved to the trash. The original was unchanged and
  no message was sent.
- Part 2, team evaluation resend (8 December 2026): « Renvoyer l’évaluation équipe » in « Autres actions » for an
  ended, published edition, over the unchanged `triplan_team_evaluation_resend` preview and per-member sends.
  - `TeamEvaluationResend::request()` now answers 409 instead of a 500 when the team planning is not published.
  - The record's focus returns to « Autres actions » after the record actions.
  - Never send WhatsApp on staging: check the preview and close it.
  - Production fixed the same day by hotfix #1093 (PHP fix only, deployed 0d5d035).
  - See the [release note](releases/2026-12-08-crm-next-edition-team-evaluation-resend.md).
- Part 3, rooming board (8 December 2026): the « Rooming » section of a group trip's edition record, loaded on
  demand, over the unchanged `get_edition_rooming` / `save_edition_rooming`. Both answers gain a `leads` key (name,
  age, sex). Saves go through the edition lease, one at a time. On staging, check only a test edition: a save writes
  the room fields of every lead of the edition. See the
  [release note](releases/2026-12-08-crm-next-edition-rooming.md).

# Field mode v2 in « Terrain » (v2) — 2026-12-08

- Owner change list in chat (8 December 2026), web first, then the mobile app. Branch
  `feature/field-mode-v2-20261208` from `develop`; PR to `develop` only. Decisions in chat: the trip is paid
  first, then the activities; an activity's buy price is a cost in « Dépenses »; hotel and guide get « Déjà
  payé »; the welcome message stays per destination.
- Thinner header, icon-only tabs, swiped traveller rows, one toast with « Annuler », optimistic totals,
  programme and activities per destination, payment split and transfers, step-by-step expenses. See
  [field-module.md](field-module.md#field-mode-v2-2026-12-08-staging-only), the
  [release note](releases/2026-12-08-field-mode-v2.md) and shared-context branch
  `docs/field-mode-v2-20261208` (mobile acknowledgment pending). Test trip on staging: edition 208269.
- On staging since PR #1107 (8 December), checked with real data (money in a rolled-back transaction, screens
  at four widths). Follow-ups: an age under 1 (a booking-form default) is no longer shown; the field module
  writes its repeaters and groups by ACF key, so a destination's own `activites` field read earlier in a
  request can no longer turn a traveller's first activity into junk.
- Owner follow-up in chat (8 December), branch `feature/field-activity-providers-contacts-20261208`: an activity
  of a destination can name the provider who runs it (called in « Appels prestataires », paid in « Dépenses »
  under its name); a button above the bills button calls the edition's organiser; « Contacts importants »
  (police, gendarmerie, emergencies) common to every trip (Réglages → Module Terrain) and per destination
  (« Terrain »), shown at the end of the Programme tab. On staging since PR #1124, checked with real data in a
  rolled-back transaction and at four widths. No provider has the « Activités » type yet: the owner creates them.
- Owner request (8 December), branch `feature/terrain-menu-builder-20261208`: « Terrain » is a page of the menu
  builder instead of a link added to every accompagnateur's and administrator's menu at render time. A one-time
  migration puts it where it was (Administrateur and Accompagnateur menus); the builder then moves or removes it.

# Field mode for a trip in « Terrain » (v2) — #1056–#1063 — 2026-12-07

- Owner request in chat (#1056, epic #829), web first, then the mobile app. Branch
  `feature/1056-field-mode-20261207` from `develop`; PR to `develop` only. Decisions in chat: « Abandon » is a
  field mark only, the kit is a common list plus destination items, activities count in what a traveller owes,
  the closure confirms one line per provider.
- An assigned trip opens full screen with its own header, five tabs (Préparation, Présences, Programme,
  Activités, Paiements), a floating expenses button and « Clôturer ». See
  [field-module.md](field-module.md#field-mode-for-a-trip--mode-terrain--10561063-2026-12-07-staging-only), the
  [release note](releases/2026-12-07-field-mode.md) and shared-context PR milnoir/triplan-shared-context#27
  (mobile acknowledgment pending). Test trip on staging: edition 208269 (fictitious leads, do not trash them
  from the CRM).

# Fill rate leaves out editions never on sale — 2026-12-07 (#1073)

- User report in chat: the dashboards' « Taux de remplissage » (#792) counted editions that were never put
  on sale. Branch `hotfix/1073-fill-rate-on-sale-20261207` from `main`; PR to `main`, then port to `develop`
  (CRM Next reads the same `performanceFill`).
- Rule confirmed in chat: an edition counts if its `edition_status` is available, current or ended, or if it
  has at least one confirmed paid client. Production on 7 December: December 47.3 % → 49.3 % (215 / 436),
  January 2027 6.1 % → 7.6 % (33 / 436), February–March 418 → 114 places; October and November unchanged
  (the 2 October Imsouane & Essaouira edition has no status but 19 clients and keeps counting).

# Client duplicates in the new CRM (v2) — #638 — 2026-12-07

- Issue #638 (`v2 — 2027`, Parité v2). Branch `feature/638-client-duplicates-20261207` from `develop`; PR to
  `develop` only.
- `/CRM/client-duplicates` in CRM Next offers the classic DRY / Recovery page:
  - the analysis (distance, email and phone, levels);
  - the comparison with its 3-minute pair reservation;
  - merge or ignore, with the email non-owner marker and retry receipts;
  - the history and its restoration.
- It runs over the unchanged `data_recovery_client_duplicates` endpoint. The only PHP change is the page's fixed
  French title in `CrmNext::config()`. See
  [CRM-NEXT-CLIENT-DUPLICATES.md](CRM-NEXT-CLIENT-DUPLICATES.md) and the
  [release note](releases/2026-12-07-crm-next-client-duplicates.md).
- PR #1070 merged and on staging on 7 December.
  - The staging check exercised merge, ignore and both restorations on « Test » contacts.
  - It found a row showing a stale fallback duplicate after a restoration. Fixed on branch
    `fix/638-client-duplicates-candidate-20261207`.

# CRM Next interface language (ERP Next phase 3, #1047) — 2026-12-07

- Branch `feature/1047-crm-next-i18n-20261207` from `develop` (v2, staging only). Design approved by the owner
  on 2026-12-07; it and the phase 4 coordination are in the ERP Next session's shared notes.
- Owner decisions: Triplan offers French only (no visible change to any Triplan page); en-GB formats for English;
  stored labels still equal to their built-in French default are shown translated; build-regenerated copies
  (classic `vendor/*`, prototype `ui.js`/`calendar.js`) become CRM Next–owned when translated.
- PR 1 (foundation): `i18n.js` (`CrmNextI18n.t/tn/number/money`), dictionaries `i18n/<locale>/*.js`, the
  `<!--CRM_NEXT_I18N-->` shell token, `CrmNextLocale` (filter `crm_next_i18n`, user meta `_crm_next_locale`),
  « Langue » row in « Mon profil » when several languages are offered, preview `?locale=en`, golden `--locale`
  (PR #1058).
- PR 2 (shell and presentation core): the shell's static texts translated by `CrmNextLocale::shell()` and the
  preview; `i18n/en/core.js`; texts of `shell.js`, `layout.js`, `menu-nav.js`, `account-menu.js`, `tabs.js`,
  `host.js`, `transport.js`, `calendar.js`, `controls.js`, `confirmation.js`, `device-preview.js`,
  `row-context-menu.js`, `records.js`, `responsive-workspace.js`, `workspace-preferences.js` and `ui.js` (now
  CRM Next–owned with `calendar.js`) (PR #1065).
- PR 3 (records and creation): texts of `collection-table.js`, `record-editor.js`, `workspace-actions.js` and
  `create-wizards.js` in `i18n/en/core.js`.
- PR 4 (tables): texts of the CRM Next copies of `vendor/table-core.js`, `table-chrome.js`, `table-range-filters.js`,
  `date-range-presets.js`, `export.js`, `reservation-dropdown.js`, `pipeline-dropdown.js`, `contact-phone.js` and
  `confirmations.js` (now CRM Next copies); the « Lignes par page » selectors of 13 pages use `t()`; modules may
  use core entries.
- PR 5 (formats): month and day names of the date pickers, `format.js` and the calendar skeleton from the
  dictionary; `fr-FR` numbers and dates of the core, tasks, users and dashboards follow `CrmNextI18n`
  (`vendor/dashboard-motion.js` becomes a CRM Next copy).
- PR 6 (holidays): core engine `holidays.js` (`CrmNextHolidays`) and dataset `holidays/morocco.js` (names in
  French and English), chosen by the `crm_next_i18n` key `holidays` (default `morocco`); the `holidays` hook and
  `vendor/morocco-holidays.js` are gone from CRM Next; the classic CRM file is unchanged.
- PR 7 (modules): texts of tasks, task types, rich editor, comments, media, dashboards, personal pages, users and
  menus, with one dictionary per module part (`i18n/en/tasks.js`, `task-types.js`, `rich-editor.js`,
  `comments.js`, `media.js`, `dashboards.js`, `personal-pages.js`, `users.js`, `menus.js`); `vendor/mention-cards.js`,
  `dashboard-layout.js`, `task-fields.js`, `task-titles.js` and the prototype copy `rich-editor.js` become CRM
  Next–owned. Jest now checks that a text in several dictionaries reads the same.
- PR 8 (server labels, after phase 4): built-in task statuses, priorities, field kinds and icons, menu actions and
  fixed server texts through `CrmNextLocale::t()`/`labels()`; built-in role names, task type titles, the system
  menu name and the core home label through `CrmNextLocale::shown()` (translated while unchanged) and `stored()`
  (the unchanged translation saves as the French default). The Jest coverage test reads the modules' PHP folders;
  the preview fixtures follow the served language. Server messages stay French (possible follow-up).

# CRM Next PHP core split (ERP Next phase 4) — #1048 — 2026-12-07

- Issue #1048 (`v2 — 2027`). Split approved by the owner on 7 December (namespace `CrmNext\` in
  `includes/CrmNext/`, alias files at old class paths, `triplan_*` wire and storage names unchanged, PHP
  registries, phase 2's isolation bar). Small PRs to `develop` only; no behaviour change.
- Step 1 (`feature/1048-crm-next-php-core-foundation-20261207`): autoload root, `includes/CrmNext/manifest.json`,
  `scripts/check-crm-next-php.js` + `tests/jest/crm-next-php-core.test.js`, the contract
  [crm-next-protocol.md](crm-next-protocol.md) and the staging probe `tests/browser/crm-next-php-parity/`.
  No class moves. Next: access, presence and preferences, history, comments and rich editor, media, tasks,
  users, menus, personal pages, renderer and sign-in (after phase 3, #1047, on `CrmNext.php`).
- Step 2 (`feature/1048-crm-next-php-access-20261207`): `Permissions`, `UserAccessStatus`, `CrmRoles`,
  `CrmAccess`, `CrmAjaxAccess` and `CrmNextActionAccess` move to `includes/CrmNext/Core/Access/` (old files are
  `class_alias` lines). Triplan's rules (built-in roles, page and AJAX module map, lead tabs, record action
  kinds) move unchanged to `includes/CrmNextApp/` and reach the core through `CrmNext\Core\Hooks`
  (table in [crm-next-core.md](crm-next-core.md#php-hooks)). `CrmAccess::leadTab()` is now
  `TriplanCRM\CrmNextApp\Access::leadTab()` (6 callers updated). The checker's identifier rule was too lenient
  (prose `{…}` in the contract matched everything); fixed with a regression test.
- Step 3 (`feature/1048-crm-next-php-presence-20261207`): `RecordPresence`, `PresenceStore` and the table and
  workspace preferences move to `includes/CrmNext/Core/{Presence,Preferences}/`; the datatable column-filter
  sanitizer becomes `CrmNext\Core\Preferences\ColumnFilters` (`AdminAjaxHandler` delegates). Triplan's guarded
  actions, record roles, related leads, target rules, `evaluation`/`edition` reads, booking payment poll,
  sections and table keys move unchanged to `includes/CrmNextApp/{Presence,Preferences}.php`; the classic
  presence assets are `TriplanCRM\CrmNextApp\Presence::assets()`. `CrmNext\Core\App` gives `available()` and
  `log()` (Triplan's `[Triplan]` prefix).
- Step 4a (`feature/1048-crm-next-php-schema-20261207`): `AcfSchemaRegistry` moves to
  `includes/CrmNext/Core/Schema/`; Triplan's ACF export path and code-declared groups move verbatim to
  `TriplanCRM\CrmNextApp\Schema::groups()` (hook `schema.groups`).
- Step 4b (`feature/1048-crm-next-php-history-20261207`): `ObjectSnapshot`, `HistoryStore`, `HistoryRecorder`,
  `HistoryRestore`, `RestorePolicy`, `HistoryAdmin` and `RecordRevision` move to `includes/CrmNext/Core/History/`.
  Triplan's record types, lead context, payment filter, retired payment versions, restore policy, display
  rules, labels and edition rows move unchanged to `includes/CrmNextApp/History.php` (hooks `records.types`,
  `history.*`); the classic history assets are `TriplanCRM\CrmNextApp\History::assets()` and the lead job
  receipts `TriplanCRM\History\LeadJobReceipts::import()`. `App::name()` replaces the log prefix hook.
- Step 5 (`feature/1048-crm-next-php-comments-20261207`): `CrmRichContent`, `CrmRichMedia` and the new
  `RichEndpoints` form the `rich-editor` module, `ObjectComments` and `CrmCommentThreads` the `comments` module
  (`includes/CrmNext/Modules/`). Triplan's image scopes move unchanged to `TriplanCRM\CrmNextApp\Rich`; the
  private directory comes from hook `storage.private_directory`; the comment adapters and the classic
  `CrmRichEditor` field and assets stay Triplan's. `tests/phpunit/core-namespace-stubs.php` keeps moved classes
  on their old namespace's test stubs.
- Step 6 (`feature/1048-crm-next-php-media-20261207`): `CrmNextMedia` and `CrmNextDrive` form the `media` module;
  `CrmNext\Core\Lock` keeps the `tp_create_` lock names (`CreationService::locked()` delegates). Triplan's public
  post types, scope types, organiser upload role, programme image fields and website settings images move unchanged
  to `TriplanCRM\CrmNextApp\Media`.
- Step 7 (`feature/1048-crm-next-php-tasks-20261207`): the task services and the job log form the `tasks` module.
  The capacity workflow becomes `CapacityWorkflow` (interface `TaskWorkflow`, hook `tasks.workflows`); Triplan's
  default types, relation types, record paths and permissions, CRM pages, development-type check and job sources
  (`TaskSources`) are registered by `TriplanCRM\CrmNextApp\Tasks`. Callers of `TaskCenter::recordCrm()`,
  `recordSheetRefresh()` and `finishRecovery()` (lead trash jobs, Sheet refresh, recovery) now call `TaskSources`
  (name only).
- Steps 8–9 (`feature/1048-crm-next-php-users-20261207`): `menus` (`CrmMenus`) and `users` (`CrmUsers`,
  `CrmNextUsers`, `CrmUserIdentity`, the invitation) modules. Triplan's menu parts are registered by
  `TriplanCRM\CrmNextApp\Menus`, its role edition team colours and phones by `TriplanCRM\CrmNextApp\Users`; the
  classic role form `crm_save_role` is `TriplanCRM\Services\CrmRoleRequest`.
- Step 10 (`feature/1048-crm-next-php-personal-20261207`): `personal-pages` (`CrmNextPersonal`, `CrmProfile`, `CrmAvatar`)
  and the password service `CrmPassword` (module `users`). Triplan's phone verification and personal calendar are
  registered by `TriplanCRM\CrmNextApp\Personal` (the language operation went back to the module in step 11); its
  reset email is `TriplanCRM\Services\TeamPasswordEmail`.
- Step 11 (`feature/1048-crm-next-php-shell-20261207`): the renderer `CrmNext\Core\Renderer\CrmNext` (views in
  `includes/CrmNext/Core/Renderer/Views/`, formerly `admin/views/crm-next*.php`) and the sign-in
  `CrmNext\Core\Auth\CrmLoginFlow` with `GoogleIdentityVerifier`. The password and email confirmation pages are the
  users and personal-pages modules' (`CrmPassword::page()`, `CrmProfile::verifyPage()`). Triplan's parts are
  `TriplanCRM\CrmNextApp\Shell`. `CrmNextLocale` is now `CrmNext\Core\I18n\CrmNextLocale` (after phase 3's #1078 and
  #1080); Triplan's dirhams and Moroccan holidays are the hook `i18n.defaults`. `docs/DEVELOPMENT-WORKFLOW.md` (shared with `main`) still names `admin/views/crm-next*`.
- Status (8 December): every step is on staging (#1050, #1071, #1072, #1077, #1081, #1083, #1084, #1088). The
  read-only probe (83 reads and pages) and the sign-in pages (guest and signed in) were identical before and after
  each deploy, apart from the documented key order inside `TriplanNextConfig.route`. What stays Triplan's and the
  ratchet's remaining words: [crm-next-core.md](crm-next-core.md#not-yet-in-the-core). Open: the shared
  `docs/DEVELOPMENT-WORKFLOW.md` v2 path list (needs `includes/CrmNext/` and `includes/CrmNextApp/`, on `main`
  and `develop`); `TaskService::edition` in two CRM Next JS comments (`task-data.js`, `tasks.js`).

# Hike difficulty in the new CRM (v2) — #1051 — 2026-12-07

- Issue #1051 (`v2 — 2027`, Parité v2, follow-up of #1041 / #1044 / #1045). Branch
  `feature/1051-crm-next-hike-difficulty-20261207` from `develop`; PR to `develop` only.
- The CRM Next destination Classement block edits Effort, Technicité and Risque for hike trips through the
  existing `HikeDifficulty` service, like the classic editor. See « Per-trip difficulty values » in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#per-trip-difficulty-values-1041-2026-12-07).

# Floating glass mobile dock in the new CRM (v2) — #1053 — 2026-12-07

- Issue #1053 (`v2 — 2027`). Branch `feature/1053-crm-next-glass-dock-20261207` from `develop`;
  PR to `develop` only. ERP Next takes the same dock through its Triplan sync and `shell.css`.
- Below 768 px the CRM Next dock floats over the page with a blurred, translucent background; the
  page scrolls under it and every scroller ends with `--dock-space`. Lists scroll as one page with
  the pager at the end; calendars keep their fixed grid. See
  [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md) (« Glass dock »).

# Contact loyalty wallet in the new CRM (v2), part 2 — #637 — 2026-12-07

- Branch `feature/637-crm-next-contact-loyalty-20261207` from `develop`; PR to `develop` only. Completes #637.
- The CRM Next contact record gets the « Fidélité » card with every possibility of the classic contact
  panel: balance, unlock, automatic use, used coupons, journal (search and sort), and for administrators the
  manual points and the cancellations with a reason. The write paths are unchanged; `loyalty_view=data` and
  `view=data` only return the wallet as data (`LoyaltyAdmin::contactData()`). See
  [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md#loyalty-wallet-637) and the
  [release note](releases/2026-12-07-crm-next-contact-loyalty.md).
- PR #1052 merged and on staging on 7 December. The staging check found a stale wallet after a write (a slow
  history read answering late) and a reversed unlock still offered for cancellation; both fixed in PR #1055 (branch
  `fix/637-loyalty-stale-wallet-20261207`).

# Contact duplicates in the new CRM (v2), part 1 — #637 — 2026-12-07

- Issue #637 (`v2 — 2027`, Parité v2). Branch `feature/637-crm-next-contact-duplicates-loyalty-20261207` from
  `develop`; PR to `develop` only (PR #1046, merged and on staging on 7 December).
- The CRM Next contact record lists the possible duplicates and offers the classic field-by-field merge
  and the dissociation, over the unchanged `merge_contact_duplicate` / `unlink_contact_duplicate`. Both
  contacts' leases are honoured. See [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md#possible-duplicates-637)
  and the [release note](releases/2026-12-07-crm-next-contact-duplicates.md).

# Hike difficulty values per trip in the CRM — 2026-12-07 (#1041)

- Request from Mohammed Boujnah (#1041), « Build per-trip values » confirmed in chat. Branch
  `hotfix/1041-rando-difficulty-20261207` from `main`; PR to `main`, then port to `develop`.
- The public difficulty card ignored the ACF « Rando attributes » fields and derived its three values from
  `niveau`. `HikeDifficulty` now reads `effort` / `technicite` / `risque` and falls back to the `niveau` table
  per empty field; the classic CRM destination editor (Classement) edits them for hike trips.
- Production data (7 December): all 22 hike trips already stored values from WordPress admin; 20 differed from
  what the card showed, 10 of them published. Decision in chat: keep today's display. The 10 published trips
  were aligned to the values shown (backup `domains/private-backups/1041-rando-difficulty-triplan.ma-20261207-162957.json`;
  staging rehearsal first); private trips keep their WordPress values.
- Port to `develop`: branch `port/1041-rando-difficulty-develop-20261207` (PR #1045, deployed b45c986). Staging
  renders destinations through CRM Next, so there only the public card change is visible. Checks: cards unchanged
  after the deploy; the real editor payload replayed through `saveAjax` changed `effort` and the public card, then
  restored. Classic editor checked at 375/768/1024/1440 in a harness rendered on staging.
- CRM Next (v2) has its own destination editor; adding the fields there is the parity task #1051.

# Field app: « Valider le bilan » task for the organiser — #1032 — 2026-12-04

- Issue #1032 (`v2 — 2027`, follow-up of #837). Branch `feature/1032-bilan-task-20261204` from `develop`;
  PR to `develop` only.
- A bilan submitted from « Terrain » gives the edition's assigned organiser (only) one « Valider le bilan »
  task in « Tâches » and the CRM bell; a resubmission notifies again on the same task; validating or closing
  the bilan completes it. Checked on staging on 7 December (trip 87949, PR #1039). See
  [field-module.md](field-module.md#bilan-task-for-the-organiser--valider-le-bilan--1032-2026-12-04-staging-only)
  and the [release note](releases/2026-12-04-field-bilan-task.md).

# Blacklist requests in the new CRM (v2) — #634 — 2026-12-04

- Issue #634 (`v2 — 2027`, Parité v2). Branch `feature/634-crm-next-blacklist-requests-20261204` from
  `develop`; PR to `develop` only.
- CRM Next `/CRM/blacklist-requests` lists the team blacklist requests with the classic status views,
  filters, « Approuver » / « Rejeter » and admin deletion, over the unchanged `triplan_blacklist_requests`
  endpoint. « Approuver » now asks for a confirmation. See [BLACKLIST-REQUESTS.md](BLACKLIST-REQUESTS.md) and
  the [release note](releases/2026-12-04-crm-next-blacklist-requests.md).

# Newsletter in the new CRM (v2) — #633 — 2026-12-04

- Issue #633 (`v2 — 2027`, Parité v2). Branch `feature/633-crm-next-newsletter-20261204` from `develop`;
  PR to `develop` only.
- CRM Next `/CRM/leads?tab=cold` lists the newsletter sign-ups with the classic filters (statut, source,
  e-mail, dates), « Exporter les abonnés » (the classic CSV) and « Désinscrire », through the staging-only
  `triplan_next_newsletter` bridge over `ColdLeadAdmin` and `ColdLeadStore`. See the
  [release note](releases/2026-12-04-crm-next-newsletter.md).

# CRM home page in the new CRM (v2) — #625 — 2026-12-04

- Issue #625 (`v2 — 2027`, Parité v2). Branch `feature/625-crm-next-home-20261204` from `develop`;
  PR to `develop` only.
- CRM Next `/CRM/home` shows the classic welcome with Mon profil and Mon calendrier, and the classic
  « Vous n’avez pas accès à ce module. » after a refused page (`access_denied`). See
  [CRM-NEXT-PERSONAL.md](CRM-NEXT-PERSONAL.md#home-page-625) and the
  [release note](releases/2026-12-04-crm-next-home.md).

# Field app: bilan and submission to the office — #837 — 2026-12-04

- Issue #837 (`v2 — 2027`, epic #829, last sub-task). Branch `feature/837-field-bilan-20261204` from
  `develop`; PR to `develop` only. Touches money: totals stay server-computed (`FieldBilan`, the same formulas
  as `recomputeEditionTotals`); checked on staging with real data on 4 December (edition 93309, PR #1030).
- « Terrain » shows « Bilan du voyage » (entrées, dépenses by category, difference, reste à encaisser, alerts)
  and submits it once every entry is sent; the CRM Next edition record adds « Bilan terrain », where
  administrators and organisateurs validate, then close the trip. See
  [field-module.md](field-module.md#bilan-and-submission-to-the-office--bilan-du-voyage--837-2026-12-04-staging-only)
  and the [release note](releases/2026-12-04-field-bilan.md).
- The web CRM bell lists task notifications only: `edition_soumise` reaches the office through the mobile app.

# Task types in the new CRM (v2), parts 1 and 2 — #656 — 2026-12-04

- Issue #656 (`v2 — 2027`, Parité v2). Part 2 branch `feature/656-crm-next-task-type-editor-20261204` from
  `develop`; PR to `develop` only.
- CRM Next: `/CRM/task-types` lists the task types (archived included) and opens each one in a tab, from the
  unchanged `triplan_assignments` `config`. Part 2 edits each section (identity and archiving, fields,
  linked objects, automatic title, automation) and adds « Nouveau type », saving the whole type through the
  unchanged `type_save`. See [CRM-TASKS.md](CRM-TASKS.md#task-types-in-the-new-crm-v2-staging--656) and the
  release notes for [part 1](releases/2026-12-04-crm-next-task-types.md) and
  [part 2](releases/2026-12-04-crm-next-task-type-editor.md).
- The Tasks toolbar links to the types page for administrators (the staging menu does not list it), and the
  types page links back.
- On staging, do not save real task types: a custom type cannot be deleted, only archived.

# Attribution cookies set again by the server — 2026-12-04

- Owner request in chat, after the « Source probable » change (#1019). Branch
  `hotfix/attribution-cookies-server-set-20261204` from `main`; PR to `main`, then port to `develop`.
- Safari caps cookies written by `attribution.js` at 7 days (24 hours after an ad click). The visit beacon now
  sends the names written on the page (`keep`, by keepalive `fetch` on those pages) and
  `AttributionCookies` sets the same values again in the `triplan_track_visit` answer, with the same lifetimes
  (30 days, 90 for the first touch). Lead creation, the stored lead fields and `_fbc` are unchanged.

# CRM Next shared core split — #1017 — 2026-12-04

- Issue #1017 (`v2 — 2027`, ERP Next phase 2): split CRM Next's shared front-end core from Triplan code
  without any behavior or visual change, so ERP Next can copy the core byte for byte. One small PR to
  `develop` per step (branches `feature/1017-crm-next-*-20261204`); owner approved the plan in chat.
- Parity oracle (#1022): `tests/browser/crm-next-golden/`, 66 captures of every page and key record state;
  `python tests/browser/crm-next-golden/capture.py --baseline origin/develop` must report no difference.
- Step 2: `hooks.js` (`CrmNextHooks`) and `transport.js` (`CrmNextTransport`) load first; core files read
  hooks instead of Triplan globals. Table in `assets/crm-next/README.md` « Shared core and hooks ».
- Steps 3–4: `host.js` (`CrmNextHost`): record kinds, pages (`page`/`start`) and shared services; `app.js`
  registers Triplan's kinds and pages. Step 6: Triplan rules in `triplan.css` after `styles.css`. Step 7:
  shell brand from `CrmNext::brand()` (`triplan_crm_next_brand` filter) through `TRIPLAN_NEXT_BRAND_*`.
- Step 8: `assets/crm-next/core-manifest.json` is the boundary; `build-crm-next.py --check` and
  `tests/jest/crm-next-core.test.js` enforce it, with a vocabulary ratchet. See
  [crm-next-core.md](crm-next-core.md) (rules, API, what is not yet in the core).
- New CRM Next files are Triplan unless listed in the manifest. A core file that needs Triplan behaviour
  reads a hook or a host registry; a Triplan-only style goes to `triplan.css`.

# Task creation and capacity-creator setting in the new CRM (v2), part 4 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-create-20261204` from
  `develop`; PR to `develop` only.
- CRM Next: « Créer une tâche » in the task toolbar and « Tâche » in the header « Créer » menu, with the
  classic composer's fields and checks, posted to the unchanged `triplan_assignments` `create`; and the
  administrators' « Demandes de capacité » setting over the unchanged `settings` operation. The only PHP
  change lists `task` in `CrmNextCreation::types()`. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-create.md).
- On staging, create only « Test — » tasks and trash them afterwards; restore the capacity-creator roles if
  a check changes them.

# « Source probable » uses only automatic data — 2026-12-04

- Owner request in chat: the UTM source chart must not use the declared source; each lead's source must come from
  what was recorded automatically. Branch `hotfix/probable-source-automatic-20261204` from `main`; PR to `main`,
  then port to `develop`.
- `LeadProbableSource`: the « X (déclarée) » step and the form's « premier voyage » answer are gone. « Client
  existant » now means the lead's contact has a published lead received on an earlier day (`LeadAnalyticsStore`
  reads it in one grouped query). Leads with nothing else become « Direct » (arrival recorded with no link or
  referrer) or « Non identifié » (no arrival recorded). Dashboard notes and docs updated. Stored lead fields, the
  Google Sheet and the « Source déclarée » chart are unchanged.
- Capture itself was already automatic (`attribution.js` cookies read at lead creation). Most leads that lacked a
  source were booked on 1 December before landing recording went live; the rest arrived with no link and no
  referrer.

# Capacity requests in the new CRM (v2), part 3 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-capacity-20261204` from
  `develop`; PR to `develop` only.
- CRM Next capacity tasks: « Consigner les appels », « Valider et appliquer » and « Indisponible » on each
  open request for an assigned organiser or an administrator, and « Ajouter une édition » on older tasks
  without a type form, through the unchanged classic `edition`, `confirm_item`, `apply_item`, `close_item`
  and `save` operations. See [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-capacity.md).
- « Valider et appliquer » changes a real edition's capacity and notifies the sales users: on staging,
  check it only on a « Test — » edition, or not at all; never on a real one.
- Next part of #655: task creation (composer) and the capacity-creator setting.

# Cookie notice fades away on a click elsewhere — 2026-12-04

- Owner request in chat, after the notice-only banner (#1008). Branch `hotfix/cookie-notice-click-outside-20261204`
  from `main`; PR to `main`, then port to `develop`.
- `cookie-consent.js`: a click anywhere on the page outside the notice acts like « J’ai compris »: the notice fades
  away (existing 180 ms exit, none with reduced motion) and `tp_consent=granted` is stored. Clicks in the notice, in
  its popup or on a « Voir les cookies » trigger do not count. The page's own click still happens normally.

# Booking consent « J’accepte Tous » no longer opens the cookie popup — 2026-12-04

- Found while checking the notice-only cookie banner on staging. Branch `hotfix/booking-consent-accept-all-click-20261204` from `main`; PR to `main`, then port to `develop`.
- With the booking form's consent box open, its « J’accepte Tous » label carried `data-tp-consent-open`, the
  attribute of the cookie popup trigger, so a click on it opened the cookie popup and the box stayed open. The
  box's labels now use `data-tp-booking-consent-closed` / `data-tp-booking-consent-open` (`booking-consent.js`,
  `booking-consent.css`, `ActivityPage.php`). Consent inputs, validation and posted fields are unchanged.

# Cookie banner: notice only — 2026-12-04

- Owner decision in chat (tracking accuracy follow-up, sub-task of #688): send every visitor's data to GA4,
  Clarity, Meta and TikTok; the banner only informs. Production PR #1008 (`hotfix/cookie-notice-only-20261204`);
  this is its port to `develop`. The owner was told the legal exposure (EU visitors under GDPR, Google's
  EEA consent policy, Moroccan law 09-08) and chose this version over an opt-out banner.
- `cookie-consent.js`: Google consent is declared granted on every page before gtag/GTM; `TriplanConsent.onGrant()`
  runs its callback at once, so GA4, GTM/Clarity, the Meta pixel, `_fbc` and `ttclid` start on the first page.
  The banner and its popup offer only « J’ai compris » (remembered 180 days in `tp_consent=granted`); an old
  `denied` shows the notice again. `BrowserEventRelay` no longer checks `tp_consent`. The GA4 server purchase
  skip reason is now `no_ga_client_id`. Privacy policy section 7 and the « Voir les cookies » button say the same.
- Develop only (#706): « Fiches consultées » (`triplan_viewed`, `LeadJourney`) are kept for every visitor except staff.
- GA4, pixel and Clarity figures of 26 November – 3 December cover only visitors who accepted. The dashboard's
  joined visitor series (#711) stays on until the owner reviews the new GA4 figures.

# Field app: calls before the trip « Appels avant le départ » — #836 — 2026-12-04

- Issue #836 (`v2 — 2027`, epic #829), after #835; closes the open point of #511. Branch
  `feature/836-field-preparation-20261204` from `develop`; PR to `develop` only.
- « Terrain »: an « Appels avant le départ » card (first before the departure date) opens `?vue=appels`: the
  providers (one row per provider and role, contact, line prices, map and call) and the clients (call,
  WhatsApp), each ticked « appelé » without network. Clients stay `check_call` on the lead; a provider is the new
  `check_appel` event, kept per provider and role in the edition repeater `prestataires_appels` (`FieldCalls`).
- #511, by the user's choice: transport lines show « Reste à payer au chauffeur : X MAD » or « Déjà réglé »
  from the server. The driver-sharing message is unchanged.
- Office: a read-only « Appels avant le départ » block on the CRM Next edition (`operation=field_calls`).
  Packet `prestataires` add `prestataire_id`, `deja_paye`, `reste_a_payer`; shared-context `03` updated
  (mobile to acknowledge). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-04-field-calls.md).
- Checked before merge: PHPUnit on the host (new `FieldCallsTest`; Creation, Field and transport tests), all
  Jest suites, Python build tests and `build-crm-next.py --check`. Staging check done after PR #1004 (release
  note). It found that a phone's office-change baseline saved before #836 hid the new amount left to pay;
  PR #1006 moves the baseline when a download has nothing to report; checked on staging.

# Task form « Texte long » and rich editor start (production hotfix port) — 2026-12-04

- Port of the production hotfix PR #1002 (`hotfix/task-form-rich-editor-20261204` from `main`). `fields.js` was
  already fixed here by #655 part 2. This port brings the classic `TriplanRichEditor.getContent()` fix: it reads the
  editing surface until TinyMCE has initialised, as CRM Next's runtime-owned `vendor/rich-editor.js` already does.
  [Release note](releases/2026-12-04-task-form-rich-editor-hotfix.md).

# False « Cette fiche a changé » after a save in CRM Next — #1000 — 2026-12-04

- Issue #1000 (`v2 — 2027`). Branch `feature/1000-stale-poll-revision-20261204` from `develop`; PR to `develop` only.
- Seen on staging (edition 99658, transport block): after a successful save, the next save from the same open
  record was sometimes refused until a reload or « Prendre la main ». A presence poll sent just before a save
  and answered after it put back the older revision in `record-editor.js` `accept()`; `checkOwnership()` then
  marked the record `stale`. The server stayed consistent.
- Fix: a lease keeps the highest revision it has seen (server revisions only grow). A change by another user
  raises the revision and is still detected.
- Second cause, from the staging history table: transport and Objectif saves send one guarded write each, but a
  transport save sets `_triplan_driver_sharing_pending` and the driver-sharing job clears it 2–50 s later, which
  raised the edition revision again. The heartbeat refresh heals that only when the page is visible and no
  editor is open. That internal marker no longer publishes a change (`RecordPresence`). Contract in
  [RECORD-PRESENCE.md](RECORD-PRESENCE.md) and [DESIGN-CRM.md](DESIGN-CRM.md).
- Reproduced on staging before the fix: a heartbeat poll held until after an Objectif save (revision 95 → 96)
  left the record on « Cette fiche a changé ».
- Checked: Jest (359 suites, 3 423 tests) with two new tests (late poll after a save; another user's change
  after it), a PHPUnit test for the internal markers (run by CI), `build-crm-next.py` and `--check`.
- Staging after the merge (PR #1001, QA account, edition 99658). The same held-poll test (answer 96 released
  after a save to 97) left the record editable. Three Objectif saves in a row went through. A second tab that
  took over and saved was detected: the first tab refused its save and kept the draft with « Reprendre ». Two
  transport saves in a row went through, and the job's marker clear 63 s after the first no longer raised the
  revision (101 → 102, then unchanged). Objectif and the transport note are back to their starting values
  (19, empty).

# Editing tasks in the new CRM (v2), part 2 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-editing-20261204` from
  `develop`; PR to `develop` only.
- CRM Next task record: the owner or requester edits Mission, Description, the type form's answers and
  linked objects, section by section, through the unchanged classic `save` and `lookup` operations.
  The type form reuses the classic `fields.js`, copied by the build to `vendor/task-fields.js`. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-editing.md).
- Two fixes: the shared task form stopped at any « Texte long » field (production still has this bug
  on the classic page), and the CRM Next description editor saved '' when used before TinyMCE had
  started (the classic booking-terms editor has the same race in production).
- Next parts of #655: the capacity actions, creation and the capacity-creator setting.

# Transport: already paid and left to pay — #511 — 2026-12-04

- Issue #511 (`v2 — 2027`). Branch `feature/511-transport-paid-20261204` from `develop`; PR to `develop` only.
- A transport line takes « Déjà payé » (`edition_transport_paid`). The server computes what is left to pay
  (`TransportBalance`: flat cost − paid; nothing for a per-person or empty cost). Shown in the shared transport
  link editor (classic table and the CRM Next record's own copy) and on the link chip once something is paid.
  Duplication does not copy the amount. Shared context `02` updated. Details in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-already-paid-and-left-to-pay--511--2026-12-04) and the
  [release note](releases/2026-12-04-transport-paid.md).
- On staging since PR #997, checked with the QA account on edition 99658: what is left, the settled case and
  clearing the amount, at 375–1440 px (see the release note).
- Decided by the user: the accompagnateur learns the amount from the field app's provider list (#836). The
  driver-sharing message is unchanged.
- Seen during the check, not caused by #511: the CRM Next record sometimes refused a later save with
  « Cette fiche a changé » until a reload. Fixed by #1000 (PR #1001).

# Field app expenses with receipts « Dépenses » — #835 — 2026-12-03

- Issue #835 (`v2 — 2027`, epic #829), after #834. Branch `feature/835-field-expenses-20261203` from `develop`;
  PR to `develop` only. The accompagnateur notes an expense (category, label, amount, optional provider, receipt
  photo, note), sees the amount spent per category against the budget, and cancels one with a reason. Receipts
  are reduced on the phone, held in the page and sent once the expense is accepted (private attachments).
  Server checks in `FieldExpenses`; `total_charges` unchanged. Office « Dépenses terrain » block with receipts
  and the budget edited in place (`operation=field_expenses` / `field_budget_save`). Packet adds `charges` and
  `edition.total_charges`; shared-context `02`/`03` updated (mobile to acknowledge: `charge` now needs
  `categorie`). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-03-field-expenses.md).
- Checked before merge: CRM Next Jest (78 suites, 1 055 tests), Python build tests, `build-crm-next.py --check`,
  field PHPUnit on the host (79 tests); staging data read-only: no expense, budget or `charge` event exists yet
  (928 editions), so existing money is unchanged.
- Staging after the merge (PR #955, QA account, edition 77205): the budget was set in the office. Expenses were
  noted with receipts, online and offline, and one was cancelled with a reason. Receipts are private and reduced
  (1600 px). `total_charges`, the office and the packet are equal (450 MAD). The office block shows the receipts.
  No overflow at 375, 768, 1024 or 1440 px. Details in the release note.

# Tasks in the new CRM (v2), part 1 — #655 — 2026-12-03

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-tasks-20261203` from `develop`;
  PR to `develop` only.
- `/CRM/tasks` in CRM Next: the classic list (view, status counts, type, priority, overdue, search,
  sort, pages, export) and the task record in tabs (mission, description, type answers, linked
  objects, capacity requests, status change with reason, history, comments). Uses the unchanged
  `triplan_assignments` and `triplan_task_comments` endpoints. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-03-crm-next-tasks.md).
- Staging check found two display issues, fixed in a follow-up PR: edition titles shown with their HTML
  codes (`&#8211;`), and a blank wide table when « Mes tâches » is empty. The status form also stacks
  when its block is narrow.
- Next parts of #655: editing, the capacity actions, creation and the capacity-creator setting.

# Meta pixel: automatic events turned off — 2026-12-03

- Found in the 26 November – 2 December accuracy check (CRM vs Meta vs GA4, sub-task of #688). Branch
  `hotfix/meta-pixel-no-auto-events-20261203` from `main`; PR to `main`, then port to `develop`.
- The pixel had Meta's automatic (« inferred ») events on: it guessed `InitiateCheckout` and `CompleteRegistration`
  from button clicks, without our event id. Meta's browser `InitiateCheckout` was about twice GA4's `begin_checkout`
  on 1–2 December, and only 38 % carried our id. `meta-pixel.js` now calls `fbq('set','autoConfig',false,pixelId)`
  before `init`; our own events are unchanged. Meta's automatic `SubscribedButtonClick` reports stop too.
- Same check: leads 115 = Meta Lead 115, payments 83 = Meta Purchase 83, Meta spend 758.30 USD equal in the CRM,
  GA4 `generate_lead` and `purchase` equal the CRM leads and payments that carry a GA4 id.

# WP-CLI scripts refuse web requests — 2026-12-03

- Defense in depth behind the plugin root `.htaccess` below. Branch `hotfix/wp-cli-scripts-cli-guard-20261203`
  from `main`; PR to `main`, then port to `develop`.
- `acf-migration-report.php`, `audit-lead-contact-identity.php`, `backfill-contact-fields.php`,
  `backfill-legacy-lead-payments.php` and `rebuild-lead-analytics.php` now answer 403 and stop before loading
  WordPress unless `PHP_SAPI` is `cli`. `recover-group-trip-end-20261019.php` already stopped without `WP_CLI`.
  `wp eval-file` and `php` use and their arguments are unchanged. Rule in
  [TECHNICAL.md](TECHNICAL.md#web-access-to-the-plugin-folder).
- `develop` only: the v2 include `crm-next-booking-form-checks.php` gets the same guard; the other `crm-next-*`
  audits already stop first thing without `WP_CLI` and refuse to run inside the web root.
- Checked on the host (PHP 8.3): `php -l` clean; each script run as a CGI request answers `Status: 403` with an
  empty body; `wp eval-file backfill-contact-fields.php dry-run` on staging still runs (16,228 contacts, read-only).

# Flaky « Tarifs transport » Jest test fixed — 2026-12-03

- Branch `fix/jest-prestataires-flake-20261203` from `develop`; PR to `develop` only. Test-only change.
- `crm-next-prestataires.test.js` « search and the cell menu (#870) » failed in the full local CRM Next run
  (`npx jest tests/jest/crm-next`) but passed alone and in CI. The test's filter change starts the debounced
  (400 ms) layout save `triplan_next_table_preferences`/`save`; on a loaded run that request landed after the
  applicability request, so `calls.at(-1)` was the preference save. Not a code race: the two requests are
  independent and both are intended.
- The test now checks the last `triplan_transport_price_grid` request (same operation and input assertions).
  Full CRM Next run passed three times in a row; the file passes alone.

# Plugin internal files no longer served over the web — 2026-12-03

- Follow-up of the customer-data fix below. Branch `hotfix/deny-plugin-internal-files-20261203` from `main`; PR to
  `main`, then port to `develop`.
- The whole plugin folder was web-served: docs, `AGENTS.md`, Composer files and `vendor/` metadata, tests, scripts,
  the FTP sync state (full file list) and server leftovers answered 200. The WP-CLI scripts under `scripts/wp-cli/`
  load WordPress without a CLI guard, so a web request could have run a payment backfill or an analytics rebuild.
- A root `.htaccess` now allows only static web files under `assets/` and the five PHP entry points reached by URL
  (Payzone launch and callback, menu logout, two token-guarded cron adapters); everything else answers 403. Rules
  and how to add an entry point in [TECHNICAL.md](TECHNICAL.md#web-access-to-the-plugin-folder).
- Census: code search of every plugin URL and direct PHP entry point, plugin URLs stored in the production database
  (only the logout menu link), 19 public pages fetched logged out on production and staging (104–107 plugin URLs
  including CSS `url()` targets) and the CRM login pages on production, staging and `team.triplan.ma`. Staging, rule written over SSH first: 44 internal paths answer 403
  via `staging.triplan.ma` and `triplan.ma/staging/`; the public pages, the 188 CRM Next bundle files, 9 CRM pages
  and the editions calendar signed in as the QA account load with no 403. Payment entry points still reach PHP.
- `deploy-staging.yml` now also uploads the root `.htaccess` to staging (exact diff approved by the user in chat).

# Team evaluation form in the new CRM (v2) — #647 — 2026-12-03

- Issue #647 (`v2 — 2027`, Parité v2). Branch `feature/647-team-evaluation-form-20261203` from `develop`;
  PR to `develop` only, never `main`.
- CRM Next form at `/CRM/team-evaluation` for the assigned member of a published, ended edition: the
  classic questions, providers, drivers, blacklist request and messages, read through the staging-only
  bridge `triplan_next_team_evaluation`, sent through the unchanged classic submit. The recipient's own
  personal link in their CRM session opens it; other link visits keep the classic form. Contract in
  [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#crm-next-form-v2-staging--647), notes in the
  [release note](releases/2026-12-03-crm-next-team-evaluation.md).
- The full CRM Next Jest run has one failure that predates this branch (same result on `develop`):
  `crm-next-prestataires.test.js` « search and the cell menu (#870) », which passes alone.

# Field app activities « Activités » — #834 — 2026-12-03

- Issue #834 (`v2 — 2027`, epic #829), after #833. Branch `feature/834-field-activities-20261203` from
  `develop`; PR to `develop` only. The accompagnateur notes one activity (name, price per client, optional
  provider) for several clients at once and cancels it with a reason, for all of them or one client; the
  client sheet lists that client's activities. Server checks in `FieldActivities`; office read-only
  « Activités terrain » block (`operation=field_activities`). The price changes no total and no reste dû.
  Packet adds `participants[].activites` and `edition.activites_proposees`; shared-context `02`/`03` updated
  (mobile to acknowledge). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-03-field-activities.md).
- Checked before merge: CRM Next Jest (76 suites, 1 033 tests), Python build tests, `build-crm-next.py
  --check`, field PHPUnit on the host (72 tests).
- Merged as PR #943, then checked on staging (edition 77205, QA account): entries for several clients, offline
  entry and cancellations, one client's cancellation, office block, stored rows, money unchanged, four widths.
  Follow-up: the office blocks (activities and #833 payments) sorted client names case-sensitively; fixed in
  PR #947. Second follow-up, asked by the owner: each new field screen moves keyboard focus to its title
  (`fix/834-field-view-focus-20261203`).

# Customer data files no longer served over the web — 2026-12-03

- Found during #706: `includes/Classes/payloads/leads.json` and `leadsActivities.json` (old Google Sheet exports of
  trip and activity requests, with customer contact and payment details) were downloadable from the public plugin
  URL on production and staging. Branch `hotfix/block-payload-json-20261203` from `main`; PR to `main`, then port
  to `develop`.
- `includes/Classes/payloads/.htaccess` refuses every web request to the folder (403); PHP still reads the files.
  `leads.json` is removed: only commented-out code referred to it. `leadsActivities.json` stays for the
  administrator data-recovery import `handle_activity_leads`.
- Both files remain in the Git history of this private repository.

# Lost record session in Activités (v2) — #643 follow-up — 2026-12-03

- Branch `fix/643-crm-next-activity-session-20261203` from `develop`; PR to `develop` only. An open
  Activités section now keeps its draft, locks and shows the session's reason with « Relire » when the
  record session is lost (lease taken or expired, connection or read failure), as Prestataires does
  since PR #935. Before, its save did nothing and showed nothing. Contract in
  [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md#editing).
- Checked: CRM Next Jest (1024 tests), and the local preview: lease taken from a second tab, message
  shown with the draft kept, « Relire » after the lease expired, then the save went through.

# Lead record: origin of the request and pages viewed — #706 — 2026-12-03

- Issue #706 (v2 — 2027, sub-task of #688), scope set 3 December 2026 under decision D3. Branch
  `feature/706-lead-journey-20261203` from `develop`; staging only.
- The new CRM lead record gains « Origine de la demande »: readable channel, campaign, landing page, referring
  site, device and time since the first visit (already recorded without cookies), for every lead reader.
- « Fiches consultées »: destinations and activities viewed before the request, kept in the `triplan_viewed`
  cookie only after cookie consent, stored on the lead as `lead_viewed_pages` only while consent is granted.
  The consent banner and privacy page mention it. No mobile contract change. Contract in
  [CRM-NEXT-LEAD-RECORD-EXTRAS.md](CRM-NEXT-LEAD-RECORD-EXTRAS.md#origin-of-the-request-706).

# Field app cash « Encaissements » — #833 — 2026-12-03

- Issue #833 (`v2 — 2027`, epic #829), after #832. Branch `feature/833-field-payments-20261203` from
  `develop`; PR to `develop` only. Owner decision in chat (2026-12-03): the reste dû counts trip payments
  only; `activite` and `extra` stay in the entrées. Field app « Reste à encaisser » list and client sheet
  (paid, reste dû, « Nouvel encaissement », cancellation with a reason) through the outbox; server checks in
  `FieldPayments`; office read-only « Encaissements terrain » block in the edition record
  (`operation=field_payments`). Field cash is not written into the lead's office payment. Shared-context
  `01`–`04` updated (mobile to acknowledge the packet `encaissements` and the new refusal codes). Details in
  [field-module.md](field-module.md) and the [release note](releases/2026-12-03-field-payments.md).
- Checked before merge: CRM Next Jest (72 suites), PHPUnit on the host, and a read-only run of the new money
  code on all 924 staging editions (0 differences in paid, reste dû and entrées).
- Checked on staging (PR #928, test edition 77205): activity paid without lowering the reste dû, trip payment
  to 0, both cancelled (one offline), office block and stored rows, 375/768/1024/1440 px. Follow-up fixes
  #934 (field app scroll when opened directly) and #936 (phone bar, cancel form in view). Next in the epic:
  #834.

# Visit counter counts each visit under its arrival source — #700 — 2026-12-03

- Issue #700 (v1, sub-task of #688), decision D5 of 3 December 2026: keep the first-party visit beacon and fix its
  source. Branch `hotfix/700-visit-source-20261203` from `main`; PR to `main`, then port to `develop`.
- `visit-beacon.js` reports the visit's source instead of the page address: the campaign link's `utm_source`
  (or `utm_src`), else the other site the visit came from (read from `attribution.js`), else « direct ». Pages
  inside the visit, payment returns and direct returns keep it through the `tpv_src` cookie (30 minutes after the
  last view). The server stores sources in lower case. Totals are unchanged; before the fix 49–67 % of production
  views (25–45 % of visitors) were « direct » because only the landing page carried the campaign link.
- Server cost measured: about 0.6–0.8 s per beacon on production, the same for a REST route, so the time is
  WordPress loading itself; the endpoint is unchanged.

# Customer favourites in the new CRM (v2) — #923 — 2026-12-03

- Issue #923 (`v2 — 2027`, sub-issue of #621), v2 parity of #913. Branch
  `feature/923-crm-next-wishlists-20261203` from `develop`; PR to `develop` only, never `main`.
- CRM Next « Favoris clients » at `/CRM/wishlists`: the classic rows, columns and buttons, an « Étape »
  dropdown with counts and a « Destination » dropdown, served by the staging-only bridge
  `triplan_next_wishlists` over `CustomerWishlists` (buttons through the shared `change()`). Contract in
  [CUSTOMER-WISHLISTS.md](CUSTOMER-WISHLISTS.md#crm-next-view-v2-staging--923), notes in the
  [release note](releases/2026-12-03-crm-next-wishlists.md).

# Date under the destination budget in the transport grid — #916 — 2026-12-03

- Issue #916 (v1), asked by the owner in chat after #900. Branch `hotfix/916-transport-grid-budget-date-20261203`
  from `main`; PR to `main`, then port to `develop` with the CRM Next copy of the grid rebuilt.
- « Tarifs transport »: each budget of the « Budget destination » line shows the date it was set, like the rates
  (#877), from the destination's object history. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).

# Customer favourites in the CRM — #913 — 2026-12-03

- Issue #913 (v1), asked by the owner in chat. Branch `hotfix/913-wishlist-removal-requests-20261203`
  from `main`; PR to `main`, then port to `develop`.
- CRM page « Favoris clients » (`/CRM/wishlists`, group-trip leads access): destination favourites of
  customer accounts in two groups, « Jamais voyagé » and « A voyagé ou va voyager » (confirmed, current
  or past trip lead). « Demander le retrait » never removes anything: the customer answers « Retirer » or
  « Garder » in « Mes favoris ». A lead becoming `current_trip` asks automatically, once per lead. No
  message is sent. Contract in [CUSTOMER-WISHLISTS.md](CUSTOMER-WISHLISTS.md).
- Checked: PHPUnit on the host (PHP 8.3), related Jest suites, and a read-only run on production data
  (189 published favourites, 12 already travelled or confirmed, 195 ms).
- On `develop` CRM Next shows the page through its own view since #923 (below).

# Field app programme and consignes — #832 — 2026-12-03

- Issue #832 (`v2 — 2027`, epic #829), after #831. Branch `feature/832-field-programme-20261203` from
  `develop`; PR to `develop` only. Office « Programme terrain » block in the edition record (steps by day,
  consignes, what the field ticked, inline editor through the edition lease); field app « Étape en cours »
  with its consignes, Maps and the next step; `consigne` events through the outbox. Steps and consignes
  keep server ids; ticks live in `consignes_suivi`, apart from the programme. Shared-context `02`/`03`
  updated (mobile to acknowledge the packet `programme` fields and the `consigne` event). Details in
  [field-module.md](field-module.md) and the [release note](releases/2026-12-03-field-programme.md).
- Checked on staging (test edition 77205, then cleaned): office entry, step under way, offline tick seen
  by the office, office save after a field tick, focus after save, 375/768/1024/1440 px. Follow-up fixes
  #914, #915, #917, #922. Next in the epic: #833 (encaissements par client).

# Provider applicability and pricing in the new CRM (v2) — #645 part 2b — 2026-12-03

- PR #933 (`88f7863`): Applicabilité and Tarifs et facturation editors. They mount the classic dossier's
  own editors (copied to the bundle unchanged) and save through `PrestataireWorkspace::save()` with the
  classic validation. No new field. Capacities now read and edit under Tarifs. Contract in
  [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md#editing--part-2b).
- PR #935 (`755f26a`): an open section says why it cannot save when the record session is lost, with
  « Relire ». After Applicabilité is saved, Tarifs follows the saved rules. Both were found by the
  staging check. Then the read view shows cents (« 350,50 MAD »).
- Checked on staging: all 51 real providers read-only, and a write round trip on the test provider
  #208206 (trashed). [Release note](releases/2026-12-03-crm-next-provider-pricing.md).
- #645 part 2 is complete. The same silent save in Activités is fixed by the #643 follow-up above.

# Provider editing in the new CRM (v2) — #645 part 2a — 2026-12-03

- Branch `feature/645-crm-next-provider-editor-20261203` from `develop`; PR to `develop` only. Record
  editors for Informations générales, Convention (rich text and attachments) and Contacts liés, the team
  comments thread on the classic endpoint, and « Créer un prestataire » (directory « + » and the global
  menu). Every write goes through the classic `PrestataireWorkspace::save()` under the record lease and
  the dossier fingerprint; no new field and no change to money. Contract in
  [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md#editing--part-2a).
- PR #925 (`8b2cbda`), then PR #927 (`ea4402a`): a refused save (422) keeps the draft and the record
  editable, also for Destinations and Activités.
- Checked: CRM Next Jest, Python 78, PHPUnit on the host (387 tests), the local preview at
  375/768/1024/1440 px, and staging on the test provider #208202 (created, edited, commented, trashed).
  [Release note](releases/2026-12-03-crm-next-provider-editing.md).
- Next: part 2b, above.

# Provider directory in the new CRM (v2) — #645 part 1 — 2026-12-03

- Branch `feature/645-crm-next-providers-20261203` from `develop`; PR to `develop` only. `/CRM/prestataires`
  « Prestataires » view: the directory (classic columns, type filter, compact list on phones) and a
  read-only record of every saved provider field, the `provider_id` deep link and trash through the
  existing `delete_prestataire` with lease claims (new `provider.trash` policy, allowed by default; it
  also governs the classic delete on staging). Contract in [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md).
- Checked: Python and CRM Next Jest suites, PHPUnit on the host, the local preview at 375/768/1024/1440 px,
  and a read-only staging check of all 51 providers. PRs #910 and #912 (a transporteur's activity
  prices, narrow price tables); see the [release note](releases/2026-12-03-crm-next-providers.md).
- Next: part 2a above.

# Probable lead source in the dashboards — #902 — 2026-12-03

- Issue #902 (v1, sub-task of #688), filed and started at the user's request after the « direct » investigation.
  Branch `hotfix/902-probable-source-20261203` from `main`; PR to `main`, then port to `develop`.
- The « Source UTM » charts of the leads and marketing dashboards become « Source probable »: campaign link, else arrival
  channel, else « Client existant », else the declared source. Same leads and total; `lead_utm_source` unchanged.
  Rule and figures in [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#probable-source--902).
- On `develop`, CRM Next's « Source probable » dashboard cards use the same rule.

# Destination budget line in the transport grid — #900 — 2026-12-03

- Issue #900 (v1), asked by the owner in chat after #890. Branch `hotfix/900-transport-grid-budget-row-20261203`
  from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport »: a pinned « Budget destination » line leads the transporteur axis and shows each
  destination's budget per capacity. Administrators edit it inline (server compare-and-swap, destination lease
  and lock, `operation=budget`); other roles read it. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).

# Destination transport budget in the new CRM (v2) — #899 — 2026-12-03

- Issue #899 (`v2 — 2027`, sub-issue of #621), v2 parity of #890 next to #871. Branch
  `feature/899-crm-next-destination-transport-budget-20261203` from `develop`; PR to `develop` only, never `main`.
- The CRM Next destination record › Prestataires shows the « Budget transport par véhicule » and its pen
  « Modifier le budget transport » edits one amount per capacity (empty = no budget), saved through the
  `providers` section with the usual claim, version, readback and rollback. Backend unchanged
  (`DestinationTransportBudget`). Contract in
  [CRM-DESTINATION-AUTHORING.md](CRM-DESTINATION-AUTHORING.md#workspace-and-edit-boundaries).

# Activity editor in the new CRM (v2) — #643 part 2 — 2026-12-02

- Branch `feature/643-crm-next-activity-editor-20261202` from `develop`; PR to `develop` only. Every
  activity section on `/CRM/activities` is now editable: identity (choices with « Autre… », images),
  pricing mode and default price, options, content lists, programme, FAQ, SEO (administrators) and
  provider applicability (immediate per-provider writes through the existing endpoint). Saves follow
  the destination contract: lease claims, version, verified writes and rollback; amounts are read back.
  Contract in [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md#editing).
- Checked: Python and CRM Next Jest suites, the local preview at 375/768/1024/1440 px; PHPUnit in CI;
  money saves on staging with real ACF data (test copy, then trashed). PR #896; see the
  [release note](releases/2026-12-02-crm-next-activity-editor.md).

# Transport price colours and destination budget — #890 — 2026-12-02

- Issue #890 (v1), asked by the owner in chat after #877. Branch `hotfix/890-transport-grid-budget-20261202`
  from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport »: per destination and capacity, the lowest of several rates is green and a rate above the
  destination budget is red. The budget is set per capacity in the destination editor › Prestataires and stored in
  the `destination_transport_budget` post meta (display only). Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3, grid and related suites), full Jest, and the local harness at
  375/768/1024/1440 px (grid and destination budget block).

# Team evaluation by link — #889 — 2026-12-02

- Issue #889 (v1), asked by the user in chat. Branch `hotfix/889-team-evaluation-link-20261202` from `main`;
  PR to `main`, then port to `develop`.
- The team evaluation no longer requires a CRM login: each WhatsApp link carries a signed personal key
  (`evaluation_id=ID-KEY`), and without a session the form renders alone. The approved Meta template is
  unchanged. Contract in [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#forms-access-and-review).

# Field app departure check-in — #831 — 2026-12-02

- Issue #831 (`v2 — 2027`, epic #829), after #830. Branch `feature/831-field-checkins-20261202` from
  `develop`; PR to `develop` only. « Présences au départ » in « Terrain »: one-tap `check_depart` through
  the outbox, grouped by departure point, team apart, undo, search, call and WhatsApp; the office sees
  arrivals in the edition's « Voyageurs » block. The event engine now refuses traveller events outside
  the trip (`voyageur_hors_voyage`). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-02-field-checkins.md). Next in the epic: #832.

# Activities catalogue in the new CRM (v2) — #643 — 2026-12-02

- Branch `feature/643-crm-next-activities-20261202` from `develop`; part 1 of 2. `/CRM/activities` on staging
  gets the classic catalogue columns, a record showing every saved activity field (read-only), creation,
  « Dupliquer » through the existing `ObjectDuplication` and trash through `crm_trash_catalogue` with lease
  claims (new action key `activity.trash`). Part 2 adds the section editors (pricing, options, applicability).
  Contract in [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md).
- Checked: Python and CRM Next Jest suites, the local preview at 375/768/1024/1440 px; PHPUnit in CI.
- On staging since 2 Dec (PR #881, `a7b51d5`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-activities-catalogue.md). Part 2 (editors) still to do.

# Public 404 page — #880 — 2026-12-02

- Issue #880 (v1), asked by the user in chat. Branch `hotfix/880-public-404-page-20261202` from `main`;
  PR to `main`, ported to `develop` for the staging check.
- Every public not-found response (WordPress 404, missing destination/activity/product/article, unknown
  website page or account section) renders the V5 `not-found.php` page with a 404 status, through
  `triplan_render_website_not_found()`. Rules in
  [pages/not-found.md](../design-system/triplan-public-website/pages/not-found.md).

# Meta customer lists — #707 — 2026-12-02

- Issue #707 (v1, sub-issue of #688). Branch `hotfix/707-meta-audiences-20261202` from `main`; PR to `main`,
  then port to `develop`.
- `MetaCustomerAudiences` replaces daily two customer-list audiences in the primary Meta ad account,
  « Triplan CRM — Anciens voyageurs » (lookalike source) and « Triplan CRM — Clients inscrits » (exclusion),
  consenting contacts only, hashed. Off by default: Clés API → Meta → Marketing API → « Audiences clients ».
  Contract in [META-MARKETING.md](META-MARKETING.md#crm-customer-lists-in-meta-707).
- Checked: PHPUnit on the host (PHP 8.3) and a read-only run on production data (1,168 and 107 people).

# Transport price grid in CRM Next — #871 — 2026-12-02

- Issue #871 (`v2 — 2027`, sub-issue of #621), v2 parity of #865. Branch
  `feature/871-crm-next-transport-price-grid-20261202` from `develop`; PR to `develop` only, never `main`.
- CRM Next `/CRM/prestataires` gets two views: « Prestataires » (placeholder until #645) and
  « Tarifs transport », the #865 grid on the same engine (bundled as `vendor/transport-prices.js`) and the
  same AJAX contract, including the #870 search and cell menu, the #877 rate dates, the #890 colours
  and the #900 Budget line (CRM Next tints and legend; budgets also editable in the CRM Next destination record, #899).
  Layout saved as `nextTransportPriceGrid` in the CRM Next table preferences.
  Contract in [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid-in-crm-next--871--2026-12-02).

# Transport price dates — #877 — 2026-12-02

- Issue #877 (v1), asked by the owner in chat after #870. Branch `hotfix/877-transport-grid-price-dates-20261202`
  from `main`; PR to `main`, then port to `develop`.
- Each « Tarifs transport » rate shows, small under the amount, the date it got its current value, read from the
  object history of `prestataire_pricing` (no new field). Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, a read-only run on production data (45 of 45 rates dated,
  15 Oct to 2 Dec), and the local harness at 375/768/1024/1440 px.

# Transport price grid search and applicability — #870 — 2026-12-02

- Issue #870 (v1), asked by the owner in chat after #865. Branch
  `hotfix/870-transport-grid-search-applicability-20261202` from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport » gets a search (magnifier; each word filters the rows or columns it matches) and a cell
  menu (right click, Menu key, long press, or a click on a hatched cell) that makes the transporteur applicable
  or not to the destination, with the dossier rule. New `operation=applicability` on
  `triplan_transport_price_grid`. Contract in [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, an applicability write on real staging data (restored),
  and the local harness at 375/768/1024/1440 px.
- In production since 2 Dec (PR #874, `1b1b5bc`); ported to `develop` by a separate PR.

# Interest signals — #705 — 2026-12-02

- Issue #705 (v1, sub-issue of #688). Branch `hotfix/705-interest-signals-20261202` from `main`; PR to
  `main`, then port to `develop`.
- `interest-signals.js` sends GA4 `search` / `search_no_results` (trip finder, FAQ), `list_filter`,
  `select_content` (sections, programme days, FAQ answers, gallery), `share`, `add_to_wishlist` and
  `app_install`, after cookie consent and never for staff; nothing personal in search terms.
  Pilotage → Comportement des visiteurs lists searches without a result and the most opened content.
  Contract in [GA4-MARKETING.md](GA4-MARKETING.md#interest-signals-2026-12-02-705).

# Transport price grid — #865 — 2026-12-02

- Issue #865 (v1), asked by the owner in chat. Branch `hotfix/865-transport-price-pivot-20261202` from
  `main`; PR to `main`, then port to `develop`.
- Prestataires gets a « Tarifs transport » tab: a transporteur × destination × capacité grid (two
  dimensions in the table, the third in a list, chosen in a configuration menu) over the existing
  `capacityPrices`, with edition-style cell editing. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, read path on real staging data, and a local harness
  with that data at 375/768/1024/1440 px (staging shows CRM Next, not this classic page).
- In production since 2 Dec (PR #868, `3c11096`); ported to `develop` by PR #869.

# Create a driver from an edition in the new CRM (v2) — #641 — 2026-12-02

- Branch `feature/641-crm-next-edition-driver-create-20261202` from `develop`. In a CRM Next transport link, the
  + next to « Chauffeur » opens the new contact wizard as « Créer un chauffeur » (Prestataire fixed, phone
  required). The existing `CreationService` creates the contact and links it as Chauffeur in one transaction;
  the driver is selected in the unsaved link. No PHP change. Contract in [PRESTATAIRES.md](PRESTATAIRES.md).
- On staging since 2 Dec (PR #866, `e616011`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-driver-create.md).

# CRM Next selection bar touch targets (v2) — 2026-12-02

- Follow-up of #640, asked by the owner in chat. Branch `fix/crm-next-selection-clear-target-20261202` (staging only).
- On phones and touch screens the selection bars' icon-only « Effacer la sélection » was 18 px wide and the report's
  close button 26 px high. `presentation.css` now gives every bar button and report button at least 44 × 44 px
  (editions, leads, contacts, destinations, evaluations, users). Desktop with a mouse keeps its density.

# Edition bulk actions in the new CRM (v2) — #640 — 2026-12-02

- Branch `feature/640-crm-next-edition-bulk-actions-20261202` from `develop`. The Editions selection bar gets the
  classic tools: publish or draft the team schedule, on/off sale and the team evaluation by WhatsApp, through the
  existing `triplan_editions_bulk` preview and signed writes (200 editions max), plus trash/restore. A lost answer
  can be resumed from the same preview. Guide: [CRM-NEXT-EDITION-BULK-ACTIONS.md](CRM-NEXT-EDITION-BULK-ACTIONS.md).
- On staging since 2 Dec (PR #860, `ab1e87b`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-bulk-actions.md).

# Edition WhatsApp group in the new CRM (v2) — #639 — 2026-12-02

- Branch `feature/639-crm-next-edition-whatsapp-group-20261202` from `develop`. The CRM Next edition record gets the
  classic panel's « Groupe WhatsApp » section through the same endpoints: link (dialog, with the replace/remove
  confirmation), organiser, sales owner, customer invitations, follow-up, per-traveler invite/confirm/absent/copy and
  the call journal. Team invitations stay manual in WhatsApp, as in production.
  Guide: [CRM-NEXT-EDITION-WHATSAPP.md](CRM-NEXT-EDITION-WHATSAPP.md).
- On staging since 2 Dec (PR #853, `b514c88`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-whatsapp-group.md).

# Waiting-list follow-ups — #844, #845, #846 — 2026-12-02

- Issues #844, #845, #846 (v1), filed after #704. One branch `hotfix/844-846-waitlist-followups-20261202`
  from `main`, one commit per issue; PR to `main`, then port to `develop`.
- #844: CRM « Listes d’attente » rows can be marked « contacté » or removed (hidden, kept, undo offered).
- #845: a destination with no open date offers « Me prévenir quand une date ouvre » (edition 0), listed in
  the CRM as « Prochaine date ».
- #846: a stored sign-up sends GA4 `waitlist_signup` and Meta `WaitlistSignup` (+ server copy), after
  cookie consent only, nothing personal; not a GA4 key event, not a Meta Lead.

# CRM Next table layouts saved to the account — 2026-12-02

- Follow-up of #636, asked by the owner in chat. Branch `fix/crm-next-table-prefs-20261202` (v2, staging only).
- Before: CRM Next replaced the table preference transport with the tab's sessionStorage, so column choices,
  widths, sort, filters, pins, page size and zoom were lost with the tab. Posting them to `set_user_prefs` was not
  an option: it replaces the whole legacy `_admin_prefs` and would erase the classic CRM's layouts.
- Now: `CrmNextTablePreferences` stores them in `_crm_next_table_prefs_v1` through validated patches
  (`triplan_next_table_preferences`), and `TriplanNextConfig.prefs` loads them. Contract in
  [DESIGN-CRM.md](DESIGN-CRM.md).
- On staging since 2 Dec (PR #847, `a95774a`). Checked as `claude-staging-qa`: a page size saved in one tab
  opens in a fresh tab and beats an older tab's copy; only `_crm_next_table_prefs_v1` is written, `_admin_prefs`
  stays untouched.

# Field app « Terrain » foundation — #830 — 2026-12-02

- Epic #829 « Application terrain » (v2 — 2027, staging only) with sub-tasks #830–#837. Owner decisions
  (2 December 2026): web first inside the new CRM, offline mobile app later on the same API; check-in at
  departure only for now; expense categories Hébergement, Restauration, Transport, Pourboires, Activités,
  Autre; the web keeps unsent entries when the network drops.
- #830 branch `feature/830-field-app-foundation-20261202` from `develop`: `/CRM/terrain` page,
  `field-sync.js` outbox over the existing `triplan/v1` field API, « Terrain » menu link for
  accompagnateurs and administrators. Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-02-field-app-foundation.md). Next: #831 check-ins.

# B2B and provider contacts in the new CRM — #636 — 2026-12-02

- Branch `feature/636-crm-next-contacts-list` (v2, staging only). `contacts-page.js` now serves the three
  segments (`crm-contacts?segment=…`): B2C keeps the computed client status (#518); B2B and providers keep the
  manual pipeline, as in production.
- Added for parity with the classic pages: Ville, Société, Réservations buckets and Dernière réservation
  filters, Email vérifié / Consentement marketing dropdown with counts, « Créer » with the segment preselected,
  per-segment navigation and titles. `CrmNext::contactSegment()` resolves record links without a segment.
- Fix shared with the classic pages on staging: the « Nouveau » filter now lists contacts without a status term,
  like its count. Guide: [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md).
- Table layouts were then kept only for the browser tab (all CRM Next collections); fixed the same day, see
  « CRM Next table layouts saved to the account » above.
- On staging since 2 Dec (PR #840, `a06f24f`); verified, see the
  [release note](releases/2026-12-02-crm-next-contacts-segments.md). Staging has no B2B contacts.

# Waiting list on full dates — #704 — 2026-12-02

- Issue #704 (v1). Branch `hotfix/704-waitlist-20261202` from `main`; PR to `main`, then port to `develop`
  (where the classic CRM page shows the new-CRM placeholder).
- « Me prévenir si une place se libère » under each sold-out date of a destination page: first name, WhatsApp
  phone, optional e-mail, people, explicit consent; stored by `EditionWaitlist` (one row per date and phone),
  no seat held, no lead, no automatic message. CRM: Gestion des leads → « Listes d’attente » (per destination
  and per date), access of the group-trip leads pipeline. Details in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#waiting-list-on-full-dates--2026-12-02-704).

# Campaign link builder — #698 — 2026-12-02

- Issue #698, moved from `v2 — 2027` to v1 by the owner (2 December 2026) so the team can use it in
  production now. Branch `hotfix/698-campaign-links-20261202` from `main`; PR to `main`, then port to
  `develop` (where the classic page shows the new-CRM placeholder).
- Pilotage → « Liens de campagne » (`/CRM/campaign-links`, marketing-dashboard access): page, source and
  medium from lists, free campaign, copy. `LeadChannel` keeps the new `social-media` medium unpaid even with a
  campaign. Conventions in [META-MARKETING.md](META-MARKETING.md#hand-made-campaign-links-698).

# Campaign funnel and returns — #699 — 2026-12-02

- Issue #699 (v1, sub-issue of #688). Branch `hotfix/699-campaign-returns-20261202` from production `main`;
  PR to `main`, then port to `develop`.
- Owner decisions (1 December 2026): current CRM now; a seat counts as paid when its advance is paid; the
  main indicator is the advertising cost per paid traveller.
- « Rentabilité des campagnes » block on Coûts & publicités: per campaign and channel, requests, paid
  travellers, ledger net received, cost per paid traveller, ROAS, request → paid rate, median delay to the
  first payment, plus GA4 visitors → consultations → « Réservez » clicks. `CampaignReturns`,
  `Ga4CampaignFunnel`; the cost per lead now shares `AdSpendStore::campaignsForLead()`. Definitions in
  [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#campaign-returns--699).

# WhatsApp group, loyalty coupon and shop order on the lead record (v2) — #632 — 2026-12-02

- Branch `feature/632-lead-whatsapp-coupon-order` from `develop`. The CRM Next lead record gets the classic
  panel's « Groupe WhatsApp » section, the « Fidélité » coupon section and the « Voir la commande » link, through
  the same endpoints. `LoyaltyAdmin::leadData` adds a structured `loyalty` key to `get_single_lead`; the
  classic HTML is rendered from it. Guide: [CRM-NEXT-LEAD-RECORD-EXTRAS.md](CRM-NEXT-LEAD-RECORD-EXTRAS.md).
- On staging since 2 Dec (PR #823); verified read-only on real data, see the
  [release note](releases/2026-12-02-crm-next-lead-record-extras.md).

# Writing to a client in the new CRM (v2) — #631 — 2026-12-02

- Branch `feature/631-lead-message-compose-20261202` from `develop`. WhatsApp (list cards and records) opens the
  `wa.me` conversation; the email button and « Nouveau message » open the mail app or send a prepared message
  through the existing record actions. Guide: [CRM-NEXT-WRITE-TO-CLIENT.md](CRM-NEXT-WRITE-TO-CLIENT.md).
- On staging since 2 Dec (PR #818); verified without sending, see the
  [release note](releases/2026-12-02-crm-next-write-to-client.md).

# Private YouVIP and Business trips, calendar type switches — #512 — 2026-12-01

- Issue #512, now v1 (owner wants it in production too). Staging branch `feature/512-business-trips-20261201`
  from `develop`; production branch `hotfix/512-private-trips-20261201` from `main` (classic interface),
  then port to `develop`.
- `PrivateTrips` replaces `YouVipTrips`: `edition_kind` `youvip`/`business`, `edition_business_lead`.
  Éditions: colour switch per type in the calendar options, type icon before the name in the calendar,
  « YouVIP - lieu » / « Business - lieu » and the « Tous / Voyages en groupe / YouVIP / Business » pipeline
  in the table. Business requests get « Voyage Business ». Guide: [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- Production (classic CRM): PR #816 from `main`, ported here. « Configuration du calendrier » colour switches,
  type icons, « Type de voyage » pipeline, private-trip card in the panel, « Voyage YouVIP » / « Voyage Business ».

# Unfinished booking forms kept in the CRM — #810 — 2026-12-01

- Issue #810 (v1, sub-issue of #688). Branch `hotfix/810-unfinished-forms-20261201` from production `main`;
  PR to `main`, then port to `develop`.
- Owner decisions: save once a valid e-mail or phone is typed; small notice; separate table kept for future
  targeting (no automatic deletion); no follow-up yet. CIN/passport never stored.
- `UnfinishedForms` + `unfinished-form-capture.js`; CRM page « Formulaires non terminés ». Contract in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# Actions on the selected leads in the new CRM (v2) — #630 — 2026-12-01

- Branch `feature/630-lead-bulk-actions-20261201` from `develop`. The Leads selection bar now offers the classic
  bar's status (with cancellation reason), payment, email, WhatsApp evaluation, trash/restore background job and
  Google Sheets recovery, through the same endpoints. Guide: [CRM-NEXT-BULK-ACTIONS.md](CRM-NEXT-BULK-ACTIONS.md).
- Staging checks stay read-only: these actions reach real customers (messages, payment email), Google Sheets and
  stock; writes are tested on the local preview fixtures.
- On staging since 1 Dec (PR #811); verified without confirming any action, see the
  [release note](releases/2026-12-01-crm-next-bulk-actions.md).

# Qualified leads to Meta (#701) and booking form analytics (#703) — 2026-12-01

- Issues #701 and #703 (v1). Branch `hotfix/701-703-qualified-lead-booking-steps-20261201` from production `main`;
  PR to `main`, then port to `develop`.
- #701: « confirmé » → one Meta `QualifiedLead` per lead (`QualifiedLeadDispatcher`, background, 90-day limit).
  The owner creates a custom conversion on it in Events Manager to optimise campaigns.
- #703: GA4 `booking_step`, `form_error`, `promo_code`, `add_payment_info`, `payment_failed`; « Formulaire de
  réservation » block on Comportement des visiteurs. Detail by field/result/reason waits for 6 GA4 custom
  dimensions (`flow`, `step`, `field`, `error_type`, `promo_result`, `failure_reason`).

# Meta server copy of the browser events — #799 — 2026-12-01

- Issue #799 (v1, sub-issue of #688). Branch `hotfix/799-meta-capi-browser-events-20261201` from production
  `main`; PR to `main`, then port to `develop`.
- `BrowserEventRelay` + `relayToServer()` in `meta-pixel.js`: ViewContent, AddToCart, InitiateCheckout and
  Contact also go through the Conversions API with the pixel's event id. Consent, staff, bot, rate and URL
  guards server-side. Contract: [META-MARKETING.md](META-MARKETING.md#server-copy-of-the-browser-events-799).
- Baseline 1 Dec 2026 (Meta Ads connector): 0 % server coverage for these four events; goal 75 %.

# « Taux de remplissage » on the three dashboards — #792 — 2026-12-01

- Issue #792 (v1). Branch `hotfix/792-departure-fill-rate-20261201` from production `main` (PR #793,
  human merge); ported to `develop` by `port/792-departure-fill-rate-develop-20261201`.
- New card after « Clients au départ » in Ventes, Marketing and Tableau de bord (legacy and CRM Next):
  confirmed and paid clients ÷ places of the editions departing in the period
  (`EditionPaidOccupancy`; YouVIP trips excluded on develop), tooltip « X clients confirmés payés /
  Y places ». Definition: [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#unified-performance-blocks--2026-11-18).

# Meta country from the phone (#692) and Google Consent Mode basic (#696) — 2026-12-01

- Issues #692 and #696 (v1). Branch `hotfix/692-696-meta-country-consent-mode-20261201` from production
  `main`; PR to `main`, then port to `develop`.
- #692: Meta Lead/Purchase `country` follows the phone dialling code (`MetaUserData::countryFromPhone()`);
  no phone or local number → `ma`, +1 or unlisted code → none. Moroccan region only for Moroccan customers.
- #696 (owner decision: basic): `cookie-consent.js` declares Google consent « granted » before gtag/GTM load
  and « denied » on a later refusal; privacy policy section 7 says so. Contract in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# Business requests in the new CRM (v2) — #629 — 2026-12-01

- The list and the exchanges (same thread, inline images,
  earlier files) already worked; the record now has the « Demande » card, read-only earlier notes and
  « Commentaires internes ». Guide: « New CRM interface » in [BUSINESS-LEAD-COMMENTS.md](BUSINESS-LEAD-COMMENTS.md).
- On staging since 1 Dec (PR #806); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-business-leads.md).

# YouVIP requests in the new CRM (v2) — #628 — 2026-12-01

- The list already worked; the record shows « Détails du
  séjour » (destination, dates, pour, personnes editable as lead data; type and subject read only).
  Guide: « YouVIP request record » in [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- On staging since 1 Dec (PR #804); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-youvip-leads.md).

# Shop orders in the new CRM (v2) — #627 — 2026-12-01

- The list already worked; the record now shows the
  order lines and total (server-computed, `ProductOrderLines`), delivery place, « Voir le voyage » and
  the product statuses including « Livrés ». Guide: [CRM-NEXT-PRODUCT-LEADS.md](CRM-NEXT-PRODUCT-LEADS.md).
- On staging since 1 Dec (PR #800); lines and totals checked against the classic table on real
  orders, see the [release note](releases/2026-12-01-crm-next-product-leads.md).

# Activity leads in the new CRM (v2) — #626 — 2026-12-01

- The list already worked; the record's Réservation now
  edits the activity, date and option like the classic panel, saved through `save_lead` with server
  validation (`ActivityLeadBooking`). Guide: [CRM-NEXT-ACTIVITY-LEADS.md](CRM-NEXT-ACTIVITY-LEADS.md).
- On staging since 1 Dec (PR #796); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-activity-leads.md).

# « Mes tâches » and the task bell in the new CRM (v2) — #624 — 2026-12-01

- CRM Next header: the task centre (administrators and
  commercials) and the task-notification bell over the existing endpoints, at production parity.
  Guide: « New CRM interface » in [CRM-TASK-CENTER.md](CRM-TASK-CENTER.md).
- On staging since 1 Dec (PR #786); verified read only, see the
  [release note](releases/2026-12-01-crm-next-task-center.md).

# « Comportement des visiteurs » dashboard — #782 — 2026-12-01

- Issue #782 (v1, sub-issue of #688). Branch `hotfix/782-visitor-behavior-dashboard-20261201` from
  production `main`; PR to `main`, then port to `develop` (CRM Next shows its placeholder there).
- New page Pilotage → Comportement des visiteurs: GA4 funnel, reading depth, exits by page type,
  contact clicks and top pages (Data API, read-only), Clarity's nightly 24-hour snapshot (Data
  Export API, 4 of 10 daily calls) and new-tab links to Clarity, GA4 and GTM. Definitions:
  [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#visitor-behaviour--782).
- Clarity token « Triplan-CRM » created on 1 December and saved by the owner in Clés API; first read
  18:56 (332 sessions). Fields and units checked against Clarity's dashboard (times = average seconds
  per session); the browser/referrer/country lists were stored but not shown until the follow-up fix.

# Menu builder feedback (v2) — #660 — 2026-12-01

- Owner feedback in chat: canvas not scrollable, sub-menu chevron did nothing, settings should be
  inline under the header builder, targets should use the CRM select, icon search had a double
  focus frame, mobile should be edited in the phone preview. Branch
  `fix/660-menu-builder-feedback-20261201`; guide updated in [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md).

# Navigation follows saved menus (v2) — #623 — 2026-12-01

- v2, staging only. The header, the mobile dock and
  menu actions (Créer, Créer : type, Menu, Déconnexion) follow each role's saved menus with
  production's slot rules; sub-menus use the shared anchored menu. Guide:
  [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md#navigation-follows-the-saved-menus-623).
- On staging since 1 Dec (PRs #778, #779); verified with the administrator menu, see the
  [release note](releases/2026-12-01-crm-next-navigation.md).

# Live menu editor (v2) — #660 — 2026-12-01

- User decisions in chat: Menus page with a live canvas;
  wizard to add, dialog to edit; same three behaviours (production format); confirm access changes on
  save. Requested before #623. Guide: [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md).
- On staging since 1 Dec (PRs #771, #773); verified on a throwaway menu with no role, see the
  [release note](releases/2026-12-01-crm-next-menus.md). Next: #623 (navigation follows saved menus).

# YouVIP trips as private editions — #512 — 2026-12-01

- Branch `feature/512-youvip-trips-20261201` (v2, staging only), draft PR #760. Owner choices in chat:
  create from a YouVIP request or alone; free place with own start/end dates; managed in Éditions
  with a « YouVIP » label. Guide: [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- Server: `YouVipTrips` (edition_kind/place/end_date/youvip_lead), never on sale, refused by group-trip
  bookings, hidden from REST/search/singular, excluded from group-trip stats and the field app API.
- On staging since 1 Dec (PRs #760, #763, #766); verified, see the
  [release note](releases/2026-12-01-youvip-trips.md). Shared-context PR milnoir/triplan-shared-context#19
  records the fields and asks the mobile app to acknowledge editions without a destination.

# « Installer Triplan » only in the account area, once — #751 — 2026-12-01

- Issue #751 (v1). Branch `hotfix/751-install-prompt-account-20261201` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- `InstallableApp::promptAllowed()` now allows the prompt only on signed-in account pages
  (`$GLOBALS['triplan_website_account_section']`, never cached); `install-prompt.js` drops the
  #737 page count and shows once per browser (`{ shown: true }` in localStorage). Contract in the
  « Installable site » section of [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# B2C contacts in the new CRM — #518 — 2026-12-01

- Branch `feature/518-contacts-b2c-20261201` (v2, staging only). Owner decisions in chat: loyal client
  = 2+ trips, revenue = booked value (`lead_CA`) of trips, computed status replaces the manual
  pipeline for B2C contacts in the new CRM.
- `ContactClientStats` computes bookings/trips/revenue/status on read; `get_contacts` and
  `get_contacts_pipeline_counts` take optional `client_stats=1`; `get_single_contact` adds `client_stats`.
  New page module `assets/crm-next/contacts-page.js`. Guide: [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md).
- Staging data check (read-only): 6,404 prospects, 8,839 clients, 982 loyal clients; counts query ≈0.5 s.
- On staging since 1 Dec (PR #752, `7c4b63a`); verified, see the
  [release note](releases/2026-12-01-crm-next-contacts-b2c.md). Open points: stats sort/filter
  ≈1.7 s per page; 7 bookings with `lead_CA` above 50,000 MAD look like entry errors.

# Google Tag Manager behavior tracking — #719 — 2026-11-30

- In production since 2026-11-30 (PR #724; staging #720–#722). Container GTM-K3VLQBBN (« Triplan Travels »)
  saved in Clés API on production and staging; loads only after cookie consent, never for staff or CRM pages.
- GTM version 4 published: the 2 old tags (a GA4 Google tag that would double page views, an old click event)
  deleted; GA4 scroll_depth and page_leave plus Microsoft Clarity added, all blocked on staging.
- GA4 set up the same day: custom dimensions `page_type`, `exit_link`, metrics `seconds_visible`, `max_scroll`;
  enhanced « Scrolls » off. `percent_scrolled` is GA4's built-in « Pourcentage de défilement ».
- Clarity live the same day (#702): project « Triplan » `zlwwk5fkwk` in GTM version 5, masking
  « Balanced » plus the secret URL parameters. First heatmaps confirmed and #702 closed on 1 December.
  The Google tag G-E0BCCXR0Z4 also sends to Google Ads AW-16610059277.
  Guide: [GTM-BEHAVIOR-TRACKING.md](GTM-BEHAVIOR-TRACKING.md).
- Real-browser test on triplan.ma the same evening: consent gate, page view, scroll_depth, page_leave
  and Clarity confirmed. Bug found and fixed (PR #731 staging, #732 production): page_leave reported
  `max_scroll` 100 because the page was measured while loading.
- GA4 exploration « Triplan — Où les visiteurs quittent » saved 1 December (tabs « Sorties par page »:
  `page_leave` by page type and exit link; « Temps et défilement »: totals of the two custom metrics,
  divide by the event count for averages).

# Dashboard visitors: joined GA4 + CRM counter series — #711 — 2026-11-30

- Owner decision: GA4 stays the visitor source of truth. Since the cookie banner GA4 sees about
  one visitor in five, so the dashboard reads a joined series: stored GA4 daily visitors before
  2026-11-26, then the CRM counter × 0.905 (views × 0.915), summed daily for every period.
- PR #715 (hotfix to `main`) and port #716 (`develop`); the join is switched on in production by
  `Ga4Config::setNativeJoin()` after deploy. Staging keeps the GA4 dashboard switch off.
  Contract and rollback: [GA4-MARKETING.md](GA4-MARKETING.md#joined-visitor-series-after-the-cookie-banner-2026-11-30-711).

# Tracking audit and plan — #688 — 2026-11-30

- Parent issue #688 with sub-issues #689–#708 (board category Tracking, Pilotage, Leads or
  Catalogue & réservation). Plan, findings and issue map:
  [TRACKING-AUDIT-2026-11-30.md](TRACKING-AUDIT-2026-11-30.md). Docs only, no runtime change.
- Decided 30 November: no TikTok ads run, so all TikTok work is deferred to #708 (P3).
- Open decisions are tagged « À clarifier » on #696, #700, #701, #702, #706. Priorities set
  30 November (P1: #689, #690, #693, #694, #695).
- #689 baseline measured 30 November (audit doc section 8): about 20% of visitors accept
  cookies, so GA4-based dashboard visitors are understated about 5× since 27 November
  (bug #711, P1).
  Left: Meta Event Match Quality (owner's Facebook sign-in) and confirming Google Ads is unused.

# Leads importés incohérents et « Exclu des statistiques » — #545 — 2026-11-30

- Issue #545 (v1). Branch `hotfix/545-imported-lead-consistency-20261130` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- New page DRY / Recovery → Leads importés lists imported leads (`lead_old_website`) with missing or
  inconsistent dates/status; the office corrects the lead or excludes it from statistics with a reason
  (`LeadStatsExclusion`, reversible, traced by object history). Excluded leads leave dashboards and
  KPI reports, not lists, edition fill or the public counter. Contract:
  [IMPORTED-LEAD-CONSISTENCY.md](IMPORTED-LEAD-CONSISTENCY.md).
- Staging serves CRM Next without the DRY tools: the staging trial runs the service from WP-CLI.
# Claude Code cloud sessions setup — #594 — 2026-11-30

- PR #508 (branch `feature/cloud-sessions-setup-20261125`, first written 25 November), rebased
  on `develop` for #594. A SessionStart hook (`.claude/hooks/cloud-session-start.sh`, wired in
  `.claude/settings.json`) installs npm and Composer dependencies in cloud sessions only and
  reports where the shared context was found; local sessions skip it.
  [NEW-MACHINE.md](NEW-MACHINE.md) covers the one-time cloud setup and its limits.
- Not yet done by the user: linking GitHub as milnoir for cloud sessions and creating the
  cloud environment at claude.ai/code. The hook has not run in a real cloud session yet.
- Shared project files: the same change goes to `main` by its own PR. No runtime, deployment
  or workflow change.

# Historique des fiches no longer crashes — #669 — 2026-11-30

- Issue #669 (v1). Branch `hotfix/669-object-history-crash-20261130` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- `admin/pages/object-history.php` used `$current_page` before setting it. The router includes
  pages from a closure, so `CrmAccess::pagePermission()` received null and threw a TypeError for
  every visitor. The page now sets it first, like the 27 other pages; `CrmAccessTest` guards them all.

# Staging debug.log growth — 2026-11-30

- Found during #672. Staging `wp-config.php` had `WP_DEBUG`, `WP_DEBUG_LOG` and
  `WP_DEBUG_DISPLAY` on; ACF Pro 6.3.10 wrote 7 notices per request. With the user's approval,
  staging now matches production (all `false`; backup in `~/domains/private-backups/`), and both
  `wp-content/debug.log` files (13 GB staging, 26 GB production) were removed.
- No plugin code change: this repository triggers none of the messages. Details and the new log
  location: [TECHNICAL.md](TECHNICAL.md#server-debug-logging-2026-11-30). ACF Pro update is a follow-up.

# PHP 8.2 → 8.3 before end of security support — #672 — 2026-11-30

- Issue #672 (v1). Branch `fix/672-php-83-upgrade-20261130` from `develop`: `php-compat` CI job
  (PHP 8.3/8.4 lint + field suite), explicit CSV escape in `ContactsEmailStatusRun`, and
  [PHP-RUNTIME.md](PHP-RUNTIME.md) (audit, support dates, switch checklist).
- Production code on `main` was audited as compatible; no production deploy is required.
- Done 30 November: staging tested on 8.3 through a temporary `.htaccess` handler, then the
  whole Hostinger plan switched to PHP 8.3.37 with chat approval; the PHP options the switch
  reset were restored. Results and checklist: [PHP-RUNTIME.md](PHP-RUNTIME.md).
- The temporary staging `.htaccess` block was removed (file back to its original content) and
  CLI/WP-CLI report 8.3.37. Left: check the PHP error logs on 1 December, then close #672.

# « Prochains départs » : Complet seulement sans autre date — #602 — 2026-11-27

- Issue #602 (v1). Branch `fix/602-soldout-fallback-prod-20261127` from production `main`;
  PR to `main`, then port to `develop` (which has the sold-out cards since #593).
- `WeekendTrips::soonest_active_date()` prefers the soonest edition with remaining places and
  falls back to the soonest sold-out one; `cards()` re-sorts by displayed date when sold-out
  editions are included. Capacity, booking and payment rules unchanged.

# Production → staging catch-up — #574 — 2026-11-27

- Parent issue #574 (v1). A staging/production comparison on 2026-11-27 found five changes live only in
  production; each is ported to `develop` by its own `fix/<n>-port-…-develop-20261127` branch and PR:
  #589 « Confirmés et non payés » (PR #595), #592 evaluation question KPIs (PR #596, supersedes #485),
  #588 unified dashboards (PR #597), #590 late WhatsApp invitations (PR #599), #593 public content.
- #593: sold-out « COMPLET » cards, « Bon à savoir », hiking difficulty copy and the full-size About hero.
  « Bon à savoir » now uses the production `good_to_know` field everywhere; the staging-only
  `bon_a_savoir` field (no saved values) is retired. Card files match production after #601 (red « Complet » places pill, ported with #602).
- Each issue is closed once its port is verified on staging (the code is already in production).

# Shop « Bientôt disponible » — #559 — 2026-11-26

- Issue #559 (v1). Branch `hotfix/559-shop-coming-soon-20261126` from production `405f676`; ported to `develop` by
  `fix/port-559-shop-coming-soon-develop-20261126` (staging). PR #560 targets `main` for the human merge.
- New option `tp_commerce_shop_coming_soon` (default ON, seeded once so the page cache purges)
  pauses the public shop for everyone but shop managers: teaser on `/shop/`, 302 from product,
  category and checkout routes, 409 on buying endpoints. Trip upsells and lead promos untouched.
- Switch in CRM → Boutique → Paramètres. Contract in [native-commerce.md](native-commerce.md).

# Public cookie consent and install prompt — 26 November 2026

Issues: [#549](https://github.com/milnoir/triplan-crm/issues/549) cookie consent banner,
then [#550](https://github.com/milnoir/triplan-crm/issues/550) « installer comme application ».
Both shipped staging-first from `develop`, then to production on 2026-11-26 through the
cherry-picked hotfix PR #555 (merge 49b4f68); both issues are closed.
Staging deployment remains authorized. Production merges follow the per-session permission rule in AGENTS.md.

#549 (branch `feature/549-cookie-consent-20261126`): a bottom banner (« Refuser » /
« Accepter ») gates Google Analytics, the Meta pixel and the `_fbc` / `ttclid` cookies.
Triplan's first-party attribution, the visit beacon and server-side Lead/Purchase events
are deliberately unchanged. Details: the « Cookie consent gate » section of
[the booking workflow map](DESTINATION-BOOKING-WORKFLOW.md).

#549 is merged (PR #551) and verified on staging. Follow-up branch
`fix/549-cookie-details-popup-20261126`: « En savoir plus » and « Gérer mes cookies » open a
details popup in place instead of the privacy page / the bottom banner.

#550 (branch `feature/550-install-app-20261126`): web app manifest, a navigation-only
service worker and the « Installer Triplan » prompt, which waits for the cookie banner's
answer so the two never stack. Details: the « Installable site and service worker »
section of [the booking workflow map](DESTINATION-BOOKING-WORKFLOW.md).

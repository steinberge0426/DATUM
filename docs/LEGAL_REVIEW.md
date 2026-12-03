# Legal check — 3 December 2026

A practical review of what DATUM uses and does, written by the development assistant. **This is not legal
advice.** Use it as a checklist for a lawyer, who should confirm anything marked "lawyer".

## Summary

| Area | Status | What to do |
|---|---|---|
| Code libraries | OK | Nothing. Keep the bundled license files. |
| Fonts, icons, images | OK | Nothing. |
| Food data (USDA) | OK | Optional credit line. |
| Food data (Open Food Facts) | Small gap | Add a link and the license name to the credit, and set a contact email. |
| The made-up coach "Mara Okafor" | **Fix before launch** | Remove the invented coach and bio from every program page. |
| Coach names and program brand names | **Risk** | Credit people as "based on", add "not affiliated", and rename the branded program names. |
| Privacy policy, terms, health disclaimer | **Missing** | Write them, link them from sign-up, and have a lawyer review them. |
| Health and body data | **Lawyer** | Body weight, photos and food logs can count as health data under some US state laws and the GDPR. |
| Age limit | Missing | State a minimum age (13 at the least, 16 or 18 is simpler). |
| Cookies and tracking | OK | Only the sign-in cookie. No banner needed. |
| Name "DATUM" | Unknown | Trademark search before you spend on branding (lawyer). |

## 1. Code libraries — OK

- All 41 libraries the live app ships are permissive licenses: MIT (28), Apache-2.0 (5), ISC (4), BSD (2), 0BSD (1) and CC-BY-4.0 (`caniuse-lite`, browser data used at build time).
  - All of these allow commercial use. They ask that their notices stay with the code.
  - The six direct dependencies are Next.js, React, Drizzle, libSQL, Zod and Lucide icons.
- The image library's native part (`sharp` / libvips) is LGPL-3.0.
  - The LGPL's duties apply when you hand out copies of the software. A hosted website does not.
- The code copied into the app (the barcode scanner and the muscle map) ships with its license files in `public/licenses/`.

## 2. Fonts, icons, images — OK

- **Archivo font:** SIL Open Font License, free for commercial use. It is served from the app itself (`next/font`), not from Google at visit time.
- **Lucide icons:** ISC license.
- **Brand images** in `public/brand`: your own.
- **Exercise media:** none was copied in. Exercise media comes only from admin uploads, so whoever uploads must own the rights. Say so in the terms.

## 3. Food data

**USDA FoodData Central** (the common-foods list):
- US government data, in the public domain (CC0). Free to use, change and sell.
- The USDA asks for a citation as a courtesy. It is optional, and a credit line costs nothing.

**Open Food Facts** (barcode lookups):
- The database is under the Open Database License (ODbL). Individual entries are under the Database Contents License.
- **Credit:** the license requires visible credit wherever the data is shown. The scan card says "From Open Food Facts", which is close. Add a link to openfoodfacts.org and the words "Open Database License".
- **Share-alike:** applies only if DATUM publishes its own copy of the product database. The per-user copies of scanned products are not published, so this does not apply today. Do not offer a public food database built from Open Food Facts without reading the share-alike terms.
- **Photos:** product photos have stricter terms (CC BY-SA). The app does not fetch them. Keep it that way, or add photo credits.
- **API rules:** Open Food Facts asks apps to send a contact email. The live app has no `APP_CONTACT_EMAIL` setting, so it sends "DATUM/0.1" only. Set it to a support address. This is not a secret: `fly secrets set APP_CONTACT_EMAIL=...`, or put it in `fly.toml`.
- **Rate limits:** the app stays under their limit (12 lookups a minute shared, 6 per person).

## 4. Programs, coaches and names

### 4a. The made-up coach — fix before launch

Every program page has a "Coach" card:
- The card reads: **Mara Okafor**, "Strength coach. Twelve years programming for lifters from first session to national meets."
- She is a placeholder from the seed data. She is not a real person, and the credentials are invented.

The same page credits real people in the description, for example "Jim Wendler's 5/3/1" and "Layne Norton's PHAT". So a fictional coach with invented credentials is shown as the coach of real people's programs. Consumer-protection law (the FTC Act and state equivalents) treats invented credentials and authorship as misleading.

**Fix:** remove the coach card and bio. In their place, show:
- a "Based on" line naming the real originator, with the source in `docs/EVIDENCE.md`;
- the note "Not affiliated with or endorsed by …".

### 4b. Crediting real coaches

The descriptions name Jim Wendler, Mark Rippetoe, Louie Simmons / Westside, Boris Sheiko, Dorian Yates, Matt Mills, Layne Norton, Eric Helms, Mike Israetel / Renaissance Periodization and Bret Contreras.

**What is fine:**
- Naming someone to say truthfully where a method comes from is generally allowed, as long as it does not suggest they endorse or partner with DATUM.
- The sets, reps and percentages of a training method are not protected by copyright. Copyright covers expression, not methods or systems.
- The descriptions are written in DATUM's own words, which is right. Do not paste text, tables or charts from the coaches' books or sites.

**Do:**
- Add "Not affiliated with or endorsed by [name]" wherever a person is named.
- Never use their photos, logos or quotes.
- In marketing, do not say "programs by Jim Wendler" or "from licensed coaches". Say "based on methods published by …".

**Right of publicity:** using a person's name to sell a product can need their permission in some states. Truthful credit inside an informational description is the low-risk end; using the name in ads or app-store listings is not. Lawyer.

### 4c. Program names that are brands

Several program names are, or may be, trademarks of the people or companies behind them:
- **5/3/1** and **Boring But Big** (Jim Wendler)
- **Starting Strength**, used in the First Barbell description (a registered trademark)
- **Westside**, used in the Conjugate description (Westside Barbell is a registered trademark)
- **Renaissance Periodization / RP**, used in the Volume Ramp description
- **Blood and Guts** (Dorian Yates's brand)
- **PHAT** (Layne Norton)
- **Sheiko**, a person's name used as a program name

A product named with someone else's mark is riskier than a description that mentions it.

**Recommendation:**
- Rename the four branded program names to descriptive ones (Texas Method and Conjugate are generic method names):
  - "5/3/1 Boring But Big" → for example "Waves and Volume"
  - "Blood and Guts" → for example "One Hard Set"
  - "Sheiko Block" → for example "Russian Volume Block"
- Keep the origin in the description: "Based on Jim Wendler's 5/3/1 (not affiliated)".
- Lawyer, if any of these names will be used in marketing.

## 5. Privacy, health data and legal pages — missing

### What DATUM collects

- **Account:** name, email, password (hashed).
- **Body and training:** height, body weight, progress photos, every workout, food and nutrition logs, time zone.
- **Device:** sign-in records (time and device).
- **Profile:** visibility settings (private / followers / public).

### Where the data goes

- Fly.io, in Virginia, USA.
- Resend, for email, once you set it up.
- Open Food Facts receives only the barcode number, not who scanned it.
- No analytics, no advertising, no AI services.

### What exists already, and is good

- A user can delete their account and everything in it (Settings).
- A user can download their data (`/api/export`).
- Profiles are private by default.
- Passwords are hashed.
- Admins can see emails; coaches cannot.

### What is missing

- **Privacy policy:** what is collected, why, where it is stored, who receives it, how long it is kept, how to delete or download it, and a contact.
  - Required by California law (CalOPPA) for any site that collects personal data from Californians.
  - The app stores and many US states expect one too.
- **Terms of use:**
  - the rules of the service;
  - that uploads must be the user's own;
  - limits of liability;
  - that you can suspend accounts.
- **Health disclaimer:**
  - training and nutrition suggestions are general information, not medical advice;
  - see a doctor before starting, especially with injuries, conditions or pregnancy;
  - users train at their own risk.
  - Show it at sign-up and on the program and nutrition pages.
- **Agreement at sign-up:** "By creating an account you agree to the Terms and Privacy Policy", with links.
- **Minimum age:**
  - Under 13 triggers COPPA (parental consent), so state at least 13.
  - 16 or 18 avoids most child-privacy rules.

### Health data laws — lawyer

- Body weight, body measurements, photos and diet logs can count as "consumer health data". **Washington's My Health My Data Act** applies to any app used by Washington residents, whatever its size. It needs:
  - a separate health-data privacy policy;
  - opt-in consent before collecting;
  - a right to delete.
- Nevada and Connecticut have similar rules.
- If people in the EU or UK sign up, the **GDPR** treats health data as a special category that needs explicit consent.
- California's CCPA applies only above its size thresholds ($25M+ revenue, or 100k+ consumers), so it is probably not yet in play.

### Email

Sign-up confirmations and password resets are transactional email, so marketing-email rules (CAN-SPAM) mostly do not apply. Any newsletter later needs an unsubscribe link and a postal address.

## 6. The name "DATUM"

No trademark search has been done. "Datum" is a common word, and other apps or companies may use it in fitness or software. Search the USPTO (and EUIPO/UKIPO if relevant) before investing in branding. Lawyer.

## What can be done in the app now

1. Remove the made-up coach card and bio. Add "Based on …, not affiliated" lines.
2. Rename the branded program names (owner decision on the new names).
3. Add Privacy, Terms and a health disclaimer as pages. Link them from sign-up, Settings and the sign-in screen, and add the agreement line and the minimum age to sign-up. The text is a draft for a lawyer to review.
4. Open Food Facts credit: add the link and the license name on the scan card. Add a "Data and credits" page listing USDA, Open Food Facts and the open-source licenses.
5. Owner: set `APP_CONTACT_EMAIL` for Open Food Facts, and get a lawyer to review items 4b, 4c and 5 and the name search.

## Done in the app (branch `legal/fixes`)

| Item | What changed |
|---|---|
| Made-up coach | No coach profile is seeded any more. `npm run db:sync-program-text` removes "Mara Okafor" from an existing database and clears her from every program. The Coach card only shows for a real coach an admin assigns. |
| "Based on" credits | New `programs.based_on` column (migration 0004), editable in the admin program form. Program pages end with "Based on … DATUM is not affiliated with or endorsed by the people or organisations named here." |
| Program names | "5/3/1 Boring But Big" → **Waves and Volume**, "Sheiko Block" → **Russian Volume Block**, "Blood and Guts" → **One Hard Set**, "Olympia Split" → **Body Part Split** (Olympia is a contest trademark). Slugs and addresses are unchanged. |
| Legal pages | Public `/privacy`, `/terms` (with the health note at `/terms#health`) and `/credits`. Linked from sign-in, sign-up and Settings, Privacy. Contact line shows `APP_CONTACT_EMAIL` once it is set. |
| Sign-up | "By creating an account you confirm you are 16 or older and agree to the Terms, including the health note, and the Privacy policy." |
| Health notes | Program pages and the Nutrition page. |
| Open Food Facts | The scan card links Open Food Facts and the Open Database License. Data & credits lists USDA, Open Food Facts, the CC BY 4.0 studies and the open-source licences. |

Still for a lawyer: the wording of all three pages, the health-data laws (Washington MHMDA, GDPR consent), the use of coaches' names outside the app, and the DATUM name search.

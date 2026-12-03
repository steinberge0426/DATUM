import type { Metadata } from "next";
import { ContactLine, LegalLinks, LegalSection, LegalTitle, TextLink } from "@/features/legal/doc";

export const metadata: Metadata = { title: "Privacy" };

/* Draft privacy policy: what DATUM really stores and sends (checked against the schema). Lawyer to review. */
export default function PrivacyPage() {
  return (
    <>
      <LegalTitle
        title="Privacy"
        intro={
          <p>
            What DATUM collects, why, where it is kept and how to remove it. We do not sell your data, show ads or use analytics or tracking tools.
          </p>
        }
      />

      <LegalSection id="collect" title="What we collect">
        <ul>
          <li>
            <strong>Your account:</strong> name, email address and password. The password is stored only as a secure hash.
          </li>
          <li>
            <strong>Your body and training:</strong> what you enter in setup (goal, experience, training days, equipment, height, birth year, sex), body weight and
            measurements, progress photos, every workout and set, records, programs you follow, and food and nutrition logs.
          </li>
          <li>
            <strong>Settings:</strong> units, time zone, reminders and who can see your profile.
          </li>
          <li>
            <strong>Sign-in records:</strong> when you signed in and the browser you used, so you can see and end your sessions. Your network address is used for a
            few minutes to slow down password guessing and is not kept.
          </li>
          <li>
            <strong>What you share:</strong> follows, shared workouts, reactions and comments.
          </li>
        </ul>
        <p>One cookie keeps you signed in. There are no advertising or analytics cookies, so there is no cookie banner.</p>
      </LegalSection>

      <LegalSection id="why" title="Why we use it">
        <p>
          Only to run DATUM for you: to plan your workouts and suggest loads, track progress and nutrition, send the emails you need (confirming your address,
          resetting your password) and keep the service secure. We do not use your data for advertising or sell or rent it to anyone.
        </p>
      </LegalSection>

      <LegalSection id="health" title="Health information">
        <p>
          Body weight, measurements, photos and food logs can be health information. We collect them only when you enter them, use them only to show your
          progress and plan your training, and never share them with third parties for their own use. You can delete any entry, or your whole account, at any time.
        </p>
      </LegalSection>

      <LegalSection id="who-sees" title="Who can see it">
        <ul>
          <li>Your profile, workouts and photos are private unless you choose otherwise in Settings.</li>
          <li>People you allow (followers, or everyone if your profile is public) see what you share. Photos stay private unless you share them.</li>
          <li>DATUM administrators can see account details such as your name and email to run the service. Coaches cannot see your email address.</li>
        </ul>
      </LegalSection>

      <LegalSection id="where" title="Where it is kept and who helps us">
        <ul>
          <li>
            <strong>Fly.io</strong> hosts the app and its database in the United States (Virginia).
          </li>
          <li>
            <strong>Our email provider</strong> receives your email address and the message when we send you an account email.
          </li>
          <li>
            <strong>Open Food Facts</strong> receives the barcode number when you scan a product, never who you are.
          </li>
        </ul>
        <p>These providers process data only to provide their service to us.</p>
      </LegalSection>

      <LegalSection id="keep" title="How long we keep it">
        <p>
          While your account is open. When you delete your account, everything in it is deleted straight away, including photos. Backup copies of the database
          are overwritten within a few days.
        </p>
      </LegalSection>

      <LegalSection id="choices" title="Your choices">
        <ul>
          <li>
            <strong>See and download</strong> everything you have entered: Settings, Your data, Download export.
          </li>
          <li>
            <strong>Correct</strong> anything in the app, or <strong>delete</strong> any entry.
          </li>
          <li>
            <strong>Delete your account</strong> and all its data: Settings, Your data, Delete account.
          </li>
          <li>
            <strong>Choose who sees your profile</strong> in Settings, Privacy.
          </li>
        </ul>
        <p>Depending on where you live you may have further rights, for example to object or to complain to a data-protection authority.</p>
      </LegalSection>

      <LegalSection id="age" title="Age">
        <p>DATUM is for people aged 16 or older. We do not knowingly collect data from anyone younger; if you think we have, contact us and we will delete it.</p>
      </LegalSection>

      <LegalSection id="contact" title="Changes and contact">
        <p>
          If this policy changes in a way that matters, we will tell you in the app before it takes effect. Questions or requests: contact <ContactLine />.
        </p>
        <p>
          See also the <TextLink href="/terms">Terms</TextLink>.
        </p>
      </LegalSection>

      <LegalLinks current="privacy" />
    </>
  );
}

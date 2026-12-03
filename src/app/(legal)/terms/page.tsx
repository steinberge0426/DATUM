import type { Metadata } from "next";
import { ContactLine, LegalLinks, LegalSection, LegalTitle, TextLink } from "@/features/legal/doc";

export const metadata: Metadata = { title: "Terms" };

/* Draft terms of use with the health disclaimer (#health is linked from programs and nutrition). Lawyer to review. */
export default function TermsPage() {
  return (
    <>
      <LegalTitle
        title="Terms"
        intro={<p>The rules for using DATUM. By creating an account or using the app you agree to them. Please also read the health note below.</p>}
      />

      <LegalSection id="health" title="Health note">
        <p>
          <strong>DATUM gives general training and nutrition information, not medical advice.</strong> Programs, suggested loads, calorie and protein targets
          are worked out from what you enter and are not tailored by a doctor, dietitian or coach who knows you.
        </p>
        <ul>
          <li>Check with a doctor before you start, especially if you have an injury, a heart condition, high blood pressure or another health condition, or are pregnant.</li>
          <li>Stop and get help if you feel pain, dizziness, chest pain or shortness of breath.</li>
          <li>Use good form, a spotter or safety bars for heavy lifts, and choose weights you can handle safely. A suggested load is a starting point, not an instruction.</li>
          <li>Calorie targets are estimates. Do not use DATUM to manage an eating disorder or a medical diet.</li>
        </ul>
        <p>You train at your own risk.</p>
      </LegalSection>

      <LegalSection id="who" title="Who can use DATUM">
        <p>You must be 16 or older and give true details when you sign up. One person per account; keep your password to yourself and tell us if someone else gets into your account.</p>
      </LegalSection>

      <LegalSection id="content" title="What you add">
        <ul>
          <li>You keep ownership of what you enter and upload, such as workouts, notes and photos.</li>
          <li>You give DATUM permission to store and show it, only to run the service for you and for the people you choose to share it with.</li>
          <li>
            Only upload photos and videos you took yourself or have the right to use. Do not upload anything illegal, hateful, sexual or that shows other people
            without their permission.
          </li>
          <li>Comments and shared workouts must be respectful. We may remove content that breaks these rules.</li>
        </ul>
      </LegalSection>

      <LegalSection id="programs" title="Programs and the people named">
        <p>
          Programs are written by DATUM in our own words. Where a program is based on a published method, the program page names who it comes from. DATUM is not
          affiliated with or endorsed by those people or organisations, and their names may be trademarks of their owners.
        </p>
      </LegalSection>

      <LegalSection id="use" title="Fair use of the service">
        <p>
          Do not try to break, overload or get around the security of DATUM, scrape it, or use it to harm others. We may suspend or close an account that breaks
          these terms, and we will tell you why when we can.
        </p>
      </LegalSection>

      <LegalSection id="service" title="The service">
        <ul>
          <li>We work to keep DATUM running and your data safe, but the service is provided as it is, without guarantees that it will always be available or error-free.</li>
          <li>Keep your own copy of anything important: you can download all your data in Settings at any time.</li>
          <li>We may change or stop features. If we close DATUM, we will give you notice and time to download your data.</li>
          <li>As far as the law allows, DATUM is not responsible for injury, loss or damage that comes from using the app or following its suggestions. Nothing here limits rights you have under consumer law that cannot be limited.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ending" title="Ending your account">
        <p>You can delete your account at any time in Settings. These terms stop applying when you do, except the parts that by their nature continue.</p>
      </LegalSection>

      <LegalSection id="contact" title="Changes and contact">
        <p>
          If these terms change in a way that matters, we will tell you in the app before it takes effect. Questions: contact <ContactLine />.
        </p>
        <p>
          How we handle your data is in the <TextLink href="/privacy">Privacy policy</TextLink>.
        </p>
      </LegalSection>

      <LegalLinks current="terms" />
    </>
  );
}

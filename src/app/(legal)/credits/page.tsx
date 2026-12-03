import type { Metadata } from "next";
import { LegalLinks, LegalSection, LegalTitle, TextLink } from "@/features/legal/doc";

export const metadata: Metadata = { title: "Data & credits" };

/* Where DATUM's food data and code come from, with the credit each licence asks for. */
const LIBRARIES: { name: string; license: string; href: string }[] = [
  { name: "Next.js", license: "MIT", href: "https://github.com/vercel/next.js/blob/canary/license.md" },
  { name: "React", license: "MIT", href: "https://github.com/facebook/react/blob/main/LICENSE" },
  { name: "Drizzle ORM", license: "Apache-2.0", href: "https://github.com/drizzle-team/drizzle-orm/blob/main/LICENSE" },
  { name: "libSQL client", license: "MIT", href: "https://github.com/tursodatabase/libsql-client-ts/blob/main/LICENSE" },
  { name: "Zod", license: "MIT", href: "https://github.com/colinhacks/zod/blob/main/LICENSE" },
  { name: "Lucide icons", license: "ISC", href: "https://lucide.dev/license" },
  { name: "sharp (with libvips, LGPL-3.0)", license: "Apache-2.0", href: "https://github.com/lovell/sharp/blob/main/LICENSE" },
  { name: "Archivo typeface", license: "SIL Open Font License 1.1", href: "https://github.com/Omnibus-Type/Archivo/blob/master/OFL.txt" },
];

const BUNDLED: { name: string; license: string; file: string }[] = [
  { name: "barcode-detector", license: "MIT", file: "/licenses/barcode-detector.txt" },
  { name: "ZXing-C++ via zxing-wasm", license: "Apache-2.0 and MIT", file: "/licenses/zxing-cpp.txt" },
  { name: "react-body-highlighter (muscle map)", license: "MIT", file: "/licenses/react-body-highlighter.txt" },
];

export default function CreditsPage() {
  return (
    <>
      <LegalTitle title="Data & credits" intro={<p>The data and open-source work DATUM is built on, and the licences they come with. Thank you to everyone behind them.</p>} />

      <LegalSection id="food" title="Food data">
        <ul>
          <li>
            <strong>Common foods</strong> come from{" "}
            <TextLink href="https://fdc.nal.usda.gov/" external>
              USDA FoodData Central
            </TextLink>
            , U.S. Department of Agriculture, Agricultural Research Service. Public domain (CC0 1.0).
          </li>
          <li>
            <strong>Scanned products</strong> come from{" "}
            <TextLink href="https://world.openfoodfacts.org/" external>
              Open Food Facts
            </TextLink>
            , made available under the{" "}
            <TextLink href="https://opendatacommons.org/licenses/odbl/1-0/" external>
              Open Database License
            </TextLink>
            ; individual entries are under the{" "}
            <TextLink href="https://opendatacommons.org/licenses/dbcl/1-0/" external>
              Database Contents License
            </TextLink>
            . Entries are added by volunteers and may contain mistakes: check the label when it matters.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="programs" title="Programs and research">
        <p>
          Programs are written by DATUM. Each program page says which published method or study it is based on. DATUM is not affiliated with or endorsed by the
          people or organisations named. Two programs follow published studies shared under the Creative Commons Attribution 4.0 licence (CC BY 4.0): Evangelista
          and colleagues (2021) and Johnsen and van den Tillaar (2021, PeerJ).
        </p>
      </LegalSection>

      <LegalSection id="code" title="Open-source software">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-label text-ink-2">
                <th scope="col" className="py-2 pr-4 font-semibold">
                  Project
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Licence
                </th>
              </tr>
            </thead>
            <tbody>
              {LIBRARIES.map((l) => (
                <tr key={l.name} className="border-b border-line-faint">
                  <td className="py-1 pr-4 text-ink">{l.name}</td>
                  <td className="py-1">
                    <TextLink href={l.href} external>
                      {l.license}
                    </TextLink>
                  </td>
                </tr>
              ))}
              {BUNDLED.map((l) => (
                <tr key={l.name} className="border-b border-line-faint">
                  <td className="py-1 pr-4 text-ink">{l.name}</td>
                  <td className="py-1">
                    <TextLink href={l.file} external>
                      {l.license}, full notice
                    </TextLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>These are the main projects; each also depends on smaller open-source packages under similar permissive licences.</p>
      </LegalSection>

      <LegalLinks current="credits" />
    </>
  );
}

import { readFileSync } from "fs";
import { join } from "path";

const FONTS_DIR = join(process.cwd(), "lib/doc/assets/fonts");

/** Open-licence fonts with the same character widths as the Office fonts resumes use, so a
 * DOCX laid out with Calibri/Georgia/etc. wraps (and paginates) the same way when printed. */
const SUBSTITUTES: Record<string, string> = {
  calibri: "Carlito",
  "calibri light": "Carlito",
  carlito: "Carlito",
  cambria: "Caladea",
  caladea: "Caladea",
  arial: "Arimo",
  helvetica: "Arimo",
  "helvetica neue": "Arimo",
  "liberation sans": "Arimo",
  arimo: "Arimo",
  "times new roman": "Tinos",
  times: "Tinos",
  "liberation serif": "Tinos",
  tinos: "Tinos",
  "courier new": "Cousine",
  courier: "Cousine",
  "liberation mono": "Cousine",
  cousine: "Cousine",
  georgia: "Gelasio",
  gelasio: "Gelasio",
};

export function substituteFamily(family: string | null | undefined): string | null {
  if (!family) return null;
  return SUBSTITUTES[family.trim().toLowerCase()] ?? null;
}

const cache = new Map<string, string>();

function fontDataUri(file: string): string {
  let uri = cache.get(file);
  if (!uri) {
    uri = `data:font/woff2;base64,${readFileSync(join(FONTS_DIR, file)).toString("base64")}`;
    cache.set(file, uri);
  }
  return uri;
}

/** @font-face rules for the substitute families a document actually uses. */
export function fontFaceCss(families: Iterable<string>): string {
  const rules: string[] = [];
  for (const family of new Set(families)) {
    for (const weight of [400, 700]) {
      for (const style of ["normal", "italic"]) {
        rules.push(
          `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url(${fontDataUri(`${family}-${weight}-${style}.woff2`)}) format("woff2");}`,
        );
      }
    }
  }
  return rules.join("\n");
}

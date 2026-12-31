// One-off script (not part of the test suite) to run a real axe-core accessibility scan
// against the live dev server, authenticated via the cookie jar from the earlier manual
// session bootstrap. Prints a summary of violations per page.
import fs from "fs";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const BASE_URL = "http://localhost:3100";
const PAGES = ["/", "/login", "/signup", "/dashboard", "/resume/edit", "/resume/analysis", "/tailor/new", "/versions", "/tracker", "/jobs", "/insights", "/settings", "/cover-letters"];

const cookiesFile = "/tmp/resumind_cookies.txt";
const raw = fs.readFileSync(cookiesFile, "utf-8");
const cookies = raw
  .split("\n")
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    const [domain, , path, secureFlag, expiry, name, value] = line.split("\t");
    return { name, value, domain: domain.replace(/^#HttpOnly_/, ""), path, expires: Number(expiry), httpOnly: true, secure: secureFlag === "TRUE" };
  });

const browser = await chromium.launch();
const context = await browser.newContext();
await context.addCookies(cookies.map((c) => ({ ...c, domain: "localhost" })));
const page = await context.newPage();

let totalViolations = 0;
for (const path of PAGES) {
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" }).catch(() => {});
  const results = await new AxeBuilder({ page }).analyze();
  totalViolations += results.violations.length;
  console.log(`\n=== ${path} (${results.violations.length} violations) ===`);
  for (const v of results.violations) {
    console.log(`  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s))`);
    for (const node of v.nodes.slice(0, 3)) {
      console.log(`     - ${node.target.join(" ")}`);
      if (node.failureSummary) console.log(`       ${node.failureSummary.replace(/\n/g, " ")}`);
    }
  }
}

console.log(`\nTOTAL VIOLATIONS: ${totalViolations}`);
await browser.close();

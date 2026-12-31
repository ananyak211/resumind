import { PDFDocument } from "pdf-lib";
import type { Browser } from "playwright-core";

import { DocError } from "@/lib/doc/errors";

let browserPromise: Promise<Browser> | null = null;

async function launchBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const sparticuz = (await import("@sparticuz/chromium")).default;
    return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args, headless: true });
  }
  // Local dev and tests: an explicit path, or the Chromium `npx playwright install chromium` put in place.
  return chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined, headless: true });
}

/** One browser per warm server instance; relaunched if it ever disconnects. */
async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launchBrowser().then((browser) => {
      browser.on("disconnected", () => {
        browserPromise = null;
      });
      return browser;
    });
    browserPromise.catch(() => {
      browserPromise = null;
    });
  }
  return browserPromise;
}

/** Prints self-contained HTML (its own @page size/margins and embedded fonts) to PDF. */
export async function htmlToPdf(html: string): Promise<Uint8Array> {
  let browser: Browser;
  try {
    browser = await getBrowser();
  } catch {
    throw new DocError("internal_error", "The PDF renderer is not available on this machine.");
  }
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    // No network: everything the page needs is inline.
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    return new Uint8Array(pdf);
  } catch (error) {
    if (error instanceof DocError) throw error;
    throw new DocError("internal_error", "Converting this document to PDF failed.");
  } finally {
    await context.close();
  }
}

export async function pdfPageCount(pdf: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
  return doc.getPageCount();
}

export async function closeBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (pending) await (await pending).close().catch(() => {});
}

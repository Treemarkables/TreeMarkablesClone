/**
 * Print a saved invoice using the existing PDF (`GET /api/invoices/:id/pdf`).
 * That file is the same A4 invoice emailed to the customer. There is no
 * second layout.
 *
 * Desktop browsers load the PDF in a hidden frame and call print(), so the
 * dialog is the invoice only.
 * Desktop Safari's PDF plugin ignores frame.print(), so the PDF opens in a
 * tab and print() runs on that window.
 * iPhone, iPad, and Android browsers cannot reliably print from the page.
 * They share the PDF file (the system sheet includes Print) or open it so
 * the viewer can print. WebKit only allows share during a user tap, and
 * generating the PDF can outlast that tap — the file is kept and the next
 * Print tap shares it.
 * The Android app cannot show a PDF in the WebView and window.open does
 * nothing there. Share is tried first; otherwise the app navigates to
 * `?download=1`, which is Content-Disposition: attachment so the shell's
 * download listener saves the file.
 */
import { isIOSUserAgent, isShareDismissed } from "./saveMedia.ts";

export type NativePrintPlatform = "ios" | "android" | null;

export type PrintInvoiceStrategy =
  | "iframe-print"
  | "window-print"
  | "share-file"
  | "open-pdf"
  | "android-attachment";

export interface PrintInvoicePlatform {
  nativePlatform: NativePrintPlatform;
  isIOS: boolean;
  isAndroidBrowser: boolean;
  isDesktopSafari: boolean;
  canShareFiles: boolean;
}

export type PrintInvoiceMode = "printed" | "opened" | "shared" | "dismissed" | "downloaded";

export type PrintInvoiceResult =
  | { ok: true; mode: PrintInvoiceMode }
  | { ok: false; message: string };

const FAIL = "Could not prepare the invoice. Please try again.";
const POPUP = "Allow pop-ups for Inflow, then tap Print again.";
const TAP_AGAIN = "Tap Print again to open the share sheet and print the invoice.";

let printLocked = false;
let stagedShare: { invoiceId: string; file: File } | null = null;

export function invoicePdfPath(invoiceId: string, attachment: boolean): string {
  const id = encodeURIComponent(invoiceId);
  return attachment ? `/api/invoices/${id}/pdf?download=1` : `/api/invoices/${id}/pdf`;
}

export function invoicePdfFilename(invoiceNumber?: string | null): string {
  const trimmed = (invoiceNumber ?? "").trim();
  const base = trimmed.length > 0 ? trimmed : "invoice";
  const safe = base.replace(/[\\/:*?"<>|\r\n]+/g, "-").slice(0, 80);
  return `Invoice-${safe || "invoice"}.pdf`;
}

export function invoicePrintTarget(row: unknown): { id: string; invoiceNumber: string | null } | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  const id = record.id;
  if (typeof id !== "string" || id.length === 0) return null;
  const invoiceNumber = record.invoiceNumber;
  return { id, invoiceNumber: typeof invoiceNumber === "string" ? invoiceNumber : null };
}

export function choosePrintInvoiceStrategy(platform: PrintInvoicePlatform): PrintInvoiceStrategy {
  if (platform.nativePlatform === "android") {
    return platform.canShareFiles ? "share-file" : "android-attachment";
  }
  if (platform.nativePlatform === "ios" || platform.isIOS || platform.isAndroidBrowser) {
    return platform.canShareFiles ? "share-file" : "open-pdf";
  }
  if (platform.isDesktopSafari) return "window-print";
  return "iframe-print";
}

export function printFallbackWhenShareBlocked(
  platform: PrintInvoicePlatform,
): "android-attachment" | "open-pdf" {
  return platform.nativePlatform === "android" ? "android-attachment" : "open-pdf";
}

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
};

export function detectPrintInvoicePlatform(): PrintInvoicePlatform {
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
  const native = !!cap?.isNativePlatform?.();
  const plat = cap?.getPlatform?.() ?? null;
  const nativePlatform: NativePrintPlatform =
    native && (plat === "ios" || plat === "android") ? plat : null;
  const ua = navigator.userAgent || "";
  const isIOS = isIOSUserAgent(ua, navigator.platform || "", navigator.maxTouchPoints || 0);
  const isAndroidBrowser = /Android/i.test(ua) && nativePlatform !== "android";
  const isDesktopSafari =
    !isIOS &&
    !nativePlatform &&
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|Edg|OPR|Android|CriOS|FxiOS/i.test(ua);
  return {
    nativePlatform,
    isIOS,
    isAndroidBrowser,
    isDesktopSafari,
    canShareFiles: typeof navigator.share === "function",
  };
}

export async function printInvoice(
  invoiceId: string,
  opts?: { invoiceNumber?: string | null },
): Promise<PrintInvoiceResult> {
  if (!invoiceId) return { ok: false, message: FAIL };
  const platform = detectPrintInvoicePlatform();
  const strategy = choosePrintInvoiceStrategy(platform);

  if (strategy === "share-file" && stagedShare?.invoiceId === invoiceId) {
    const shared = await sharePdfFile(stagedShare.file);
    if (shared === "shared" || shared === "dismissed") {
      stagedShare = null;
      return { ok: true, mode: shared === "shared" ? "shared" : "dismissed" };
    }
    return finishBlockedShare(invoiceId, platform);
  }

  if (printLocked) return { ok: true, mode: "printed" };
  printLocked = true;
  try {
    if (strategy === "android-attachment") {
      window.location.assign(invoicePdfPath(invoiceId, true));
      return { ok: true, mode: "downloaded" };
    }
    if (strategy === "open-pdf" || strategy === "window-print") {
      return openPdfWindow(invoiceId, strategy === "window-print");
    }
    if (strategy === "share-file") {
      return await shareFetchedPdf(invoiceId, opts?.invoiceNumber, platform);
    }
    return await printPdfInFrame(invoiceId);
  } catch {
    return { ok: false, message: FAIL };
  } finally {
    printLocked = false;
  }
}

function openPdfWindow(invoiceId: string, alsoPrint: boolean): PrintInvoiceResult {
  const win = window.open(invoicePdfPath(invoiceId, false), "_blank");
  if (!win) return { ok: false, message: POPUP };
  if (alsoPrint) scheduleWindowPrint(win);
  return { ok: true, mode: alsoPrint ? "printed" : "opened" };
}

function scheduleWindowPrint(win: Window) {
  let printed = false;
  const attempt = () => {
    if (printed || win.closed) return;
    try {
      win.focus();
      win.print();
      printed = true;
    } catch {
      // The PDF plugin may not be ready. A later attempt, or the open tab, covers it.
    }
  };
  win.addEventListener("load", () => window.setTimeout(attempt, 400));
  window.setTimeout(attempt, 1200);
}

async function shareFetchedPdf(
  invoiceId: string,
  invoiceNumber: string | null | undefined,
  platform: PrintInvoicePlatform,
): Promise<PrintInvoiceResult> {
  const blob = await fetchPdfBlob(invoiceId);
  if (!blob) return { ok: false, message: FAIL };
  const file = new File([blob], invoicePdfFilename(invoiceNumber), { type: "application/pdf" });
  const shared = await sharePdfFile(file);
  if (shared === "shared") return { ok: true, mode: "shared" };
  if (shared === "dismissed") return { ok: true, mode: "dismissed" };
  stagedShare = { invoiceId, file };
  return finishBlockedShare(invoiceId, platform);
}

function finishBlockedShare(invoiceId: string, platform: PrintInvoicePlatform): PrintInvoiceResult {
  if (printFallbackWhenShareBlocked(platform) === "android-attachment") {
    stagedShare = null;
    window.location.assign(invoicePdfPath(invoiceId, true));
    return { ok: true, mode: "downloaded" };
  }
  const opened = window.open(invoicePdfPath(invoiceId, false), "_blank");
  if (opened) {
    stagedShare = null;
    return { ok: true, mode: "opened" };
  }
  return { ok: false, message: TAP_AGAIN };
}

async function sharePdfFile(file: File): Promise<"shared" | "dismissed" | "blocked"> {
  if (typeof navigator.share !== "function") return "blocked";
  const payload: ShareData = { files: [file], title: file.name };
  if (typeof navigator.canShare === "function" && !navigator.canShare(payload)) return "blocked";
  try {
    await navigator.share(payload);
    return "shared";
  } catch (err) {
    if (isShareDismissed(err)) return "dismissed";
    return "blocked";
  }
}

async function fetchPdfBlob(invoiceId: string): Promise<Blob | null> {
  const res = await fetch(invoicePdfPath(invoiceId, false), { credentials: "include" });
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
  if (!head.startsWith("%PDF")) return null;
  return new Blob([buf], { type: "application/pdf" });
}

function printPdfInFrame(invoiceId: string): Promise<PrintInvoiceResult> {
  return fetchPdfBlob(invoiceId).then((blob) => {
    if (!blob) return { ok: false, message: FAIL };
    const pdfUrl = URL.createObjectURL(blob);
    return new Promise<PrintInvoiceResult>((resolve) => {
      document.querySelectorAll("[data-invoice-print-frame]").forEach((node) => node.remove());
      const iframe = document.createElement("iframe");
      iframe.setAttribute("data-invoice-print-frame", "true");
      iframe.title = "Invoice";
      // On-screen and not display:none. Chrome prints a blank page from a
      // hidden or zero-size PDF frame. Opacity keeps it out of the app.
      iframe.style.position = "fixed";
      iframe.style.left = "0";
      iframe.style.top = "0";
      iframe.style.width = "210mm";
      iframe.style.height = "297mm";
      iframe.style.border = "0";
      iframe.style.opacity = "0.02";
      iframe.style.pointerEvents = "none";
      document.body.appendChild(iframe);

      let started = false;
      const finish = (printed: boolean) => {
        window.setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(pdfUrl);
        }, 120_000);
        resolve(printed ? { ok: true, mode: "printed" } : { ok: false, message: FAIL });
      };
      const run = () => {
        if (started) return;
        started = true;
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          finish(true);
        } catch {
          const opened = window.open(pdfUrl, "_blank");
          finish(Boolean(opened));
        }
      };
      iframe.onload = () => window.setTimeout(run, 600);
      window.setTimeout(run, 4000);
      iframe.src = pdfUrl;
    });
  });
}

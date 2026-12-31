import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  applyTreemarkablesDocumentHead,
  createTreemarkablesDocumentBrandMiddleware,
  DEFAULT_TREEMARKABLES_META,
  isInflowIconPath,
  isTreemarkablesDocumentHost,
  isWebManifestPath,
  metaForPath,
  TREEMARKABLES_CANONICAL_ORIGIN,
  TREEMARKABLES_WEB_MANIFEST,
} from "./treemarkablesDocumentBrand.ts";
import { MARKETING_PAGES } from "../shared/treemarkablesPageCopy.ts";
import { TREEMARKABLES_PUBLIC_PREFIXES } from "../shared/treemarkablesMarketingPaths.ts";

const INFLOW_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Inflow</title>
    <meta name="description" content="Inflow — job management for field-services teams." />
    <meta name="apple-mobile-web-app-title" content="Inflow">
    <link rel="manifest" href="/manifest.json">
    <link rel="icon" type="image/png" href="/treemarkables-icon-black.png">
    <link rel="apple-touch-icon" href="/inflow-icon-180.png?v=8">
    <link rel="apple-touch-icon" sizes="180x180" href="/inflow-icon-180.png?v=8">
    <link rel="apple-touch-icon" sizes="192x192" href="/inflow-icon-192.png?v=8">
    <link rel="apple-touch-icon" sizes="512x512" href="/inflow-icon-512.png?v=8">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

type RunResult = {
  next: boolean;
  status: number;
  headers: Record<string, string>;
  body: string;
  location?: string;
};

function run(
  method: string,
  urlPath: string,
  host: string,
  sendHtml?: string,
  sendFilePath?: string,
): Promise<RunResult> {
  const mw = createTreemarkablesDocumentBrandMiddleware();
  const pathname = urlPath.split("?")[0];

  return new Promise((resolve) => {
    const headers: Record<string, string> = {};
    const req = {
      method,
      path: pathname,
      originalUrl: urlPath,
      hostname: host,
      headers: { host },
    };

    let settled = false;
    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const res = {
      statusCode: 200,
      headersSent: false,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value;
        this.headersSent = true;
      },
      type() {
        return this;
      },
      redirect(code: number, location: string) {
        this.statusCode = code;
        finish({ next: false, status: code, headers, body: "", location });
      },
      send(body: string | object) {
        const text = typeof body === "string" ? body : JSON.stringify(body);
        finish({ next: false, status: this.statusCode, headers, body: text });
        return this;
      },
      sendFile(filePath: string, cb?: (err?: Error) => void) {
        try {
          const html = fs.readFileSync(filePath, "utf8");
          this.send(html);
          if (cb) cb();
        } catch (error) {
          if (cb) cb(error instanceof Error ? error : new Error(String(error)));
        }
        return this;
      },
      end(chunk?: string | Buffer) {
        const text = Buffer.isBuffer(chunk)
          ? chunk.toString("utf8")
          : typeof chunk === "string"
            ? chunk
            : "";
        finish({ next: false, status: this.statusCode, headers, body: text });
        return this;
      },
    };

    mw(req as never, res as never, () => {
      if (sendFilePath) {
        res.sendFile(sendFilePath);
        return;
      }
      if (sendHtml !== undefined) {
        if (sendHtml.startsWith("BUFFER:")) {
          res.end(Buffer.from(sendHtml.slice("BUFFER:".length), "utf8"));
        } else {
          res.end(sendHtml);
        }
        return;
      }
      finish({ next: true, status: 0, headers, body: "" });
    });
  });
}

describe("Treemarkables document branding (first-byte, host-aware)", () => {
  it("recognises only www + apex Treemarkables hosts", () => {
    assert.equal(isTreemarkablesDocumentHost("www.treemarkables.co.nz"), true);
    assert.equal(isTreemarkablesDocumentHost("treemarkables.co.nz"), true);
    assert.equal(isTreemarkablesDocumentHost("WWW.TREEMARKABLES.CO.NZ:443"), true);
    assert.equal(isTreemarkablesDocumentHost("app.treemarkables.co.nz"), false);
    assert.equal(isTreemarkablesDocumentHost("app.inflowapp.co.nz"), false);
    assert.equal(isTreemarkablesDocumentHost("www.inflowapp.co.nz"), false);
    assert.equal(isTreemarkablesDocumentHost("localhost"), false);
  });

  it("identifies Inflow icon and manifest paths", () => {
    assert.equal(isInflowIconPath("/inflow-icon-180.png"), true);
    assert.equal(isInflowIconPath("/inflow-icon-192.png?v=8"), true);
    assert.equal(isInflowIconPath("/inflow-icon-512.png"), true);
    assert.equal(isInflowIconPath("/treemarkables-logo-green-192.png"), false);
    assert.equal(isWebManifestPath("/manifest.json"), true);
    assert.equal(isWebManifestPath("/manifest.webmanifest"), true);
    assert.equal(isWebManifestPath("/api/health"), false);
  });

  it("reuses existing marketing SEO copy for known paths", () => {
    assert.equal(metaForPath("/").title, DEFAULT_TREEMARKABLES_META.title);
    assert.match(metaForPath("/tree-removal").title, /Tree Removal Gisborne/);
    assert.equal(metaForPath("/dispatch").title, DEFAULT_TREEMARKABLES_META.title);
  });

  it("rewrites Inflow index.html to Treemarkables first-byte tags", () => {
    const branded = applyTreemarkablesDocumentHead(INFLOW_HTML, "/");
    assert.match(branded, /<title>Arborist Gisborne \| Tree Removal &amp; Pruning \| Treemarkables<\/title>/);
    assert.match(branded, /meta name="description" content="Tree surgeons in Gisborne for tree removal, pruning, stump grinding, hedges and other tree services/);
    assert.match(branded, /apple-mobile-web-app-title" content="Treemarkables"/);
    assert.match(branded, /rel="canonical" href="https:\/\/www\.treemarkables\.co\.nz\/"/);
    assert.match(branded, /property="og:title"/);
    assert.match(branded, /property="og:image" content="https:\/\/www\.treemarkables\.co\.nz\/team-photo\.jpg"/);
    assert.match(branded, /href="\/treemarkables-icon-black\.png"/);
    assert.match(branded, /href="\/treemarkables-logo-green-180\.png"/);
    assert.match(branded, /href="\/treemarkables-logo-green-192\.png"/);
    assert.match(branded, /href="\/treemarkables-logo-green-512\.png"/);
    assert.doesNotMatch(branded, /inflow-icon/);
    assert.doesNotMatch(branded, /<title>Inflow<\/title>/);
    assert.doesNotMatch(branded, /job management for field-services teams/);
    assert.match(branded, /<h1>Qualified Arborists in Gisborne<\/h1>/);
    assert.match(branded, /027 216 6882/);
    assert.match(branded, /260 Cochrane Street, Elgin, Gisborne 4010/);
    assert.match(branded, /"@type":\["LocalBusiness","ProfessionalService"\]/);
    assert.doesNotMatch(branded, /aggregateRating/);
    assert.doesNotMatch(branded, /id="inflow-boot"/);
    assert.match(branded, /<div id="root">/);
  });

  it("is idempotent and path-aware", () => {
    const once = applyTreemarkablesDocumentHead(INFLOW_HTML, "/tree-removal");
    const twice = applyTreemarkablesDocumentHead(once, "/tree-removal");
    assert.equal(once, twice);
    assert.match(once, /<title>Tree Removal Gisborne \| Qualified, Insured Arborists/);
    assert.match(once, /canonical" href="https:\/\/www\.treemarkables\.co\.nz\/tree-removal"/);
    assert.match(once, /<h1>Tree Removal in Gisborne<\/h1>/);
    assert.match(once, /Check with Gisborne District Council for protected or notable trees/);
    assert.match(once, /Firstlight Network/);
    assert.match(once, /Whataupoko/);
    assert.match(once, /FAQPage/);
    assert.doesNotMatch(once, /aggregateRating/);
    assert.equal((once.match(/<h1>/g) || []).length, 1);
    assert.equal((once.match(/application\/ld\+json/g) || []).length, 3);
    assert.equal((once.match(/treemarkables-document-brand/g) || []).length, 2);
  });

  it("keeps titles and descriptions inside the length budget", () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const page of Object.values(MARKETING_PAGES)) {
      assert.ok(page.title.length <= 60, `${page.path} title ${page.title.length}: ${page.title}`);
      assert.ok(page.title.length >= 30, `${page.path} title is too short: ${page.title}`);
      assert.ok(
        page.description.length <= 155,
        `${page.path} description ${page.description.length}: ${page.description}`,
      );
      assert.equal(titles.has(page.title), false, page.title);
      assert.equal(descriptions.has(page.description), false, page.description);
      titles.add(page.title);
      descriptions.add(page.description);
      assert.match(page.title + " " + page.description, /Gisborne|Wairoa|East Coast|Tairāwhiti/);
      const phoneInDescription = new Set(["/", "/tree-removal", "/tree-pruning", "/hedge-trimming"]);
      if (!phoneInDescription.has(page.path)) {
        assert.match(page.description, /027 216 6882/);
      }
      assert.doesNotMatch(page.description, /aggregateRating/);
    }
  });

  it("prerenders the new local pages without rating markup or stump hire", () => {
    const mainOf = (html: string) => {
      const start = html.indexOf("<main>");
      const end = html.indexOf("</main>");
      return html.slice(start, end);
    };
    const emergency = applyTreemarkablesDocumentHead(INFLOW_HTML, "/emergency-tree-removal");
    const emergencyMain = mainOf(emergency);
    assert.match(emergency, /<title>Emergency Tree Removal Gisborne \| 24\/7 Storm Damage<\/title>/);
    assert.match(emergency, /Treemarkables answers day or night/);
    assert.match(emergency, /<h1>Emergency Tree Removal Gisborne<\/h1>/);
    assert.match(emergencyMain, /24\/7/);
    assert.match(emergencyMain, /027 216 6882/);
    assert.match(emergencyMain, /electricity company/);
    assert.match(emergencyMain, /Firstlight Network/);
    assert.match(emergencyMain, /Whataupoko/);
    assert.match(emergencyMain, /href="\/tree-removal"/);
    assert.match(emergencyMain, /href="\/tree-pruning"/);
    assert.match(emergencyMain, /href="\/stump-grinding"/);
    assert.match(emergency, /FAQPage/);
    assert.match(emergency, /house insurance claim/);
    assert.match(emergency, /"@type":"Service"/);
    assert.match(emergency, /"@type":\["LocalBusiness","ProfessionalService"\]/);
    assert.doesNotMatch(emergency, /aggregateRating/);
    assert.doesNotMatch(emergencyMain, /Tolaga Bay/);

    const wairoa = applyTreemarkablesDocumentHead(INFLOW_HTML, "/wairoa");
    const wairoaMain = mainOf(wairoa);
    assert.match(wairoa, /<h1>Arborist Wairoa<\/h1>/);
    assert.match(wairoaMain, /Wairoa District Council/);
    assert.match(wairoaMain, /href="\/tree-removal"/);
    assert.doesNotMatch(wairoaMain, /Tolaga Bay/);
    assert.doesNotMatch(wairoa, /aggregateRating/);

    const coast = applyTreemarkablesDocumentHead(INFLOW_HTML, "/east-coast");
    const coastMain = mainOf(coast);
    assert.match(coast, /<h1>East Coast Arborist<\/h1>/);
    assert.match(
      coast,
      /Arborist for the Tairāwhiti East Coast: tree removal, pruning, stump grinding and hedge trimming/,
    );
    assert.match(coastMain, /Tairāwhiti East Coast/);
    assert.match(coastMain, /Gisborne District Council/);
    assert.doesNotMatch(coastMain, /Wairoa District Council/);
    assert.doesNotMatch(coast, /Tolaga Bay|Tokomaru Bay|Ruatoria/);

    const coastTowns = /Tolaga Bay|Tokomaru Bay|Ruatoria/;
    const marketingRoutes = [
      "/",
      "/home",
      ...TREEMARKABLES_PUBLIC_PREFIXES,
      "/blog/hazardous-tree-removal-gisborne-5-signs-dangerous-tree",
      "/blog/why-regular-tree-pruning-protects-your-home-gisborne",
      "/blog/flying-fox-branch-lowering-gisborne",
      "/blog/dry-summer-tree-stress-gisborne",
      "/mulch",
      "/mulch/thanks",
    ];
    for (const urlPath of marketingRoutes) {
      const html = applyTreemarkablesDocumentHead(INFLOW_HTML, urlPath);
      assert.doesNotMatch(html, coastTowns, urlPath);
    }

    const stump = applyTreemarkablesDocumentHead(INFLOW_HTML, "/stump-grinding");
    assert.match(stump, /<title>Stump Grinding Gisborne \| Stump Removal &amp; Free Quotes<\/title>/);
    assert.match(stump, /<h1>Stump Grinding &amp; Stump Removal Gisborne<\/h1>/);
    assert.match(stump, /Stump grinding, stump removal and stump grinder work in Gisborne/);
    assert.match(stump, /Whataupoko/);
    assert.match(stump, /Patutahi/);
    assert.match(stump, /Stump grinding vs stump removal/);
    assert.match(stump, /How deep do you grind a stump\?/);
    assert.match(stump, /underground utilities and pipes/);
    assert.match(stump, /can the mulch be reused/);
    assert.doesNotMatch(stump, /hire/i);
    const stumpMain = stump.slice(stump.indexOf("<main>"), stump.indexOf("</main>"));
    assert.doesNotMatch(stumpMain, /\$\d{2,}/);
    assert.doesNotMatch(stumpMain, /What affects the cost of stump grinding in Gisborne/);

    const pruning = applyTreemarkablesDocumentHead(INFLOW_HTML, "/tree-pruning");
    assert.match(pruning, /<title>Tree Pruning Gisborne \| Qualified, Insured Arborists<\/title>/);
    assert.match(pruning, /<h1>Tree Pruning &amp; Tree Trimming in Gisborne<\/h1>/);
    assert.match(pruning, /tree trimming/i);
    assert.match(pruning, /crown thinning/i);
    assert.match(pruning, /Pruning vs removal/);
    assert.match(pruning, /Whataupoko/);
    assert.match(pruning, /Patutahi/);
    assert.match(pruning, /FAQPage/);
    assert.match(pruning, /"@type":"Service"/);
    assert.match(pruning, /<a href="\/tree-removal">tree removal Gisborne<\/a>/);
    assert.match(pruning, /<a href="\/hedge-trimming">hedge trimming Gisborne<\/a>/);
    assert.match(pruning, /<a href="\/blog\/why-regular-tree-pruning-protects-your-home-gisborne">/);
    assert.match(pruning, /When is the best time to prune trees in Gisborne\?/);
    assert.doesNotMatch(pruning, /aggregateRating/);
    const pruningMain = pruning.slice(pruning.indexOf("<main>"), pruning.indexOf("</main>"));
    assert.doesNotMatch(pruningMain, /\$\d{2,}/);

    const hedge = applyTreemarkablesDocumentHead(INFLOW_HTML, "/hedge-trimming");
    assert.match(hedge, /<title>Hedge Trimming Gisborne \| Hedge Cutting &amp; Shelterbelts<\/title>/);
    assert.match(hedge, /<h1>Hedge Trimming &amp; Hedge Cutting in Gisborne<\/h1>/);
    assert.match(hedge, /FAQPage/);
    assert.match(hedge, /<a href="\/tree-pruning">tree pruning<\/a>/);
    assert.match(hedge, /<a href="\/stump-grinding">stump grinding Gisborne<\/a>/);
    assert.match(hedge, /<a href="\/contact">contact<\/a>/);
    assert.match(hedge, /Whataupoko/);
    assert.match(hedge, /griselinia/);
    assert.match(hedge, /shelterbelt/);
    assert.match(hedge, /What affects the cost of hedge trimming in Gisborne/);
    assert.match(hedge, /Can you reduce an overgrown boundary hedge\?/);
    assert.doesNotMatch(hedge, /Are you insured and qualified\?/);
    assert.match(hedge, /027 216 6882/);
    assert.doesNotMatch(hedge, /Opening Inflow/);

    const summer = applyTreemarkablesDocumentHead(INFLOW_HTML, "/summer-offer");
    assert.doesNotMatch(summer, /Win up to \$1000/);
    assert.doesNotMatch(summer, /id="tm-prerender"/);

    const sitemap = fs.readFileSync(path.resolve("sitemap.xml"), "utf8");
    for (const urlPath of ["/emergency-tree-removal", "/wairoa", "/east-coast"]) {
      assert.match(sitemap, new RegExp(`https://www\\.treemarkables\\.co\\.nz${urlPath}<`));
    }
    const robots = fs.readFileSync(path.resolve("robots.txt"), "utf8");
    assert.match(robots, /Allow: \/emergency-tree-removal\$/);
    assert.match(robots, /Allow: \/wairoa\$/);
    assert.match(robots, /Allow: \/east-coast\$/);
  });

  it("returns 404 for unknown marketing URLs and 301s the expired offer", async () => {
    const missing = await run("GET", "/this-page-is-not-real", "www.treemarkables.co.nz");
    assert.equal(missing.next, false);
    assert.equal(missing.status, 404);
    assert.match(missing.headers["x-robots-tag"] || "", /noindex/);
    assert.match(missing.body, /name="robots" content="noindex, follow"/);
    assert.match(missing.body, /<h1>Page not found<\/h1>/);
    assert.doesNotMatch(missing.body, /Opening Inflow/);
    assert.doesNotMatch(missing.body, /id="root"/);

    const unknownPost = await run("GET", "/blog/not-a-real-post", "www.treemarkables.co.nz");
    assert.equal(unknownPost.status, 404);

    const offer = await run("GET", "/summer-offer?utm=old", "www.treemarkables.co.nz");
    assert.equal(offer.status, 301);
    assert.equal(offer.location, "https://www.treemarkables.co.nz/contact?utm=old");

    const dispatch = await run("GET", "/dispatch", "www.treemarkables.co.nz");
    assert.equal(dispatch.next, true);

    const login = await run("GET", "/login", "www.treemarkables.co.nz");
    assert.equal(login.next, true);

    const jobs = await run("GET", "/jobs/job-123", "www.treemarkables.co.nz");
    assert.equal(jobs.next, true);

    const appUnknown = await run("GET", "/this-page-is-not-real", "app.inflowapp.co.nz");
    assert.equal(appUnknown.next, true);

    const legacyUnknown = await run("GET", "/not-a-page", "app.treemarkables.co.nz");
    assert.equal(legacyUnknown.next, true);
  });

  it("serves Ads quote variants as 200 noindex pages and leaves the controls indexable", async () => {
    const quotePaths = [
      "/tree-pruning-quote",
      "/tree-removal-quote",
      "/stump-grinding-quote",
      "/hedge-trimming-quote",
    ];
    for (const urlPath of quotePaths) {
      const served = await run("GET", urlPath, "www.treemarkables.co.nz");
      assert.equal(served.next, true, urlPath);
      const html = applyTreemarkablesDocumentHead(INFLOW_HTML, urlPath);
      assert.match(html, /name="robots" content="noindex, nofollow"/, urlPath);
      assert.match(html, /id="tm-prerender"/, urlPath);
      assert.doesNotMatch(html, /Inflow/, urlPath);
      assert.doesNotMatch(html, /aggregateRating/, urlPath);
    }

    const control = applyTreemarkablesDocumentHead(INFLOW_HTML, "/tree-pruning");
    assert.match(control, /name="robots" content="index, follow"/);
    assert.match(control, /<h1>Tree Pruning &amp; Tree Trimming in Gisborne<\/h1>/);

    const sitemap = fs.readFileSync(path.resolve("sitemap.xml"), "utf8");
    for (const urlPath of quotePaths) {
      assert.doesNotMatch(sitemap, new RegExp(urlPath));
    }
  });

  it("puts service copy and one business entity in the first HTML byte", () => {
    const html = fs.readFileSync(path.resolve("client/index.html"), "utf8");
    const mainWords = (page: string) => {
      const start = page.indexOf("<main>");
      const end = page.indexOf("</main>");
      const text = page
        .slice(start, end)
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
      return text ? text.split(" ").length : 0;
    };
    const blocks = (page: string) => {
      const found: Array<Record<string, unknown>> = [];
      const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(page))) found.push(JSON.parse(match[1]) as Record<string, unknown>);
      return found;
    };
    const typesOf = (node: Record<string, unknown>) => {
      const value = node["@type"];
      return Array.isArray(value) ? value.map(String) : [String(value)];
    };

    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.ok(mainWords(home) >= 250, `homepage main words ${mainWords(home)}`);
    assert.match(home, /How much does it cost to remove a tree\?/);
    assert.match(home, /Where are you based, and where do you work\?/);
    assert.match(home, /FAQPage/);
    assert.match(home, /rel="canonical" href="https:\/\/www\.treemarkables\.co\.nz\/"/);

    const pruningPage = applyTreemarkablesDocumentHead(html, "/tree-pruning");
    assert.ok(mainWords(pruningPage) >= 400, `pruning main words ${mainWords(pruningPage)}`);
    assert.match(pruningPage, /Who prunes the trees\?/);
    assert.match(pruningPage, /What affects the cost of tree pruning in Gisborne\?/);
    assert.match(pruningPage, /When is the best time to prune trees in Gisborne\?/);
    assert.match(pruningPage, /Can crown thinning help a tree in Gisborne's coastal winds\?/);
    assert.match(pruningPage, /Is cleanup included, and can the mulch stay\?/);
    assert.match(pruningPage, /Can you prune a tree instead of removing it\?/);
    assert.match(pruningPage, /"@type":"Service"/);
    assert.match(pruningPage, /FAQPage/);
    assert.match(pruningPage, /Whataupoko/);
    const homePruningLinks = applyTreemarkablesDocumentHead(html, "/");
    assert.match(homePruningLinks, /<a href="\/tree-pruning">tree pruning Gisborne<\/a>/);
    const blogPruning = applyTreemarkablesDocumentHead(html, "/blog/why-regular-tree-pruning-protects-your-home-gisborne");
    assert.match(blogPruning, /<a href="\/tree-pruning">tree pruning Gisborne<\/a>/);

    const stump = applyTreemarkablesDocumentHead(html, "/stump-grinding");
    assert.ok(mainWords(stump) >= 400, `stump main words ${mainWords(stump)}`);
    assert.match(stump, /Who grinds the stumps\?/);
    assert.match(stump, /What affects the cost of stump grinding\?/);
    assert.match(stump, /How does stump grinding work\?/);
    assert.match(stump, /What is the difference between stump grinding and stump removal\?/);
    assert.match(stump, /How deep do you grind a stump\?/);
    assert.match(stump, /What about underground utilities and pipes\?/);
    assert.match(stump, /Do you clean up, and can the mulch be reused\?/);
    assert.match(stump, /"@type":"Service"/);
    assert.match(stump, /FAQPage/);
    assert.doesNotMatch(stump, /hire/i);
    assert.match(stump, /Whataupoko/);
    const homeLinks = applyTreemarkablesDocumentHead(html, "/");
    assert.match(homeLinks, /<a href="\/stump-grinding">stump grinding Gisborne<\/a>/);
    const mulchLinks = applyTreemarkablesDocumentHead(html, "/mulch");
    assert.match(mulchLinks, /<a href="\/stump-grinding">stump grinding Gisborne<\/a>/);

    for (const urlPath of ["/", "/tree-removal", "/tree-pruning", "/hedge-trimming", "/stump-grinding"]) {
      const page = applyTreemarkablesDocumentHead(html, urlPath);
      const data = blocks(page);
      const businesses = data.filter((node) => typesOf(node).includes("LocalBusiness"));
      assert.equal(businesses.length, 1, urlPath);
      const business = businesses[0];
      assert.deepEqual(typesOf(business), ["LocalBusiness", "ProfessionalService"]);
      assert.equal(business["@id"], "https://www.treemarkables.co.nz/#business");
      const address = business.address as Record<string, string>;
      assert.equal(address.streetAddress, "260 Cochrane Street, Elgin");
      assert.equal(address.addressLocality, "Gisborne");
      assert.equal(address.postalCode, "4010");
      const geo = business.geo as Record<string, number>;
      assert.equal(geo.latitude, -38.657133);
      assert.equal(geo.longitude, 177.9878278);
      assert.equal(business.telephone, "+64 27 216 6882");
      const areas = business.areaServed as Array<Record<string, string>>;
      assert.ok(areas.some((area) => area.name === "Gisborne"));
      const hours = business.openingHoursSpecification as Array<Record<string, unknown>>;
      assert.equal(hours[0].opens, "06:00");
      assert.equal(hours[0].closes, "18:00");
      assert.match(page, /6:00am to 6:00pm, seven days/);
      assert.match(page, /Emergency tree removal is 24\/7/);
      assert.doesNotMatch(page, /7:00am/);
      assert.equal(JSON.stringify(data).includes("aggregateRating"), false);
      assert.match(page, new RegExp(`rel="canonical" href="https://www\\.treemarkables\\.co\\.nz${urlPath === "/" ? "/" : urlPath}"`));

      const faq = data.find((node) => node["@type"] === "FAQPage");
      assert.ok(faq, urlPath);
      const questions = (faq.mainEntity as Array<Record<string, string>>).map((item) => item.name);
      const visible = [...page.matchAll(/<h3>([^<]*)<\/h3>/g)].map((item) => item[1]);
      assert.deepEqual(visible, questions, urlPath);

      if (urlPath !== "/") {
        const service = data.find((node) => node["@type"] === "Service");
        assert.ok(service, urlPath);
        assert.deepEqual(service.provider, { "@id": "https://www.treemarkables.co.nz/#business" });
        const served = service.areaServed as Record<string, string>;
        assert.equal(served.name, "Gisborne");
      }
    }
  });

  it("is a no-op on Inflow and legacy app hosts", async () => {
    for (const host of ["app.inflowapp.co.nz", "www.inflowapp.co.nz", "app.treemarkables.co.nz", "localhost"]) {
      const result = await run("GET", "/", host);
      assert.equal(result.next, true, host);
      assert.equal(result.body, "");
    }
  });

  it("does not 301 app paths on www (must not reintroduce PR #516)", async () => {
    for (const urlPath of ["/", "/login", "/dispatch", "/tree-removal"]) {
      const result = await run("GET", urlPath, "www.treemarkables.co.nz");
      assert.equal(result.next, true, urlPath);
      assert.equal(result.location, undefined, urlPath);
      assert.notEqual(result.status, 301, urlPath);
    }
  });

  it("serves a Treemarkables manifest on Treemarkables hosts only", async () => {
    const tm = await run("GET", "/manifest.json", "www.treemarkables.co.nz");
    assert.equal(tm.next, false);
    assert.equal(tm.status, 200);
    const parsed = JSON.parse(tm.body) as typeof TREEMARKABLES_WEB_MANIFEST;
    assert.equal(parsed.name, "Treemarkables");
    assert.equal(parsed.short_name, "Treemarkables");
    assert.equal(parsed.start_url, "/");
    assert.ok(parsed.icons.every((icon) => icon.src.includes("treemarkables")));
    assert.equal(tm.headers["content-type"], "application/manifest+json; charset=utf-8");

    const inflow = await run("GET", "/manifest.json", "app.inflowapp.co.nz");
    assert.equal(inflow.next, true);
  });

  it("404s Inflow brand icons on Treemarkables hosts", async () => {
    const tm = await run("GET", "/inflow-icon-192.png?v=8", "www.treemarkables.co.nz");
    assert.equal(tm.next, false);
    assert.equal(tm.status, 404);
    assert.doesNotMatch(tm.body.toLowerCase(), /inflow/);

    const inflow = await run("GET", "/inflow-icon-192.png", "www.inflowapp.co.nz");
    assert.equal(inflow.next, true);
  });

  it("does not rewrite diary JSON that embeds an Apple Mail html document", async () => {
    const diaryJson = JSON.stringify({
      success: true,
      data: [
        {
          id: "entry-reply",
          entryType: "email",
          title: "Email reply: Re: Booking",
          description: "Hi there",
          content:
            '<html class="apple-mail-supports-explicit-dark-mode"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body>See you Friday.</body></html>',
        },
      ],
    });
    assert.ok(diaryJson.toLowerCase().indexOf("<html") < 512);

    const mw = createTreemarkablesDocumentBrandMiddleware();
    const result = await new Promise<RunResult>((resolve) => {
      const headers: Record<string, string> = {};
      const req = {
        method: "GET",
        path: "/api/jobs/job-1/diary",
        originalUrl: "/api/jobs/job-1/diary?limit=100",
        hostname: "app.inflowapp.co.nz",
        headers: { host: "app.inflowapp.co.nz", "x-forwarded-host": "www.treemarkables.co.nz" },
      };
      const res = {
        statusCode: 200,
        headersSent: false,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        setHeader(name: string, value: string) {
          headers[name.toLowerCase()] = value;
          this.headersSent = true;
        },
        type() {
          return this;
        },
        send(body: string) {
          resolve({ next: false, status: this.statusCode, headers, body });
          return this;
        },
        sendFile() {
          return this;
        },
        end(chunk?: string) {
          resolve({ next: false, status: this.statusCode, headers, body: chunk ?? "" });
          return this;
        },
      };
      mw(req as never, res as never, () => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.send(diaryJson);
      });
    });

    assert.equal(result.body, diaryJson);
    assert.equal(JSON.parse(result.body).data[0].content.includes("<html"), true);
    assert.equal(result.headers["content-type"], "application/json; charset=utf-8");
    assert.doesNotMatch(result.body, /treemarkables-document-brand/);
  });

  it("does not treat JSON that merely contains an html tag as a document", async () => {
    const json = JSON.stringify({
      note: '<html><head></head><body>embedded</body></html>',
    });
    const result = await run("GET", "/dispatch", "www.treemarkables.co.nz", json);
    assert.equal(result.body, json);
    assert.equal(JSON.parse(result.body).note.includes("<html"), true);
    assert.equal(result.headers["content-type"], undefined);
  });

  it("still brands an html document that has leading whitespace", async () => {
    const result = await run("GET", "/", "www.treemarkables.co.nz", `\n${INFLOW_HTML}`);
    assert.match(result.body, /<title>Arborist Gisborne/);
    assert.doesNotMatch(result.body, /<title>Inflow<\/title>/);
  });

  it("rewrites HTML sent via res.end on a Treemarkables host", async () => {
    const result = await run("GET", "/", "www.treemarkables.co.nz", INFLOW_HTML);
    assert.equal(result.next, false);
    assert.match(result.body, /<title>Arborist Gisborne/);
    assert.doesNotMatch(result.body, /<title>Inflow<\/title>/);
    assert.match(result.body, /canonical/);
  });

  it("honours X-Forwarded-Host from the DigitalOcean / Cloudflare edge", async () => {
    const mw = createTreemarkablesDocumentBrandMiddleware();
    const result = await new Promise<RunResult>((resolve) => {
      const headers: Record<string, string> = {};
      const req = {
        method: "GET",
        path: "/manifest.json",
        originalUrl: "/manifest.json",
        hostname: "localhost",
        headers: { host: "localhost:5000", "x-forwarded-host": "www.treemarkables.co.nz" },
      };
      const res = {
        statusCode: 200,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        setHeader(name: string, value: string) {
          headers[name.toLowerCase()] = value;
        },
        type() {
          return this;
        },
        send(body: string) {
          resolve({ next: false, status: this.statusCode, headers, body });
          return this;
        },
        sendFile() {
          return this;
        },
        end() {
          resolve({ next: false, status: this.statusCode, headers, body: "" });
          return this;
        },
      };
      mw(req as never, res as never, () => {
        resolve({ next: true, status: 0, headers, body: "" });
      });
    });
    assert.equal(result.next, false);
    assert.equal(JSON.parse(result.body).name, "Treemarkables");
  });

  it("rewrites the real client/index.html and keeps the React mount", () => {
    const html = fs.readFileSync(path.resolve("client/index.html"), "utf8");
    const branded = applyTreemarkablesDocumentHead(html, "/");
    assert.match(branded, /<title>Arborist Gisborne/);
    assert.match(branded, /<h1>Qualified Arborists in Gisborne<\/h1>/);
    assert.match(branded, /027 216 6882/);
    assert.match(branded, /260 Cochrane Street, Elgin, Gisborne 4010/);
    assert.match(branded, /gtag\('config', 'AW-607851664'\)/);
    assert.match(branded, /fbq\('init', '1982874188880996'\)/);
    assert.match(branded, /phone_click/);
    assert.doesNotMatch(branded, /Stanley Road/);
    assert.doesNotMatch(branded, /Awapuni Road/);
    assert.match(branded, /"postalCode":"4010"/);
    assert.match(branded, /"@type":\["LocalBusiness","ProfessionalService"\]/);
    assert.doesNotMatch(branded, /aggregateRating/);
    assert.doesNotMatch(branded, /<p class="boot-title">Opening Inflow<\/p>/);
    assert.doesNotMatch(branded, /id="inflow-boot"/);
    assert.match(branded, /<div id="root"><\/div>/);
    assert.match(branded, /src="\/src\/main\.tsx"/);
    assert.doesNotMatch(branded, /inflow-icon/);
    assert.doesNotMatch(branded, /<title>Inflow<\/title>/);
    const twice = applyTreemarkablesDocumentHead(branded, "/");
    assert.equal(twice, branded);

    const dispatch = applyTreemarkablesDocumentHead(html, "/dispatch");
    assert.match(dispatch, /<div id="root"><\/div>/);
    assert.match(dispatch, /<p class="boot-title">Opening Inflow<\/p>/);
    assert.doesNotMatch(dispatch, /application\/ld\+json/);
    assert.doesNotMatch(dispatch, /id="tm-prerender"/);
    assert.doesNotMatch(dispatch, /gtag\('config', 'AW-/);
    assert.doesNotMatch(dispatch, /fbq\('init'/);
  });

  it("rewrites index.html sendFile on a Treemarkables host", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tm-brand-"));
    const indexPath = path.join(dir, "index.html");
    fs.writeFileSync(indexPath, INFLOW_HTML);
    try {
      const result = await run("GET", "/", "treemarkables.co.nz", undefined, indexPath);
      assert.match(result.body, new RegExp(TREEMARKABLES_CANONICAL_ORIGIN.replace(/[.]/g, "\\.")));
      assert.match(result.body, /Treemarkables/);
      assert.doesNotMatch(result.body, /inflow-icon/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

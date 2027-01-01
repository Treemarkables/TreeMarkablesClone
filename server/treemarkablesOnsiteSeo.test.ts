import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { applyInflowAppShell, applyTreemarkablesDocumentHead } from "./treemarkablesDocumentBrand.ts";
import { MARKETING_REVIEW_CLAIM } from "@shared/treemarkablesPageCopy.ts";

const html = fs.readFileSync(path.resolve("client/index.html"), "utf8");

describe("on-site SEO fixes", () => {
  it("keeps the marketing GA4 tag off the app shell and off app routes", () => {
    assert.equal(html.includes("G-VK3PPB6SFW"), false);
    const home = applyTreemarkablesDocumentHead(html, "/");
    const removal = applyTreemarkablesDocumentHead(html, "/tree-removal");
    const dispatch = applyTreemarkablesDocumentHead(html, "/dispatch");
    const schedule = applyTreemarkablesDocumentHead(html, "/staff-schedule");
    const app = applyInflowAppShell(html);
    assert.match(home, /G-VK3PPB6SFW/);
    assert.match(removal, /G-VK3PPB6SFW/);
    assert.equal(dispatch.includes("G-VK3PPB6SFW"), false);
    assert.equal(schedule.includes("G-VK3PPB6SFW"), false);
    assert.equal(app.includes("G-VK3PPB6SFW"), false);
    assert.match(app, /inflow-app/);
  });

  it("keeps the Meta Pixel on marketing HTML and off app routes", () => {
    assert.equal(html.includes("1982874188880996"), false);
    const home = applyTreemarkablesDocumentHead(html, "/");
    const removal = applyTreemarkablesDocumentHead(html, "/tree-removal");
    const contact = applyTreemarkablesDocumentHead(html, "/contact");
    const dispatch = applyTreemarkablesDocumentHead(html, "/dispatch");
    const schedule = applyTreemarkablesDocumentHead(html, "/staff-schedule");
    const app = applyInflowAppShell(html);
    assert.match(home, /fbq\('init', '1982874188880996'\)/);
    assert.match(home, /fbq\('track', 'PageView'\)/);
    assert.match(removal, /1982874188880996/);
    assert.match(contact, /connect\.facebook\.net/);
    assert.equal(dispatch.includes("1982874188880996"), false);
    assert.equal(schedule.includes("1982874188880996"), false);
    assert.equal(app.includes("1982874188880996"), false);
  });

  it("puts a hero image and the FAQ in the first HTML byte", () => {
    for (const urlPath of ["/", "/tree-removal", "/tree-pruning", "/stump-grinding", "/hedge-trimming", "/selling-your-home-tree-work"]) {
      const page = applyTreemarkablesDocumentHead(html, urlPath);
      assert.match(page, /<img /, urlPath);
      assert.match(page, /type="image\/avif"/, urlPath);
      assert.match(page, /FAQPage/, urlPath);
    }
    const contact = applyTreemarkablesDocumentHead(html, "/contact");
    assert.match(contact, /FAQPage/);
    assert.match(contact, /How do I get a quote\?/);
    assert.match(contact, /26 Cochrane Street/);
    assert.match(contact, /tree removal Gisborne/);
    assert.match(contact, /href="\/mulch"/);
  });

  it("makes stump grinding the page for removal, depth and coverage, without a made-up price", () => {
    const page = applyTreemarkablesDocumentHead(html, "/stump-grinding");
    assert.match(page, /<h1>Stump Grinding &amp; Stump Removal Gisborne<\/h1>/);
    assert.match(page, /<title>Stump Grinding Gisborne \| Stump Removal &amp; Free Quotes/);
    assert.match(page, /stump grinder in Gisborne/i);
    assert.match(page, /Stump grinding vs stump removal/);
    assert.match(page, /Whataupoko/);
    assert.match(page, /Patutahi/);
    assert.match(page, /How deep do you grind a stump\?/);
    assert.match(page, /underground utilities and pipes/);
    assert.match(page, /can the mulch be reused/);
    const main = page.slice(page.indexOf("<main>"), page.indexOf("</main>"));
    assert.doesNotMatch(main, /\$\d{2,}/);
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /<a href="\/stump-grinding">stump grinding Gisborne<\/a>/);
    const mulch = applyTreemarkablesDocumentHead(html, "/mulch");
    assert.match(mulch, /<a href="\/stump-grinding">stump grinding Gisborne<\/a>/);
  });

  it("makes hedge trimming the page for cutting, shelterbelts and cost, without a made-up price", () => {
    const page = applyTreemarkablesDocumentHead(html, "/hedge-trimming");
    assert.match(page, /<h1>Hedge Trimming &amp; Hedge Cutting in Gisborne<\/h1>/);
    assert.match(page, /<title>Hedge Trimming Gisborne \| Hedge Cutting &amp; Shelterbelts/);
    assert.match(page, /hedge cutting/i);
    assert.match(page, /shelterbelt/i);
    assert.match(page, /overgrown hedge reduction/i);
    assert.match(page, /What affects the cost of hedge trimming in Gisborne/);
    assert.match(page, /There is no price list on this page/);
    const main = page.slice(page.indexOf("<main>"), page.indexOf("</main>"));
    assert.doesNotMatch(main, /\$\d{2,}/);
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /<a href="\/hedge-trimming">hedge trimming Gisborne<\/a>/);
    const pruning = applyTreemarkablesDocumentHead(html, "/tree-pruning");
    assert.match(pruning, /<a href="\/hedge-trimming">hedge trimming Gisborne<\/a>/);
  });

  it("makes tree pruning the page for trimming, thinning and cost, without a made-up price", () => {
    const page = applyTreemarkablesDocumentHead(html, "/tree-pruning");
    assert.match(page, /<h1>Tree Pruning &amp; Tree Trimming in Gisborne<\/h1>/);
    assert.match(page, /<title>Tree Pruning Gisborne \| Qualified, Insured Arborists/);
    assert.match(page, /tree trimming Gisborne/i);
    assert.match(page, /arborist pruning/i);
    assert.match(page, /crown thinning/i);
    assert.match(page, /deadwooding/i);
    assert.match(page, /Pruning vs removal/);
    assert.match(page, /Whataupoko/);
    assert.match(page, /Patutahi/);
    assert.match(page, /Wainui Beach/);
    assert.match(page, /When is the best time to prune trees in Gisborne\?/);
    assert.match(page, /coastal winds/);
    assert.match(page, /protected or notable trees/);
    assert.match(page, /can the mulch stay/);
    assert.match(page, /What affects the cost of tree pruning in Gisborne/);
    assert.match(page, /There is no price list on this page/);
    const main = page.slice(page.indexOf("<main>"), page.indexOf("</main>"));
    assert.doesNotMatch(main, /\$\d{2,}/);
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /<a href="\/tree-pruning">tree pruning Gisborne<\/a>/);
    const blog = applyTreemarkablesDocumentHead(html, "/blog/why-regular-tree-pruning-protects-your-home-gisborne");
    assert.match(blog, /<a href="\/tree-pruning">tree pruning Gisborne<\/a>/);
  });

  it("makes tree removal the page for cutting, lopping and cost, without a made-up price", () => {
    const page = applyTreemarkablesDocumentHead(html, "/tree-removal");
    assert.match(page, /<h1>Tree Removal in Gisborne<\/h1>/);
    assert.match(page, /<title>Tree Removal Gisborne \| Qualified, Insured Arborists/);
    assert.match(page, /tree surgeon/i);
    assert.match(page, /tree cutting/);
    assert.match(page, /tree lopping/);
    assert.match(page, /What affects the cost of tree removal in Gisborne/);
    assert.match(page, /There is no price list on this page/);
    assert.match(page, /Firstlight Network/);
    assert.match(page, /resource consent/);
    assert.match(page, /tight Gisborne section/i);
    assert.match(page, /stump grinding/i);
    const main = page.slice(page.indexOf("<main>"), page.indexOf("</main>"));
    assert.doesNotMatch(main, /\$\d{2,}/);
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /tree surgeons/);
    assert.match(home, /tree services/i);
    assert.match(home, /<a href="\/tree-removal">tree removal Gisborne<\/a>/);
    assert.match(home, /<a href="\/mulch">/);
    const pruning = applyTreemarkablesDocumentHead(html, "/tree-pruning");
    assert.match(pruning, /<a href="\/tree-removal">tree removal Gisborne<\/a>/);
    const stump = applyTreemarkablesDocumentHead(html, "/stump-grinding");
    assert.match(stump, /<a href="\/tree-removal">tree removal Gisborne<\/a>/);
  });

  it("makes the pre-sale page the place for sourced selling advice, without a made-up price lift", () => {
    const page = applyTreemarkablesDocumentHead(html, "/selling-your-home-tree-work");
    assert.match(page, /<h1>Tree work before you sell your Gisborne home<\/h1>/);
    assert.match(page, /<title>Tree Work Before Selling \| Gisborne Homes<\/title>/);
    assert.match(page, /217 percent/);
    assert.match(page, /104 percent/);
    assert.match(page, /87 percent/);
    assert.match(page, /5\.5 percent/);
    assert.match(page, /11\.4 percent/);
    assert.match(page, /12\.7 percent/);
    assert.match(page, /3\.5%-4\.5%/);
    assert.match(page, /1\.16%/);
    assert.match(page, /2\.96%/);
    assert.match(page, /3\.73%/);
    assert.match(page, /17\.4%/);
    assert.match(page, /United States/);
    assert.match(page, /Australia/);
    assert.match(page, /\$620,750/);
    assert.match(page, /days to sell were 51/);
    assert.match(page, /9\.11 percent/);
    assert.match(page, /not a promise|None of those figures is a promise|not a Gisborne/i);
    assert.match(page, /Settled\.govt\.nz/);
    assert.match(page, /General Residential Zone/);
    assert.match(page, /2 to 4 weeks/);
    assert.match(page, /FAQPage/);
    assert.match(page, /"@type":"Service"/);
    assert.match(page, /href="https:\/\/www\.reinz\.co\.nz/);
    assert.match(page, /href="https:\/\/www\.nar\.realtor\/sites\/default\/files\/documents\/2023-03-remodeling-impact-outdoor-features-03-17-2023\.pdf"[^>]*rel="noopener noreferrer"/);
    assert.match(page, /NAR\/NALP 2023 outdoor features report/);
    assert.match(page, /UTS Sydney street tree study/);
    assert.match(page, /Plant Value Report/);
    assert.doesNotMatch(page, /aggregateRating/);
    assert.doesNotMatch(page, /up to an extra 10%/);
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /<a href="\/selling-your-home-tree-work">tree work before selling<\/a>/);
  });

  it("uses one review claim and does not publish a count", () => {
    assert.equal(MARKETING_REVIEW_CLAIM, "5-star rated on Google");
    const home = applyTreemarkablesDocumentHead(html, "/");
    assert.match(home, /5-star rated on Google/);
    assert.doesNotMatch(home, /130\+/);
    assert.doesNotMatch(home, /90\+/);
    assert.doesNotMatch(home, /55 Google/);
  });
});

/**
 * Run: node --experimental-strip-types --test shared/videoJobDescription.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  appendMissingWatchLines,
  applyJobVideoLinks,
  applyVideoLinkToDescription,
  descriptionWithoutWatchLines,
  missingWatchLines,
  videoWalkthroughLine,
  watchUrlForVideo,
} from "./videoJobDescription.ts";

const APP = "https://app.inflowapp.co.nz";
const VIDEO_A = "11111111-1111-4111-8111-111111111111";
const VIDEO_B = "22222222-2222-4222-8222-222222222222";
const LINE_A = videoWalkthroughLine(APP, VIDEO_A);
const URL_A = watchUrlForVideo(APP, VIDEO_A);

describe("job description video links", () => {
  it("appends a customer watch URL without replacing existing text", () => {
    const next = applyVideoLinkToDescription("Fell the gum.", URL_A, LINE_A, true);
    assert.equal(next, `Fell the gum.\n\n${LINE_A}`);
  });

  it("uses the link line alone when the description was empty", () => {
    assert.equal(applyVideoLinkToDescription("", URL_A, LINE_A, true), LINE_A);
    assert.equal(applyVideoLinkToDescription(null, URL_A, LINE_A, true), LINE_A);
  });

  it("does not add a second copy of the same video", () => {
    const once = applyVideoLinkToDescription("Scope.", URL_A, LINE_A, true);
    const twice = applyVideoLinkToDescription(once, URL_A, LINE_A, true);
    assert.equal(twice, once);
    assert.equal(twice.split(URL_A).length - 1, 1);
  });

  it("removes the line when the video is hidden, and leaves the rest", () => {
    const withLink = `Scope of works.\n\n${LINE_A}`;
    const next = applyVideoLinkToDescription(withLink, URL_A, LINE_A, false);
    assert.equal(next, "Scope of works.");
    assert.equal(next.includes(URL_A), false);
  });

  it("still removes the line if the words around the URL were edited", () => {
    const edited = `Please watch: ${URL_A} thanks`;
    const next = applyVideoLinkToDescription(edited, URL_A, LINE_A, false);
    assert.equal(next.includes(URL_A), false);
  });

  it("keeps customer videos and drops hidden ones in one pass", () => {
    const next = applyJobVideoLinks(
      "Driveway oak.",
      [
        { id: VIDEO_A, showToCustomer: true },
        { id: VIDEO_B, showToCustomer: false },
      ],
      APP,
    );
    assert.match(next, /Driveway oak\./);
    assert.match(next, new RegExp(VIDEO_A));
    assert.equal(next.includes(VIDEO_B), false);

    const hidden = applyJobVideoLinks(
      next,
      [
        { id: VIDEO_A, showToCustomer: false },
        { id: VIDEO_B, showToCustomer: false },
      ],
      APP,
    );
    assert.equal(hidden, "Driveway oak.");
  });

  it("points at the public /watch page on the app origin", () => {
    assert.equal(URL_A, `${APP}/watch/${VIDEO_A}`);
    assert.equal(URL_A.includes("/api/"), false);
  });
});

describe("customer quote rendering", () => {
  it("appends a watch line the quote text does not already contain", () => {
    const jobDescription = `Fell the gum.\n\n${LINE_A}`;
    const shown = appendMissingWatchLines("Fell the gum.", jobDescription);
    assert.equal(shown, jobDescription);
    assert.deepEqual(missingWatchLines(shown, jobDescription), []);
  });

  it("does not duplicate a URL that the proposal section already shows", () => {
    const section = `See the walkthrough ${URL_A}`;
    assert.equal(appendMissingWatchLines(section, LINE_A), section);
  });

  it("can show only the link when the quote body is empty", () => {
    assert.equal(appendMissingWatchLines("", LINE_A), LINE_A);
  });

  it("strips watch lines without dropping the rest of the description", () => {
    assert.equal(
      descriptionWithoutWatchLines(`Scope.\n\n${LINE_A}\n\nLeave the site tidy.`),
      "Scope.\n\nLeave the site tidy.",
    );
  });
});

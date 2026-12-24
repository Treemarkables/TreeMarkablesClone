/**
 * Run: npx tsx --test shared/voicePhotoAnnotations.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  imageFractionToAnnotator,
  inferCoordScale,
  isAiAnnotationId,
  mapVisionMarksToAnnotationShapes,
  parseVisionAnnotationOutput,
  shortenClientLabel,
  validateVoiceAnnotateRequest,
  visionOutputToAnnotationShapes,
  VoiceAnnotateError,
} from "./voicePhotoAnnotations.ts";

const TINY_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

describe("shortenClientLabel", () => {
  it("keeps a short client-facing label", () => {
    assert.equal(shortenClientLabel("Crown lift 2m"), "Crown lift 2m");
  });

  it("trims a long label on a word boundary", () => {
    const shortened = shortenClientLabel("Remove the dead limb hanging over the neighbour fence");
    assert.ok(shortened.length <= 32);
    assert.match(shortened, /^Remove the dead limb/);
  });
});

describe("parseVisionAnnotationOutput", () => {
  it("reads arrows, circles, cut lines, and labels from JSON", () => {
    const marks = parseVisionAnnotationOutput({
      annotations: [
        { kind: "arrow", label: "Remove dead limb", x: 120, y: 200, x2: 340, y2: 410, color: "red" },
        { type: "highlight", text: "Protect fence", cx: 800, cy: 700, r: 90, color: "yellow" },
        { kind: "cut", label: "Crown lift 2m", points: [100, 500, 400, 520, 700, 510] },
        { kind: "label", label: "Keep clear", x: 50, y: 80 },
      ],
    });
    assert.equal(marks.length, 4);
    assert.equal(marks[0].kind, "arrow");
    assert.equal(marks[1].kind, "circle");
    assert.equal(marks[1].label, "Protect fence");
    assert.equal(marks[2].kind, "cut");
    assert.equal(marks[3].kind, "label");
  });

  it("parses a JSON string wrapped in prose", () => {
    const marks = parseVisionAnnotationOutput(
      'Here you go:\n{"annotations":[{"kind":"rect","label":"Remove limb","x":10,"y":20,"w":30,"h":40}]}\n',
    );
    assert.equal(marks.length, 1);
    assert.equal(marks[0].kind, "rect");
  });

  it("drops unknown shapes and empty payloads", () => {
    assert.deepEqual(parseVisionAnnotationOutput({ annotations: [{ kind: "star", x: 1, y: 1 }] }), []);
    assert.deepEqual(parseVisionAnnotationOutput("not json"), []);
  });
});

describe("coordinate mapping", () => {
  it("treats 0-1 values as unit fractions and 0-1000 as thousandths", () => {
    assert.equal(inferCoordScale([0.2, 0.8], 1600, 900), "unit");
    assert.equal(inferCoordScale([120, 840], 1600, 900), "thousand");
    assert.equal(inferCoordScale([1400, 800], 1600, 900), "pixel");
  });

  it("maps image y into the annotator's width-fraction space", () => {
    const point = imageFractionToAnnotator(0.5, 0.5, 1600, 900);
    assert.equal(point.x, 0.5);
    assert.equal(point.y, 0.5 * (900 / 1600));
  });

  it("maps a 0-1000 arrow onto native annotator shapes with a label", () => {
    const shapes = visionOutputToAnnotationShapes(
      {
        annotations: [
          {
            kind: "arrow",
            label: "Remove dead limb",
            x: 200,
            y: 250,
            x2: 450,
            y2: 400,
            color: "red",
          },
        ],
      },
      1600,
      900,
    );
    const arrow = shapes.find((shape) => shape.type === "arrow");
    const label = shapes.find((shape) => shape.type === "text");
    assert.ok(arrow && arrow.type === "arrow");
    assert.ok(label && label.type === "text");
    assert.equal(arrow.points[0], 0.2);
    assert.equal(arrow.points[1], 0.25 * (900 / 1600));
    assert.equal(arrow.points[2], 0.45);
    assert.equal(label.text, "Remove dead limb");
    assert.ok(isAiAnnotationId(arrow.id));
    assert.ok(isAiAnnotationId(label.id));
  });

  it("maps a unit-square circle using width for the radius", () => {
    const shapes = mapVisionMarksToAnnotationShapes(
      [
        {
          kind: "circle",
          label: "Protect fence",
          color: "#FFCC00",
          x: 0.5,
          y: 0.5,
          r: 0.1,
        },
      ],
      1000,
      1000,
    );
    const circle = shapes.find((shape) => shape.type === "circle");
    assert.ok(circle && circle.type === "circle");
    assert.equal(circle.x, 0.5);
    assert.equal(circle.y, 0.5);
    assert.equal(circle.r, 0.1);
  });
});

describe("validateVoiceAnnotateRequest", () => {
  it("accepts a spoken instruction and a JPEG data URL", () => {
    const parsed = validateVoiceAnnotateRequest({
      instruction: "  Crown lift the oak by 2 metres  ",
      imageBase64: `data:image/jpeg;base64,${TINY_JPEG}`,
      imageWidth: 1600,
      imageHeight: 900,
    });
    assert.equal(parsed.instruction, "Crown lift the oak by 2 metres");
    assert.equal(parsed.mimeType, "image/jpeg");
    assert.equal(parsed.imageWidth, 1600);
  });

  it("rejects a missing instruction, photo, or size", () => {
    assert.throws(
      () => validateVoiceAnnotateRequest({ imageBase64: TINY_JPEG, imageWidth: 10, imageHeight: 10 }),
      (error: unknown) => error instanceof VoiceAnnotateError && error.status === 400,
    );
    assert.throws(
      () => validateVoiceAnnotateRequest({ instruction: "Remove limb", imageWidth: 10, imageHeight: 10 }),
      (error: unknown) => error instanceof VoiceAnnotateError && /photo is missing/i.test(error.message),
    );
    assert.throws(
      () =>
        validateVoiceAnnotateRequest({
          instruction: "Remove limb",
          imageBase64: TINY_JPEG,
        }),
      (error: unknown) => error instanceof VoiceAnnotateError && /width and height/i.test(error.message),
    );
  });
});

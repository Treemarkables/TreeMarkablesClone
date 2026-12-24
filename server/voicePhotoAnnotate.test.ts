/**
 * Run: npx tsx --test server/voicePhotoAnnotate.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type Express } from "express";
import type { Server } from "node:http";
import { registerVoicePhotoAnnotateRoutes } from "./voicePhotoAnnotateRoutes.ts";
import { visionOutputToAnnotationShapes } from "@shared/voicePhotoAnnotations";

const TINY_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done, reject) => {
            server.close((error) => (error ? reject(error) : done()));
          }),
      });
    });
  });
}

function appWithSession(employeeId?: string): Express {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use((req, _res, next) => {
    (req as { session?: { employeeId?: string; businessId?: string } }).session = employeeId
      ? { employeeId, businessId: "biz-test" }
      : {};
    next();
  });
  registerVoicePhotoAnnotateRoutes(app);
  return app;
}

describe("voice photo annotate endpoints", () => {
  it("rejects an unauthenticated vision request", async () => {
    const server = await listen(appWithSession());
    try {
      const res = await fetch(`${server.url}/api/photo-annotations/voice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: "Remove the dead limb",
          imageBase64: TINY_JPEG,
          imageWidth: 100,
          imageHeight: 80,
        }),
      });
      assert.equal(res.status, 401);
    } finally {
      await server.close();
    }
  });

  it("rejects a logged-in request with no instruction", async () => {
    const server = await listen(appWithSession("emp-1"));
    try {
      const res = await fetch(`${server.url}/api/photo-annotations/voice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: TINY_JPEG,
          imageWidth: 100,
          imageHeight: 80,
        }),
      });
      assert.equal(res.status, 400);
      const json = (await res.json()) as { message?: string };
      assert.match(json.message ?? "", /instruction|work to mark/i);
    } finally {
      await server.close();
    }
  });

  it("rejects a transcription request with no audio", async () => {
    const server = await listen(appWithSession("emp-1"));
    try {
      const res = await fetch(`${server.url}/api/photo-annotations/voice-transcribe`, {
        method: "POST",
      });
      assert.equal(res.status, 400);
    } finally {
      await server.close();
    }
  });
});

describe("vision output mapping", () => {
  it("turns a model payload into native arrow and text shapes", () => {
    const shapes = visionOutputToAnnotationShapes(
      JSON.stringify({
        annotations: [
          {
            kind: "arrow",
            label: "Crown lift 2m",
            color: "red",
            x: 100,
            y: 200,
            x2: 400,
            y2: 350,
          },
        ],
      }),
      1200,
      800,
    );
    assert.equal(shapes[0]?.type, "arrow");
    assert.equal(shapes[1]?.type, "text");
    if (shapes[1]?.type === "text") {
      assert.equal(shapes[1].text, "Crown lift 2m");
    }
  });
});

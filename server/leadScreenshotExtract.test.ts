/**
 * Run: npx tsx --test server/leadScreenshotExtract.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type Express } from "express";
import type { Server } from "node:http";
import {
  DEFAULT_LEAD_SCREENSHOT_MODEL,
  LEAD_SCREENSHOT_PROMPT,
  LeadScreenshotError,
  decodeScreenshotImage,
  extractLeadFromScreenshot,
  leadScreenshotModel,
  mapLeadScreenshotFailure,
  parseLeadModelOutput,
  sniffImageMime,
} from "./leadScreenshotExtract.ts";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const JULES = {
  name: "Jules Hal",
  phone: "+64 21 555 0199",
  email: "jules.hal@example.com",
  address: "12 Example Road, Gisborne",
  description: "Quote for the front hedge",
};

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, reject) => {
          server.close((error) => (error ? reject(error) : done()));
        }),
      });
    });
  });
}

function heicBytes(brand = "heic"): Buffer {
  const head = Buffer.alloc(24);
  head.writeUInt32BE(24, 0);
  head.write("ftyp", 4);
  head.write(brand, 8);
  return head;
}

describe("screenshot image bytes", () => {
  it("sniffs a PNG and does not label it as JPEG", () => {
    assert.equal(sniffImageMime(TINY_PNG), "image/png");
    const decoded = decodeScreenshotImage(TINY_PNG.toString("base64"));
    assert.equal(decoded.mime, "image/png");
    assert.ok(decoded.dataUrl.startsWith("data:image/png;base64,"));
  });

  it("sniffs a JPEG and strips a data-url prefix", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const decoded = decodeScreenshotImage(`data:image/png;base64,${jpeg.toString("base64")}`);
    assert.equal(decoded.mime, "image/jpeg");
    assert.ok(decoded.dataUrl.startsWith("data:image/jpeg;base64,"));
  });

  it("rejects HEIC with a message that names the format", () => {
    assert.equal(sniffImageMime(heicBytes("heic")), "image/heic");
    assert.equal(sniffImageMime(heicBytes("mif1")), "image/heif");
    assert.throws(
      () => decodeScreenshotImage(heicBytes("heic").toString("base64")),
      (error: unknown) => {
        assert.ok(error instanceof LeadScreenshotError);
        assert.equal(error.status, 400);
        assert.match(error.message, /HEIC/);
        return true;
      },
    );
  });

  it("rejects an oversized image before calling the model", () => {
    const huge = Buffer.alloc(15 * 1024 * 1024 + 1);
    huge[0] = 0xff;
    huge[1] = 0xd8;
    huge[2] = 0xff;
    assert.throws(
      () => decodeScreenshotImage(huge.toString("base64")),
      (error: unknown) => {
        assert.ok(error instanceof LeadScreenshotError);
        assert.equal(error.status, 413);
        assert.match(error.message, /too large/i);
        return true;
      },
    );
  });
});

describe("model output", () => {
  it("reads JSON wrapped in a code fence and keeps the header phone", () => {
    const raw = "```json\n" + JSON.stringify(JULES) + "\n```";
    assert.deepEqual(parseLeadModelOutput(raw), JULES);
  });

  it("reads JSON that follows a preamble", () => {
    const raw = `Here are the details:\n${JSON.stringify(JULES)}\nThanks.`;
    assert.equal(parseLeadModelOutput(raw).email, "jules.hal@example.com");
  });

  it("moves a header that is only a phone number out of the name field", () => {
    const extracted = parseLeadModelOutput(JSON.stringify({
      name: "+64 21 555 0199",
      phone: "",
      email: "jules.hal@example.com",
      address: "12 Example Road, Gisborne",
      description: "",
    }));
    assert.equal(extracted.phone, "+64 21 555 0199");
    assert.equal(extracted.name, "");
    assert.equal(extracted.email, "jules.hal@example.com");
  });

  it("reports an empty or unreadable model response instead of a generic failure", () => {
    assert.throws(
      () => parseLeadModelOutput(""),
      (error: unknown) => error instanceof LeadScreenshotError && /empty response/.test(error.message),
    );
    assert.throws(
      () => parseLeadModelOutput("not json at all"),
      (error: unknown) => error instanceof LeadScreenshotError && /not valid JSON/.test(error.message),
    );
  });
});

describe("provider errors", () => {
  it("uses gpt-6.2-sol unless OPENAI_MODEL_DEFAULT is set", () => {
    assert.equal(DEFAULT_LEAD_SCREENSHOT_MODEL, "gpt-6.2-sol");
    assert.equal(leadScreenshotModel({} as NodeJS.ProcessEnv), "gpt-6.2-sol");
    assert.equal(leadScreenshotModel({ OPENAI_MODEL_DEFAULT: " gpt-6-luna " } as NodeJS.ProcessEnv), "gpt-6-luna");
    assert.match(LEAD_SCREENSHOT_PROMPT, /TOP of the screen/);
    assert.match(LEAD_SCREENSHOT_PROMPT, /header number into "phone"/);
  });

  it("turns a retired-model API error into a specific message", () => {
    const error = Object.assign(new Error("The model `gpt-5` does not exist"), { status: 404 });
    const mapped = mapLeadScreenshotFailure(error);
    assert.equal(mapped.status, 503);
    assert.match(mapped.message, /gpt-5/);
    assert.equal(mapped.message.includes("Failed to extract details from screenshot"), false);
  });

  it("names a timeout instead of the generic extraction failure", () => {
    const mapped = mapLeadScreenshotFailure(Object.assign(new Error("Request timed out."), { status: 408 }));
    assert.equal(mapped.status, 504);
    assert.match(mapped.message, /too long/);
  });
});

describe("extractLeadFromScreenshot", () => {
  it("sends a PNG with its own MIME type and returns the header phone", async () => {
    let seen: { model: string; dataUrl: string; prompt: string } | undefined;
    const extracted = await extractLeadFromScreenshot({
      image: TINY_PNG.toString("base64"),
      apiKey: "test-key",
      model: leadScreenshotModel({} as NodeJS.ProcessEnv),
      complete: async (request) => {
        seen = request;
        return "```json\n" + JSON.stringify(JULES) + "\n```";
      },
    });
    assert.equal(seen?.model, "gpt-6.2-sol");
    assert.ok(seen?.dataUrl.startsWith("data:image/png;base64,"));
    assert.match(seen?.prompt ?? "", /header number/);
    assert.deepEqual(extracted, JULES);
  });

  it("does not call the model when the key is missing", async () => {
    let called = false;
    await assert.rejects(
      () => extractLeadFromScreenshot({
        image: TINY_PNG.toString("base64"),
        apiKey: "  ",
        model: "gpt-6.2-sol",
        complete: async () => {
          called = true;
          return "{}";
        },
      }),
      (error: unknown) => {
        assert.ok(error instanceof LeadScreenshotError);
        assert.match(error.message, /OPENAI_API_KEY/);
        return true;
      },
    );
    assert.equal(called, false);
  });

  it("returns the provider's reason from the HTTP handler", async () => {
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.post("/api/leads/extract-from-screenshot", async (req, res) => {
      try {
        const data = await extractLeadFromScreenshot({
          image: req.body?.image,
          apiKey: "test-key",
          model: "gpt-6.2-sol",
          complete: async () => {
            throw Object.assign(new Error("The model `gpt-5` does not exist"), { status: 404 });
          },
        });
        res.json({ success: true, data });
      } catch (error) {
        const mapped = mapLeadScreenshotFailure(error);
        res.status(mapped.status).json({ success: false, message: mapped.message });
      }
    });
    const server = await listen(app);
    try {
      const response = await fetch(`${server.url}/api/leads/extract-from-screenshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: TINY_PNG.toString("base64") }),
      });
      const body = await response.json() as { message?: string };
      assert.equal(response.status, 503);
      assert.match(body.message ?? "", /gpt-5/);
    } finally {
      await server.close();
    }
  });
});

/**
 * Run: node --experimental-strip-types --test shared/crewVoice.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretCrewCommand, type VoiceContext } from "./crewVoice.ts";

const ctx: VoiceContext = {
  staff: [
    { id: "josh", firstName: "Josh", lastName: "Lee" },
    { id: "sam", firstName: "Sam", lastName: "Ngata" },
    { id: "eli", firstName: "Eli", lastName: "Pene" },
    { id: "eli2", firstName: "Eli", lastName: "Walsh" },
  ],
  crews: [
    { id: "a", name: "Crew A" },
    { id: "b", name: "Crew B" },
  ],
  jobs: [
    { id: "j4434", jobNumber: "4434", title: "Pohutukawa removal", address: "18 Rimu St, Whataupoko" },
    { id: "j4436", jobNumber: "4436", title: "Oak prune", address: "77 Gladstone Rd, Makaraka" },
  ],
  morningMembers: [
    { employeeId: "josh", crewDayId: "a" },
    { employeeId: "sam", crewDayId: "b" },
    { employeeId: "eli", crewDayId: "b" },
  ],
};

describe("voice dispatch matching", () => {
  it("moves a person for the whole day and names both crews", () => {
    const result = interpretCrewCommand("Move Josh to Crew B today", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.action, { kind: "move", employeeId: "josh", toCrewDayId: "b", fromTime: null });
    assert.equal(result.line, "Move Josh from Crew A → Crew B for today?");
  });

  it("puts someone on a crew by first name", () => {
    const result = interpretCrewCommand("Put Sam on Crew A", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.action.kind, "move");
    if (result.action.kind !== "move") return;
    assert.equal(result.action.employeeId, "sam");
    assert.equal(result.action.toCrewDayId, "a");
    assert.equal(result.line, "Move Sam from Crew B → Crew A for today?");
  });

  it("does not guess when two people share a first name", () => {
    const result = interpretCrewCommand("Move Eli to Crew A", ctx);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.message, /full name/i);
  });

  it("does not invent a person or a crew", () => {
    const missing = interpretCrewCommand("Move Riley to Crew B", ctx);
    assert.equal(missing.ok, false);
    const crew = interpretCrewCommand("Move Josh to Crew C", ctx);
    assert.equal(crew.ok, false);
    if (crew.ok) return;
    assert.match(crew.message, /No crew called/i);
  });

  it("refuses a from-crew that the person is not on", () => {
    const result = interpretCrewCommand("Move Josh from Crew B to Crew A", ctx);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.message, /Crew A/);
  });

  it("joins the named crews at the spoken time", () => {
    const result = interpretCrewCommand("Combine Crew A and Crew B at 1pm", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.action, { kind: "join", fromCrewDayId: "a", intoCrewDayId: "b", fromTime: "13:00" });
    assert.equal(result.line, "Crew A joins Crew B from 1:00pm?");
  });

  it("asks for a time instead of assuming 1pm", () => {
    const result = interpretCrewCommand("Combine Crew A and Crew B", ctx);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.message, /1pm/);
  });

  it("runs two crews as one crew from the start of the day", () => {
    const result = interpretCrewCommand("Run as one crew today", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.action, { kind: "join", fromCrewDayId: "a", intoCrewDayId: "b", fromTime: "07:00" });
  });

  it("assigns a job number without picking a lookalike", () => {
    const result = interpretCrewCommand("Assign Job 4434 to Crew A", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.action, { kind: "assign", jobId: "j4434", crewDayId: "a", startTime: null });
    assert.match(result.line, /4434/);
    assert.match(result.line, /Crew A/);
    const partial = interpretCrewCommand("Assign job 443 to Crew A", ctx);
    assert.equal(partial.ok, false);
  });

  it("assigns by a unique job title at a spoken time", () => {
    const result = interpretCrewCommand("Assign the oak prune to Crew B at 3pm", ctx);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.action.kind, "assign");
    if (result.action.kind !== "assign") return;
    assert.equal(result.action.jobId, "j4436");
    assert.equal(result.action.startTime, "15:00");
  });
});

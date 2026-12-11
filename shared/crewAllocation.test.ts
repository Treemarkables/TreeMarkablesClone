/**
 * Run: node --experimental-strip-types --test shared/crewAllocation.test.ts
 *
 * Six people, two crews of three, Crew 1 joins Crew 2 from 1:00pm.
 * A job before the join stays with its own crew. A job after the join
 * is assigned to everyone in both crews.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assigneesAt,
  bookedHoursForCrew,
  displayCrewId,
  joinCrews,
  membersOnCrewAt,
  morningTemplate,
  movePerson,
  nextCrewName,
  parseClock,
  planJobReassignments,
  removeMerge,
  stateFromTemplate,
  suggestStart,
  unassignedStaffIds,
  type AllocationState,
  type AllocJob,
  type CrewMemberSegment,
} from "./crewAllocation.ts";

const DAY = "2026-12-14";

function segment(
  id: string,
  crewDayId: string,
  employeeId: string,
  fromTime: string | null = null,
  toTime: string | null = null,
): CrewMemberSegment {
  return { id, crewDayId, employeeId, fromTime, toTime };
}

function twoCrews(): AllocationState {
  return {
    crews: [
      { id: "c1", nzDate: DAY, name: "Crew 1", color: "#2563EB", sortOrder: 0 },
      { id: "c2", nzDate: DAY, name: "Crew 2", color: "#0D9488", sortOrder: 1 },
    ],
    members: [
      segment("m1", "c1", "ari"),
      segment("m2", "c1", "ben"),
      segment("m3", "c1", "cole"),
      segment("m4", "c2", "dana"),
      segment("m5", "c2", "eli"),
      segment("m6", "c2", "fran"),
    ],
    merges: [],
  };
}

function sorted(ids: string[]): string[] {
  return [...ids].sort();
}

describe("crews of any size", () => {
  it("allows 3+3, 2+4, a solo, and all six on one crew", () => {
    const state = twoCrews();
    assert.deepEqual(sorted(membersOnCrewAt("c1", parseClock("08:00"), state.members)), ["ari", "ben", "cole"]);
    assert.deepEqual(sorted(membersOnCrewAt("c2", parseClock("08:00"), state.members)), ["dana", "eli", "fran"]);

    const moved = movePerson(state, {
      employeeId: "cole",
      toCrewDayId: "c2",
      fromTime: null,
      idFactory: () => "m-cole",
    });
    assert.equal(moved.ok, true);
    if (!moved.ok) return;
    assert.deepEqual(sorted(membersOnCrewAt("c1", parseClock("08:00"), moved.state.members)), ["ari", "ben"]);
    assert.deepEqual(
      sorted(membersOnCrewAt("c2", parseClock("08:00"), moved.state.members)),
      ["cole", "dana", "eli", "fran"],
    );

    const everyone = stateFromTemplate(DAY, [{
      name: "Crew 1",
      color: "#2563EB",
      sortOrder: 0,
      employeeIds: ["ari", "ben", "cole", "dana", "eli", "fran"],
    }], () => "id");
    assert.equal(membersOnCrewAt(everyone.crews[0].id, parseClock("08:00"), everyone.members).length, 6);

    const solo = stateFromTemplate(DAY, [{
      name: "Crew 1",
      color: "#2563EB",
      sortOrder: 0,
      employeeIds: ["ari"],
    }], () => "solo");
    assert.deepEqual(membersOnCrewAt(solo.crews[0].id, parseClock("08:00"), solo.members), ["ari"]);
  });

  it("keeps people with no segment in the unassigned tray", () => {
    const state = twoCrews();
    assert.deepEqual(unassignedStaffIds(["ari", "ben", "sam"], state.members), ["sam"]);
  });

  it("names the next crew Crew 1, then Crew 2", () => {
    assert.equal(nextCrewName([]), "Crew 1");
    assert.equal(nextCrewName([{ name: "Crew 1" }]), "Crew 2");
    assert.equal(nextCrewName([{ name: "Crew 1" }, { name: "North" }]), "Crew 2");
  });
});

describe("Crew 1 joins Crew 2 from 1:00pm", () => {
  const before = twoCrews();
  const joined = joinCrews(before, {
    fromCrewDayId: "c1",
    intoCrewDayId: "c2",
    fromTime: "13:00",
    idFactory: () => "merge-1",
  });

  it("keeps the morning crews separate", () => {
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const morning = assigneesAt("c1", parseClock("11:00"), joined.state);
    assert.equal(morning.homeCrewId, "c1");
    assert.deepEqual(sorted(morning.employeeIds), ["ari", "ben", "cole"]);
    const other = assigneesAt("c2", parseClock("08:00"), joined.state);
    assert.deepEqual(sorted(other.employeeIds), ["dana", "eli", "fran"]);
  });

  it("assigns a job after 1:00pm to both crews, whichever row it is dropped on", () => {
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const fromDrop = assigneesAt("c1", parseClock("14:00"), joined.state);
    const intoDrop = assigneesAt("c2", parseClock("14:00"), joined.state);
    assert.equal(fromDrop.homeCrewId, "c2");
    assert.equal(intoDrop.homeCrewId, "c2");
    assert.deepEqual(sorted(fromDrop.employeeIds), ["ari", "ben", "cole", "dana", "eli", "fran"]);
    assert.deepEqual(sorted(intoDrop.employeeIds), sorted(fromDrop.employeeIds));
  });

  it("rewrites only the jobs that start at or after the join", () => {
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const jobs: AllocJob[] = [
      { id: "morning", startTime: "07:30", estimatedHours: 3, assignedEmployeeIds: ["ari", "ben", "cole"] },
      { id: "afternoon", startTime: "14:00", estimatedHours: 2, assignedEmployeeIds: ["dana", "eli", "fran"] },
      { id: "loose", startTime: null, estimatedHours: 2, assignedEmployeeIds: [] },
    ];
    const updates = planJobReassignments(before, joined.state, jobs);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].jobId, "afternoon");
    assert.deepEqual(sorted(updates[0].employeeIds), ["ari", "ben", "cole", "dana", "eli", "fran"]);

    const afternoon = { ...jobs[1], assignedEmployeeIds: updates[0].employeeIds };
    assert.equal(displayCrewId(afternoon, joined.state), "c2");
    assert.equal(displayCrewId(jobs[0], joined.state), "c1");
    assert.equal(bookedHoursForCrew("c1", [jobs[0], afternoon], joined.state), 3);
    assert.equal(bookedHoursForCrew("c2", [jobs[0], afternoon], joined.state), 2);
  });

  it("refuses a join that loops back", () => {
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const back = joinCrews(joined.state, {
      fromCrewDayId: "c2",
      intoCrewDayId: "c1",
      fromTime: "15:00",
      idFactory: () => "merge-2",
    });
    assert.equal(back.ok, false);
  });

  it("undoing the join puts the afternoon job back to Crew 2 only", () => {
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const jobs: AllocJob[] = [
      { id: "afternoon", startTime: "14:00", estimatedHours: 2, assignedEmployeeIds: ["ari", "ben", "cole", "dana", "eli", "fran"] },
    ];
    const undone = removeMerge(joined.state, "merge-1");
    const updates = planJobReassignments(joined.state, undone, jobs);
    assert.equal(updates.length, 1);
    assert.deepEqual(sorted(updates[0].employeeIds), ["dana", "eli", "fran"]);
  });
});

describe("one person changes crews from 1:00pm", () => {
  it("stays on the morning job and moves onto the afternoon job", () => {
    const before = twoCrews();
    const moved = movePerson(before, {
      employeeId: "ari",
      toCrewDayId: "c2",
      fromTime: "13:00",
      idFactory: () => "ari-pm",
    });
    assert.equal(moved.ok, true);
    if (!moved.ok) return;

    assert.deepEqual(sorted(membersOnCrewAt("c1", parseClock("08:00"), moved.state.members)), ["ari", "ben", "cole"]);
    assert.deepEqual(sorted(membersOnCrewAt("c1", parseClock("14:00"), moved.state.members)), ["ben", "cole"]);
    assert.deepEqual(sorted(membersOnCrewAt("c2", parseClock("14:00"), moved.state.members)), ["ari", "dana", "eli", "fran"]);

    const jobs: AllocJob[] = [
      { id: "am", startTime: "07:30", estimatedHours: 3, assignedEmployeeIds: ["ari", "ben", "cole"] },
      { id: "c1-pm", startTime: "14:00", estimatedHours: 2, assignedEmployeeIds: ["ari", "ben", "cole"] },
      { id: "c2-pm", startTime: "14:00", estimatedHours: 2, assignedEmployeeIds: ["dana", "eli", "fran"] },
    ];
    const updates = planJobReassignments(before, moved.state, jobs);
    const byId = new Map(updates.map((update) => [update.jobId, sorted(update.employeeIds)]));
    assert.equal(byId.has("am"), false);
    assert.deepEqual(byId.get("c1-pm"), ["ben", "cole"]);
    assert.deepEqual(byId.get("c2-pm"), ["ari", "dana", "eli", "fran"]);
  });

  it("a whole-day drag leaves the morning crew", () => {
    const moved = movePerson(twoCrews(), {
      employeeId: "ari",
      toCrewDayId: null,
      fromTime: null,
      idFactory: () => "x",
    });
    assert.equal(moved.ok, true);
    if (!moved.ok) return;
    assert.deepEqual(unassignedStaffIds(["ari", "ben"], moved.state.members), ["ari"]);
  });
});

describe("usual crews and the day capacity", () => {
  it("saves the 7am groups and ignores a later join", () => {
    const before = twoCrews();
    const joined = joinCrews(before, {
      fromCrewDayId: "c1",
      intoCrewDayId: "c2",
      fromTime: "13:00",
      idFactory: () => "merge-1",
    });
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    const template = morningTemplate(joined.state);
    assert.deepEqual(template.map((crew) => crew.employeeIds), [
      ["ari", "ben", "cole"],
      ["dana", "eli", "fran"],
    ]);
    const restored = stateFromTemplate(DAY, template, (() => {
      let n = 0;
      return () => `new-${n++}`;
    })());
    assert.equal(restored.merges.length, 0);
    assert.equal(restored.crews.length, 2);
    assert.equal(membersOnCrewAt(restored.crews[0].id, parseClock("15:00"), restored.members).length, 3);
  });

  it("suggests the next start after the last job on that crew", () => {
    const state = twoCrews();
    const jobs: AllocJob[] = [
      { id: "j", startTime: "07:30", estimatedHours: 3, assignedEmployeeIds: ["ari", "ben", "cole"] },
    ];
    assert.equal(suggestStart("c1", jobs, state), "10:30");
    assert.equal(suggestStart("c2", jobs, state), "07:30");
    assert.equal(bookedHoursForCrew("c1", jobs, state), 3);
  });
});

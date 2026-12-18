/**
 * Run: node --experimental-strip-types --test shared/crewDayFromAssignments.test.ts
 *
 * A previous date with job_staff_assignments and no crew_days, a date that
 * already has crew_days, and Pacific/Auckland midnight (NZDT and NZST).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { displayCrewId, membersOnCrewAt, morningTemplate, parseClock, type AllocationState } from "./crewAllocation.ts";
import {
  buildCrewBoardDay,
  deriveCrewsFromJobs,
  instantOnNzDate,
  staffIdsForJobOnDate,
  unassignedJobIds,
  type CrewDayAssignment,
  type CrewDaySourceJob,
} from "./crewDayFromAssignments.ts";

const DAY = "2026-12-10";
const DAN = "dan";
const ZANE = "zane";
const JACK = "jack";
const JOSH = "josh";
const KALSEY = "kalsey";
const COBY = "coby";
const ALL = [DAN, ZANE, JACK, JOSH, KALSEY, COBY];

function at(iso: string): Date {
  return new Date(iso);
}

function job(partial: Partial<CrewDaySourceJob> & { id: string }): CrewDaySourceJob {
  return {
    startTime: null,
    fallbackEmployeeIds: [],
    scheduledDate: null,
    scheduledEndDate: null,
    scheduledDates: null,
    ...partial,
  };
}

function assign(jobId: string, employeeId: string, iso: string, status?: string): CrewDayAssignment {
  return { jobId, employeeId, startTime: at(iso), status };
}

/** 10 Dec 2026, the shape in production: three morning pairs, then everyone together. */
function decemberTenth(): { jobs: CrewDaySourceJob[]; assignments: CrewDayAssignment[] } {
  const jobs = [
    job({
      id: "j4410",
      startTime: "08:00",
      scheduledDate: at("2026-12-09T19:00:00.000Z"),
      fallbackEmployeeIds: [ZANE, DAN],
    }),
    job({
      id: "j4411",
      startTime: "08:00",
      scheduledDate: at("2026-12-09T19:00:00.000Z"),
      fallbackEmployeeIds: [JACK, JOSH],
    }),
    job({
      id: "j4412",
      startTime: "08:00",
      scheduledDate: at("2026-12-09T19:00:00.000Z"),
      fallbackEmployeeIds: [COBY, KALSEY],
    }),
    job({
      id: "j4076",
      startTime: "10:00",
      scheduledDate: at("2026-12-09T21:00:00.000Z"),
      fallbackEmployeeIds: ALL,
    }),
    job({
      id: "j4415",
      startTime: "12:30",
      scheduledDate: at("2026-12-09T23:30:00.000Z"),
      fallbackEmployeeIds: ALL,
    }),
    job({
      id: "loose",
      startTime: "15:00",
      scheduledDate: at("2026-12-10T02:00:00.000Z"),
    }),
    job({
      id: "other-day",
      startTime: "09:00",
      scheduledDate: at("2026-12-10T20:00:00.000Z"),
      fallbackEmployeeIds: [DAN],
    }),
    job({
      id: "quote",
      status: "quote",
    }),
  ];
  const assignments: CrewDayAssignment[] = [];
  const add = (jobId: string, people: string[], iso: string) => {
    for (const employeeId of people) assignments.push(assign(jobId, employeeId, iso));
  };
  add("j4410", [DAN, ZANE], "2026-12-09T19:00:00.000Z");
  add("j4411", [JACK, JOSH], "2026-12-09T19:00:00.000Z");
  add("j4412", [KALSEY, COBY], "2026-12-09T19:00:00.000Z");
  add("j4076", ALL, "2026-12-09T21:00:00.000Z");
  add("j4415", ALL, "2026-12-09T23:30:00.000Z");
  // Next NZ midnight must not leak onto 10 Dec. 11:00 UTC is 00:00 NZDT.
  assignments.push(assign("other-day", DAN, "2026-12-10T11:00:00.000Z"));
  assignments.push(assign("quote", DAN, "2026-12-11T19:00:00.000Z"));
  return { jobs, assignments };
}

function home(board: ReturnType<typeof buildCrewBoardDay>, jobId: string): string | null {
  const row = board.jobs.find((item) => item.id === jobId);
  if (!row) return null;
  return displayCrewId(
    { id: row.id, startTime: row.startTime, estimatedHours: 2, assignedEmployeeIds: row.employeeIds },
    board.state,
  );
}

describe("previous date with assignments and no crew_days", () => {
  const saved: AllocationState = { crews: [], members: [], merges: [] };
  const { jobs, assignments } = decemberTenth();
  const board = buildCrewBoardDay({ nzDate: DAY, saved, jobs, assignments });

  it("builds a crew per group of people and leaves the unstaffed job off every crew", () => {
    assert.equal(board.derived, true);
    assert.equal(board.state.crews.length, 4);
    assert.deepEqual(board.state.crews.map((crew) => crew.name), ["Crew A", "Crew B", "Crew C", "Crew D"]);
    assert.deepEqual(
      board.jobs.map((item) => item.id),
      ["j4410", "j4411", "j4412", "j4076", "j4415", "loose"],
    );
    assert.deepEqual(unassignedJobIds(board), ["loose"]);
    assert.equal(board.jobs.some((item) => item.id === "other-day" || item.id === "quote"), false);
  });

  it("keeps the morning jobs on the morning crews and the later jobs on the combined crew", () => {
    const morning = home(board, "j4410");
    const combined = home(board, "j4076");
    assert.ok(morning);
    assert.ok(combined);
    assert.notEqual(morning, combined);
    assert.equal(home(board, "j4415"), combined);
    assert.deepEqual(
      membersOnCrewAt(morning!, parseClock("08:00"), board.state.members).sort(),
      [DAN, ZANE],
    );
    assert.deepEqual(
      membersOnCrewAt(combined!, parseClock("08:00"), board.state.members).sort(),
      [],
    );
    assert.deepEqual(
      membersOnCrewAt(combined!, parseClock("10:00"), board.state.members).sort(),
      [...ALL].sort(),
    );
    assert.deepEqual(
      membersOnCrewAt(morning!, parseClock("10:00"), board.state.members).sort(),
      [],
    );
  });

  it("copies only the morning trucks, not the afternoon-only crew", () => {
    const usual = morningTemplate(board.state);
    assert.equal(usual.length, 3);
    assert.ok(usual.every((crew) => crew.employeeIds.length === 2));
  });

  it("uses the same crew ids if the day is built again", () => {
    const again = deriveCrewsFromJobs(DAY, board.jobs);
    assert.deepEqual(again.crews.map((crew) => crew.id), board.state.crews.map((crew) => crew.id));
    assert.deepEqual(again.members.map((member) => member.id), board.state.members.map((member) => member.id));
  });
});

describe("a date that already has crew_days", () => {
  it("keeps the saved crews and does not invent new ones from the bookings", () => {
    const saved: AllocationState = {
      crews: [{ id: "saved-1", nzDate: DAY, name: "North", color: "#2563EB", sortOrder: 0 }],
      members: [
        { id: "m-dan", crewDayId: "saved-1", employeeId: DAN, fromTime: null, toTime: null },
        { id: "m-zane", crewDayId: "saved-1", employeeId: ZANE, fromTime: null, toTime: null },
      ],
      merges: [],
    };
    const board = buildCrewBoardDay({
      nzDate: DAY,
      saved,
      jobs: [
        job({
          id: "with-crew",
          startTime: "08:00",
          scheduledDate: at("2026-12-09T19:00:00.000Z"),
          fallbackEmployeeIds: [DAN, ZANE],
        }),
        job({
          id: "no-crew",
          startTime: "09:00",
          scheduledDate: at("2026-12-09T20:00:00.000Z"),
          fallbackEmployeeIds: [JACK],
        }),
      ],
      assignments: [
        assign("with-crew", DAN, "2026-12-09T19:00:00.000Z"),
        assign("with-crew", ZANE, "2026-12-09T19:00:00.000Z"),
        assign("no-crew", JACK, "2026-12-09T20:00:00.000Z"),
      ],
    });
    assert.equal(board.derived, false);
    assert.deepEqual(board.state.crews.map((crew) => crew.name), ["North"]);
    assert.equal(home(board, "with-crew"), "saved-1");
    assert.deepEqual(unassignedJobIds(board), ["no-crew"]);
  });
});

describe("staff for one NZ date", () => {
  it("prefers that day's assignment rows over a different crew stored on the job", () => {
    const ids = staffIdsForJobOnDate(
      "job-1",
      DAY,
      [
        assign("job-1", DAN, "2026-12-09T19:00:00.000Z"),
        assign("job-1", ZANE, "2026-12-09T19:00:00.000Z"),
        assign("job-1", JACK, "2026-12-11T19:00:00.000Z"),
      ],
      [JACK, JOSH],
    );
    assert.deepEqual(ids, [DAN, ZANE]);
  });

  it("falls back to the job fields when this date has no assignment row", () => {
    const ids = staffIdsForJobOnDate(
      "job-1",
      DAY,
      [assign("job-1", JACK, "2026-12-08T19:00:00.000Z")],
      [DAN, DAN, ZANE],
    );
    assert.deepEqual(ids, [DAN, ZANE]);
  });

  it("ignores a cancelled row and does not let it block the fallback", () => {
    const ids = staffIdsForJobOnDate(
      "job-1",
      DAY,
      [assign("job-1", JACK, "2026-12-09T19:00:00.000Z", "cancelled")],
      [DAN],
    );
    assert.deepEqual(ids, [DAN]);
  });
});

describe("Pacific/Auckland date boundary", () => {
  it("treats NZDT midnight as the new date, not the previous UTC date", () => {
    // 17 Dec 2026 11:00 UTC is 18 Dec 2026 00:00 NZDT (UTC+13).
    assert.equal(instantOnNzDate("2026-12-17T10:59:00.000Z", "2026-12-17"), true);
    assert.equal(instantOnNzDate("2026-12-17T11:00:00.000Z", "2026-12-17"), false);
    assert.equal(instantOnNzDate("2026-12-17T11:00:00.000Z", "2026-12-18"), true);

    const saved: AllocationState = { crews: [], members: [], merges: [] };
    const jobs = [
      job({
        id: "boundary",
        scheduledDate: at("2026-12-16T11:00:00.000Z"),
        startTime: "08:00",
        fallbackEmployeeIds: [JACK],
      }),
    ];
    const onSeventeenth = buildCrewBoardDay({
      nzDate: "2026-12-17",
      saved,
      jobs,
      assignments: [assign("boundary", DAN, "2026-12-17T10:59:00.000Z")],
    });
    const onEighteenth = buildCrewBoardDay({
      nzDate: "2026-12-18",
      saved,
      jobs,
      assignments: [
        assign("boundary", DAN, "2026-12-17T10:59:00.000Z"),
        assign("boundary", ZANE, "2026-12-17T11:00:00.000Z"),
      ],
    });
    assert.deepEqual(onSeventeenth.jobs[0]?.employeeIds, [DAN]);
    assert.equal(onEighteenth.jobs.length, 1);
    assert.deepEqual(onEighteenth.jobs[0]?.employeeIds, [ZANE]);
    assert.equal(
      buildCrewBoardDay({
        nzDate: "2026-12-17",
        saved,
        jobs,
        assignments: [assign("boundary", ZANE, "2026-12-17T11:00:00.000Z")],
      }).jobs[0]?.employeeIds.includes(ZANE),
      false,
    );
  });

  it("treats NZST midnight as noon UTC, not 11:00 UTC", () => {
    // 1 Jul 2026 is standard time (UTC+12). Midnight 2 Jul is 12:00 UTC.
    assert.equal(instantOnNzDate("2026-07-01T11:59:00.000Z", "2026-07-01"), true);
    assert.equal(instantOnNzDate("2026-07-01T12:00:00.000Z", "2026-07-01"), false);
    assert.equal(instantOnNzDate("2026-07-01T12:00:00.000Z", "2026-07-02"), true);

    const saved: AllocationState = { crews: [], members: [], merges: [] };
    const winter = buildCrewBoardDay({
      nzDate: "2026-07-01",
      saved,
      jobs: [
        job({
          id: "winter",
          scheduledDate: at("2026-06-30T20:00:00.000Z"),
          startTime: "08:00",
        }),
        job({
          id: "next-morning",
          scheduledDate: at("2026-07-01T20:00:00.000Z"),
          startTime: "08:00",
        }),
      ],
      assignments: [
        assign("winter", DAN, "2026-07-01T11:59:00.000Z"),
        assign("next-morning", ZANE, "2026-07-01T12:00:00.000Z"),
      ],
    });
    assert.deepEqual(
      winter.jobs.map((item) => item.id),
      ["winter"],
    );
    assert.deepEqual(winter.jobs[0]?.employeeIds, [DAN]);
  });

  it("includes a job whose only trace on the date is an assignment row", () => {
    const board = buildCrewBoardDay({
      nzDate: "2026-12-18",
      saved: { crews: [], members: [], merges: [] },
      jobs: [
        job({
          id: "moved",
          scheduledDate: at("2026-12-16T19:00:00.000Z"),
          startTime: "09:00",
          fallbackEmployeeIds: [JACK],
        }),
      ],
      assignments: [assign("moved", DAN, "2026-12-17T19:00:00.000Z")],
    });
    assert.equal(board.jobs.length, 1);
    assert.equal(board.jobs[0]?.startTime, "08:00");
    assert.deepEqual(board.jobs[0]?.employeeIds, [DAN]);
    assert.equal(board.state.crews.length, 1);
  });
});

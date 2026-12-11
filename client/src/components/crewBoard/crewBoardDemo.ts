/**
 * Fictional day for screenshots and the dev-only /crew-board-demo page.
 * Nothing here is written to a database.
 */
import {
  stateFromTemplate,
  type AllocationState,
  type CrewTemplateCrew,
} from "@shared/crewAllocation";

export const DEMO_DATE = "2026-12-14";
export const DEMO_YESTERDAY = "2026-12-13";

export interface DemoStaff {
  id: string;
  firstName: string;
  lastName: string;
}

export interface DemoJob {
  id: string;
  title: string;
  address: string;
  startTime: string | null;
  estimatedHours: number;
  assignedEmployeeIds: string[];
  nzDate: string | null;
}

export const DEMO_STAFF: DemoStaff[] = [
  { id: "ari", firstName: "Ari", lastName: "Lee" },
  { id: "ben", firstName: "Ben", lastName: "Cole" },
  { id: "cole", firstName: "Cole", lastName: "Walsh" },
  { id: "dana", firstName: "Dana", lastName: "Reid" },
  { id: "eli", firstName: "Eli", lastName: "Pene" },
  { id: "fran", firstName: "Fran", lastName: "Ngata" },
];

export const DEMO_TEMPLATE: CrewTemplateCrew[] = [
  {
    name: "Crew 1",
    color: "#2563EB",
    sortOrder: 0,
    employeeIds: ["ari", "ben", "cole"],
  },
  {
    name: "Crew 2",
    color: "#0D9488",
    sortOrder: 1,
    employeeIds: ["dana", "eli", "fran"],
  },
];

let demoIds = 0;
function demoId(): string {
  demoIds += 1;
  return `demo-${demoIds}`;
}

export function demoBoard(date: string): AllocationState {
  return stateFromTemplate(date, DEMO_TEMPLATE, demoId);
}

export function demoJobs(): DemoJob[] {
  const crew1 = ["ari", "ben", "cole"];
  const crew2 = ["dana", "eli", "fran"];
  return [
    {
      id: "job-pohutukawa",
      title: "Pohutukawa removal",
      address: "18 Rimu St, Whataupoko",
      startTime: "07:30",
      estimatedHours: 3,
      assignedEmployeeIds: crew1,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-hedge",
      title: "Hedge trim",
      address: "9 Salisbury Rd, Elgin",
      startTime: "08:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-limb",
      title: "Fallen limb clean-up",
      address: "Anzac Park, Gisborne",
      startTime: "10:30",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-macrocarpa",
      title: "Macrocarpa crown reduction",
      address: "52 Tokomaru Rd, Wainui",
      startTime: "11:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew1,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-willow",
      title: "Willow clean-up",
      address: "Makorori North, Gisborne",
      startTime: "14:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-oak",
      title: "Oak prune",
      address: "77 Gladstone Rd, Makaraka",
      startTime: null,
      estimatedHours: 3,
      assignedEmployeeIds: [],
      nzDate: null,
    },
  ];
}

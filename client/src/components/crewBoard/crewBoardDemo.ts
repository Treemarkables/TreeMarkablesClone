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
  jobNumber: string;
  title: string;
  summary: string;
  customerName: string;
  address: string;
  equipment: string[];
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
    name: "Crew A",
    color: "#2563EB",
    sortOrder: 0,
    employeeIds: ["ari", "ben", "cole"],
  },
  {
    name: "Crew B",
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
      jobNumber: "4431",
      title: "Pohutukawa removal",
      summary: "Take down the roadside pohutukawa",
      customerName: "Hemi Rangi",
      address: "18 Rimu St, Whataupoko",
      equipment: ["bucket truck", "chipper"],
      startTime: "07:30",
      estimatedHours: 3,
      assignedEmployeeIds: crew1,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-hedge",
      jobNumber: "4432",
      title: "Hedge trim",
      summary: "Trim the front hedge",
      customerName: "Ana Cole",
      address: "9 Salisbury Rd, Elgin",
      equipment: ["orchard ladder"],
      startTime: "08:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-limb",
      jobNumber: "4433",
      title: "Fallen limb clean-up",
      summary: "Clear the fallen limb off the path",
      customerName: "Gisborne District Council",
      address: "Anzac Park, Gisborne",
      equipment: ["chipper"],
      startTime: "10:30",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-macrocarpa",
      jobNumber: "4434",
      title: "Macrocarpa crown reduction",
      summary: "Reduce the crown over the driveway",
      customerName: "Pete Walsh",
      address: "52 Tokomaru Rd, Wainui",
      equipment: ["bucket truck", "big truck"],
      startTime: "11:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew1,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-willow",
      jobNumber: "4435",
      title: "Willow clean-up",
      summary: "Chip the willow after the join-up",
      customerName: "Mere Pene",
      address: "Makorori North, Gisborne",
      equipment: ["chipper"],
      startTime: "14:00",
      estimatedHours: 2,
      assignedEmployeeIds: crew2,
      nzDate: DEMO_DATE,
    },
    {
      id: "job-oak",
      jobNumber: "4436",
      title: "Oak prune",
      summary: "Prune the oak back off the roof",
      customerName: "Sam Ngata",
      address: "77 Gladstone Rd, Makaraka",
      equipment: ["big stump grinder"],
      startTime: null,
      estimatedHours: 3,
      assignedEmployeeIds: [],
      nzDate: null,
    },
  ];
}

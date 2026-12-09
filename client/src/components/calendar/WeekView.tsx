// Staff-row week grid — port of CalendarGrid's week mode for the unified
// calendar. One row per crew member, one column per day; multi-day jobs render
// in every scheduled day's cell via the shared data helpers. Blocks drag
// (mouse or touch long-press) onto any staff/day cell to reassign; drops land
// at 8 AM, matching the dispatch board's week-cell behaviour.
import { useMemo } from "react";
import {
  format,
  eachDayOfInterval,
  startOfWeek,
  endOfWeek,
  isToday,
  isSameDay,
} from "date-fns";
import { Check, MessageSquare } from "lucide-react";
import { JobEquipmentWarningMark } from "@/components/JobEquipmentWarningMark";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { CalendarJob } from "./calendarMath";
import { effectiveGanttMins, jobRevenue, formatNZD, revenueChipClass } from "./calendarMath";
import type { CalendarData } from "./useCalendarData";
import type { CalendarDnD } from "./useCalendarDnD";

interface WeekViewProps {
  currentDate: Date;
  selectedDate: Date | null;
  onSelectDate: (date: Date) => void;
  onJobClick: (job: CalendarJob) => void;
  data: CalendarData;
  dnd: CalendarDnD;
}

export function WeekView({
  currentDate,
  selectedDate,
  onSelectDate,
  onJobClick,
  data,
  dnd,
}: WeekViewProps) {
  const {
    visibleEmployees,
    getDayGanttItems,
    getCustomerName,
    getJobColor,
    revenueForDate,
    DAY_TARGET,
    getBusyBlocksForEmployee,
  } = data;

  const dateRange = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(currentDate),
        end: endOfWeek(currentDate),
      }),
    [currentDate],
  );

  const weekRevenue = useMemo(() => {
    const map: Record<string, number> = {};
    dateRange.forEach((d) => {
      map[format(d, "yyyy-MM-dd")] = revenueForDate(d);
    });
    return map;
  }, [dateRange, revenueForDate]);

  const handleBlockClick = (job: CalendarJob) => {
    if (dnd.consumeDragClick()) return;
    onJobClick(job);
  };

  return (
    <div className="flex-1 overflow-auto">
      <div className="flex flex-col min-w-max">
        {/* Header row */}
        <div className="sticky top-0 z-10 flex bg-card border-b">
          <div className="w-28 flex-shrink-0 border-r bg-muted/50 font-semibold p-2 text-sm sticky left-0 z-20">
            Staff
          </div>
          {dateRange.map((date) => {
            const dateKey = format(date, "yyyy-MM-dd");
            const rev = weekRevenue[dateKey] ?? 0;
            const isSelected = selectedDate && isSameDay(date, selectedDate);
            return (
              <button
                key={date.toISOString()}
                className={`w-36 flex-shrink-0 border-r p-2 text-xs text-center font-medium cursor-pointer transition-colors ${
                  isSelected ? "bg-accent" : ""
                }`}
                onClick={() => onSelectDate(date)}
                data-testid={`date-header-${dateKey}`}
              >
                <div>{format(date, "EEE")}</div>
                <div
                  className={`font-semibold ${
                    isToday(date)
                      ? "bg-primary text-primary-foreground rounded-full px-1.5 inline-block"
                      : ""
                  }`}
                >
                  {format(date, "d MMM")}
                </div>
                {rev > 0 && (
                  <div
                    className={`mt-1 text-[10px] font-medium px-1 py-0.5 rounded ${revenueChipClass(rev, DAY_TARGET)}`}
                  >
                    {formatNZD(rev)}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Staff rows */}
        <div className="flex-1 flex flex-col">
          {visibleEmployees.map((employee) => (
            <div
              key={employee.id}
              className="flex border-b min-h-[80px] hover:bg-muted/30"
              data-testid={`staff-row-${employee.id}`}
            >
              <div className="w-28 flex-shrink-0 border-r p-2 flex items-center gap-2 sticky left-0 bg-card z-10">
                <Avatar className="h-6 w-6 flex-shrink-0">
                  <AvatarFallback className="text-xs">
                    {employee.firstName[0]}
                    {employee.lastName[0]}
                  </AvatarFallback>
                </Avatar>
                <span className="text-sm truncate">{employee.firstName}</span>
              </div>
              {dateRange.map((date) => {
                const dateKey = format(date, "yyyy-MM-dd");
                const items = getDayGanttItems(employee.id, date);
                const isOver =
                  dnd.dropHover?.employeeId === employee.id &&
                  dnd.dropHover?.dateStr === dateKey;
                return (
                  <div
                    key={date.toISOString()}
                    className={`w-36 flex-shrink-0 border-r p-1 min-h-[80px] transition-colors duration-100 ${isOver ? "bg-blue-50 ring-2 ring-inset ring-blue-300" : ""}`}
                    data-testid={`slot-${employee.id}-${dateKey}`}
                    data-drop-employee={employee.id}
                    data-drop-date={dateKey}
                  >
                    {isOver && (
                      <div className="text-[10px] text-blue-500 font-medium text-center py-1 opacity-80">
                        Drop to schedule
                      </div>
                    )}
                    {items.map(({ job, assignment }) => {
                      const c = getJobColor(job.id);
                      const price = jobRevenue(job);
                      const eff = effectiveGanttMins(job, assignment);
                      return (
                        <div
                          key={job.id}
                          className="text-xs p-1.5 rounded border cursor-grab active:cursor-grabbing mb-1 select-none"
                          style={{ backgroundColor: c.bg, borderColor: c.border, color: c.text }}
                          onPointerDown={(e) =>
                            dnd.startPointerDrag(e, {
                              jobId: job.id,
                              sourceEmployeeId: employee.id,
                              assignmentId: assignment?.id ?? null,
                              durationHours: Math.max(1, Math.round((eff.endMins - eff.startMins) / 60)),
                              label: getCustomerName(job),
                            })
                          }
                          onContextMenu={(e) => e.preventDefault()}
                          onClick={() => handleBlockClick(job)}
                          data-testid={`job-block-${job.id}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="font-semibold line-clamp-2 leading-tight flex-1">
                              {getCustomerName(job)}
                            </div>
                            <JobEquipmentWarningMark jobId={job.id} />
                            {job.customerConfirmed && (
                              <Check className="h-4 w-4 flex-shrink-0" strokeWidth={3} style={{ color: c.border }} />
                            )}
                            {!job.customerConfirmed && job.customerReplyReceivedAt && (
                              <MessageSquare className="h-3.5 w-3.5 flex-shrink-0" strokeWidth={2.5} style={{ color: c.border }} />
                            )}
                          </div>
                          <div className="opacity-70 truncate mt-0.5">
                            {job.address?.split(",")[0]}
                          </div>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <span className="opacity-80 font-mono">
                              #{job.jobNumber}
                            </span>
                            {price > 0 && (
                              <span className="font-bold" style={{ color: c.border }}>
                                {formatNZD(price)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {/* Google Calendar busy blocks — gray chips, non-interactive */}
                    {getBusyBlocksForEmployee(employee.id, dateKey).map((busy) => (
                      <div
                        key={busy.id}
                        className="text-[10px] px-1.5 py-0.5 rounded mb-0.5 truncate pointer-events-none"
                        title={`Google Calendar: ${busy.summary || 'Busy'}`}
                        style={{
                          background: 'repeating-linear-gradient(45deg,#e5e7eb 0px,#e5e7eb 3px,#f3f4f6 3px,#f3f4f6 6px)',
                          border: '1px solid #9ca3af',
                          color: '#6b7280',
                        }}
                      >
                        {busy.summary || 'Busy'}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

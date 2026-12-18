import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CrewBoardLive } from "@/components/crewBoard/CrewBoardLive";

interface CrewEmployee {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  isActive?: boolean;
  status?: string | null;
}

/**
 * Daily Crews whiteboard. Full width of the app shell — no Dispatch calendar,
 * map, or job rail beside it.
 */
export default function Crews() {
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });

  const { data: employeesData } = useQuery<{ data?: CrewEmployee[] }>({
    queryKey: ["/api/employees"],
  });

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" data-testid="page-daily-crews">
      <CrewBoardLive
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        employees={employeesData?.data ?? []}
        showJobRail={false}
      />
    </div>
  );
}

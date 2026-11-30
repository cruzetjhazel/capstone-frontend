import { useQuery } from "@tanstack/react-query";
import { manualSlotService } from "@/services/manualSlotService";

export function useManualBookingSlots(date: string, startTime: string) {
  return useQuery({
    queryKey: ["manualSlots", date, startTime],
    queryFn: () => manualSlotService.get(date, startTime || undefined),
    enabled: !!date,
    staleTime: 0,
    placeholderData: (prev) => prev,
  });
}
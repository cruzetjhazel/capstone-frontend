import api from "@/lib/api";

export interface ManualSlots {
  date: string;
  start_times: string[]; // "HH:mm"
  end_times: string[]; // "HH:mm", only filled once start_time is sent
}

export const manualSlotService = {
  /** Open start times for a date, plus the valid end times for `startTime` when given. */
  get: async (date: string, startTime?: string): Promise<ManualSlots> => {
    const res = await api.get("/photographer/availability/slots", {
      params: { date, ...(startTime ? { start_time: startTime } : {}) },
    });
    return res.data.data;
  },
};
import type { BookingStatus } from "../../types/api";

export function canChangeCleaningStatus(status: BookingStatus): boolean {
  return status === "CHECKED_IN" || status === "CHECKED_OUT";
}

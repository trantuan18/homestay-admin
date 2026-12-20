import type { Booking } from "../../types/api";

const normalize = (value: string) =>
  value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

export function matchesBookingSearch(booking: Booking, search: string): boolean {
  const term = normalize(search);
  if (!term) return true;

  const fields = [
    booking.booking_code,
    booking.guest_name,
    booking.guest_email,
    booking.profiles?.full_name,
    booking.rooms?.name,
  ];
  if (fields.some((value) => value && normalize(value).includes(term))) return true;

  const digits = term.replace(/\D/g, "");
  return Boolean(
    digits &&
    /^[+\d\s().-]+$/.test(term) &&
    booking.guest_phone?.replace(/\D/g, "").includes(digits)
  );
}

import { useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { ErrorState } from "../../components/ui/ErrorState";
import { Loading } from "../../components/ui/Loading";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { apiError } from "../../services/http";
import type { CleaningStatus } from "../../types/api";
import { canChangeCleaningStatus } from "../bookings/cleaning-status";
import { bookingsApi, propertiesApi } from "../dashboard/api";
import { roomsCrudApi } from "../rooms/api";

const dateKey = (date: Date) => format(date, "yyyy-MM-dd");

export function CleaningPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [day, setDay] = useState(() => dateKey(new Date()));
  const [isDateIncomplete, setIsDateIncomplete] = useState(false);
  const [propertyId, setPropertyId] = useState("");
  const [filter, setFilter] = useState<"ALL" | CleaningStatus>("ALL");
  const dayStart = parseISO(day);
  const nextDay = addDays(dayStart, 1);

  const properties = useQuery({
    queryKey: ["admin-dashboard-properties"],
    queryFn: () => propertiesApi.list({ offset: 0, limit: 100, status: "ACTIVE" }),
    staleTime: 60_000,
  });
  const bookings = useQuery({
    queryKey: ["admin-bookings", "cleaning", day, propertyId],
    queryFn: () =>
      bookingsApi.list({
        from: dayStart.toISOString(),
        overlap_end: nextDay.toISOString(),
        property_id: propertyId || undefined,
        status: "CHECKED_IN,CHECKED_OUT",
      }),
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CleaningStatus }) =>
      bookingsApi.updateCleaningStatus(id, status),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-bookings"] }),
        qc.invalidateQueries({ queryKey: ["admin-booking-chart"] }),
      ]);
      toast.success(t("common.success"));
    },
    onError: (error) => toast.error(apiError(error)),
  });

  const departures = (bookings.data?.data ?? [])
    .filter((booking) => {
      const departure = Date.parse(booking.end_at);
      return (
        canChangeCleaningStatus(booking.status) &&
        (!propertyId || booking.property_id === propertyId) &&
        departure >= dayStart.getTime() &&
        departure < nextDay.getTime()
      );
    })
    .sort((a, b) => Date.parse(a.end_at) - Date.parse(b.end_at));

  const cleaned = departures.filter((booking) => booking.cleaning_status === "CLEANED").length;
  const visible = departures.filter(
    (booking) => filter === "ALL" || (booking.cleaning_status ?? "UNCLEANED") === filter
  );
  const missingRoomIds = [...new Set(visible.filter((booking) => !booking.rooms?.name).map((booking) => booking.room_id).filter(Boolean))];
  const roomDetails = useQueries({
    queries: missingRoomIds.map((id) => ({
      queryKey: ["admin-room-detail", id],
      queryFn: () => roomsCrudApi.detail(id),
      staleTime: 60_000,
    })),
  });
  const roomsById = new Map(roomDetails.flatMap(({ data }) => data ? [[data.id, data] as const] : []));
  const time = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t("nav.cleaning")}</h1>
          <p className="muted">{t("operations.cleaningDescription")}</p>
        </div>
      </div>

      <div className="panel cleaning-panel">
        <div className="cleaning-toolbar">
          <div className="cleaning-date-field">
            <label htmlFor="cleaning-date">{t("operations.cleaningDate")}</label>
            <div className="cleaning-day-controls">
              <button
                type="button"
                className="secondary icon-btn"
                aria-label={t("operations.previousDay")}
                onClick={() => setDay(dateKey(addDays(dayStart, -1)))}
              >
                <ChevronLeft size={18} />
              </button>
              <input
                id="cleaning-date"
                type="date"
                value={isDateIncomplete ? "" : day}
                onChange={(event) => {
                  const value = event.target.value;
                  const valid = Boolean(value) && Number.isFinite(parseISO(value).getTime());
                  setIsDateIncomplete(!valid);
                  if (valid) setDay(value);
                }}
                onBlur={() => setIsDateIncomplete(false)}
              />
              <button
                type="button"
                className="secondary icon-btn"
                aria-label={t("operations.nextDay")}
                onClick={() => setDay(dateKey(nextDay))}
              >
                <ChevronRight size={18} />
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setDay(dateKey(new Date()))}
              >
                {t("common.today")}
              </button>
            </div>
          </div>
          <label>
            <span>{t("common.property")}</span>
            <select
              aria-label={t("common.property")}
              value={propertyId}
              onChange={(event) => setPropertyId(event.target.value)}
            >
              <option value="">{t("common.allProperties")}</option>
              {properties.data?.data.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {properties.isError && (
          <ErrorState error={properties.error} onRetry={() => properties.refetch()} />
        )}
        {bookings.isPending ? (
          <Loading />
        ) : bookings.isError && !bookings.data ? (
          <ErrorState error={bookings.error} onRetry={() => bookings.refetch()} />
        ) : (
          <>
            <div
              className="cleaning-filters"
              role="group"
              aria-label={t("operations.cleaningStatus")}
            >
              {(
                [
                  ["ALL", t("common.all"), departures.length],
                  ["UNCLEANED", t("operations.uncleaned"), departures.length - cleaned],
                  ["CLEANED", t("operations.cleaned"), cleaned],
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  className="secondary"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label} <strong>{count}</strong>
                </button>
              ))}
            </div>
            {visible.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t("table.room")}</th>
                      <th>{t("table.booking")}</th>
                      <th>{t("operations.departure")}</th>
                      <th>{t("common.status")}</th>
                      <th>{t("operations.cleaningStatus")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((booking) => (
                      <tr key={booking.id}>
                        <td>
                          <b>{booking.rooms?.name || roomsById.get(booking.room_id)?.name || t("operations.unknownRoom")}</b>
                          <span className="subline">{booking.properties?.name || properties.data?.data.find((property) => property.id === booking.property_id)?.name}</span>
                        </td>
                        <td>{booking.booking_code}</td>
                        <td>{time.format(new Date(booking.end_at))}</td>
                        <td>
                          <StatusBadge status={booking.status} />
                        </td>
                        <td>
                          <select
                            className="status-inline-select"
                            aria-label={`${t("operations.cleaningStatus")} · ${booking.booking_code}`}
                            value={booking.cleaning_status ?? "UNCLEANED"}
                            disabled={update.isPending}
                            onChange={(event) =>
                              update.mutate({
                                id: booking.id,
                                status: event.target.value as CleaningStatus,
                              })
                            }
                          >
                            <option value="UNCLEANED">{t("operations.uncleaned")}</option>
                            <option value="CLEANED">{t("operations.cleaned")}</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty-cell">{t("operations.noCleaning")}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}

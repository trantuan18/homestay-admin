import { useState, useMemo, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { CheckCircle2, AlertCircle, FileText } from "lucide-react";
import { dashboardApi, bookingsApi, propertiesApi, roomsApi, paymentsApi } from "./api";
import { apiError } from "../../services/http";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/ui/MoneyInput";
import { RoomBookingGantt } from "../../components/ui/RoomBookingGantt";
import { BookingReceiptModal } from "../bookings/BookingReceiptModal";
import { matchesBookingSearch } from "../bookings/booking-search";
import { canChangeCleaningStatus } from "../bookings/cleaning-status";
import { discountLines, isCoveredByVoucher, voucherLabel } from "../bookings/voucher-display";
import { CheckoutModal } from "../bookings/CheckoutModal";
import type { Booking } from "../../types/api";

const money = (n: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(n);

const localDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export function DashboardPage({ calendarOnly = false }: { calendarOnly?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";

  const today = localDate(new Date());
  const defaultToDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    return localDate(d);
  };

  const [dashboardFrom, setDashboardFrom] = useState(today);
  const [dashboardTo, setDashboardTo] = useState(defaultToDate);
  const [propertyId, setPropertyId] = useState("");
  const [search, setSearch] = useState("");
  const [hiddenRoomIds, setHiddenRoomIds] = useState<string[]>([]);
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<Booking | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [partialPayTarget, setPartialPayTarget] = useState<{
    booking: Booking;
    amount: number;
  } | null>(null);
  const qc = useQueryClient();

  // Quick preset helper
  const handlePreset = (preset: "today" | "next7days" | "thisMonth") => {
    const now = new Date();
    if (preset === "today") {
      const date = localDate(now);
      setDashboardFrom(date);
      setDashboardTo(date);
    } else if (preset === "next7days") {
      const t = localDate(now);
      const lastDay = new Date(now);
      lastDay.setDate(lastDay.getDate() + 6);
      setDashboardFrom(t);
      setDashboardTo(localDate(lastDay));
    } else if (preset === "thisMonth") {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setDashboardFrom(localDate(firstDay));
      setDashboardTo(localDate(lastDay));
    }
  };

  const now = new Date();
  const isPresetToday =
    dashboardFrom === localDate(now) &&
    dashboardTo === localDate(now);
  const isPresetNext7Days =
    dashboardFrom === localDate(now) &&
    dashboardTo ===
      localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6));
  const isPresetThisMonth =
    dashboardFrom === localDate(new Date(now.getFullYear(), now.getMonth(), 1)) &&
    dashboardTo ===
      localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const properties = useQuery({
    queryKey: ["admin-dashboard-properties"],
    queryFn: () =>
      propertiesApi.list({ offset: 0, limit: 100, status: "ACTIVE" }),
    staleTime: 60_000,
  });

  const rooms = useQuery({
    queryKey: ["admin-dashboard-rooms", propertyId],
    queryFn: () =>
      roomsApi.list({
        offset: 0,
        limit: 100,
        status: "AVAILABLE",
        ...(propertyId ? { property_id: propertyId } : {}),
      }),
    staleTime: 60_000,
  });

  // Master date range bounds for chart and list
  const getSafeIso = (dateStr: string, timeStr: string, fallbackDays: number) => {
    if (!dateStr) {
      const d = new Date();
      d.setDate(d.getDate() + fallbackDays);
      return d.toISOString();
    }
    const d = new Date(`${dateStr}T${timeStr}`);
    if (Number.isNaN(d.getTime())) {
      const fb = new Date();
      fb.setDate(fb.getDate() + fallbackDays);
      return fb.toISOString();
    }
    return d.toISOString();
  };

  const q = useQuery({
    queryKey: ["admin-dashboard", dashboardFrom, dashboardTo, propertyId],
    queryFn: () =>
      dashboardApi.get({
        from: dashboardFrom ? getSafeIso(dashboardFrom, "00:00:00.000", 0) : undefined,
        to: dashboardTo ? getSafeIso(dashboardTo, "23:59:59.999", 7) : undefined,
        property_id: propertyId || undefined,
      }),
    enabled: !calendarOnly,
  });

  const bookings = useQuery({
    queryKey: ["admin-booking-chart", dashboardFrom, dashboardTo, propertyId],
    queryFn: () =>
      bookingsApi.list({
        limit: 500,
        overlap_start: getSafeIso(dashboardFrom, "00:00:00", 0),
        overlap_end: getSafeIso(dashboardTo, "23:59:59", 7),
        ...(propertyId ? { property_id: propertyId } : {}),
      }),
    staleTime: 30_000,
  });

  const getStatusReason = (nextStatus: string) => {
    if (nextStatus === "CANCELLED") return "Booking cancelled by admin";
    if (nextStatus === "NO_SHOW") return "Guest no-show";
    if (nextStatus === "EXPIRED") return "Booking expired";
    if (nextStatus === "CHECKED_IN") return "Checked in";
    if (nextStatus === "CHECKED_OUT") return "Checked out";
    return "Admin status update";
  };

  const updateStatus = useMutation({
    mutationFn: ({
      id,
      next,
      reason,
      surcharge,
    }: {
      id: string;
      next: Parameters<typeof bookingsApi.updateStatus>[1];
      reason?: string;
      surcharge?: number;
    }) => bookingsApi.updateStatus(id, next, reason ?? getStatusReason(next), surcharge),
    onSuccess: (response, variables) => {
      if (variables.next === "CHECKED_OUT") setCheckoutTarget(null);
      qc.invalidateQueries({ queryKey: ["admin-payments-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      setDetailBooking((current) =>
        current && current.id === variables.id
          ? { ...current, ...response.data, status: variables.next }
          : current,
      );
      toast.success(t("bookings.statusSaved", "Đã cập nhật trạng thái đơn"));
    },
    onError: (error) =>
      toast.error(`${t("bookings.statusError", "Lỗi cập nhật trạng thái:")} ${apiError(error)}`),
  });
  const changeStatus = (booking: Booking, next: Parameters<typeof bookingsApi.updateStatus>[1]) => {
    if (booking.status === next) return;
    if (next === "CHECKED_OUT") setCheckoutTarget(booking);
    else updateStatus.mutate({ id: booking.id, next });
  };

  const updatePaymentStatus = useMutation({
    mutationFn: async ({
      id,
      next,
      amount,
      currentBookingStatus,
    }: {
      id: string;
      next: "UNPAID" | "PARTIAL" | "PAID" | "FAILED" | "REFUNDED";
      amount?: number;
      currentBookingStatus?: string;
    }) => {
      const res = await paymentsApi.record(id, {
        payment_status: next,
        amount: next === "PAID" || next === "PARTIAL" ? amount : undefined,
      });

      if (next === "PAID" && currentBookingStatus === "PENDING") {
        try {
          await bookingsApi.updateStatus(id, "CONFIRMED", "Tự động xác nhận sau khi thanh toán");
        } catch {
          // Handled or already auto-confirmed
        }
      }

      return res;
    },
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      setDetailBooking((current) =>
        current && current.id === variables.id
          ? {
              ...current,
              payment_status: variables.next,
              ...(variables.next === "PAID" && current.status === "PENDING"
                ? { status: "CONFIRMED" }
                : {}),
            }
          : current,
      );
      toast.success(
        variables.next === "PAID" && variables.currentBookingStatus === "PENDING"
          ? "Đã thanh toán & tự động xác nhận đơn đặt phòng"
          : "Đã cập nhật trạng thái thanh toán",
      );
    },
    onError: (error) =>
      toast.error(`Lỗi cập nhật thanh toán: ${apiError(error)}`),
  });

  const updateCleaningStatus = useMutation({
    mutationFn: ({
      id,
      cleaning_status,
    }: {
      id: string;
      cleaning_status: "UNCLEANED" | "CLEANED";
    }) => bookingsApi.updateCleaningStatus(id, cleaning_status),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      setDetailBooking((current) =>
        current && current.id === variables.id
          ? { ...current, cleaning_status: variables.cleaning_status }
          : current,
      );
      toast.success(
        variables.cleaning_status === "CLEANED"
          ? "Đã đánh dấu ĐÃ DỌN PHÒNG"
          : "Đã đánh dấu CHƯA DỌN PHÒNG",
      );
    },
    onError: (error) =>
      toast.error(`Lỗi cập nhật dọn phòng: ${apiError(error)}`),
  });

  const availableRooms = useMemo(
    () =>
      (rooms.data?.data || []).filter(
        (room) =>
          room.status === "AVAILABLE" &&
          (!room.properties?.status || room.properties.status === "ACTIVE"),
      ),
    [rooms.data?.data],
  );
  const visibleRooms = useMemo(
    () => availableRooms.filter((room) => !hiddenRoomIds.includes(room.id)),
    [availableRooms, hiddenRoomIds],
  );

  const visibleRoomIds = useMemo(
    () => new Set(visibleRooms.map((room) => room.id)),
    [visibleRooms],
  );

  // Filter bookings in range by search query
  const filteredBookings = useMemo(
    () =>
      (bookings.data?.data || [])
        .filter((booking) => visibleRoomIds.has(booking.room_id) && matchesBookingSearch(booking, search))
        .sort((a, b) => (b.start_at || "").localeCompare(a.start_at || "")),
    [bookings.data?.data, visibleRoomIds, search],
  );

  const d = calendarOnly || q.isError ? undefined : q.data;
  const occupancy = d?.room_occupancy_percent ?? null;
  const occupancyLabel = occupancy === null ? "—" : `${occupancy}%`;

  const dashboardPeriod = `${dashboardFrom} – ${dashboardTo}`;

  return (
    <>
      <div className="page-head">
        <div>
          {!calendarOnly && <p className="eyebrow">{t("dashboard.eyebrow")}</p>}
          <h1>
            {calendarOnly ? t("nav.calendar") : t(`dashboard.greeting.${greeting}`, {
              name: localStorage.getItem("user_name") || "Admin",
            })}
          </h1>
          <p className="muted">{t(calendarOnly ? "operations.calendarDescription" : "dashboard.description")}</p>
        </div>
        <button
          className="primary"
          onClick={() => navigate("/admin/bookings?create=1")}
        >
          + {t("dashboard.createBooking")}
        </button>
      </div>

      {/* MASTER DATE & SEARCH FILTER BAR */}
      <div className="dashboard-filter-bar">
        <div className="dashboard-filter-group dashboard-filter-date">
          <label htmlFor="schedule-from">{t("bookings.fromDate", "Từ ngày")}</label>
          <input
            id="schedule-from"
            type="date"
            value={dashboardFrom}
            max={dashboardTo || undefined}
            onChange={(event) => setDashboardFrom(event.target.value)}
          />
        </div>
        <div className="dashboard-filter-group dashboard-filter-date">
          <label htmlFor="schedule-to">{t("bookings.toDate", "Đến ngày")}</label>
          <input
            id="schedule-to"
            type="date"
            value={dashboardTo}
            min={dashboardFrom || undefined}
            onChange={(event) => setDashboardTo(event.target.value)}
          />
        </div>
        <div className="dashboard-filter-group dashboard-filter-property">
          <label htmlFor="schedule-property">{t("bookingChart.propertyFilter", "Cơ sở lưu trú")}</label>
          <select
            id="schedule-property"
            value={propertyId}
            onChange={(event) => {
              setPropertyId(event.target.value);
              setHiddenRoomIds([]);
            }}
          >
            <option value="">{t("common.allProperties", "Tất cả cơ sở hoạt động")}</option>
            {(properties.data?.data || [])
              .filter((property) => property.status === "ACTIVE")
              .map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
          </select>
        </div>
        <div className="dashboard-filter-group dashboard-filter-search">
          <label htmlFor="schedule-search">{t("common.search")}</label>
          <input
            id="schedule-search"
            type="search"
            placeholder={t("operations.bookingSearch")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="dashboard-quick-presets" style={{ paddingBottom: 2 }}>
          <button
            type="button"
            className={`dashboard-preset-btn ${isPresetToday ? "active" : ""}`}
            onClick={() => handlePreset("today")}
          >
            Hôm nay
          </button>
          <button
            type="button"
            className={`dashboard-preset-btn ${isPresetNext7Days ? "active" : ""}`}
            onClick={() => handlePreset("next7days")}
          >
            7 ngày tới
          </button>
          <button
            type="button"
            className={`dashboard-preset-btn ${isPresetThisMonth ? "active" : ""}`}
            onClick={() => handlePreset("thisMonth")}
          >
            Tháng này
          </button>
        </div>
      </div>

      {!calendarOnly && q.isLoading && <Loading />}
      {!calendarOnly && q.isError && (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      )}

      {/* STATS OVERVIEW */}
      {d && <div className="stats" role="region" aria-label={t("dashboard.stats")}>
        <Stat
          label={t("dashboard.revenue")}
          value={money(d.revenue.paid_revenue)}
          delta="—"
          sub={dashboardPeriod}
        />
        <Stat
          label={t("dashboard.bookings")}
          value={String(d.bookings.total)}
          delta="—"
          sub={dashboardPeriod}
        />
        <Stat
          label={t("dashboard.occupancy")}
          value={occupancyLabel}
          delta="—"
          sub={t("dashboard.occupancyBasis")}
        />
        <Stat
          label={t("dashboard.activeRooms")}
          value={`${d.rooms.available} / ${d.rooms.total}`}
          delta=""
          sub={t("dashboard.online")}
        />
      </div>}

      {/* GANTT TIMELINE CHART */}
      <div className="panel chart-panel">
        <div className="panel-head hourly-chart-heading">
          <div>
            <h3>{t("bookingChart.hourlyTitle", "Lịch đặt phòng theo giờ & ngày")}</h3>
            <span>
              {dashboardPeriod} · {t("bookingChart.activeRooms", { count: visibleRooms.length })}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <details className="gantt-room-picker" style={{ minWidth: 180 }}>
              <summary>
                {t("bookingChart.roomFilter", "Chọn phòng")} ·{" "}
                {visibleRooms.length} / {availableRooms.length}
              </summary>
              {rooms.isLoading ? (
                <p className="muted">{t("common.loading")}</p>
              ) : (
                <div className="gantt-room-options">
                  {availableRooms.map((room) => (
                    <label key={room.id}>
                      <input
                        type="checkbox"
                        checked={!hiddenRoomIds.includes(room.id)}
                        onChange={(event) => {
                          const showRoom = event.target.checked;
                          setHiddenRoomIds((hidden) => showRoom
                            ? hidden.filter((id) => id !== room.id)
                            : [...hidden, room.id]);
                        }}
                      />
                      <span>{room.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </details>
            <span className="chart-note">
              {bookings.isError
                ? t("bookingChart.unavailable")
                : t("operations.bookingCount", { count: filteredBookings.length })}
            </span>
          </div>
        </div>

        {bookings.isLoading || rooms.isLoading ? (
          <Loading />
        ) : rooms.isError ? (
          <ErrorState error={rooms.error} onRetry={() => rooms.refetch()} />
        ) : bookings.isError ? (
          <ErrorState
            error={bookings.error}
            onRetry={() => bookings.refetch()}
          />
        ) : (
          <RoomBookingGantt
            bookings={filteredBookings}
            rooms={visibleRooms}
            startDate={dashboardFrom}
            endDate={dashboardTo}
            onSelectBooking={(b) => setDetailBooking(b)}
          />
        )}
      </div>

      {/* BOTTOM GRID: OCCUPANCY & BOOKINGS TABLE */}
      <div className={calendarOnly ? "calendar-bookings" : "grid2"}>
        {!calendarOnly && <div className="panel">
          <div className="panel-head">
            <div>
              <h3>{t("dashboard.roomOccupancy")}</h3>
              <span>{dashboardPeriod}</span>
            </div>
          </div>
          <div className="donut" style={{ "--occupancy": `${occupancy ?? 0}%` } as CSSProperties}>
            <div>
              <strong>{occupancyLabel}</strong>
              <span>{t("dashboard.occupied")}</span>
            </div>
          </div>
          <div className="legend">
            <span>
              <i className="dot fill" />
              {t("dashboard.occupied")} <b>{occupancyLabel}</b>
            </span>
            <span>
              <i className="dot" />
              {t("dashboard.available")} <b>{occupancy === null ? "—" : `${100 - occupancy}%`}</b>
            </span>
          </div>
        </div>}

        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>
                {t("dashboard.recent", "Đơn đặt phòng")} ({filteredBookings.length})
              </h3>
              <span>
                {search ? `Tìm kiếm: "${search}"` : `Khoảng: ${dashboardPeriod}`}
              </span>
            </div>
          </div>
          <div className="table-wrap">
            {filteredBookings.length === 0 ? (
              <p
                className="muted"
                style={{ padding: "20px", textAlign: "center" }}
              >
                Không có đơn đặt phòng nào phù hợp trong khoảng thời gian này.
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>{t("table.booking", "Mã đơn")}</th>
                    <th>{t("table.guest", "Khách hàng")}</th>
                    <th>Phòng</th>
                    <th>{t("table.time", "Thời gian")}</th>
                    <th>{t("common.status", "Trạng thái")}</th>
                    <th>{t("table.total", "Tổng tiền")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.slice(0, 15).map((b) => (
                    <tr
                      key={b.id}
                      style={{ cursor: "pointer" }}
                      onClick={() => setDetailBooking(b)}
                    >
                      <td>
                        <b>{b.booking_code}</b>
                      </td>
                      <td>
                        <div>
                          {b.guest_name ||
                            b.guest_email ||
                            b.profiles?.full_name ||
                            b.profiles?.email ||
                            "—"}
                        </div>
                        {(b.guest_phone || b.guest_email) && (
                          <small className="muted">
                            {b.guest_phone || b.guest_email}
                          </small>
                        )}
                      </td>
                      <td>{b.rooms?.name || "—"}</td>
                      <td style={{ fontSize: "12px" }}>
                        <div>
                          {new Date(b.start_at).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                          })}{" "}
                          {new Date(b.start_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        <div className="muted">
                          đến{" "}
                          {new Date(b.end_at).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                          })}{" "}
                          {new Date(b.end_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={b.status} />
                      </td>
                      <td>
                        <b>{money(b.total)}</b>
                        {b.voucher_type && <small className="subline">{voucherLabel(b, t)} · −{money(Number(b.voucher_amount))}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* QUICK BOOKING DETAIL MODAL */}
      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={detailBooking?.booking_code || "Chi tiết đặt phòng"}
        description={
          detailBooking
            ? `${new Date(detailBooking.start_at).toLocaleString()} – ${new Date(detailBooking.end_at).toLocaleString()}`
            : ""
        }
        footer={
          detailBooking ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
              <button
                type="button"
                className="primary"
                onClick={() => setReceiptBooking(detailBooking)}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <FileText size={16} /> Xuất biên lai
              </button>
              <button className="ghost" onClick={() => setDetailBooking(null)}>
                Đóng
              </button>
            </div>
          ) : (
            <button className="primary" onClick={() => setDetailBooking(null)}>
              Đóng
            </button>
          )
        }
      >
        {detailBooking && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: "14px",
                background: "var(--color-surface-2)",
                borderRadius: "10px",
                border: "1px solid var(--color-border)",
              }}
            >
              {/* 1. Trạng thái đơn */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  paddingBottom: "8px",
                  borderBottom: "1px solid var(--color-border)",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: "0.85rem", fontWeight: 700, minWidth: "110px" }}>
                  Trạng thái đơn
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <StatusBadge status={detailBooking.status} />
                  <select
                    aria-label="Đổi trạng thái đơn"
                    value={detailBooking.status}
                    disabled={updateStatus.isPending}
                    className="status-inline-select"
                    onChange={(event) =>
                      changeStatus(detailBooking, event.target.value as Booking["status"])
                    }
                  >
                    {[
                      "PENDING",
                      "CONFIRMED",
                      "CHECKED_IN",
                      "CHECKED_OUT",
                      "CANCELLED",
                      "NO_SHOW",
                    ].map((value) => (
                      <option key={value} value={value}>
                        {t(`status.${value}`, value)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Thanh toán */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  paddingBottom: "8px",
                  borderBottom: "1px solid var(--color-border)",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: "0.85rem", fontWeight: 700, minWidth: "110px" }}>
                  Thanh toán
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <StatusBadge status={detailBooking.payment_status} />
                  <select
                    aria-label="Đổi trạng thái thanh toán"
                    value={detailBooking.payment_status}
                    disabled={updatePaymentStatus.isPending || isCoveredByVoucher(detailBooking)}
                    className="status-inline-select"
                    onChange={(event) => {
                      const next = event.target.value as
                        | "UNPAID"
                        | "PARTIAL"
                        | "PAID"
                        | "FAILED"
                        | "REFUNDED";
                      if (next === detailBooking.payment_status) return;
                      if (next === "PARTIAL") {
                        setPartialPayTarget({
                          booking: detailBooking,
                          amount: Math.max(1, Math.round(detailBooking.total / 2)),
                        });
                        return;
                      }
                      updatePaymentStatus.mutate({
                        id: detailBooking.id,
                        next,
                        amount: detailBooking.total,
                        currentBookingStatus: detailBooking.status,
                      });
                    }}
                  >
                    {["UNPAID", "PARTIAL", "PAID", "REFUNDED", "FAILED"].map((value) => (
                      <option key={value} value={value}>
                        {t(`status.${value}`, value)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Dọn phòng */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: "0.85rem", fontWeight: 700, minWidth: "110px" }}>
                  Dọn phòng
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  {detailBooking.cleaning_status === "CLEANED" ? (
                    <span
                      className="badge badge-success"
                      style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                    >
                      <CheckCircle2 size={13} /> Đã dọn
                    </span>
                  ) : (
                    <span
                      className="badge badge-warning"
                      style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                    >
                      <AlertCircle size={13} /> Chưa dọn
                    </span>
                  )}
                  {canChangeCleaningStatus(detailBooking.status) && (
                    <select
                      aria-label="Cập nhật trạng thái dọn phòng"
                      value={detailBooking.cleaning_status || "UNCLEANED"}
                      disabled={updateCleaningStatus.isPending}
                      className="status-inline-select"
                      onChange={(event) =>
                        updateCleaningStatus.mutate({
                          id: detailBooking.id,
                          cleaning_status: event.target.value as "UNCLEANED" | "CLEANED",
                        })
                      }
                    >
                      <option value="UNCLEANED">Chưa dọn</option>
                      <option value="CLEANED">Đã dọn</option>
                    </select>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div>
                <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.8rem" }}>
                  Khách hàng
                </p>
                <b>{detailBooking.guest_name || "—"}</b>
                {detailBooking.guest_phone && (
                  <div style={{ fontSize: "0.85rem" }}>SĐT: {detailBooking.guest_phone}</div>
                )}
                {detailBooking.guest_email && (
                  <div style={{ fontSize: "0.85rem" }}>Email: {detailBooking.guest_email}</div>
                )}
              </div>
              <div>
                <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.8rem" }}>
                  Phòng & Khách
                </p>
                <b>{detailBooking.rooms?.name || "Phòng"}</b>
                <div style={{ fontSize: "0.85rem" }}>{detailBooking.guest_count} khách</div>
              </div>
            </div>

            <div
              style={{
                borderTop: "1px solid var(--color-border)",
                paddingTop: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem", fontWeight: 600 }}>
                  Chi tiết các khoản phí
                </p>
                {detailBooking.price_breakdown?.pricing_rule_name && (
                  <span
                    style={{
                      fontSize: "11px",
                      background: "var(--color-surface)",
                      padding: "2px 8px",
                      borderRadius: "6px",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-muted)",
                    }}
                  >
                    {detailBooking.price_breakdown.pricing_rule_name}
                  </span>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "4px" }}>
                <span>• Tiền phòng cơ bản:</span>
                <span>
                  {money(
                    detailBooking.price_breakdown?.room_price !== undefined
                      ? detailBooking.price_breakdown.room_price
                      : (detailBooking.subtotal || detailBooking.total) -
                          (detailBooking.price_breakdown?.extra_guest_fee || 0),
                  )}
                </span>
              </div>

              {Number(detailBooking.price_breakdown?.extra_guest_fee || 0) > 0 ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.85rem",
                    marginBottom: "4px",
                    color: "var(--color-warning)",
                  }}
                >
                  <span>
                    • Phụ thu khách thêm ({detailBooking.price_breakdown?.extra_guest_count} khách, từ người thứ{" "}
                    {(detailBooking.price_breakdown?.standard_guest_count ?? 2) + 1}):
                  </span>
                  <span>+{money(detailBooking.price_breakdown!.extra_guest_fee!)}</span>
                </div>
              ) : detailBooking.guest_count > 2 ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.85rem",
                    marginBottom: "4px",
                    color: "var(--color-warning)",
                  }}
                >
                  <span>
                    • Phụ thu khách thêm ({detailBooking.guest_count - 2} khách, từ người thứ 3):
                  </span>
                  <span>+{money((detailBooking.guest_count - 2) * 100000)}</span>
                </div>
              ) : null}

              {discountLines(detailBooking, t).map(({ label, amount }) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "4px", color: "var(--color-success)" }}>
                  <span>• {label}:</span>
                  <span>−{money(amount)}</span>
                </div>
              ))}

              {Number(detailBooking.checkout_surcharge) > 0 && (
                <div className="price-breakdown-item">
                  <span>{t("bookings.checkoutSurcharge")}</span><span>+{money(Number(detailBooking.checkout_surcharge))}</span>
                </div>
              )}
              {Number(detailBooking.tax) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "4px" }}>
                  <span>• Thuế / Phí dịch vụ:</span>
                  <span>+{money(detailBooking.tax)}</span>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "1.05rem",
                  fontWeight: "bold",
                  borderTop: "1px dashed var(--color-border)",
                  paddingTop: "6px",
                  marginTop: "6px",
                }}
              >
                <span>Tổng tiền:</span>
                <span>{money(detailBooking.total)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* BOOKING RECEIPT MODAL */}
      {/* PARTIAL PAYMENT AMOUNT MODAL */}
      <Modal
        open={Boolean(partialPayTarget)}
        onClose={() => setPartialPayTarget(null)}
        title="Ghi nhận thanh toán một phần"
        description={
          partialPayTarget
            ? `${partialPayTarget.booking.booking_code} · Tổng đơn: ${money(partialPayTarget.booking.total)}`
            : ""
        }
        footer={
          <>
            <button type="button" className="ghost" onClick={() => setPartialPayTarget(null)}>
              {t("common.cancel", "Hủy")}
            </button>
            <button
              type="submit"
              className="primary"
              form="dashboard-partial-payment-form"
              disabled={updatePaymentStatus.isPending}
            >
              {updatePaymentStatus.isPending ? t("common.loading", "Đang lưu...") : t("common.save", "Xác nhận")}
            </button>
          </>
        }
      >
        {partialPayTarget && (
          <form
            id="dashboard-partial-payment-form"
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              if (!partialPayTarget.amount || partialPayTarget.amount <= 0) {
                toast.error("Số tiền không hợp lệ");
                return;
              }
              updatePaymentStatus.mutate(
                {
                  id: partialPayTarget.booking.id,
                  next: "PARTIAL",
                  amount: partialPayTarget.amount,
                  currentBookingStatus: partialPayTarget.booking.status,
                },
                { onSuccess: () => setPartialPayTarget(null) },
              );
            }}
          >
            <label className="span-2">
              <span>Số tiền đã thanh toán (VNĐ)</span>
              <MoneyInput
                data-initial-focus
                value={partialPayTarget.amount}
                onChange={(val) =>
                  setPartialPayTarget((prev) => (prev ? { ...prev, amount: val } : null))
                }
              />
            </label>
          </form>
        )}
      </Modal>

      {checkoutTarget && (
        <CheckoutModal booking={checkoutTarget} busy={updateStatus.isPending}
          onClose={() => setCheckoutTarget(null)}
          onConfirm={(surcharge) => updateStatus.mutate({
            id: checkoutTarget.id, next: "CHECKED_OUT", surcharge,
          })}
        />
      )}
      {receiptBooking && (
        <BookingReceiptModal
          booking={receiptBooking}
          onClose={() => setReceiptBooking(null)}
        />
      )}
    </>
  );
}

function Stat({
  label,
  value,
  delta,
  sub,
}: {
  label: string;
  value: string;
  delta: string;
  sub: string;
}) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
      <div>
        <em>{delta}</em>
        <small>{sub}</small>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { Plus, Eye, FileText, CheckCircle2, AlertCircle, Pencil } from "lucide-react";
import DatePicker from "react-datepicker";
import { format, isValid, parse } from "date-fns";
import "react-datepicker/dist/react-datepicker.css";
import { BookingReceiptModal } from "./BookingReceiptModal";
import { CheckoutModal } from "./CheckoutModal";
import { matchesBookingSearch } from "./booking-search";
import { canChangeCleaningStatus } from "./cleaning-status";
import { discountLines, isCoveredByVoucher, voucherLabel } from "./voucher-display";
import { formatVND } from "../../utils/format";
import {
  bookingsApi,
  pricingPlansApi,
  paymentsApi,
  propertiesApi,
  roomsApi,
} from "../dashboard/api";
import { apiError } from "../../services/http";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/ui/MoneyInput";
import type { Booking, VoucherType } from "../../types/api";

const formatDateOnly = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const getTodayStr = () => formatDateOnly(new Date());
const getTomorrowStr = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatDateOnly(d);
};

const toDateTimeInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const parseDateTimeInput = (value: string) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const pickerFormat = "dd/MM/yyyy HH:mm";
const isCompletePickerDate = (value: string) => {
  const date = parse(value, pickerFormat, new Date());
  return isValid(date) && format(date, pickerFormat) === value;
};
const getDefaultBookingForm = () => {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  return {
    property_id: "",
    pricing_plan_id: "",
    room_id: null as string | null,
    start_at: toDateTimeInput(start),
    end_at: "",
    guest_count: "2",
    guest_name: "",
    guest_phone: "",
    guest_email: "",
    notes: "",
    voucher_type: "" as VoucherType | "",
    voucher_value: "",
  };
};

const FORWARD_STATUS_TRANSITIONS: Record<string, string[]> = {
  PENDING: ["PENDING", "CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CONFIRMED", "CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["CHECKED_IN", "CHECKED_OUT", "CANCELLED"],
  CHECKED_OUT: ["CHECKED_OUT"],
  CANCELLED: ["CANCELLED"],
  EXPIRED: ["EXPIRED"],
  NO_SHOW: ["NO_SHOW"],
};

const getAvailableStatusOptions = (currentStatus: string) => {
  return FORWARD_STATUS_TRANSITIONS[currentStatus] || [currentStatus];
};

const isStatusTerminal = (status: string) => {
  const allowed = FORWARD_STATUS_TRANSITIONS[status];
  return !allowed || allowed.length <= 1;
};

export function BookingsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusWrapRef = useRef<HTMLDivElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const [from, setFrom] = useState(getTodayStr);
  const [to, setTo] = useState(getTomorrowStr);
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState<Booking | null>(null);
  const createOpen = searchParams.get("create") === "1" || editing !== null;
  const setCreateOpen = (open: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (open) next.set("create", "1");
    else next.delete("create");
    setSearchParams(next, { replace: true });
  };
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<Booking | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [partialPayTarget, setPartialPayTarget] = useState<{
    booking: Booking;
    amount: number;
  } | null>(null);
  const [bookingDraft, setBookingForm] = useState(getDefaultBookingForm);
  const [invalidDates, setInvalidDates] = useState<{ start: string | null; end: string | null }>({ start: null, end: null });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        statusWrapRef.current &&
        !statusWrapRef.current.contains(e.target as Node)
      ) {
        setStatusDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getStatusReason = (nextStatus: string) => {
    if (nextStatus === "CANCELLED") return "Booking cancelled by admin";
    if (nextStatus === "NO_SHOW") return "Guest no-show";
    if (nextStatus === "EXPIRED") return "Booking expired";
    if (nextStatus === "CHECKED_IN") return "Checked in";
    if (nextStatus === "CHECKED_OUT") return "Checked out";
    return "Admin status update";
  };

  const statusParam =
    selectedStatuses.length > 0 ? selectedStatuses.join(",") : undefined;

  const q = useQuery({
    queryKey: ["admin-bookings", from, to, statusParam],
    queryFn: () =>
      bookingsApi.list({
        offset: 0,
        limit: 100,
        from: from || undefined,
        to: to || undefined,
        status: statusParam,
      }),
  });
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
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      setDetailBooking((current) =>
        current && current.id === variables.id
          ? { ...current, ...response.data, status: variables.next }
          : current,
      );
      toast.success(t("bookings.statusSaved"));
    },
    onError: (error) =>
      toast.error(`${t("bookings.statusError")} ${apiError(error)}`),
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

      // If marked as PAID and booking was PENDING, auto confirm
      if (next === "PAID" && currentBookingStatus === "PENDING") {
        try {
          await bookingsApi.updateStatus(id, "CONFIRMED", "Tự động xác nhận sau khi thanh toán");
        } catch {
          // Handled or already auto-confirmed by backend
        }
      }

      return res;
    },
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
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
          ? "Đã thanh toán & tự động xác nhận đơn đặt phòng (CONFIRMED)"
          : (t("payments.saved") || "Đã cập nhật trạng thái thanh toán"),
      );
    },
    onError: (error) =>
      toast.error(`${t("payments.saveError") || "Lỗi lưu thanh toán:"} ${apiError(error)}`),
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
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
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
  const properties = useQuery({
    queryKey: ["admin-properties-for-booking"],
    queryFn: () => propertiesApi.list({ offset: 0, limit: 100, status: "ACTIVE" }),
    staleTime: 60_000,
  });
  const pricingPlans = useQuery({
    queryKey: ["admin-pricing-plans"],
    queryFn: pricingPlansApi.list,
    enabled: createOpen,
  });
  const allRooms = useQuery({
    queryKey: ["admin-all-rooms-for-booking"],
    queryFn: () =>
      roomsApi.list({
        offset: 0,
        limit: 100,
        status: "AVAILABLE",
      }),
    staleTime: 60_000,
  });

  const activeProperties = properties.data?.data.filter((p) => p.status === "ACTIVE");
  const propertyId = bookingDraft.property_id || activeProperties?.[0]?.id || "";
  const pricingLocked = editing !== null && (
    !["PENDING", "CONFIRMED"].includes(editing.status) || Number(editing.checkout_surcharge || 0) > 0 ||
    (editing.payment_status !== "UNPAID" && !isCoveredByVoucher(editing))
  );
  const availableRooms =
    allRooms.data?.data.filter((room) => room.property_id === propertyId) || [];
  const selectedRoom = availableRooms.find((room) => room.id === bookingDraft.room_id);
  const bookingForm = {
    ...bookingDraft,
    property_id: propertyId,
    room_id: editing && bookingDraft.room_id === editing.room_id ? editing.room_id :
      bookingDraft.room_id === "" ? "" : selectedRoom?.id ?? availableRooms[0]?.id ?? "",
  };
  const editBooking = (booking: Booking) => {
    setEditing(booking);
    setInvalidDates({ start: null, end: null });
    setBookingForm({
      property_id: booking.property_id, room_id: booking.room_id,
      pricing_plan_id: booking.pricing_plan_id ?? "",
      start_at: toDateTimeInput(new Date(booking.start_at)), end_at: toDateTimeInput(new Date(booking.end_at)),
      guest_count: String(booking.guest_count), guest_name: booking.guest_name ?? "",
      guest_phone: booking.guest_phone ?? "", guest_email: booking.guest_email ?? "",
      notes: booking.notes ?? "", voucher_type: booking.voucher_type ?? "",
      voucher_value: booking.voucher_value == null ? "" : String(booking.voucher_value),
    });
  };

  const selectedProperty = properties.data?.data.find(
    (property) => property.id === bookingForm.property_id,
  );
  const startDate = parseDateTimeInput(bookingForm.start_at);
  const endDate = parseDateTimeInput(bookingForm.end_at);
  const guestCount = Number(bookingForm.guest_count);
  const normalizedVoucherValue = bookingForm.voucher_value.replace(",", ".");
  const voucherValue = Number(normalizedVoucherValue);
  const voucherValid = !bookingForm.voucher_type || (voucherValue > 0 && (
    bookingForm.voucher_type === "PERCENT"
      ? voucherValue <= 100 && /^\d+(?:\.\d{1,2})?$/.test(normalizedVoucherValue)
      : Number.isSafeInteger(voucherValue) && voucherValue <= 9_999_999_999
  ));
  const voucher = bookingForm.voucher_type && voucherValid
    ? { type: bookingForm.voucher_type, value: voucherValue }
    : undefined;

  const canCalculatePrice =
    Boolean(bookingForm.room_id) &&
    (editing !== null || Boolean(bookingForm.pricing_plan_id)) &&
    Boolean(bookingForm.start_at) &&
    Boolean(bookingForm.end_at) &&
    Boolean(startDate) &&
    Boolean(endDate) &&
    !invalidDates.start && !invalidDates.end &&
    startDate! < endDate! &&
    Number.isSafeInteger(guestCount) && guestCount > 0;

  const originalStart = editing ? toDateTimeInput(new Date(editing.start_at)) : null;
  const originalEnd = editing ? toDateTimeInput(new Date(editing.end_at)) : null;
  const keepSavedPrice = editing && bookingForm.room_id === editing.room_id &&
    bookingForm.start_at === originalStart && bookingForm.end_at === originalEnd && guestCount === editing.guest_count &&
    (bookingForm.voucher_type || null) === (editing.voucher_type ?? null) && voucherValue === Number(editing.voucher_value ?? 0);
  const quote = canCalculatePrice && voucherValid && !keepSavedPrice ? JSON.stringify({
    room_id: bookingForm.room_id,
    pricing_plan_id: bookingForm.pricing_plan_id || undefined,
    start_at: new Date(bookingForm.start_at).toISOString(),
    end_at: new Date(bookingForm.end_at).toISOString(),
    guest_count: guestCount,
    voucher_type: voucher?.type,
    voucher_value: voucher?.value,
  }) : null;

  const [settledQuote, setSettledQuote] = useState<typeof quote>(null);
  useEffect(() => {
    if (!createOpen || !quote) return;
    const timer = window.setTimeout(() => setSettledQuote(quote), 250);
    return () => window.clearTimeout(timer);
  }, [createOpen, quote]);
  const quoteIsCurrent = quote !== null && quote === settledQuote;

  const priceEstimate = useQuery({
    queryKey: ["booking-price-estimate", settledQuote],
    queryFn: ({ signal }) => bookingsApi.calculatePrice(JSON.parse(settledQuote!), signal),
    enabled: createOpen && quoteIsCurrent,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const voucherConfirmed = keepSavedPrice || !voucher || (
    quoteIsCurrent && !priceEstimate.isPlaceholderData && !priceEstimate.isError &&
    priceEstimate.data?.data?.voucher_type === voucher.type &&
    Number(priceEstimate.data.data.voucher_value) === voucher.value &&
    priceEstimate.data.data.voucher_amount != null
  );
  const quoteError = priceEstimate.isError ? apiError(priceEstimate.error) : "";
  const manualQuote = quoteError.startsWith("Cần báo giá thủ công.");
  const estimate = bookingForm.end_at && !keepSavedPrice && !manualQuote ? priceEstimate.data?.data : undefined;
  const updatingQuote = Boolean(quote && (!quoteIsCurrent || priceEstimate.isFetching || priceEstimate.isPlaceholderData));
  const selectedPriceReady = editing !== null ||
    (quoteIsCurrent && !updatingQuote && !priceEstimate.isError && Boolean(priceEstimate.data?.data));
  const estimateNotice = !voucherValid ? t("voucher.invalid") :
    !editing && !bookingForm.pricing_plan_id ? t("bookings.choosePricingPlan") :
    invalidDates.start || invalidDates.end ? t("bookings.dateFormatHint") :
    !canCalculatePrice ? t("bookings.quoteNeedsDetails") :
    updatingQuote ? t("bookings.quoteUpdating") :
    priceEstimate.isError ? (manualQuote ? quoteError : `${t("bookings.quoteFailed")} (${quoteError})`) :
    !voucherConfirmed ? t("voucher.unconfirmed") : "";

  const createBooking = useMutation({
    mutationFn: () => {
      const payload = {
        room_id: bookingForm.room_id,
        pricing_plan_id: bookingForm.pricing_plan_id || undefined,
        start_at: new Date(editing && bookingForm.start_at === originalStart ? editing.start_at : bookingForm.start_at).toISOString(),
        end_at: new Date(editing && bookingForm.end_at === originalEnd ? editing.end_at : bookingForm.end_at).toISOString(),
        guest_count: guestCount,
        guest_name: bookingForm.guest_name.trim() || undefined,
        guest_phone: bookingForm.guest_phone.trim() || undefined,
        guest_email: bookingForm.guest_email.trim() || undefined,
        notes: bookingForm.notes || undefined,
        voucher,
      };
      if (editing) {
        if (!editing.updated_at) throw new Error(t("bookings.editReload"));
        return bookingsApi.edit(editing.id, editing.updated_at, payload);
      }
      return bookingsApi.create(payload);
    },
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-payments-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-booking-chart"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      if (editing) {
        setDetailBooking((current) => current?.id === editing.id ? { ...current, ...response.data } : current);
        toast.success(t("bookings.editSaved"));
      }
      setEditing(null);
      setCreateOpen(false);
      setBookingForm(getDefaultBookingForm());
      setInvalidDates({ start: null, end: null });
      const total = response?.data?.total;
      if (!editing) toast.success(
        typeof total === "number"
          ? t("bookings.createdWithTotal", {
              amount: new Intl.NumberFormat("vi-VN").format(total),
            })
          : t("bookings.created"),
      );
    },
    onError: (error) =>
      toast.error(`${t(editing ? "bookings.editError" : "bookings.createError")} ${apiError(error)}`),
  });
  const closeBookingForm = () => {
    if (createBooking.isPending) return;

    if (editing) {
      setEditing(null);
      setBookingForm(getDefaultBookingForm());
      setInvalidDates({ start: null, end: null });
    }
    setCreateOpen(false);
  };
  const data = useMemo(
    () => (q.data?.data || []).filter((booking) => matchesBookingSearch(booking, search)),
    [q.data, search],
  );
  const submitBooking = (event: React.FormEvent) => {
    event.preventDefault();
    if (createBooking.isPending) return;

    if (!bookingForm.property_id) {
      toast.error(t("bookings.propertyRequired", "Vui lòng chọn cơ sở lưu trú"));
      return;
    }
    if (!bookingForm.room_id) {
      toast.error(t("bookings.roomRequired", "Vui lòng chọn phòng"));
      return;
    }
    if (!editing && !bookingForm.pricing_plan_id) {
      toast.error(t("bookings.choosePricingPlan"));
      return;
    }

    const startAt = new Date(bookingForm.start_at);
    if (invalidDates.start || !bookingForm.start_at || Number.isNaN(startAt.getTime())) {
      toast.error(t("bookings.startAtRequired", "Vui lòng chọn thời gian nhận phòng hợp lệ"));
      return;
    }

    const endAt = new Date(bookingForm.end_at);
    if (invalidDates.end || !bookingForm.end_at || Number.isNaN(endAt.getTime())) {
      toast.error(t("bookings.endAtRequired", "Vui lòng chọn thời gian trả phòng hợp lệ"));
      return;
    }

    if (startAt >= endAt) {
      toast.error(t("bookings.invalidTimeRange", "Thời gian trả phòng phải sau thời gian nhận phòng"));
      return;
    }

    if (
      !Number.isSafeInteger(guestCount) ||
      guestCount <= 0
    ) {
      toast.error(
        t("bookings.guestCountInvalid", "Số lượng khách phải là số nguyên lớn hơn 0"),
      );
      return;
    }

    if (!bookingForm.guest_name.trim() && (!editing || editing.guest_name)) {
      toast.error(t("bookings.guestNameRequired", "Vui lòng nhập tên khách hàng"));
      return;
    }

    const phone = bookingForm.guest_phone.trim();
    if (!phone && (!editing || editing.guest_phone)) {
      toast.error(t("bookings.guestPhoneRequired", "Vui lòng nhập số điện thoại khách hàng"));
      return;
    }
    const digitCount = phone.replace(/\D/g, "").length;
    if (phone && phone !== editing?.guest_phone && (!/^\+?[\d\s().-]+$/.test(phone) || digitCount < 8 || digitCount > 15)) {
      toast.error(t("bookings.guestPhoneInvalid", "Số điện thoại phải có từ 8 đến 15 chữ số"));
      return;
    }

    const email = bookingForm.guest_email.trim();
    if (email && email !== editing?.guest_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error(t("bookings.guestEmailInvalid", "Địa chỉ email không hợp lệ"));
      return;
    }

    if (!keepSavedPrice && quoteIsCurrent && priceEstimate.isError) {
      toast.error(apiError(priceEstimate.error));
      return;
    }
    if (!selectedPriceReady) {
      toast.error(t("bookings.quoteUpdating"));
      return;
    }
    if (!voucherValid || !voucherConfirmed) {
      toast.error(t(voucherValid ? "voucher.unconfirmed" : "voucher.invalid"));
      return;
    }
    createBooking.mutate();
  };
  return (
    <>
      <PageHead title={t("nav.bookings")} desc={t("management.bookingsDesc")} />
      <div className="panel">
        <div className="toolbar bookings-toolbar">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("operations.bookingSearch")}
            aria-label={t("common.search")}
          />
          <label className="booking-date-filter">
            <span>{t("bookings.fromDate")}</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="booking-date-filter">
            <span>{t("bookings.toDate")}</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <div className="status-multiselect-wrap" ref={statusWrapRef}>
            <button
              type="button"
              className="status-multiselect-btn"
              onClick={() => setStatusDropdownOpen((open) => !open)}
            >
              <span>
                {selectedStatuses.length === 0
                  ? "Trạng thái: Tất cả"
                  : `Trạng thái: ${selectedStatuses.length} đã chọn`}
              </span>
              <span style={{ fontSize: 10, color: "var(--color-muted)" }}>▼</span>
            </button>
            {statusDropdownOpen && (
              <div className="status-multiselect-dropdown">
                <label
                  className={`status-option-item ${selectedStatuses.length === 0 ? "active" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedStatuses.length === 0}
                    onChange={() => setSelectedStatuses([])}
                  />
                  <span>Tất cả (All)</span>
                </label>
                <div className="status-dropdown-divider" />
                {[
                  "PENDING",
                  "CONFIRMED",
                  "CHECKED_IN",
                  "CHECKED_OUT",
                  "CANCELLED",
                  "EXPIRED",
                  "NO_SHOW",
                ].map((st) => {
                  const isChecked = selectedStatuses.includes(st);
                  return (
                    <label
                      key={st}
                      className={`status-option-item ${isChecked ? "active" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          if (isChecked) {
                            setSelectedStatuses(
                              selectedStatuses.filter((s) => s !== st),
                            );
                          } else {
                            setSelectedStatuses([...selectedStatuses, st]);
                          }
                        }}
                      />
                      <StatusBadge status={st} />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <button ref={createButton} className="primary" onClick={() => setCreateOpen(true)}>
            <Plus size={17} />
            {t("dashboard.createBooking")}
          </button>
        </div>
        {q.isLoading ? <Loading /> : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : <div className="table-wrap bookings-table">
          <table>
            <thead>
              <tr>
                <th>{t("table.booking")}</th>
                <th>{t("table.guest")}</th>
                <th>{t("table.time")}</th>
                <th>{t("common.status")}</th>
                <th>Dọn phòng</th>
                <th>{t("table.payment")}</th>
                <th>{t("table.total")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {data.length ? (
                data.map((b) => (
                  <tr key={b.id}>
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
                      {b.guest_name && (b.guest_email || b.guest_phone) && (
                        <small className="subline">
                          {b.guest_email || b.guest_phone}
                        </small>
                      )}
                    </td>
                    <td>{new Date(b.start_at).toLocaleString()}</td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        <div>
                          <StatusBadge status={b.status} />
                        </div>
                        <select
                          aria-label={t("bookings.changeStatus")}
                          value={b.status}
                          disabled={updateStatus.isPending || isStatusTerminal(b.status)}
                          className="status-inline-select"
                          onChange={(event) =>
                            changeStatus(b, event.target.value as Booking["status"])
                          }
                        >
                          {getAvailableStatusOptions(b.status).map((value) => (
                            <option key={value} value={value}>
                              {t(`status.${value}`, value)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        <div>
                          {b.cleaning_status === "CLEANED" ? (
                            <span
                              className="badge badge-success"
                              style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "11px", fontWeight: 600 }}
                            >
                              <CheckCircle2 size={12} /> Đã dọn
                            </span>
                          ) : (
                            <span
                              className="badge badge-warning"
                              style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "11px", fontWeight: 600 }}
                            >
                              <AlertCircle size={12} /> Chưa dọn
                            </span>
                          )}
                        </div>
                        {canChangeCleaningStatus(b.status) && (
                          <select
                            aria-label="Đổi trạng thái dọn phòng"
                            value={b.cleaning_status || "UNCLEANED"}
                            disabled={updateCleaningStatus.isPending}
                            className="status-inline-select"
                            onChange={(event) =>
                              updateCleaningStatus.mutate({
                                id: b.id,
                                cleaning_status: event.target.value as "UNCLEANED" | "CLEANED",
                              })
                            }
                          >
                            <option value="UNCLEANED">Chưa dọn</option>
                            <option value="CLEANED">Đã dọn</option>
                          </select>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        <div>
                          <StatusBadge status={b.payment_status} />
                        </div>
                        <select
                          aria-label="Đổi trạng thái thanh toán"
                          value={b.payment_status}
                          disabled={updatePaymentStatus.isPending || isCoveredByVoucher(b)}
                          className="status-inline-select"
                          onChange={(event) => {
                            const next = event.target.value as
                              | "UNPAID"
                              | "PARTIAL"
                              | "PAID"
                              | "FAILED"
                              | "REFUNDED";
                            if (next === b.payment_status) return;
                            if (next === "PARTIAL") {
                              setPartialPayTarget({
                                booking: b,
                                amount: Math.max(1, Math.round(b.total / 2)),
                              });
                              return;
                            }
                            updatePaymentStatus.mutate({
                              id: b.id,
                              next,
                              amount: b.total,
                              currentBookingStatus: b.status,
                            });
                          }}
                        >
                          {[
                            "UNPAID",
                            "PARTIAL",
                            "PAID",
                            "REFUNDED",
                            "FAILED",
                          ].map((value) => (
                            <option key={value} value={value}>
                              {t(`status.${value}`, value)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td>
                      {formatVND(b.total)}
                      {b.voucher_type && <small className="subline">{voucherLabel(b, t)} · −{formatVND(Number(b.voucher_amount))}</small>}
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          className="ghost icon-btn"
                          onClick={() => setDetailBooking(b)}
                          title={t("common.viewAll")}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          className="ghost icon-btn"
                          onClick={() => editBooking(b)}
                          title={t("bookings.editTitle")}
                          aria-label={t("bookings.editTitle")}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="ghost icon-btn"
                          onClick={() => setReceiptBooking(b)}
                          title="Xuất biên lai"
                          style={{ color: "var(--color-primary-text)" }}
                        >
                          <FileText size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    {t("common.empty")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>}
      </div>
      <Modal
        open={createOpen}
        restoreFocusFallback={createButton}
        onClose={closeBookingForm}
        title={t(editing ? "bookings.editTitle" : "bookings.createTitle")}
        description={editing?.booking_code ?? t("management.bookingsDesc")}
        footer={
          <>
            <button type="button" className="ghost" onClick={closeBookingForm} disabled={createBooking.isPending}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="primary"
              form="booking-create-form"
              disabled={createBooking.isPending || Boolean(voucher && updatingQuote) || !selectedPriceReady}
            >
              {createBooking.isPending ? t("common.loading") : t("common.save")}
            </button>
          </>
        }
      >
        {properties.isLoading || allRooms.isLoading ? (
          <Loading />
        ) : properties.isError ? (
          <ErrorState
            error={properties.error}
            onRetry={() => properties.refetch()}
          />
        ) : allRooms.isError ? (
          <ErrorState error={allRooms.error} onRetry={() => allRooms.refetch()} />
        ) : (
          <form
            id="booking-create-form"
            className="form-grid"
            noValidate
            onSubmit={submitBooking}
          >
            {pricingLocked && <p className="span-2 muted">{t("bookings.editPricingLocked")}</p>}
            <label>
              <span>{t("form.property")}</span>
              <select
                value={bookingForm.property_id}
                disabled={pricingLocked}
                onChange={(event) => {
                  setBookingForm({
                    ...bookingForm,
                    property_id: event.target.value,
                    room_id: null,
                  });
                }}
              >
                <option value="">{t("form.selectProperty")}</option>
                {editing && !activeProperties?.some((property) => property.id === editing.property_id) &&
                  <option value={editing.property_id}>{editing.properties?.name ?? t("bookings.originalProperty")}</option>}
                {activeProperties?.map((property) => (
                  <option key={property.id} value={property.id}>
                    {property.name}
                  </option>
                ))}
              </select>
            </label>
            {!editing && <label className="span-2">
              <span>{t("bookings.pricingPlanLabel")} *</span>
              <select value={bookingForm.pricing_plan_id} required disabled={pricingPlans.isPending || pricingPlans.isError}
                onChange={(event) => setBookingForm({ ...bookingForm, pricing_plan_id: event.target.value })}>
                <option value="">{t("bookings.choosePricingPlan")}</option>
                {pricingPlans.data?.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
              </select>
              {pricingPlans.isError && <button type="button" className="ghost" onClick={() => pricingPlans.refetch()}>{t("common.retry")}</button>}
            </label>}
            <label>
              <span>{t("table.room", "Phòng")}</span>
              <select
                value={bookingForm.room_id}
                disabled={pricingLocked || !bookingForm.property_id || allRooms.isLoading}
                onChange={(event) =>
                  setBookingForm({
                    ...bookingForm,
                    room_id: event.target.value,
                  })
                }
              >
                <option value="">{t("bookings.selectRoom", "Chọn phòng")}</option>
                {editing && propertyId === editing.property_id && !availableRooms.some((room) => room.id === editing.room_id) &&
                  <option value={editing.room_id}>{editing.rooms?.name ?? t("bookings.originalRoom")}</option>}
                {availableRooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="span-2 booking-date-fields">
              <label>
                <span>{t("bookings.startAt")}</span>
                <DatePicker
                  selected={startDate}
                  disabled={pricingLocked}
                  value={invalidDates.start ?? undefined}
                  onChangeRaw={(event) => {
                    if (event?.target instanceof HTMLInputElement) {
                      const value = event.target.value;
                      setInvalidDates((dates) => ({ ...dates, start: value && !isCompletePickerDate(value) ? value : null }));
                    }
                  }}
                  onChange={(date: Date | null) => {
                    setInvalidDates((dates) => ({ ...dates, start: null }));
                    setBookingForm({
                      ...bookingForm,
                      start_at: date ? toDateTimeInput(date) : "",
                    });
                  }}
                  selectsStart
                  startDate={startDate}
                  endDate={endDate}
                  maxDate={endDate ?? undefined}
                  showTimeSelect
                  timeIntervals={selectedProperty?.booking_interval_minutes || 60}
                  dateFormat={pickerFormat}
                  strictParsing
                  autoComplete="off"
                  ariaInvalid={invalidDates.start === null ? undefined : "true"}
                  placeholderText={t("bookings.startAt")}
                  className="booking-datetime-picker"
                  isClearable
                />
              </label>
              <label>
                <span>{t("bookings.endAt")}</span>
                <DatePicker
                  selected={endDate}
                  disabled={pricingLocked}
                  value={invalidDates.end ?? undefined}
                  onChangeRaw={(event) => {
                    if (event?.target instanceof HTMLInputElement) {
                      const value = event.target.value;
                      setInvalidDates((dates) => ({ ...dates, end: value && !isCompletePickerDate(value) ? value : null }));
                    }
                  }}
                  onChange={(date: Date | null) => {
                    setInvalidDates((dates) => ({ ...dates, end: null }));
                    setBookingForm({
                      ...bookingForm,
                      end_at: date ? toDateTimeInput(date) : "",
                    });
                  }}
                  selectsEnd
                  startDate={startDate}
                  endDate={endDate}
                  minDate={startDate ?? undefined}
                  showTimeSelect
                  timeIntervals={selectedProperty?.booking_interval_minutes || 60}
                  dateFormat={pickerFormat}
                  strictParsing
                  autoComplete="off"
                  ariaInvalid={invalidDates.end === null ? undefined : "true"}
                  placeholderText={t("bookings.endAt")}
                  popperPlacement="bottom-end"
                  className="booking-datetime-picker"
                  isClearable
                />
              </label>
            </div>
            <label>
              <span>{t("bookings.guestCount")}</span>
              <input
                type="number"
                min="2"
                step="1"
                inputMode="numeric"
                value={bookingForm.guest_count}
                disabled={pricingLocked}
                onChange={(event) =>
                  setBookingForm({
                    ...bookingForm,
                    guest_count: event.target.value,
                  })
                }
              />
            </label>
            <label>
              <span>{t("form.name")} *</span>
              <input
                placeholder="Nhập tên khách hàng"
                autoComplete="off"
                value={bookingForm.guest_name}
                onChange={(event) =>
                  setBookingForm({
                    ...bookingForm,
                    guest_name: event.target.value,
                  })
                }
              />
            </label>
            <label>
              <span>{t("bookings.phone")} *</span>
              <input
                type="tel"
                autoComplete="off"
                inputMode="tel"
                placeholder="Nhập số điện thoại"
                value={bookingForm.guest_phone}
                onChange={(event) =>
                  setBookingForm({
                    ...bookingForm,
                    guest_phone: event.target.value,
                  })
                }
              />
            </label>
            <label>
              <span>{t("table.email")}</span>
              <input
                type="email"
                autoComplete="off"
                placeholder="Tùy chọn"
                value={bookingForm.guest_email}
                onChange={(event) =>
                  setBookingForm({
                    ...bookingForm,
                    guest_email: event.target.value,
                  })
                }
              />
            </label>
            <label className="span-2">
              <span>{t("bookings.notes")}</span>
              <textarea
                rows={2}
                value={bookingForm.notes}
                onChange={(event) =>
                  setBookingForm({ ...bookingForm, notes: event.target.value })
                }
              />
            </label>
            <label>
              <span>{t("voucher.title")}</span>
              <select aria-label={t("voucher.title")} value={bookingForm.voucher_type} disabled={pricingLocked} onChange={(event) =>
                setBookingForm({ ...bookingForm, voucher_type: event.target.value as VoucherType | "", voucher_value: "" })
              }>
                <option value="">{t("voucher.none")}</option>
                <option value="PERCENT">{t("voucher.percent")}</option>
                <option value="FIXED">{t("voucher.fixed")}</option>
              </select>
            </label>
            {bookingForm.voucher_type && (
              <label>
                <span>{t(bookingForm.voucher_type === "PERCENT" ? "voucher.percentValue" : "voucher.fixedValue")}</span>
                {bookingForm.voucher_type === "PERCENT" ? (
                  <input
                    type="text" inputMode="decimal"
                    disabled={pricingLocked}
                    aria-label={t("voucher.percentValue")}
                    value={bookingForm.voucher_value} aria-invalid={!voucherValid}
                    onChange={(event) => setBookingForm({ ...bookingForm, voucher_value: event.target.value })}
                  />
                ) : (
                  <MoneyInput allowEmpty value={bookingForm.voucher_value} aria-invalid={!voucherValid}
                    disabled={pricingLocked}
                    aria-label={t("voucher.fixedValue")}
                    onChange={(amount) => setBookingForm({ ...bookingForm, voucher_value: amount ? String(amount) : "" })}
                  />
                )}
              </label>
            )}
            {keepSavedPrice && editing ? <div className="span-2 price-estimate-card">
              {t("table.total")} <strong>{formatVND(editing.total)}</strong>
            </div> : <div className="span-2 price-estimate-card" aria-busy={updatingQuote}>
              <div className="price-estimate-notice muted" role="status">{estimateNotice}</div>
              {estimate && (
                (() => {
                  const p = estimate;
                  const standardCount = p.standard_guest_count ?? 2;
                  const extraCount = p.extra_guest_count ?? Math.max(0, guestCount - standardCount);
                  const extraFee = p.extra_guest_fee ?? 0;
                  const roomPrice = p.room_price ?? p.subtotal;

                  return (
                    <div className="price-breakdown-container">
                      <div className="price-estimate-header">
                        <span className="price-breakdown-title">Chi tiết các khoản phí:</span>
                        {p.pricing_rule_name && (
                          <span className="price-estimate-badge">
                            {p.pricing_rule_name}
                          </span>
                        )}
                      </div>

                      <div className="price-breakdown-list">
                        <div className="price-breakdown-item">
                          <span className="price-item-label">
                            • Tiền phòng ({Math.round((p.duration_minutes / 60) * 10) / 10} giờ):
                          </span>
                          <span className="price-item-value">
                            {new Intl.NumberFormat("vi-VN").format(roomPrice)} ₫
                          </span>
                        </div>

                        <div className="price-breakdown-item">
                          <span className="price-item-label">
                            • Phụ thu khách thêm
                            {extraCount > 0 ? (
                              <span className="price-item-sub">
                                ({extraCount} khách, từ người thứ {standardCount + 1}):
                              </span>
                            ) : (
                              <span className="price-item-sub">
                                (tiêu chuẩn {standardCount} khách):
                              </span>
                            )}
                          </span>
                          <span
                            className="price-item-value"
                            style={{
                              color: extraFee > 0 ? "var(--color-warning)" : "var(--color-muted)",
                            }}
                          >
                            {extraFee > 0
                              ? `+${new Intl.NumberFormat("vi-VN").format(extraFee)} ₫`
                              : "0 ₫"}
                          </span>
                        </div>

                        {Number(p.holiday_surcharge) > 0 && (
                          <div className="price-breakdown-item">
                            <span className="price-item-label">• Phụ thu lễ tết:</span>
                            <span className="price-item-value">
                              +{new Intl.NumberFormat("vi-VN").format(p.holiday_surcharge!)} ₫
                            </span>
                          </div>
                        )}

                        {discountLines(p, t).map(({ label, amount }) => (
                          <div className="price-breakdown-item" key={label}>
                            <span className="price-item-label">• {label}:</span>
                            <span className="price-item-value" style={{ color: "var(--color-success)" }}>
                              −{formatVND(amount)}
                            </span>
                          </div>
                        ))}

                        {Number(p.tax) > 0 && (
                          <div className="price-breakdown-item">
                            <span className="price-item-label">• Thuế / Phí:</span>
                            <span className="price-item-value">
                              +{new Intl.NumberFormat("vi-VN").format(p.tax)} ₫
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="price-breakdown-total-row">
                        <div>
                          <div className="price-total-label">{estimateNotice ? t("bookings.quotePrevious") : t("bookings.quoteCurrent")}</div>
                          <div className="price-total-sub">
                            Thời gian: {Math.round((p.duration_minutes / 60) * 10) / 10} giờ ({p.duration_minutes} phút)
                          </div>
                        </div>
                        <div className="price-estimate-amount">
                          {new Intl.NumberFormat("vi-VN").format(p.total)} {p.currency || "₫"}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>}
          </form>
        )}
      </Modal>

      {/* BOOKING DETAIL MODAL */}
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
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
            <button
              type="button"
              className="primary"
              onClick={() => setReceiptBooking(detailBooking)}
              style={{ display: "flex", alignItems: "center", gap: "6px" }}
            >
              <FileText size={16} /> Xuất biên lai
            </button>
            <button className="ghost" onClick={() => setDetailBooking(null)}>
              {t("common.cancel")}
            </button>
          </div>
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
                    aria-label={t("bookings.changeStatus")}
                    value={detailBooking.status}
                    disabled={updateStatus.isPending || isStatusTerminal(detailBooking.status)}
                    className="status-inline-select"
                    onChange={(event) =>
                      changeStatus(detailBooking, event.target.value as Booking["status"])
                    }
                  >
                    {getAvailableStatusOptions(detailBooking.status).map((value) => (
                      <option key={value} value={value}>
                        {t(`status.${value}`, value)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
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
                    {[
                      "UNPAID",
                      "PARTIAL",
                      "PAID",
                      "REFUNDED",
                      "FAILED",
                    ].map((value) => (
                      <option key={value} value={value}>
                        {t(`status.${value}`, value)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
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
                      <CheckCircle2 size={13} /> Đã dọn phòng
                    </span>
                  ) : (
                    <span
                      className="badge badge-warning"
                      style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                    >
                      <AlertCircle size={13} /> Chưa dọn phòng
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
                <b>
                  {detailBooking.guest_name ||
                    detailBooking.guest_email ||
                    detailBooking.profiles?.full_name ||
                    detailBooking.profiles?.email ||
                    "—"}
                </b>
                {detailBooking.guest_phone && (
                  <div style={{ fontSize: "0.85rem" }}>SĐT: {detailBooking.guest_phone}</div>
                )}
                {detailBooking.guest_email && (
                  <div style={{ fontSize: "0.85rem" }}>Email: {detailBooking.guest_email}</div>
                )}
              </div>
              <div>
                <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.8rem" }}>
                  Số lượng khách
                </p>
                <b>{detailBooking.guest_count} khách</b>
                {detailBooking.created_at && (
                  <div style={{ fontSize: "0.85rem", color: "var(--color-muted)" }}>
                    Tạo lúc: {new Date(detailBooking.created_at).toLocaleString()}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                borderTop: "1px solid var(--color-border)",
                paddingTop: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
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

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", marginBottom: "4px" }}>
                <span>• Tiền phòng cơ bản:</span>
                <span>
                  {new Intl.NumberFormat("vi-VN").format(
                    detailBooking.price_breakdown?.room_price !== undefined
                      ? detailBooking.price_breakdown.room_price
                      : (detailBooking.subtotal || detailBooking.total) -
                          (detailBooking.price_breakdown?.extra_guest_fee || 0),
                  )}{" "}
                  ₫
                </span>
              </div>

              {Number(detailBooking.price_breakdown?.extra_guest_fee || 0) > 0 ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.9rem",
                    marginBottom: "4px",
                    color: "var(--color-warning)",
                  }}
                >
                  <span>
                    • Phụ thu khách thêm ({detailBooking.price_breakdown?.extra_guest_count} khách, từ người thứ{" "}
                    {(detailBooking.price_breakdown?.standard_guest_count ?? 2) + 1}):
                  </span>
                  <span>
                    +{new Intl.NumberFormat("vi-VN").format(detailBooking.price_breakdown!.extra_guest_fee!)} ₫
                  </span>
                </div>
              ) : detailBooking.guest_count > 2 ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.9rem",
                    marginBottom: "4px",
                    color: "var(--color-warning)",
                  }}
                >
                  <span>
                    • Phụ thu khách thêm ({detailBooking.guest_count - 2} khách, từ người thứ 3):
                  </span>
                  <span>
                    +{new Intl.NumberFormat("vi-VN").format((detailBooking.guest_count - 2) * 100000)} ₫
                  </span>
                </div>
              ) : null}

              {discountLines(detailBooking, t).map(({ label, amount }) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", marginBottom: "4px", color: "var(--color-success)" }}>
                  <span>• {label}:</span>
                  <span>−{formatVND(amount)}</span>
                </div>
              ))}

              {Number(detailBooking.checkout_surcharge) > 0 && (
                <div className="price-breakdown-item">
                  <span>{t("bookings.checkoutSurcharge")}</span><span>+{formatVND(detailBooking.checkout_surcharge)}</span>
                </div>
              )}
              {Number(detailBooking.tax) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", marginBottom: "4px" }}>
                  <span>• Thuế / Phí dịch vụ:</span>
                  <span>+{new Intl.NumberFormat("vi-VN").format(detailBooking.tax)} ₫</span>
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
                <span>Tổng cộng:</span>
                <span style={{ color: "var(--color-text)" }}>
                  {new Intl.NumberFormat("vi-VN").format(detailBooking.total)} ₫
                </span>
              </div>
            </div>

            {detailBooking.notes && (
              <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "0.75rem" }}>
                <p className="muted" style={{ margin: "0 0 4px", fontSize: "0.8rem" }}>
                  Ghi chú
                </p>
                <p style={{ margin: 0, fontSize: "0.85rem" }}>{detailBooking.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* PARTIAL PAYMENT AMOUNT MODAL */}
      <Modal
        open={Boolean(partialPayTarget)}
        onClose={() => setPartialPayTarget(null)}
        title="Ghi nhận thanh toán một phần"
        description={
          partialPayTarget
            ? `${partialPayTarget.booking.booking_code} · Tổng đơn: ${new Intl.NumberFormat("vi-VN").format(partialPayTarget.booking.total)} ₫`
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
              form="partial-payment-form"
              disabled={updatePaymentStatus.isPending}
            >
              {updatePaymentStatus.isPending ? t("common.loading", "Đang lưu...") : t("common.save", "Xác nhận")}
            </button>
          </>
        }
      >
        {partialPayTarget && (
          <form
            id="partial-payment-form"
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

      {/* BOOKING RECEIPT MODAL */}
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
function PageHead({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="page-head">
      <div>
        <p className="eyebrow">{title.toUpperCase()}</p>
        <h1>{title}</h1>
        <p className="muted">{desc}</p>
      </div>
    </div>
  );
}

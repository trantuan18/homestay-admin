import { useEffect, useMemo, useRef, useCallback, useState } from "react";
import { Timeline } from "vis-timeline/standalone";
import type { DataGroup, DataItem } from "vis-timeline/standalone";
import { useTranslation } from "react-i18next";
import { Maximize2, Minimize2, Lock, Unlock } from "lucide-react";
import type { Booking, Room } from "../../types/api";
import { formatMinorLabel, formatMajorLabel } from "../../utils/timeline-format";
import "vis-timeline/styles/vis-timeline-graph2d.min.css";

const localDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

type BookingTimelineItem = DataItem & {
  guestText: string;
  statusBadge: string;
};

function renderBookingItem(item: BookingTimelineItem): HTMLElement {
  const pill = document.createElement("div");
  pill.className = "gantt-item-pill";
  const code = document.createElement("span");
  code.className = "gantt-item-code";
  code.textContent = item.content;
  pill.append(code);

  if (item.guestText) {
    const guest = document.createElement("span");
    guest.className = "gantt-item-guest";
    guest.textContent = `· ${item.guestText}`;
    pill.append(guest);
  }

  const status = document.createElement("span");
  status.className = "gantt-item-tag";
  status.textContent = item.statusBadge;
  pill.append(status);
  return pill;
}

type Props = {
  bookings: Booking[];
  rooms: Room[];
  startDate?: string;
  endDate?: string;
  date?: string;
  onSelectBooking?: (booking: Booking) => void;
};

export function RoomBookingGantt({
  bookings,
  rooms,
  startDate,
  endDate,
  date,
  onSelectBooking,
}: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "en" ? "en" : "vi";
  const locale = language === "en" ? "en-US" : "vi-VN";
  const timelineElement = useRef<HTMLDivElement>(null);
  const timeline = useRef<Timeline | null>(null);
  const bookingsRef = useRef(bookings);
  const onSelectBookingRef = useRef(onSelectBooking);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    bookingsRef.current = bookings;
    onSelectBookingRef.current = onSelectBooking;
  }, [bookings, onSelectBooking]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(clock);
  }, []);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lockToSearchRange, setLockToSearchRange] = useState(true);

  const range = useMemo(() => {
    const fromStr = startDate || date || localDate(new Date());
    const toStr = endDate || fromStr;
    const start = new Date(`${fromStr}T00:00:00`);
    const end = new Date(`${toStr}T23:59:59`);
    if (end <= start) {
      end.setDate(start.getDate() + 1);
    }
    return { start, end };
  }, [startDate, endDate, date]);

  const groups = useMemo<DataGroup[]>(
    () =>
      rooms.map((room) => ({
        id: room.id,
        content: room.name,
        title: room.properties?.name || "",
        className: "room-gantt-group",
      })),
    [rooms],
  );

  const items = useMemo<BookingTimelineItem[]>(() => {
    return bookings
      .filter((booking) => rooms.some((room) => room.id === booking.room_id))
      .filter(
        (booking) =>
          !["CANCELLED", "EXPIRED", "NO_SHOW"].includes(booking.status),
      )
      .map((booking) => {
        const start = new Date(booking.start_at);
        const end = new Date(booking.end_at);

        // Classification rules requested by user:
        // 1. Cam: đã qua thời gian checkout và chưa dọn phòng
        // 2. Xanh lá: đã thanh toán
        // 3. Xám: chưa thanh toán
        const isPastCheckout = end.getTime() < now;
        const isUncleaned = booking.cleaning_status !== "CLEANED";

        let colorClass = "room-gantt-gray";
        let statusKey = "status.UNPAID";

        if (isPastCheckout && isUncleaned) {
          colorClass = "room-gantt-orange";
          statusKey = "bookingChart.overdue";
        } else if (booking.payment_status === "PAID") {
          colorClass = "room-gantt-green";
          statusKey = "status.PAID";
        }

        const guestText = booking.guest_name?.startsWith("TEST DATA")
          ? "DEMO"
          : (booking.guest_name || "");
        const statusBadge = t(statusKey);

        return {
          id: booking.id,
          group: booking.room_id,
          content: booking.booking_code,
          guestText,
          statusBadge,
          start,
          end,
          className: `room-gantt-item ${colorClass}`,
          title: `${booking.booking_code || ""} · ${guestText || t("bookingChart.guest")} · ${statusBadge} · ${start.toLocaleDateString(locale)} – ${end.toLocaleDateString(locale)}`,
        };
      })
      .filter(
        (item) =>
          new Date(item.start).getTime() < new Date(item.end!).getTime(),
      );
  }, [bookings, rooms, now, t, locale]);

  // Interaction handlers
  const handlePan = useCallback(
    (direction: "left" | "right") => {
      if (!timeline.current) return;
      const windowRange = timeline.current.getWindow();
      const interval = windowRange.end.getTime() - windowRange.start.getTime();
      const step = interval * 0.35;
      const delta = direction === "left" ? -step : step;

      let newStart = new Date(windowRange.start.getTime() + delta);
      let newEnd = new Date(windowRange.end.getTime() + delta);

      if (lockToSearchRange) {
        if (newStart < range.start) {
          newStart = new Date(range.start);
          newEnd = new Date(
            Math.min(range.end.getTime(), range.start.getTime() + interval),
          );
        }
        if (newEnd > range.end) {
          newEnd = new Date(range.end);
          newStart = new Date(
            Math.max(range.start.getTime(), range.end.getTime() - interval),
          );
        }
      }

      timeline.current.setWindow(newStart, newEnd, {
        animation: { duration: 300, easingFunction: "easeInOutQuad" },
      });
    },
    [lockToSearchRange, range],
  );

  const handleZoom = useCallback((type: "in" | "out") => {
    if (!timeline.current) return;
    if (type === "in") {
      timeline.current.zoomIn(0.4, { animation: { duration: 300 } });
    } else {
      timeline.current.zoomOut(0.4, { animation: { duration: 300 } });
    }
  }, []);

  const handleGoToday = useCallback(() => {
    if (!timeline.current) return;
    const now = new Date();
    const windowRange = timeline.current.getWindow();
    const interval = windowRange.end.getTime() - windowRange.start.getTime();
    const half = interval / 2;

    let targetStart = new Date(now.getTime() - half);
    let targetEnd = new Date(now.getTime() + half);

    if (lockToSearchRange) {
      if (now < range.start) {
        targetStart = new Date(range.start);
        targetEnd = new Date(
          Math.min(range.end.getTime(), range.start.getTime() + interval),
        );
      } else if (now > range.end) {
        targetEnd = new Date(range.end);
        targetStart = new Date(
          Math.max(range.start.getTime(), range.end.getTime() - interval),
        );
      } else {
        if (targetStart < range.start) {
          targetStart = new Date(range.start);
          targetEnd = new Date(
            Math.min(range.end.getTime(), range.start.getTime() + interval),
          );
        }
        if (targetEnd > range.end) {
          targetEnd = new Date(range.end);
          targetStart = new Date(
            Math.max(range.start.getTime(), range.end.getTime() - interval),
          );
        }
      }
    }

    timeline.current.setWindow(targetStart, targetEnd, {
      animation: { duration: 400, easingFunction: "easeInOutQuad" },
    });
  }, [lockToSearchRange, range]);

  const handleResetWindow = useCallback(() => {
    if (!timeline.current) return;
    timeline.current.setWindow(range.start, range.end, {
      animation: { duration: 400, easingFunction: "easeInOutQuad" },
    });
  }, [range]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => !prev);
  }, []);

  // Initialize Timeline once when container is mounted
  const hasRooms = rooms.length > 0;
  useEffect(() => {
    if (!timelineElement.current) return;
    const initialHeight = isFullscreen
      ? Math.max(300, window.innerHeight - 130)
      : Math.max(220, rooms.length * 56 + 70);

    const rangeDuration = Math.max(
      1000 * 60 * 60 * 2,
      range.end.getTime() - range.start.getTime() + 1000,
    );

    const instance = new Timeline(timelineElement.current, items, groups, {
      moveable: true,
      zoomable: true,
      horizontalScroll: true,
      verticalScroll: true,
      min: lockToSearchRange ? range.start : undefined,
      max: lockToSearchRange ? range.end : undefined,
      zoomMin: 1000 * 60 * 30,
      zoomMax: lockToSearchRange ? rangeDuration : 1000 * 60 * 60 * 24 * 180,
      selectable: true,
      stack: false,
      groupHeightMode: "fixed",
      orientation: "top",
      showCurrentTime: true,
      showMajorLabels: true,
      showMinorLabels: true,
      height: initialHeight,
      margin: { item: { horizontal: 2, vertical: 8 }, axis: 6 },
      tooltip: { followMouse: true, overflowMethod: "cap" },
      template: renderBookingItem,
    });

    instance.setWindow(range.start, range.end, { animation: false });

    const triggerSelect = (selectedId: string | number | undefined) => {
      if (!selectedId || !onSelectBookingRef.current) return;
      const found = bookingsRef.current.find((b) => String(b.id) === String(selectedId));
      if (found) onSelectBookingRef.current(found);
    };

    instance.on("select", (properties) => {
      if (properties.items?.length) {
        triggerSelect(properties.items[0]);
      }
    });

    instance.on("click", (properties) => {
      if (properties.item) {
        triggerSelect(properties.item);
      }
    });

    timeline.current = instance;
    return () => {
      instance.destroy();
      timeline.current = null;
    };
  }, [hasRooms]);

  useEffect(() => {
    timeline.current?.setOptions({
      format: {
        minorLabels: (value, scale) => formatMinorLabel(value, scale, language),
        majorLabels: (value, scale) => formatMajorLabel(value, scale, language),
      },
    });
  }, [hasRooms, language]);

  // Update items & groups without resetting viewport/zoom
  useEffect(() => {
    if (timeline.current) {
      timeline.current.setData({ items, groups });
    }
  }, [items, groups]);

  // Fullscreen height & overflow management
  useEffect(() => {
    if (!timeline.current) return;
    if (isFullscreen) {
      document.body.style.overflow = "hidden";
      const fsHeight = Math.max(300, window.innerHeight - 130);
      timeline.current.setOptions({ height: fsHeight });
      setTimeout(() => {
        timeline.current?.redraw();
      }, 50);
    } else {
      document.body.style.overflow = "";
      const normalHeight = Math.max(220, rooms.length * 56 + 70);
      timeline.current.setOptions({ height: normalHeight });
      setTimeout(() => {
        timeline.current?.redraw();
      }, 50);
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isFullscreen, rooms.length]);

  // Window resize handler (handles device rotation or window resizing)
  useEffect(() => {
    const handleResize = () => {
      if (!timeline.current) return;
      if (isFullscreen) {
        const fsHeight = Math.max(300, window.innerHeight - 130);
        timeline.current.setOptions({ height: fsHeight });
        timeline.current.redraw();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isFullscreen]);

  // Escape key to exit fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullscreen]);

  // Update timeline boundaries & window when search date range or lock mode changes
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    if (!timeline.current) return;

    const rangeDuration = Math.max(
      1000 * 60 * 60 * 2,
      range.end.getTime() - range.start.getTime() + 1000,
    );

    if (lockToSearchRange) {
      // Loosen bounds first to allow setWindow cleanly without range boundary conflict
      timeline.current.setOptions({
        min: undefined,
        max: undefined,
        zoomMax: 1000 * 60 * 60 * 24 * 365,
      });
      timeline.current.setWindow(range.start, range.end, {
        animation: { duration: 300, easingFunction: "easeInOutQuad" },
      });
      timeline.current.setOptions({
        min: range.start,
        max: range.end,
        zoomMax: rangeDuration,
        zoomMin: 1000 * 60 * 30,
      });
    } else {
      timeline.current.setOptions({
        min: undefined,
        max: undefined,
        zoomMax: 1000 * 60 * 60 * 24 * 180,
        zoomMin: 1000 * 60 * 30,
      });
    }
  }, [lockToSearchRange, range]);

  return (
    <div
      className={`room-booking-gantt ${isFullscreen ? "is-fullscreen" : ""}`}
      aria-label={t("bookingChart.ganttLabel")}
    >
      {rooms.length ? (
        <>
          <div className="gantt-interaction-bar">
            <div className="gantt-nav-btns">
              <button
                type="button"
                onClick={() => handlePan("left")}
                title={t("bookingChart.panBack")}
              >
                ◀ {t("bookingChart.previous")}
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                title={t("bookingChart.jumpToNow")}
              >
                {t("common.today")}
              </button>
              <button
                type="button"
                onClick={() => handlePan("right")}
                title={t("bookingChart.panForward")}
              >
                {t("bookingChart.next")} ▶
              </button>
              <span className="gantt-nav-divider" />
              <button
                type="button"
                onClick={() => handleZoom("in")}
                title={t("bookingChart.zoomIn")}
              >
                🔍+ {t("bookingChart.zoomIn")}
              </button>
              <button
                type="button"
                onClick={() => handleZoom("out")}
                title={t("bookingChart.zoomOut")}
              >
                🔍- {t("bookingChart.zoomOut")}
              </button>
              <button
                type="button"
                onClick={handleResetWindow}
              >
                {t("bookingChart.fitRange")}
              </button>
            </div>

            <div className="gantt-actions-right">
              <button
                type="button"
                className={`gantt-btn-lock ${lockToSearchRange ? "active" : ""}`}
                onClick={() => setLockToSearchRange((prev) => !prev)}
                title={t(lockToSearchRange ? "bookingChart.lockedHint" : "bookingChart.unlockedHint")}
              >
                {lockToSearchRange ? <Lock size={13} /> : <Unlock size={13} />}
                <span>{t(lockToSearchRange ? "bookingChart.lockRange" : "bookingChart.unlockRange")}</span>
              </button>

              <button
                type="button"
                className={`gantt-btn-fullscreen ${isFullscreen ? "active" : ""}`}
                onClick={toggleFullscreen}
              >
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span>{t(isFullscreen ? "bookingChart.exitFullscreen" : "bookingChart.fullscreen")}</span>
              </button>
            </div>
          </div>

          <div className="gantt-legend-bar">
            <div className="gantt-legend-list">
              <span className="gantt-legend-title">{t("bookingChart.legendTitle")}</span>
              <div className="gantt-legend-item">
                <span className="gantt-legend-badge gantt-badge-gray" />
                <span className="gantt-legend-text">{t("bookingChart.legendUnpaid")}</span>
              </div>
              <div className="gantt-legend-item">
                <span className="gantt-legend-badge gantt-badge-green" />
                <span className="gantt-legend-text">{t("bookingChart.legendPaid")}</span>
              </div>
              <div className="gantt-legend-item">
                <span className="gantt-legend-badge gantt-badge-orange" />
                <span className="gantt-legend-text">{t("bookingChart.legendOverdue")}</span>
              </div>
            </div>
            <div className="gantt-scroll-hint">
              {t("bookingChart.scrollHint")}
            </div>
          </div>

          <div ref={timelineElement} className="gantt-timeline-container" />
        </>
      ) : (
        <p className="muted gantt-empty">{t("bookingChart.noRooms")}</p>
      )}
    </div>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useModalDismiss } from "../../components/ui/use-modal-dismiss";
import { Printer, X, CheckCircle2, Clock, QrCode, Copy, Check, ShieldCheck, Building2 } from "lucide-react";
import type { Booking } from "../../types/api";
import { formatVND } from "../../utils/format";
import { useTranslation } from "react-i18next";
import { checkoutBalance, discountLines, isCoveredByVoucher } from "./voucher-display";
import { paymentsApi } from "../dashboard/api";

interface Props {
  booking: Booking | null;
  onClose: () => void;
}

export function BookingReceiptModal({ booking, onClose }: Props) {
  const { t } = useTranslation();
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useModalDismiss(Boolean(booking), onClose);
  const hasCheckoutSurcharge = Number(booking?.checkout_surcharge) > 0;
  const history = useQuery({
    queryKey: ["admin-payment-history", booking?.id],
    queryFn: () => paymentsApi.list(booking!.id),
    enabled: Boolean(booking && hasCheckoutSurcharge && booking.payment_status !== "PAID"),
  });

  if (!booking) return null;

  const durationHours = (() => {
    if (!booking.start_at || !booking.end_at) return 0;
    const s = new Date(booking.start_at).getTime();
    const e = new Date(booking.end_at).getTime();
    const diff = Math.max(0, (e - s) / (1000 * 60 * 60));
    return Math.round(diff * 10) / 10;
  })();

  const durationDays = Math.max(1, Math.round(durationHours / 24));

  const standardGuests = booking.price_breakdown?.standard_guest_count ?? 2;
  const extraGuests =
    booking.price_breakdown?.extra_guest_count ??
    Math.max(0, (booking.guest_count || 1) - standardGuests);
  const extraGuestFee = booking.price_breakdown?.extra_guest_fee ?? 0;
  const roomPrice =
    booking.price_breakdown?.room_price !== undefined
      ? booking.price_breakdown.room_price
      : (booking.subtotal || booking.total) - extraGuestFee;

  // VietQR qr_only standard URL (BIDV - 8814357336) for maximum scannable matrix size
  const accountNumber = "8814357336";
  const bankName = "BIDV - PGD Vân Phong (Ngân hàng TMCP Đầu tư và Phát triển Việt Nam)";
  const accountHolder = "NGUYEN HOA DIEU LINH";
  const transferContent = booking.booking_code;
  const transferAmount = hasCheckoutSurcharge
    ? (history.data ? checkoutBalance(booking, history.data.data) : 0) : booking.total;
  const vietQrUrl = `https://img.vietqr.io/image/970418-${accountNumber}-qr_only.png?amount=${transferAmount}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(accountHolder)}`;

  const handlePrint = () => {
    window.print();
  };

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const isPaid = booking.payment_status === "PAID";
  const isPartial = booking.payment_status === "PARTIAL";

  const guestDisplayName =
    booking.guest_name ||
    booking.guest_email ||
    booking.profiles?.full_name ||
    booking.profiles?.email ||
    "Khách lẻ (Chưa cập nhật tên)";

  return (
    <div
      className="modal-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "var(--color-overlay, rgba(7, 10, 12, 0.68))",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        overflowY: "auto",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="receipt-modal-container"
        style={{
          background: "var(--color-surface)",
          color: "var(--color-text)",
          border: "1px solid var(--color-border)",
          borderRadius: "18px",
          width: "100%",
          maxWidth: "860px",
          maxHeight: "94vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "var(--color-modal-shadow, 0 25px 50px -12px rgba(0, 0, 0, 0.35))",
          overflow: "hidden",
        }}
      >
        {/* Modal Action Header (hidden on print) */}
        <div
          className="no-print"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "14px 20px",
            borderBottom: "1px solid var(--color-border)",
            background: "var(--color-surface-2)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "14px", color: "var(--color-text)" }}>
            <Printer size={18} color="var(--color-primary-text)" />
            <span>Biên lai đặt phòng & Thanh toán (Receipt)</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              className="primary"
              onClick={handlePrint}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 14px",
                borderRadius: "9px",
                fontWeight: 700,
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              <Printer size={16} /> In biên lai (Print)
            </button>
            <button
              type="button"
              className="ghost icon-btn"
              onClick={onClose}
              title="Đóng"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* PRINTABLE RECEIPT CONTENT AREA */}
        <div
          id="booking-receipt-print-area"
          style={{
            padding: "28px 32px",
            overflowY: "auto",
            color: "var(--color-text)",
            background: "var(--color-surface)",
            fontFamily: "var(--font, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)",
          }}
        >
          {/* 1. Header with Brand & Receipt Identity */}
          <div
            className="receipt-header"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              borderBottom: "2px solid var(--color-border)",
              paddingBottom: "18px",
              marginBottom: "20px",
              gap: "20px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              {/* Enterprise Brand Logo matching app theme */}
              <div
                style={{
                  width: "54px",
                  height: "54px",
                  borderRadius: "14px",
                  background: "var(--color-primary)",
                  color: "var(--color-on-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 6px 16px rgba(185, 230, 0, 0.25)",
                  flexShrink: 0,
                }}
              >
                <Building2 size={30} />
              </div>
              <div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: "20px",
                    fontWeight: 900,
                    color: "var(--color-text)",
                    letterSpacing: "-0.5px",
                    textTransform: "uppercase",
                  }}
                >
                  Joyfun Homestay
                </h1>
                <p style={{ margin: "3px 0 0", fontSize: "12px", color: "var(--color-muted)", fontWeight: 500 }}>
                  Hệ thống Căn hộ dịch vụ & Nghỉ dưỡng cao cấp
                </p>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--color-muted)" }}>
                  Hotline: <b style={{ color: "var(--color-text)" }}>+84 888 366 395</b>
                </p>
              </div>
            </div>

            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div
                style={{
                  fontSize: "19px",
                  fontWeight: 900,
                  color: "var(--color-primary-text)",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                BIÊN LAI THANH TOÁN
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-muted)", marginTop: "3px" }}>
                MÃ ĐƠN: <b style={{ color: "var(--color-text)", fontSize: "15px", letterSpacing: "0.5px" }}>{booking.booking_code}</b>
              </div>
              <div style={{ fontSize: "11.5px", color: "var(--color-muted)", marginTop: "2px" }}>
                Ngày xuất: {new Date().toLocaleDateString("vi-VN")} {new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
              </div>
            </div>
          </div>

          {/* 2. HERO SECTION: QR CODE PAYMENT CENTER */}
          {isCoveredByVoucher(booking) ? <p>{t("voucher.covered")}</p> : hasCheckoutSurcharge && transferAmount <= 0 ?
            <p>{history.isFetching ? t("common.loading") : t("bookings.checkoutBalanceUnavailable")}</p> : <div
            style={{
              background: "var(--color-surface-2)",
              border: "1.5px solid var(--color-border)",
              borderRadius: "14px",
              padding: "20px 22px",
              marginBottom: "22px",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {/* Top decorative stripe */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: "4px",
                background: isPaid
                  ? "var(--color-success)"
                  : "linear-gradient(90deg, var(--color-primary-strong), var(--color-primary))",
              }}
            />

            {/* Header of QR Center */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "18px",
                borderBottom: "1px dashed var(--color-border)",
                paddingBottom: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <QrCode size={20} color="var(--color-primary-text)" />
                <span style={{ fontWeight: 800, fontSize: "14px", textTransform: "uppercase", color: "var(--color-text)", letterSpacing: "0.3px" }}>
                  MÃ QR THANH TOÁN CHUYỂN KHOẢN
                </span>
              </div>

              {/* Status Badge */}
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 12px",
                  borderRadius: "999px",
                  fontSize: "12px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  background: isPaid
                    ? "var(--color-status-success-bg)"
                    : isPartial
                      ? "var(--color-status-warning-bg)"
                      : "var(--color-status-error-bg)",
                  color: isPaid
                    ? "var(--color-success)"
                    : isPartial
                      ? "var(--color-warning)"
                      : "var(--color-error)",
                  border: `1px solid ${
                    isPaid
                      ? "rgba(33, 134, 91, 0.3)"
                      : isPartial
                        ? "rgba(168, 106, 0, 0.3)"
                        : "rgba(200, 68, 68, 0.3)"
                  }`,
                }}
              >
                {isPaid ? (
                  <>
                    <CheckCircle2 size={14} />
                    <span>ĐÃ THANH TOÁN (PAID)</span>
                  </>
                ) : isPartial ? (
                  <>
                    <Clock size={14} />
                    <span>ĐÃ CỌC MỘT PHẦN</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={14} />
                    <span>CHỜ THANH TOÁN</span>
                  </>
                )}
              </div>
            </div>

            {/* QR Card Body: Large Screenshot-Ready QR + Structured Bank Details */}
            <div className="receipt-qr-grid">
              {/* VietQR Box - always crisp white quiet-zone for reliable banking app scanning */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  background: "#ffffff",
                  padding: "14px",
                  borderRadius: "14px",
                  border: "2px solid var(--color-border)",
                  boxShadow: "0 6px 18px rgba(0, 0, 0, 0.08)",
                }}
              >
                <img
                  src={vietQrUrl}
                  alt="VietQR Mã chuyển khoản ngân hàng"
                  style={{
                    width: "240px",
                    height: "240px",
                    borderRadius: "8px",
                    display: "block",
                    imageRendering: "crisp-edges",
                  }}
                />
                <div
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 800,
                    color: "#141814",
                    background: "#d8ff3e",
                    padding: "3px 10px",
                    borderRadius: "999px",
                    marginTop: "10px",
                    textTransform: "uppercase",
                    letterSpacing: "0.3px",
                  }}
                >
                  VietQR 24/7 · BIDV
                </div>
                <div style={{ fontSize: "10.5px", color: "#525a50", marginTop: "4px", fontWeight: 500 }}>
                  Chụp màn hình & quét trên App Ngân hàng
                </div>
              </div>

              {/* Bank Transfer Specifications */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {/* Total amount highlight */}
                <div
                  style={{
                    background: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "10px",
                    padding: "12px 16px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--color-muted)", textTransform: "uppercase" }}>
                      SỐ TIỀN CẦN THANH TOÁN
                    </div>
                    <div style={{ fontSize: "24px", fontWeight: 900, color: "var(--color-primary-text)", letterSpacing: "-0.5px" }}>
                      {formatVND(transferAmount)}
                    </div>
                  </div>
                  {isPaid ? (
                    <span style={{ fontSize: "12px", color: "var(--color-success)", fontWeight: 700 }}>
                      Hóa đơn đã hoàn tất
                    </span>
                  ) : (
                    <span style={{ fontSize: "11.5px", color: "var(--color-error)", fontWeight: 600 }}>
                      Vui lòng thanh toán khi nhận phòng
                    </span>
                  )}
                </div>

                {/* Account details grid */}
                <div
                  className="receipt-bank-grid"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "10px",
                    fontSize: "12.5px",
                  }}
                >
                  <div style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "8px", padding: "9px 12px" }}>
                    <div style={{ fontSize: "10.5px", color: "var(--color-muted)", fontWeight: 600 }}>NGÂN HÀNG THỤ HƯỞNG</div>
                    <div style={{ fontWeight: 800, color: "var(--color-text)", marginTop: "2px" }}>{bankName}</div>
                  </div>

                  <div style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "8px", padding: "9px 12px" }}>
                    <div style={{ fontSize: "10.5px", color: "var(--color-muted)", fontWeight: 600 }}>CHỦ TÀI KHOẢN</div>
                    <div style={{ fontWeight: 800, color: "var(--color-text)", marginTop: "2px" }}>{accountHolder}</div>
                  </div>

                  <div style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "8px", padding: "9px 12px" }}>
                    <div style={{ fontSize: "10.5px", color: "var(--color-muted)", fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>SỐ TÀI KHOẢN</span>
                      <button
                        type="button"
                        className="no-print"
                        onClick={() => copyToClipboard(accountNumber, "stk")}
                        style={{ border: "none", background: "transparent", color: "var(--color-primary-text)", cursor: "pointer", fontSize: "11px", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "3px", padding: 0 }}
                      >
                        {copiedField === "stk" ? <Check size={12} color="var(--color-success)" /> : <Copy size={12} />}
                        {copiedField === "stk" ? "Đã chép" : "Sao chép"}
                      </button>
                    </div>
                    <div style={{ fontWeight: 800, color: "var(--color-primary-text)", fontSize: "14px", marginTop: "2px" }}>{accountNumber}</div>
                  </div>

                  <div style={{ background: "var(--color-surface)", border: "1.5px solid var(--color-primary-strong)", borderRadius: "8px", padding: "9px 12px" }}>
                    <div style={{ fontSize: "10.5px", color: "var(--color-primary-text)", fontWeight: 700, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>NỘI DUNG CHUYỂN KHOẢN (MEMO)</span>
                      <button
                        type="button"
                        className="no-print"
                        onClick={() => copyToClipboard(transferContent, "memo")}
                        style={{ border: "none", background: "transparent", color: "var(--color-primary-text)", cursor: "pointer", fontSize: "11px", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "3px", padding: 0 }}
                      >
                        {copiedField === "memo" ? <Check size={12} color="var(--color-success)" /> : <Copy size={12} />}
                        {copiedField === "memo" ? "Đã chép" : "Sao chép"}
                      </button>
                    </div>
                    <div style={{ fontWeight: 900, color: "var(--color-text)", fontSize: "14px", marginTop: "2px", letterSpacing: "0.5px" }}>
                      {transferContent}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: "11.5px", color: "var(--color-muted)", fontStyle: "italic" }}>
                  Ghi chú: Hệ thống tự động nhận diện thanh toán ngay khi giao dịch thành công qua mã QR hoặc đúng nội dung <b style={{ color: "var(--color-text)" }}>{transferContent}</b>.
                </div>
              </div>
            </div>
          </div>

          }

          {/* 3. Customer & Stay Details Information Cards */}
          <div
            className="receipt-info-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "16px",
              marginBottom: "22px",
            }}
          >
            <div
              style={{
                background: "var(--color-surface-2)",
                border: "1px solid var(--color-border)",
                borderRadius: "10px",
                padding: "14px 16px",
              }}
            >
              <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--color-muted)", textTransform: "uppercase", marginBottom: "8px" }}>
                THÔNG TIN KHÁCH HÀNG
              </div>
              <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--color-text)", marginBottom: "4px" }}>
                {guestDisplayName}
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-text)", marginBottom: "3px" }}>
                Số điện thoại: <b>{booking.guest_phone || "—"}</b>
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-text)", marginBottom: "3px" }}>
                Email liên hệ: {booking.guest_email || booking.profiles?.email || "—"}
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-text)" }}>
                Số lượng khách: <b>{booking.guest_count} khách</b> (Tiêu chuẩn: {standardGuests} người)
              </div>
            </div>

            <div
              style={{
                background: "var(--color-surface-2)",
                border: "1px solid var(--color-border)",
                borderRadius: "10px",
                padding: "14px 16px",
              }}
            >
              <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--color-muted)", textTransform: "uppercase", marginBottom: "8px" }}>
                THÔNG TIN PHÒNG NGHỈ & THỜI GIAN
              </div>
              <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--color-text)", marginBottom: "4px" }}>
                {booking.rooms?.name || "Phòng nghỉ tiêu chuẩn"}
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-text)", marginBottom: "3px" }}>
                Check-in: <b>{new Date(booking.start_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}</b>
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-text)", marginBottom: "3px" }}>
                Check-out: <b>{new Date(booking.end_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}</b>
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-primary-text)", fontWeight: 700 }}>
                Thời lượng: {durationHours >= 24 ? `${durationDays} ngày (${durationHours}h)` : `${durationHours} giờ`}
              </div>
            </div>
          </div>

          {/* 4. Itemized Price Breakdown Table */}
          <div className="table-wrap" style={{ marginBottom: "22px" }}>
            <div style={{ fontSize: "12px", fontWeight: 800, color: "var(--color-muted)", textTransform: "uppercase", marginBottom: "8px" }}>
              BẢNG KÊ CHI TIẾT TIỀN PHÒNG & DỊCH VỤ
            </div>
            <table
              style={{
                width: "100%",
                minWidth: "auto",
                borderCollapse: "collapse",
                fontSize: "13px",
              }}
            >
              <thead>
                <tr style={{ background: "var(--color-surface-2)", borderBottom: "2px solid var(--color-border)", textAlign: "left" }}>
                  <th style={{ padding: "10px 14px", fontWeight: 700, color: "var(--color-text)" }}>Hạng mục chi phí</th>
                  <th style={{ padding: "10px 14px", fontWeight: 700, color: "var(--color-text)" }}>Diễn giải / Đơn giá</th>
                  <th style={{ padding: "10px 14px", fontWeight: 700, color: "var(--color-text)", textAlign: "right" }}>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "10px 14px" }}>
                    <b>Tiền phòng cơ bản</b>
                    {booking.price_breakdown?.pricing_rule_name && (
                      <div style={{ fontSize: "11px", color: "var(--color-muted)", marginTop: "2px" }}>
                        Quy tắc áp dụng: {booking.price_breakdown.pricing_rule_name}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "10px 14px", color: "var(--color-muted)" }}>
                    {durationHours >= 24 ? `${durationDays} ngày (${durationHours}h)` : `${durationHours} giờ`}
                  </td>
                  <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--color-text)" }}>
                    {formatVND(roomPrice)}
                  </td>
                </tr>

                {extraGuestFee > 0 && (
                  <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "10px 14px" }}>
                      <b>Phụ thu khách thêm</b>
                      <div style={{ fontSize: "11px", color: "var(--color-muted)" }}>
                        Vượt mức tiêu chuẩn {standardGuests} người (+{extraGuests} người)
                      </div>
                    </td>
                    <td style={{ padding: "10px 14px", color: "var(--color-muted)" }}>
                      +{extraGuests} khách × {formatVND(booking.price_breakdown?.extra_guest_unit_price || 100000)}
                    </td>
                    <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--color-warning)" }}>
                      +{formatVND(extraGuestFee)}
                    </td>
                  </tr>
                )}

                {Number(booking.price_breakdown?.holiday_surcharge) > 0 && (
                  <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "10px 14px" }}><b>Phụ thu ngày lễ / sự kiện</b></td>
                    <td style={{ padding: "10px 14px", color: "var(--color-muted)" }}>Theo quy định ngày lễ</td>
                    <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--color-warning)" }}>
                      +{formatVND(booking.price_breakdown?.holiday_surcharge)}
                    </td>
                  </tr>
                )}

                {discountLines(booking, t).map(({ label, amount }) => (
                  <tr key={label} style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td colSpan={2} style={{ padding: "10px 14px" }}><b>{label}</b></td>
                    <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--color-success)" }}>
                      −{formatVND(amount)}
                    </td>
                  </tr>
                ))}

                {Number(booking.checkout_surcharge) > 0 && (
                  <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td colSpan={2} style={{ padding: "10px 14px" }}><b>{t("bookings.checkoutSurcharge")}</b></td>
                    <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700 }}>
                      +{formatVND(booking.checkout_surcharge)}
                    </td>
                  </tr>
                )}
                {Number(booking.tax) > 0 && (
                  <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "10px 14px" }}><b>Thuế GTGT / Phí dịch vụ</b></td>
                    <td style={{ padding: "10px 14px", color: "var(--color-muted)" }}>Theo quy định</td>
                    <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700 }}>
                      +{formatVND(booking.tax)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ background: "var(--color-surface-2)", borderTop: "2px solid var(--color-border)" }}>
                  <td colSpan={2} style={{ padding: "12px 14px", fontSize: "15px", fontWeight: 900, color: "var(--color-text)" }}>
                    TỔNG CỘNG THANH TOÁN (TOTAL AMOUNT):
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      fontSize: "20px",
                      fontWeight: 900,
                      textAlign: "right",
                      color: "var(--color-primary-text)",
                    }}
                  >
                    {formatVND(booking.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* 5. Signatures & Confirmation */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              textAlign: "center",
              marginTop: "24px",
              paddingTop: "14px",
              fontSize: "13px",
            }}
          >
            <div>
              <div style={{ fontWeight: 800, color: "var(--color-text)" }}>NGƯỜI ĐẶT PHÒNG / KHÁCH HÀNG</div>
              <div style={{ fontSize: "11px", color: "var(--color-muted)", fontStyle: "italic" }}>(Ký và ghi rõ họ tên)</div>
              <div style={{ height: "60px" }} />
              <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{guestDisplayName}</div>
            </div>

            <div>
              <div style={{ fontWeight: 800, color: "var(--color-text)" }}>ĐẠI DIỆN BỘ PHẬN LỄ TÂN</div>
              <div style={{ fontSize: "11px", color: "var(--color-muted)", fontStyle: "italic" }}>(Xác nhận & Đóng dấu)</div>
              <div style={{ height: "60px" }} />
              <div style={{ fontWeight: 700, color: "var(--color-primary-text)" }}>Bộ phận Quản lý & Thu ngân</div>
            </div>
          </div>

          {/* Footer Note */}
          <div
            style={{
              textAlign: "center",
              marginTop: "22px",
              paddingTop: "16px",
              borderTop: "1px dashed var(--color-border)",
              fontSize: "12px",
              color: "var(--color-muted)",
            }}
          >
            <p style={{ margin: 0, fontWeight: 600, color: "var(--color-text)" }}>
              Cảm ơn Quý khách đã lựa chọn dịch vụ của Homestay! Kính chúc Quý khách một kỳ nghỉ tuyệt vời!
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "11px", color: "var(--color-muted)" }}>
              Biên lai điện tử có giá trị xác nhận dịch vụ lưu trú và đối soát thanh toán hợp lệ.
            </p>
          </div>
        </div>
      </div>

      {/* Embedded responsive & print CSS */}
      <style>{`
        .receipt-qr-grid {
          display: grid;
          grid-template-columns: 276px 1fr;
          gap: 22px;
          align-items: center;
        }
        @media (max-width: 720px) {
          .receipt-qr-grid {
            grid-template-columns: 1fr;
            justify-items: center;
          }
          .receipt-qr-grid > div:last-child {
            width: 100%;
          }
          .receipt-bank-grid,
          .receipt-info-grid {
            grid-template-columns: 1fr !important;
          }
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          #booking-receipt-print-area, #booking-receipt-print-area * {
            visibility: visible !important;
          }
          #booking-receipt-print-area {
            --color-surface: #ffffff;
            --color-surface-2: #f6f7f4;
            --color-text: #172016;
            --color-muted: #5a6258;
            --color-border: #dce1d6;
            --color-primary-text: #3f6212;
            --color-success: #15803d;
            --color-warning: #b45309;
            --color-error: #b91c1c;
            --color-status-success-bg: #dcfce7;
            --color-status-warning-bg: #fef3c7;
            --color-status-error-bg: #fee2e2;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 20px !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #172016 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}

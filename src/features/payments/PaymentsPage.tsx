import { useState, useMemo } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import { bookingsApi, paymentsApi } from "../dashboard/api";
import type { Booking } from "../../types/api";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/ui/MoneyInput";
import { checkoutBalance, discountLines, isCoveredByVoucher, voucherLabel } from "../bookings/voucher-display";
import { formatVND } from "../../utils/format";

export function PaymentsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("ALL");

  const [selected, setSelected] = useState<Booking | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<
    "UNPAID" | "PARTIAL" | "PAID" | "FAILED" | "REFUNDED"
  >("PAID");
  const [amount, setAmount] = useState("");
  const [provider, setProvider] = useState("MANUAL");
  const [transactionId, setTransactionId] = useState("");

  const q = useQuery({
    queryKey: ["admin-payments-bookings"],
    queryFn: () => bookingsApi.list({ offset: 0, limit: 100 }),
  });

  const history = useQuery({
    queryKey: ["admin-payment-history", selected?.id],
    queryFn: () => paymentsApi.list(selected!.id),
    enabled: Boolean(selected),
  });

  const hasCheckoutSurcharge = Number(selected?.checkout_surcharge) > 0;
  const balance = hasCheckoutSurcharge && selected && history.data
    ? checkoutBalance(selected, history.data.data) : null;
  const paymentAmount = hasCheckoutSurcharge && paymentStatus === "PAID" ? balance : Number(amount);
  const record = useMutation({
    mutationFn: () =>
      paymentsApi.record(selected!.id, {
        payment_status: paymentStatus,
        ...(paymentStatus === "PAID" || paymentStatus === "PARTIAL"
          ? { amount: paymentAmount ?? undefined }
          : {}),
        provider: provider || "MANUAL",
        transaction_id: transactionId || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-payments-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({
        queryKey: ["admin-payment-history", selected?.id],
      });
      toast.success(t("payments.saved"));
      setSelected(null);
    },
    onError: () => toast.error(t("payments.saveError")),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isCoveredByVoucher(selected)) return;
    if (
      (paymentStatus === "PAID" || paymentStatus === "PARTIAL") &&
      (!paymentAmount || paymentAmount <= 0)
    ) {
      toast.error(t("payments.amountRequired"));
      return;
    }
    record.mutate();
  };

  const filteredData = useMemo(() => {
    const list = q.data?.data || [];
    const s = search.trim().toLowerCase();
    return list.filter((b) => {
      const matchSearch =
        !s ||
        [b.booking_code, b.guest_name, b.guest_phone, b.guest_email].some((v) =>
          (v || "").toLowerCase().includes(s),
        );
      const matchStatus =
        filterStatus === "ALL" || b.payment_status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [q.data, search, filterStatus]);

  if (q.isLoading) return <Loading />;
  if (q.isError)
    return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t("nav.payments").toUpperCase()}</p>
          <h1>{t("nav.payments")}</h1>
          <p className="muted">{t("management.paymentsDesc")}</p>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.search")}
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Filter payment status"
          >
            <option value="ALL">{t("common.all")} Trạng thái</option>
            <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
            <option value="PARTIAL">Thanh toán một phần (PARTIAL)</option>
            <option value="PAID">Đã thanh toán (PAID)</option>
            <option value="REFUNDED">Hoàn tiền (REFUNDED)</option>
            <option value="FAILED">Thất bại (FAILED)</option>
          </select>
          <button
            className="ghost icon-btn"
            onClick={() => q.refetch()}
            disabled={q.isFetching}
            title={t("common.refresh")}
          >
            <RefreshCw size={16} />
          </button>
          <span className="toolbar-meta">
            {filteredData.length} / {q.data?.data?.length || 0}
          </span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("table.booking")}</th>
                <th>{t("table.guest")}</th>
                <th>{t("table.total")}</th>
                <th>{t("table.payment")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.length ? (
                filteredData.map((booking) => (
                  <tr key={booking.id}>
                    <td>
                      <b>{booking.booking_code}</b>
                      {booking.created_at && (
                        <small className="subline">
                          {new Date(booking.created_at).toLocaleDateString()}
                        </small>
                      )}
                    </td>
                    <td>
                      <b>{booking.guest_name || "—"}</b>
                      {booking.guest_phone && (
                        <small className="subline">{booking.guest_phone}</small>
                      )}
                    </td>
                    <td>
                      {formatVND(booking.total)}
                      {booking.voucher_type && <small className="subline">
                        {voucherLabel(booking, t)} · −{formatVND(Number(booking.voucher_amount))}
                      </small>}
                    </td>
                    <td>
                      <StatusBadge status={booking.payment_status} />
                    </td>
                    <td>
                      <button
                        className="ghost"
                        onClick={() => {
                          setSelected(booking);
                          setPaymentStatus(
                            booking.payment_status === "PARTIAL"
                              ? "PARTIAL"
                              : "PAID",
                          );
                          setAmount(String(Math.max(booking.total, 0)));
                          setProvider("MANUAL");
                          setTransactionId("");
                        }}
                      >
                        {t("payments.manage")}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="empty-cell">
                    {t("common.empty")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={t("payments.manageTitle")}
        description={`${selected?.booking_code} · Khách: ${selected?.guest_name || "Khách vãng lai"}`}
        footer={
          <>
            <button type="button" className="ghost" onClick={() => setSelected(null)}>
              {t("common.cancel")}
            </button>
            {!isCoveredByVoucher(selected) && <button
              type="submit"
              className="primary"
              form="payment-form"
              disabled={record.isPending}
            >
              {record.isPending ? t("common.loading") : t("common.save")}
            </button>}
          </>
        }
      >
        {selected && (selected.voucher_type || Number(selected.checkout_surcharge) > 0) && (
          <div className="price-breakdown-list">
            {discountLines(selected, t).map(({ label, amount: reduction }) => (
              <div className="price-breakdown-item" key={label}>
                <span>{label}</span><span>−{formatVND(reduction)}</span>
              </div>
            ))}
            {Number(selected.checkout_surcharge) > 0 && <div className="price-breakdown-item">
              <span>{t("bookings.checkoutSurcharge")}</span><span>+{formatVND(selected.checkout_surcharge)}</span>
            </div>}
            <div className="price-breakdown-item">
              <strong>{t("voucher.payable")}</strong><strong>{formatVND(selected.total)}</strong>
            </div>
          </div>
        )}
        {history.isLoading ? (
          <Loading />
        ) : history.isError ? (
          <ErrorState error={history.error} onRetry={() => history.refetch()} />
        ) : (
          <>
            <p style={{ margin: "0 0 0.5rem" }}>
              <b>{t("payments.history")}</b>
            </p>
            {history.data?.data?.length ? (
              <div className="table-wrap" style={{ marginBottom: "1rem" }}>
                <table>
                  <thead>
                    <tr>
                      <th>{t("table.payment")}</th>
                      <th>{t("table.total")}</th>
                      <th>Cổng</th>
                      <th>{t("table.time")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.data.data.map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <StatusBadge status={payment.status} />
                        </td>
                        <td>
                          <b>
                            {new Intl.NumberFormat("vi-VN").format(
                              payment.amount,
                            )}{" "}
                            ₫
                          </b>
                        </td>
                        <td>{t(`payments.providers.${payment.provider}`, payment.provider?.replace(/_/g, " ") || "—")}</td>
                        <td>
                          {payment.paid_at || payment.created_at
                            ? new Date(
                                (payment.paid_at || payment.created_at)!,
                              ).toLocaleString()
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted" style={{ marginBottom: "1rem" }}>
                Chưa có giao dịch thanh toán nào được ghi nhận.
              </p>
            )}

            <p style={{ margin: "0 0 0.5rem" }}>
              <b>Cập nhật / Ghi nhận thanh toán</b>
            </p>
            {isCoveredByVoucher(selected) ? <p>{t("voucher.covered")}</p> : <form id="payment-form" className="form-grid" onSubmit={submit}>
              <label>
                <span>{t("common.status")}</span>
                <select
                  value={paymentStatus}
                  onChange={(event) =>
                    setPaymentStatus(event.target.value as typeof paymentStatus)
                  }
                >
                  {["UNPAID", "PARTIAL", "PAID", "FAILED", "REFUNDED"].map(
                    (value) => (
                      <option key={value}>{value}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                <span>Phương thức / Cổng</span>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  {['MANUAL', 'CASH', 'BANK_TRANSFER', 'CREDIT_CARD'].map((method) => (
                    <option key={method} value={method}>{t(`payments.providers.${method}`)}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{hasCheckoutSurcharge && paymentStatus === "PAID" ? t("bookings.checkoutBalance") : `${t("table.total")} (VNĐ)`}</span>
                <MoneyInput
                  allowEmpty
                  value={hasCheckoutSurcharge && paymentStatus === "PAID" ? balance : amount}
                  onChange={(num) => setAmount(num > 0 ? String(num) : "")}
                  disabled={
                    (hasCheckoutSurcharge && paymentStatus === "PAID") ||
                    (paymentStatus !== "PAID" && paymentStatus !== "PARTIAL")
                  }
                />
              </label>
              <label>
                <span>{t("payments.transactionId")}</span>
                <input
                  placeholder="Mã tham chiếu ngân hàng..."
                  value={transactionId}
                  onChange={(event) => setTransactionId(event.target.value)}
                />
              </label>
            </form>}
          </>
        )}
      </Modal>
    </>
  );
}

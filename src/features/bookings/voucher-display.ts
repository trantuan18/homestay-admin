import type { TFunction } from "i18next";
import type { Booking, Payment, VoucherDiscount } from "../../types/api";
import { formatVND } from "../../utils/format";

export function voucherLabel(price: VoucherDiscount, t: TFunction): string {
  const value = Number(price.voucher_value);
  return price.voucher_type === "PERCENT"
    ? t("voucher.percentLabel", { value: new Intl.NumberFormat("vi-VN").format(value) })
    : t("voucher.fixedLabel", { value: formatVND(value) });
}

export function discountLines(price: VoucherDiscount & { discount: number }, t: TFunction) {
  const voucherAmount = price.voucher_type ? Number(price.voucher_amount ?? 0) : 0;
  const otherDiscount = Math.max(0, Number(price.discount) - voucherAmount);
  const lines = [];
  if (otherDiscount > 0) lines.push({ label: t("voucher.otherDiscount"), amount: otherDiscount });
  if (price.voucher_type) lines.push({ label: voucherLabel(price, t), amount: voucherAmount });
  return lines;
}

export function isCoveredByVoucher(booking: (VoucherDiscount & { total: number }) | null) {
  return Boolean(booking?.voucher_type && Number(booking.total) === 0);
}

export function checkoutBalance(booking: Booking, payments: Payment[]) {
  const paid = payments.reduce((total, payment) =>
    payment.status === "SUCCESS" ? total + Number(payment.amount) : total, 0);
  return Math.max(0, Math.round((Number(booking.total) - paid - Number(booking.checkout_prepaid_credit ?? 0)) * 100) / 100);
}

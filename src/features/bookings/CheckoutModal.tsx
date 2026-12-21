import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/ui/MoneyInput";
import type { Booking } from "../../types/api";
import { formatVND } from "../../utils/format";

export function CheckoutModal({ booking, busy, onClose, onConfirm }: {
  booking: Booking;
  busy: boolean;
  onClose: () => void;
  onConfirm: (surcharge?: number) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [includeSurcharge, setIncludeSurcharge] = useState(false);
  const [surcharge, setSurcharge] = useState(0);
  const total = Number(booking.total) + (includeSurcharge ? surcharge : 0);
  const valid = !includeSurcharge || (surcharge > 0 && total <= 9_999_999_999.99);

  return (
    <Modal open title={t("bookings.checkoutTitle")} description={booking.booking_code}
      onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button type="button" className="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</button>
        <button type="submit" className="primary" form={formId} disabled={busy || !valid}>
          {busy ? t("common.loading") : t("bookings.checkoutTitle")}
        </button>
      </>}
    >
      <form id={formId} className="form-grid" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && valid) onConfirm(includeSurcharge ? surcharge : undefined);
      }}>
        <label className="span-2" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={includeSurcharge} disabled={busy}
            onChange={(event) => setIncludeSurcharge(event.target.checked)} />
          <span>{t("bookings.checkoutAddSurcharge")}</span>
        </label>
        <label>
          <span>{t("bookings.checkoutSurcharge")}</span>
          <MoneyInput allowEmpty value={includeSurcharge ? surcharge : 0} onChange={setSurcharge}
            disabled={!includeSurcharge || busy} aria-invalid={!valid} />
        </label>
        <div><span>{t("table.total")}</span><div><strong>{formatVND(total)}</strong></div></div>
      </form>
    </Modal>
  );
}

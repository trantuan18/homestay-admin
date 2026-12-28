import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Plus,
  Pencil,
  Trash2,
  Clock,
  Moon,
  CalendarDays,
  Users,
  Tag,
} from "lucide-react";
import { pricingPlansApi } from "../dashboard/api";
import type { HourlyCombo, PricingPlan } from "../../types/api";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { Modal } from "../../components/ui/Modal";
import { MoneyInput } from "../../components/ui/MoneyInput";
import { apiError } from "../../services/http";

type HourlyComboDraft = Omit<HourlyCombo, "hours"> & { hours: string };
type PricingPlanDraft = Omit<Partial<PricingPlan>,
  "hourly_first_hours" | "standard_guest_count" | "flexible_rate_percent" | "hourly_combos"
> & {
  hourly_first_hours: string;
  standard_guest_count: string;
  flexible_rate_percent: string;
  hourly_combos?: HourlyComboDraft[];
};

const hourOptions = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const minuteOptions = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"));

function PricingTimeSelect({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [hour, minute, second] = value.split(":");
  const seconds = second === undefined ? "" : `:${second}`;

  return (
    <fieldset className="pricing-time">
      <legend>{label}</legend>
      <div className="pricing-time-selects">
        <select aria-label={`${label} – giờ`} value={hour}
          onChange={(event) => onChange(`${event.target.value}:${minute}${seconds}`)}>
          {hourOptions.map((option) => <option key={option} value={option}>{option} giờ</option>)}
        </select>
        <select aria-label={`${label} – phút`} value={minute}
          onChange={(event) => onChange(`${hour}:${event.target.value}${seconds}`)}>
          {minuteOptions.map((option) => <option key={option} value={option}>{option} phút</option>)}
        </select>
      </div>
    </fieldset>
  );
}

const defaultFormData: PricingPlanDraft = {
  name: "",
  description: "",
  is_default: false,
  hourly_first_hours: "2",
  hourly_first_price: 259000,
  hourly_next_price: 69000,
  combo_4h_price: 359000,
  combo_6h_price: 416000,
  combo_8h_price: 479000,
  hourly_combos_enabled: false,
  hourly_combos: [],
  overnight_check_in: "22:00",
  overnight_check_out: "09:00",
  overnight_weekday_price: 409000,
  overnight_weekend_price: 509000,
  daily_check_in: "14:00",
  daily_check_out: "11:00",
  daily_weekday_price: 609000,
  daily_weekend_price: 699000,
  standard_guest_count: "2",
  extra_guest_fee: 100000,
  holiday_surcharge: 100000,
  flexible_rate_percent: "0",
};

import { formatVND } from "../../utils/format";

const makeTwoHourCombo = (plan: PricingPlanDraft): HourlyComboDraft => ({
  hours: "2",
  start_time: "09:00",
  end_time: "18:00",
  price: plan.hourly_first_price ?? 259000,
  next_hour_price: plan.hourly_next_price ?? 69000,
});

export function PricingPlansPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<PricingPlan | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState<PricingPlanDraft>(defaultFormData);
  const combosEnabled = formData.hourly_combos_enabled !== false;
  const combos = formData.hourly_combos ?? [];
  const changeCombo = (index: number, changes: Partial<HourlyComboDraft>) =>
    setFormData((current) => ({
      ...current,
      hourly_combos: current.hourly_combos?.map((combo, i) => i === index ? { ...combo, ...changes } : combo),
    }));
  const removeCombo = (index: number) => {
    setFormData((current) => {
      const remaining = (current.hourly_combos ?? []).filter((_, i) => i !== index);
      return { ...current, hourly_combos: remaining, hourly_combos_enabled: remaining.length > 0 };
    });
  };

  const q = useQuery({
    queryKey: ["admin-pricing-plans"],
    queryFn: () => pricingPlansApi.list(),
  });
  const refreshPricing = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["admin-pricing-plans"] }),
    qc.invalidateQueries({ queryKey: ["admin-properties"] }),
    qc.invalidateQueries({ queryKey: ["admin-rooms"] }),
    qc.invalidateQueries({ queryKey: ["booking-price-estimate"] }),
  ]);

  const saveMutation = useMutation({
    mutationFn: (data: Partial<PricingPlan>) =>
      editing ? pricingPlansApi.update(editing.id, data) : pricingPlansApi.create(data),
    onSuccess: async () => {
      await refreshPricing();
      setModalOpen(false);
      setEditing(null);
      toast.success(editing ? "Đã cập nhật bảng giá" : "Đã tạo bảng giá mới");
    },
    onError: (err) => {
      toast.error(`Lỗi lưu bảng giá: ${apiError(err)}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => pricingPlansApi.delete(id),
    onSuccess: async () => {
      await refreshPricing();
      toast.success("Đã xóa bảng giá");
    },
    onError: (err) => {
      toast.error(`Lỗi xóa bảng giá: ${apiError(err)}`);
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: (plan: PricingPlan) =>
      pricingPlansApi.update(plan.id, { is_default: true }),
    onSuccess: async () => {
      await refreshPricing();
      toast.success("Đã đặt làm bảng giá mặc định");
    },
    onError: (err) => {
      toast.error(`Lỗi: ${apiError(err)}`);
    },
  });

  const plans = useMemo(() => {
    const list = q.data || [];
    if (!search.trim()) return list;
    const term = search.toLowerCase();
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        (p.description && p.description.toLowerCase().includes(term)),
    );
  }, [q.data, search]);

  const startCreate = () => {
    setEditing(null);
    setFormData(defaultFormData);
    setModalOpen(true);
  };

  const startEdit = (plan: PricingPlan) => {
    setEditing(plan);
    setFormData({
      ...plan,
      hourly_first_hours: String(plan.hourly_first_hours ?? defaultFormData.hourly_first_hours),
      standard_guest_count: String(plan.standard_guest_count ?? defaultFormData.standard_guest_count),
      flexible_rate_percent: String(plan.flexible_rate_percent ?? defaultFormData.flexible_rate_percent),
      hourly_combos: plan.hourly_combos?.map((combo) => ({ ...combo, hours: String(combo.hours) })),
    });
    setModalOpen(true);
  };

  const handleDelete = (plan: PricingPlan) => {
    if (window.confirm(`Bạn có chắc chắn muốn xóa bảng giá "${plan.name}"?`)) {
      deleteMutation.mutate(plan.id);
    }
  };

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t("nav.pricingPlans", "BẢNG GIÁ TIỀN")}</p>
          <h1>{t("pricing.title", "Quản lý Bảng giá")}</h1>
          <p className="muted">
            {t(
              "pricing.subtitle",
              "Thiết lập chi tiết giá theo giờ lẻ, combo lẻ, giá qua đêm, ngày đêm và phụ thu khách thêm",
            )}
          </p>
        </div>
        <button className="primary" onClick={startCreate}>
          <Plus size={17} /> {t("pricing.createBtn", "Tạo bảng giá mới")}
        </button>
      </div>

      <div className="panel">
        <div className="toolbar">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.search", "Tìm kiếm bảng giá...")}
            style={{ maxWidth: 320 }}
          />
          <span className="toolbar-meta">
            Tổng số: <b>{plans.length}</b> bảng giá
          </span>
        </div>

        <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "20px" }}>
          {plans.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 0", color: "var(--color-muted)" }}>
              {t("common.empty", "Chưa có bảng giá nào")}
            </div>
          ) : (
            plans.map((plan) => (
              <div
                key={plan.id}
                style={{
                  border: plan.is_default
                    ? "2px solid var(--color-primary-text)"
                    : "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: "20px",
                  background: "var(--color-surface)",
                  boxShadow: "var(--shadow-sm)",
                }}
              >
                {/* Header card */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    borderBottom: "1px solid var(--color-border)",
                    paddingBottom: "14px",
                    marginBottom: "16px",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <Tag size={19} color="var(--color-primary-text)" />
                      <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>
                        {plan.name}
                      </h3>
                      {plan.is_default ? (
                        <span className="badge badge-success" style={{ fontWeight: 600 }}>
                          Mặc định
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="ghost text-sm"
                          style={{ padding: "2px 8px", fontSize: "12px", height: "auto" }}
                          disabled={setDefaultMutation.isPending}
                          onClick={() => setDefaultMutation.mutate(plan)}
                        >
                          Đặt làm mặc định
                        </button>
                      )}
                      {plan.flexible_rate_percent !== undefined && plan.flexible_rate_percent !== 0 ? (
                        <span
                          className={`badge ${plan.flexible_rate_percent > 0 ? "badge-success" : "badge-warning"}`}
                          style={{ fontWeight: 600, fontSize: "12px" }}
                          title="Giá linh hoạt điều chỉnh theo %"
                        >
                          {plan.flexible_rate_percent > 0
                            ? `Giá linh hoạt: +${plan.flexible_rate_percent}%`
                            : `Giá linh hoạt: ${plan.flexible_rate_percent}%`}
                        </span>
                      ) : (
                        <span
                          className="badge"
                          style={{
                            fontWeight: 500,
                            fontSize: "12px",
                            background: "var(--color-surface-2)",
                          }}
                        >
                          Giá linh hoạt: 0%
                        </span>
                      )}
                    </div>
                    {plan.description && (
                      <p
                        style={{
                          margin: "6px 0 0",
                          fontSize: "13px",
                          color: "var(--color-muted)",
                        }}
                      >
                        {plan.description}
                      </p>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    <button className="ghost" onClick={() => startEdit(plan)} title="Chỉnh sửa">
                      <Pencil size={15} /> Sửa
                    </button>
                    {!plan.is_default && (
                      <button
                        className="danger ghost"
                        onClick={() => handleDelete(plan)}
                        disabled={deleteMutation.isPending}
                        title="Xóa"
                      >
                        <Trash2 size={15} /> Xóa
                      </button>
                    )}
                  </div>
                </div>

                {/* Grid chi tiết giá */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                    gap: "16px",
                  }}
                >
                  {/* Cột 1: Giờ lẻ & Combo lẻ */}
                  <div
                    style={{
                      background: "var(--color-surface-2)",
                      borderRadius: "var(--radius-sm)",
                      padding: "14px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 600,
                        fontSize: "13px",
                        marginBottom: "10px",
                        color: "var(--color-primary-text)",
                      }}
                    >
                      <Clock size={16} /> Giờ lẻ & Combo lẻ
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      {plan.hourly_fallback_enabled !== false && <>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">{plan.hourly_first_hours}h đầu tiên:</span>
                        <b>{formatVND(plan.hourly_first_price)}</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Mỗi giờ tiếp theo:</span>
                        <b>{formatVND(plan.hourly_next_price)}/h</b>
                      </div>
                      </>}
                      <div style={{ borderTop: "1px dashed var(--color-border)", margin: "4px 0" }} />
                      {plan.hourly_combos_enabled === false ? <span className="muted">Không áp dụng combo giờ lẻ</span> :
                       plan.hourly_combos ? plan.hourly_combos.map((combo, i) => (
                        <div key={i}>
                          <b>{combo.kind === "DAYTIME" ? "Combo ban ngày" : `${combo.hours} giờ`}</b>
                          {combo.weekend_price === undefined
                            ? <span> · {formatVND(combo.price)}</span>
                            : <div>T2–T5 {formatVND(combo.price)} · T6–CN {formatVND(combo.weekend_price)}</div>}
                          <div className="muted">{combo.start_time}–{combo.end_time} · {formatVND(combo.next_hour_price)}/giờ tiếp theo</div>
                        </div>
                      )) : <>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Combo 4 giờ:</span>
                        <b>{formatVND(plan.combo_4h_price)}</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Combo 6 giờ:</span>
                        <b>{formatVND(plan.combo_6h_price)}</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Combo ban ngày (10h–19h):</span>
                        <b>{formatVND(plan.combo_8h_price)}</b>
                      </div>
                      </>}
                    </div>
                  </div>

                  {/* Cột 2: Giá qua đêm */}
                  <div
                    style={{
                      background: "var(--color-surface-2)",
                      borderRadius: "var(--radius-sm)",
                      padding: "14px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 600,
                        fontSize: "13px",
                        marginBottom: "10px",
                        color: "var(--color-purple)",
                      }}
                    >
                      <Moon size={16} /> Giá qua đêm ({plan.overnight_check_in || "22h"} – {plan.overnight_check_out || "9h"})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Thứ 2 – Thứ 5:</span>
                        <b>{formatVND(plan.overnight_weekday_price)}</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Thứ 6 – Chủ Nhật:</span>
                        <b style={{ color: "var(--color-primary-text)" }}>{formatVND(plan.overnight_weekend_price)}</b>
                      </div>
                    </div>
                  </div>

                  {/* Cột 3: Combo ngày đêm */}
                  <div
                    style={{
                      background: "var(--color-surface-2)",
                      borderRadius: "var(--radius-sm)",
                      padding: "14px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 600,
                        fontSize: "13px",
                        marginBottom: "10px",
                        color: "var(--color-warning)",
                      }}
                    >
                      <CalendarDays size={16} /> Combo ngày đêm ({plan.daily_check_in || "14h"} – {plan.daily_check_out || "11h"})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Thứ 2 – Thứ 5:</span>
                        <b>{formatVND(plan.daily_weekday_price)}</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Thứ 6 – Chủ Nhật:</span>
                        <b style={{ color: "var(--color-primary-text)" }}>{formatVND(plan.daily_weekend_price)}</b>
                      </div>
                    </div>
                  </div>

                  {/* Cột 4: Phụ thu & Số người */}
                  <div
                    style={{
                      background: "var(--color-surface-2)",
                      borderRadius: "var(--radius-sm)",
                      padding: "14px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 600,
                        fontSize: "13px",
                        marginBottom: "10px",
                        color: "var(--color-success)",
                      }}
                    >
                      <Users size={16} /> Chính sách phụ thu
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Tiêu chuẩn:</span>
                        <b>{plan.standard_guest_count || 2} người lớn</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Từ người thứ {Number(plan.standard_guest_count || 2) + 1}:</span>
                        <b>+{formatVND(plan.extra_guest_fee)}/người</b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span className="muted">Phụ thu lễ tết:</span>
                        <b>+{formatVND(plan.holiday_surcharge)}/phòng/đêm</b>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODAL TẠO / SỬA BẢNG GIÁ */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Chỉnh sửa Bảng giá" : "Tạo Bảng giá mới"}
        description="Điền thông tin chi tiết các mức giá giờ lẻ, qua đêm, ngày đêm và phụ thu"
        footer={
          <>
            <button type="button" className="ghost" onClick={() => setModalOpen(false)}>
              {t("common.cancel", "Hủy")}
            </button>
            <button
              type="submit"
              form="pricing-plan-form"
              className="primary"
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? t("common.loading", "Đang lưu...") : t("common.save", "Lưu bảng giá")}
            </button>
          </>
        }
      >
        <form
          id="pricing-plan-form"
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            if (saveMutation.isPending) return;
            if (!formData.name?.trim()) {
              toast.error("Vui lòng nhập tên bảng giá");
              return;
            }
            if (combosEnabled && formData.hourly_combos && !combos.length) {
              toast.error("Vui lòng thêm ít nhất một combo hoặc bỏ chọn áp dụng combo giờ lẻ.");
              return;
            }
            const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
            const hourlyCombos = formData.hourly_combos?.map((combo) => ({ ...combo, hours: Number(combo.hours) }));
            if (hourlyCombos?.some((combo) => !combo.start_time || !combo.end_time ||
              combo.hours < 0.25 || combo.hours > 23.75 || !Number.isInteger(combo.hours * 4) ||
              (minute(combo.end_time) - minute(combo.start_time) + 1440) % 1440 < combo.hours * 60)) {
              toast.error("Khung giờ phải đủ dài để áp dụng số giờ của combo.");
              return;
            }
            saveMutation.mutate({
              ...formData,
              hourly_first_hours: Number(formData.hourly_first_hours || defaultFormData.hourly_first_hours),
              standard_guest_count: Number(formData.standard_guest_count),
              flexible_rate_percent: Number(formData.flexible_rate_percent),
              hourly_combos: hourlyCombos,
            });
          }}
        >
          {/* Section 1: Thông tin cơ bản */}
          <div className="span-2 pricing-form-heading">
            1. THÔNG TIN CƠ BẢN
          </div>
          <label className="span-2">
            <span>Tên bảng giá *</span>
            <input
              required
              data-initial-focus
              value={formData.name || ""}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Ví dụ: Bảng giá tiêu chuẩn, Bảng giá mùa lễ..."
            />
          </label>
          <label className="span-2">
            <span>Mô tả</span>
            <input
              value={formData.description || ""}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Ghi chú thêm về bảng giá"
            />
          </label>
          <div
            className="span-2"
            style={{
              background: "var(--color-surface-2)",
              padding: "12px 14px",
              borderRadius: "8px",
              border: "1px dashed var(--color-border)",
            }}
          >
            <label style={{ margin: 0 }}>
              <span style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
                ⚡ Giá linh hoạt (% Tăng hoặc Giảm):
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "6px" }}>
                <input
                  type="number"
                  step="1"
                  min="-100"
                  max="500"
                  value={formData.flexible_rate_percent}
                  onChange={(e) =>
                    setFormData({ ...formData, flexible_rate_percent: e.target.value })
                  }
                  style={{ width: "120px", fontWeight: "bold" }}
                />
                <span style={{ fontWeight: 600, fontSize: "15px" }}>%</span>
                <span className="muted" style={{ fontSize: "12px", lineHeight: "1.4" }}>
                  (Nhập số dương như <b>10</b> để tăng 10% giá, nhập số âm như <b>-15</b> để giảm 15% mùa khuyến mãi. Nhập <b>0</b> để giữ nguyên.)
                </span>
              </div>
            </label>
          </div>
          <label className="span-2" style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(formData.is_default)}
              onChange={(e) => setFormData({ ...formData, is_default: e.target.checked })}
              style={{ width: "16px", height: "16px" }}
            />
            <span>Đặt làm bảng giá mặc định</span>
          </label>

          {/* Section 2: Giờ lẻ & combo lẻ */}
          <div className="span-2 pricing-form-heading">
            2. GIỜ LẺ VÀ COMBO LẺ
          </div>
          {formData.hourly_fallback_enabled !== false ? <>
          <div className="span-2" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>Giá giờ lẻ khi booking không khớp combo</span>
            <button type="button" className="ghost"
              onClick={() => setFormData({ ...formData, hourly_fallback_enabled: false })}>
              <Trash2 size={15} /> Xóa giá giờ lẻ
            </button>
          </div>
          <label>
            <span>Số giờ đầu tiên (h)</span>
            <input
              type="number"
              min="1"
              required
              value={formData.hourly_first_hours}
              onChange={(e) => setFormData({ ...formData, hourly_first_hours: e.target.value })}
            />
          </label>
          <label>
            <span>Giá cho số giờ đầu tiên (₫)</span>
            <MoneyInput
              value={formData.hourly_first_price ?? 249000}
              onChange={(val) => setFormData({ ...formData, hourly_first_price: val })}
            />
          </label>
          <label className="span-2">
            <span>Giá mỗi giờ tiếp theo (₫/h)</span>
            <MoneyInput
              value={formData.hourly_next_price ?? 69000}
              onChange={(val) => setFormData({ ...formData, hourly_next_price: val })}
            />
          </label>
          </> : <div className="span-2">
            <button type="button" className="ghost"
              onClick={() => setFormData({ ...formData, hourly_fallback_enabled: true })}>
              <Plus size={15} /> Thêm giá giờ lẻ
            </button>
          </div>}
          <label className="span-2" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={combosEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFormData((current) => ({
                  ...current,
                  hourly_combos_enabled: enabled,
                  hourly_combos: enabled && current.hourly_combos?.length === 0
                    ? [makeTwoHourCombo(current)] : current.hourly_combos,
                }));
              }} />
            <span>Áp dụng combo giờ lẻ</span>
          </label>
          {combosEnabled && formData.hourly_combos === undefined && <>
          <label>
            <span>Combo 4 giờ (₫)</span>
            <MoneyInput
              value={formData.combo_4h_price ?? 359000}
              onChange={(val) => setFormData({ ...formData, combo_4h_price: val })}
            />
          </label>
          <label>
            <span>Combo 6 giờ (₫)</span>
            <MoneyInput
              value={formData.combo_6h_price ?? 416000}
              onChange={(val) => setFormData({ ...formData, combo_6h_price: val })}
            />
          </label>
          <label>
            <span>Combo ban ngày 10h–19h (₫)</span>
            <MoneyInput
              value={formData.combo_8h_price ?? 479000}
              onChange={(val) => setFormData({ ...formData, combo_8h_price: val })}
            />
          </label>
          </>}
          {combosEnabled && (
            <div className="span-2 form-grid">
              {combos.map((combo, index) => (
                <fieldset className="span-2 form-grid" key={index} style={{ minWidth: 0, margin: 0, border: "1px solid var(--color-border)", borderRadius: 8 }}>
                  <legend>{combo.kind === "DAYTIME" ? "Combo ban ngày" : `Combo ${combo.hours || "—"} giờ`}</legend>
                  <div className="span-2" style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button className="ghost" type="button" aria-label={`Xóa khung giờ lẻ ${index + 1}`}
                      onClick={() => removeCombo(index)}><Trash2 size={15} /> Xóa khung giờ lẻ</button>
                  </div>
                  <label>
                    <span>Số giờ trong combo</span>
                    <input type="number" required min="0.25" max="23.75" step="0.25" value={combo.hours}
                      onChange={(e) => changeCombo(index, { hours: e.target.value })} />
                  </label>
                  <label>
                    <span>{formData.pricing_policy ? "Giá combo T2–T5 (₫)" : "Giá combo (₫)"}</span>
                    <MoneyInput value={combo.price} onChange={(price) => changeCombo(index, { price })} />
                  </label>
                  {(formData.pricing_policy || combo.weekend_price !== undefined) && (
                    <label>
                      <span>Giá combo T6–CN (₫)</span>
                      <MoneyInput allowEmpty value={combo.weekend_price}
                        onChange={(weekend_price) => changeCombo(index, { weekend_price })} />
                    </label>
                  )}
                  <PricingTimeSelect label="Khung giờ từ" value={combo.start_time}
                    onChange={(start_time) => changeCombo(index, { start_time })} />
                  <PricingTimeSelect label="Khung giờ đến" value={combo.end_time}
                    onChange={(end_time) => changeCombo(index, { end_time })} />
                  <label>
                    <span>Giá mỗi giờ tiếp theo (₫/giờ)</span>
                    <MoneyInput value={combo.next_hour_price} onChange={(next_hour_price) => changeCombo(index, { next_hour_price })} />
                  </label>
                </fieldset>
              ))}
              <button type="button" className="ghost" disabled={combos.length >= 50}
                onClick={() => setFormData({
                  ...formData, hourly_combos: [...combos, makeTwoHourCombo(formData)],
                })}>
                <Plus size={15} /> Thêm combo giờ lẻ
              </button>
              {combos.length > 0 && <small className="span-2 muted">{formData.pricing_policy
                ? "Hệ thống chọn mức giá thấp nhất trong các gói đủ điều kiện. Ca chưa chốt quy tắc cần báo giá thủ công."
                : "Booking cần nằm trọn trong khung giờ. Nếu khớp nhiều combo, hệ thống chọn combo có số giờ dài nhất và làm tròn phần vượt lên giờ tiếp theo."}</small>}
              {formData.hourly_combos === undefined && <small className="span-2 muted">Thêm combo tùy chỉnh sẽ thay các combo giờ lẻ có sẵn của bảng giá.</small>}
            </div>
          )}

          {/* Section 3: Giá qua đêm */}
          <div className="span-2 pricing-form-heading">
            3. GIÁ QUA ĐÊM (Mặc định 22h – 9h)
          </div>
          <PricingTimeSelect label="Khung giờ nhận phòng" value={formData.overnight_check_in ?? "22:00"}
            onChange={(overnight_check_in) => setFormData({ ...formData, overnight_check_in })} />
          <PricingTimeSelect label="Khung giờ trả phòng" value={formData.overnight_check_out ?? "09:00"}
            onChange={(overnight_check_out) => setFormData({ ...formData, overnight_check_out })} />
          <label>
            <span>Giá qua đêm T2 – T5 (₫)</span>
            <MoneyInput
              value={formData.overnight_weekday_price ?? 429000}
              onChange={(val) => setFormData({ ...formData, overnight_weekday_price: val })}
            />
          </label>
          <label>
            <span>Giá qua đêm T6 – CN (₫)</span>
            <MoneyInput
              value={formData.overnight_weekend_price ?? 499000}
              onChange={(val) => setFormData({ ...formData, overnight_weekend_price: val })}
            />
          </label>

          {/* Section 4: Combo ngày đêm */}
          <div className="span-2 pricing-form-heading">
            4. COMBO NGÀY ĐÊM (Mặc định 14h – 11h)
          </div>
          <PricingTimeSelect label="Khung giờ nhận phòng" value={formData.daily_check_in ?? "14:00"}
            onChange={(daily_check_in) => setFormData({ ...formData, daily_check_in })} />
          <PricingTimeSelect label="Khung giờ trả phòng" value={formData.daily_check_out ?? "11:00"}
            onChange={(daily_check_out) => setFormData({ ...formData, daily_check_out })} />
          <label>
            <span>Combo ngày đêm T2 – T5 (₫)</span>
            <MoneyInput
              value={formData.daily_weekday_price ?? 599000}
              onChange={(val) => setFormData({ ...formData, daily_weekday_price: val })}
            />
          </label>
          <label>
            <span>Combo ngày đêm T6 – CN (₫)</span>
            <MoneyInput
              value={formData.daily_weekend_price ?? 699000}
              onChange={(val) => setFormData({ ...formData, daily_weekend_price: val })}
            />
          </label>

          {/* Section 5: Phụ thu & Số người */}
          <div className="span-2 pricing-form-heading">
            5. CHÍNH SÁCH PHỤ THU
          </div>
          <label>
            <span>Số người lớn tiêu chuẩn</span>
            <input
              type="number"
              min="1"
              required
              value={formData.standard_guest_count}
              onChange={(e) => setFormData({ ...formData, standard_guest_count: e.target.value })}
            />
          </label>
          <label>
            <span>Phụ thu khách thêm từ người thứ {Number(formData.standard_guest_count || 2) + 1} (₫/người)</span>
            <MoneyInput
              value={formData.extra_guest_fee ?? 100000}
              onChange={(val) => setFormData({ ...formData, extra_guest_fee: val })}
            />
          </label>
          <label className="span-2">
            <span>Phụ thu ngày lễ tết (₫/phòng/đêm)</span>
            <MoneyInput
              value={formData.holiday_surcharge ?? 100000}
              onChange={(val) => setFormData({ ...formData, holiday_surcharge: val })}
            />
          </label>
        </form>
      </Modal>
    </>
  );
}

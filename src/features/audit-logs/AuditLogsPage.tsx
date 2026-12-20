import { useState } from "react";
import { queryOptions, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { RefreshCw, Eye } from "lucide-react";
import { auditLogsApi, usersApi } from "../dashboard/api";
import type { AuditLog } from "../../types/api";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { Modal } from "../../components/ui/Modal";

const emptyFilters = { search: "", actor: "", from: "", to: "", action: "", entity: "" };
type AuditFilters = typeof emptyFilters;
type AuditPage = { logs: AuditLog[]; nextOffset?: number };

const auditQueryKey = (filters: AuditFilters) => ["admin-audit-logs", filters];
const auditActors = queryOptions({
  queryKey: ["admin-users", "audit-labels"],
  queryFn: async () => new Map((await usersApi.list({ offset: 0, limit: 100 })).data.map((user) => [user.id, user.full_name])),
  staleTime: 60_000,
});
const missingActor = (log: AuditLog) => Boolean(log.user_id && !log.profiles?.full_name?.trim());
const normalizeSearch = (value?: string | null) =>
  (value ?? "").trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const words = (value: string) => value.replace(/[_-]+/g, " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
const isInternalId = (value: string) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);

const getEntityLabel = (log?: AuditLog | null): string | null => {
  if (!log) return null;
  const sources = [log.new_value, log.old_value];
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    const candidate =
      src.name ??
      src.full_name ??
      src.booking_code ??
      src.guest_name ??
      src.title ??
      src.rule_name;
    if (typeof candidate === "string" && candidate.trim() && !isInternalId(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
};

async function getAuditPage(
  filters: AuditFilters,
  offset: number,
  signal: AbortSignal,
  lookupActors: () => Promise<Map<string, string> | undefined>,
): Promise<AuditPage> {
  const from = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : -Infinity;
  const to = filters.to ? new Date(`${filters.to}T00:00:00`) : null;
  const before = to ? to.setDate(to.getDate() + 1) : Infinity;
  const search = normalizeSearch(filters.search);
  const actor = normalizeSearch(filters.actor);

  // The API orders logs newest first. Continue past pages with no matches.
  let currentOffset = offset;
  while (true) {
    const page = await auditLogsApi.list(
      {
        limit: 100,
        offset: currentOffset,
        action: filters.action || undefined,
        entity_type: filters.entity || undefined,
      },
      signal,
    );
    const logs: AuditLog[] = [];
    let reachedStart = false;
    const directory = (actor || search) && page.data.some(missingActor) ? await lookupActors() : undefined;

    for (const log of page.data) {
      const time = Date.parse(log.created_at);
      if (time < from) {
        reachedStart = true;
        break;
      }
      if (time >= before) continue;
      if (filters.action && log.action !== filters.action) continue;
      if (filters.entity && log.entity_type !== filters.entity) continue;

      const actorFields = log.user_id
        ? [log.user_id, log.profiles?.full_name, directory?.get(log.user_id)]
        : ["Hệ thống", "System"];
      if (actor && !actorFields.some((value) => normalizeSearch(value).includes(actor))) {
        continue;
      }
      if (
        search &&
        ![log.action, log.entity_type, log.entity_id, getEntityLabel(log), ...actorFields]
          .some((value) => normalizeSearch(value).includes(search))
      ) continue;
      logs.push(log);
    }

    const nextOffset = currentOffset + page.data.length;
    if (reachedStart || !page.data.length || nextOffset >= page.total) return { logs };
    if (logs.length) return { logs, nextOffset };
    currentOffset = nextOffset;
  }
}

export function AuditLogsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const q = useInfiniteQuery({
    queryKey: auditQueryKey(filters),
    queryFn: ({ pageParam, signal }) => getAuditPage(filters, pageParam, signal, () =>
      qc.fetchQuery(auditActors).catch(() => undefined)),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset,
    staleTime: 15_000,
    retry: 1,
  });

  const logs = q.data?.pages.flatMap((page) => page.logs) ?? [];
  const actors = useQuery({ ...auditActors, enabled: logs.some(missingActor) });
  const recent = qc.getQueryData<InfiniteData<AuditPage>>(auditQueryKey(emptyFilters));
  const availableLogs = [...logs, ...(recent?.pages.flatMap((page) => page.logs) ?? [])];
  const actions = [...new Set([draft.action, ...availableLogs.map((log) => log.action)])].filter(Boolean).sort();
  const entities = [...new Set([draft.entity, ...availableLogs.map((log) => log.entity_type)])].filter(Boolean).sort();
  const setFilter = (key: keyof AuditFilters, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const actionName = (action: string) => t(`auditLogs.actions.${action}`, words(action));
  const entityName = (entity: string) => t(`auditLogs.entities.${entity}`, words(entity));
  const actorName = (log: AuditLog) => log.profiles?.full_name?.trim() ||
    actors.data?.get(log.user_id)?.trim() ||
    t(log.user_id ? "auditLogs.unknownActor" : "auditLogs.system");

  const displayValues = (values: Record<string, unknown>) => {
    const fields = Object.entries(values).filter(([key, value]) =>
      !/(^id$|_ids?$|uuid|token|password|transaction)/i.test(key) &&
      (typeof value === "number" || typeof value === "boolean" ||
        (typeof value === "string" && Boolean(value.trim()) && !isInternalId(value.trim()))),
    );
    if (!fields.length) return <p className="muted">{t("common.empty")}</p>;
    return (
      <dl className="audit-values">
        {fields.map(([key, value]) => (
          <div key={key}>
            <dt>{t(`auditLogs.fields.${key}`, words(key))}</dt>
            <dd>{typeof value === "boolean" ? t(value ? "auditLogs.yes" : "auditLogs.no") :
              typeof value === "string" ? t(`status.${value}`, t(`auditLogs.enums.${value}`, value)) : String(value)}</dd>
          </div>
        ))}
      </dl>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t("nav.auditLogs", "NHẬT KÝ HỆ THỐNG").toUpperCase()}</p>
          <h1>{t("nav.auditLogs", "Nhật ký hệ thống")}</h1>
          <p className="muted">{t("auditLogs.desc", "Theo dõi và kiểm tra lịch sử thao tác của quản trị viên và hệ thống.")}</p>
        </div>
      </div>

      <div className="panel">
        <form className="form-grid audit-filters" onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft, search: draft.search.trim(), actor: draft.actor.trim() });
        }}>
          <label>
            <span>{t("auditLogs.keyword")}</span>
            <input type="search" value={draft.search} onChange={(e) => setFilter("search", e.target.value)} />
          </label>
          <label>
            <span>{t("auditLogs.actor")}</span>
            <input
              type="search"
              value={draft.actor}
              onChange={(e) => setFilter("actor", e.target.value)}
              placeholder={t("auditLogs.actorPlaceholder")}
            />
          </label>
          <label>
            <span>{t("bookings.fromDate")}</span>
            <input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
          </label>
          <label>
            <span>{t("bookings.toDate")}</span>
            <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
          </label>
          <label>
            <span id="audit-action-label">{t("auditLogs.action")}</span>
            <select aria-labelledby="audit-action-label" value={draft.action} onChange={(e) => setFilter("action", e.target.value)}>
              <option value="">{t("common.all")}</option>
              {actions.map((action) => <option key={action} value={action}>{actionName(action)}</option>)}
            </select>
          </label>
          <label>
            <span id="audit-entity-label">{t("auditLogs.entity")}</span>
            <select aria-labelledby="audit-entity-label" value={draft.entity} onChange={(e) => setFilter("entity", e.target.value)}>
              <option value="">{t("common.all")}</option>
              {entities.map((entity) => <option key={entity} value={entity}>{entityName(entity)}</option>)}
            </select>
          </label>
          <div className="audit-filter-actions">
            <button className="primary" type="submit">{t("common.search")}</button>
            <button className="secondary" type="button" onClick={() => {
              setDraft(emptyFilters);
              setFilters(emptyFilters);
            }}>{t("auditLogs.clearFilters")}</button>
            <button
              type="button"
              className="ghost icon-btn"
              onClick={() => q.refetch()}
              disabled={q.isFetching}
              aria-label={t("common.refresh")}
              title={t("common.refresh")}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </form>

        {q.isPending ? <Loading /> : !q.data ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("auditLogs.action", "Hành động")}</th>
                <th>{t("auditLogs.entity", "Đối tượng")}</th>
                <th>{t("auditLogs.actor", "Người thực hiện")}</th>
                <th>{t("auditLogs.time", "Thời gian")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {logs.length ? (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <span className="role-chip" style={{ background: "var(--color-primary-soft)", color: "var(--color-primary-text)" }}>
                        {actionName(log.action)}
                      </span>
                    </td>
                    <td>
                      <b>{entityName(log.entity_type)}</b>
                      {getEntityLabel(log) && <small className="subline">{getEntityLabel(log)}</small>}
                    </td>
                    <td>
                      {actorName(log)}
                    </td>
                    <td>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      <button
                        className="ghost icon-btn"
                        onClick={() => setSelectedLog(log)}
                        title={t("common.viewAll")}
                      >
                        <Eye size={15} />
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
        </div>}
        {q.data && q.isError && <ErrorState error={q.error} />}
        {q.data && (
          <div className="pagination">
            <span role="status" className="muted">{t("auditLogs.loaded", { count: logs.length })}</span>
            {q.hasNextPage && (
              <button className="secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetching}>
                {q.isFetchingNextPage ? t("common.loading") : t("auditLogs.loadOlder")}
              </button>
            )}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? actionName(selectedLog.action) : t("nav.auditLogs")}
        description={
          selectedLog
            ? [entityName(selectedLog.entity_type), getEntityLabel(selectedLog)].filter(Boolean).join(" · ")
            : ""
        }
        footer={
          <button type="button" className="primary" onClick={() => setSelectedLog(null)}>
            {t("common.cancel")}
          </button>
        }
      >
        {selectedLog && (
          <div className="audit-detail-content" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div>
              <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                Thời gian thực hiện
              </p>
              <b>{new Date(selectedLog.created_at).toLocaleString()}</b>
            </div>
            <div>
              <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                Người thực hiện
              </p>
              <b>{actorName(selectedLog)}</b>
            </div>
            {selectedLog.old_value && (
              <div>
                <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                  Giá trị trước (Old Value)
                </p>
                {displayValues(selectedLog.old_value)}
              </div>
            )}
            {selectedLog.new_value && (
              <div>
                <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                  Giá trị sau (New Value)
                </p>
                {displayValues(selectedLog.new_value)}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

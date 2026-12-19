"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Button,
  Input,
  Label,
  Modal,
  PageHeader,
} from "@booking/ui";
import { toast, Toaster } from "sonner";

export type ReceptionDeskTab = "walkin" | "eoi" | "visits";

interface LocalLead {
  id: string;
  leadId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  source: string;
  cpId?: string | null;
  eoiCpLeadId?: string | null;
  titanCrmId?: string | null;
  createdAt?: string;
  project?: { name: string } | null;
  assignedSales?: { id: string; name: string } | null;
  visitingCp?: {
    partnerName: string;
    cpId?: string;
    fromToday?: boolean;
    checkedInAt?: string | null;
    salesUserName?: string | null;
  } | null;
  visitHistory?: Array<{
    id: string;
    checkedInAt: string;
    projectName?: string | null;
    visitingCpId?: string | null;
    visitingCpName?: string | null;
    salesUserName?: string | null;
  }>;
  isPresales?: boolean;
  todaySiteVisit?: {
    checkedInAt: string;
    salesUser?: { name: string } | null;
  } | null;
  siteVisitStatus?: string;
}

interface PartnerOption {
  /** Unique CP × project association key from search API */
  key?: string;
  leadId: string | null;
  publicLeadId: string;
  cpId: string;
  partnerName: string;
  submittedAt: string;
  source: string;
  tag?: string;
  eoiCpLeadId?: string;
  projectId?: string;
  projectName?: string;
  journeyStatus?: string;
  siteVisitStatus?: string;
  siteVisitDate?: string;
}

function partnerOptionKey(p: PartnerOption) {
  return (
    p.key ||
    p.eoiCpLeadId ||
    `${p.cpId}::${p.projectId || "none"}`
  );
}

/** Selectable CRM / Presales rows (Titan + Goyal), separate from Partner Portal punches. */
type CrmMatchOption = {
  key: string;
  source: "titan" | "goyal";
  title: string;
  leadCode: string;
  fullName?: string;
  phone?: string;
  email?: string | null;
  projectName?: string | null;
  sourceHint?: string;
  goyal?: EoiLead;
};

function buildCrmMatchOptions(
  titan: {
    found?: boolean;
    leadId?: string;
    customerName?: string;
    phone?: string;
    [key: string]: unknown;
  } | null,
  goyalHits: EoiLead[]
): CrmMatchOption[] {
  const opts: CrmMatchOption[] = [];
  const titanId =
    titan?.found && titan.leadId ? String(titan.leadId).trim() : "";
  if (titanId) {
    const tags = Array.isArray(titan!.tags)
      ? (titan!.tags as unknown[]).map(String).filter(Boolean)
      : [];
    const sourceHint =
      (typeof titan!.leadSource === "string" && titan!.leadSource) ||
      (typeof titan!.source === "string" && titan!.source) ||
      tags[0] ||
      "Presales";
    opts.push({
      key: `titan:${titanId}`,
      source: "titan",
      title: String(titan!.customerName || "Titan CRM lead"),
      leadCode: titanId,
      fullName: titan!.customerName ? String(titan!.customerName) : undefined,
      phone: titan!.phone ? String(titan!.phone) : undefined,
      projectName:
        typeof titan!.projectName === "string" ? titan!.projectName : undefined,
      sourceHint: `CRM (Presales) · ${sourceHint}`,
    });
  }

  for (const l of goyalHits) {
    const source = String(l.source || "").toLowerCase();
    const enquiry = String(l.sourceOfEnquiry || "");
    const publicId = String(
      (l as { leadId?: string }).leadId || l.leadCode || ""
    ).trim();
    const isWalkIn =
      source === "walk_in" ||
      source === "direct_walkin" ||
      /^direct walk-?in/i.test(enquiry) ||
      /^WALKIN-/i.test(publicId);
    // Partner punches synced to CRM must not appear as CRM/Presales rows —
    // except Direct Walk-ins, which belong on the Platform Walk-ins tab.
    if (
      !isWalkIn &&
      (source === "partner_leads" || /^partner portal/i.test(enquiry))
    ) {
      continue;
    }
    const code = String(l.leadCode || "").trim();
    const id = String(l.id || "").trim();
    if (
      titanId &&
      (code.toLowerCase() === titanId.toLowerCase() ||
        id.toLowerCase() === titanId.toLowerCase())
    ) {
      continue;
    }
    const crmKey = id || code;
    if (!crmKey) continue;
    opts.push({
      key: `goyal:${crmKey}`,
      source: "goyal",
      title: l.fullName || "CRM lead",
      leadCode: code || id,
      fullName: l.fullName,
      phone: l.phone,
      email: l.email,
      projectName: l.projectName,
      sourceHint: l.sourceOfEnquiry || l.source || "Goyal CRM",
      goyal: l,
    });
  }
  return opts;
}

function defaultCrmKey(opts: CrmMatchOption[]): string {
  return opts.find((o) => o.source === "titan")?.key ?? opts[0]?.key ?? "";
}

type SearchScenario =
  | "found_single"
  | "found_multi_partner"
  | "titan_needs_partner"
  | "found_goyal_eoi"
  | "not_found"
  | "empty_query";


interface Visit {
  id: string;
  checkedInAt: string;
  visitingCpId?: string | null;
  visitingCpName?: string | null;
  projectName?: string | null;
  leadRegistryId?: string;
  lead?: {
    id?: string;
    leadId: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string | null;
    isPresales?: boolean;
  } | null;
  salesUser?: { id?: string; name: string } | null;
}

type VisitRange = "today" | "7d" | "30d" | "all";

interface EoiLead {
  id: string;
  leadCode?: string;
  fullName?: string;
  phone?: string;
  email?: string | null;
  projectName?: string | null;
  city?: string | null;
  booked?: boolean;
  bookedDate?: string | null;
  source?: string;
  dateOfBirth?: string | null;
  maritalStatus?: string | null;
  nationality?: string | null;
  communicationAddress?: string | null;
  permanentAddress?: string | null;
  occupation?: string | null;
  organizationName?: string | null;
  designation?: string | null;
  sourceOfFund?: string | null;
  sourceOfEnquiry?: string | null;
}

const emptyCreate = {
  fullName: "",
  phone: "",
  email: "",
  projectName: "",
  city: "",
  dateOfBirth: "",
  maritalStatus: "",
  nationality: "",
  communicationAddress: "",
  permanentAddress: "",
  occupation: "",
  organizationName: "",
  designation: "",
  sourceOfFund: "",
  sourceOfEnquiry: "",
};

const emptyBook = {
  bookedDate: new Date().toISOString().slice(0, 10),
  dateOfBirth: "",
  maritalStatus: "",
  nationality: "Indian",
  communicationAddress: "",
  permanentAddress: "",
  occupation: "",
  organizationName: "",
  designation: "",
  sourceOfFund: "",
  sourceOfEnquiry: "",
};

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

function formatVisitWhen(iso: string) {
  try {
    const d = new Date(iso);
    const today = new Date();
    const sameDay =
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleString([], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function FieldRow({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium text-gray-900">{value}</p>
    </div>
  );
}

function StatusChip({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warn" | "info";
}) {
  const tones = {
    neutral: "bg-gray-100 text-gray-700",
    ok: "bg-emerald-50 text-emerald-800",
    warn: "bg-amber-50 text-amber-900",
    info: "bg-sky-50 text-sky-800",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function StepLabel({ step, title }: { step: number; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-900 text-xs font-semibold text-white">
        {step}
      </span>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
    </div>
  );
}

function SalesAssignRow({
  value,
  onChange,
  sales,
  onConfirm,
  onConfirmWithoutOtp,
  confirmLabel,
  disabled,
  requireSales = true,
  otp,
  onOtpChange,
  onSendOtp,
  otpSending,
  otpHint,
}: {
  value: string;
  onChange: (id: string) => void;
  sales: Array<{ id: string; name: string }>;
  onConfirm: () => void;
  onConfirmWithoutOtp: () => void;
  confirmLabel: string;
  disabled?: boolean;
  requireSales?: boolean;
  otp: string;
  onOtpChange: (otp: string) => void;
  onSendOtp: () => void;
  otpSending?: boolean;
  otpHint?: string;
}) {
  return (
    <div className="mt-5 rounded-lg border border-gray-200 bg-gray-50/80 p-4">
      <StepLabel step={2} title="Assign salesperson" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Label>{requireSales ? "Who will handle this visitor?" : "Salesperson (optional)"}</Label>
          <select
            className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">{requireSales ? "Select salesperson…" : "Assign later…"}</option>
            {sales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {requireSales && !value ? (
            <p className="mt-1 text-xs text-gray-500">Select a salesperson to enable check-in.</p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <StepLabel step={3} title="Customer OTP (site visit)" />
        <p className="text-xs text-gray-500">
          Send a code to the customer email, then enter it to confirm the site visit — or proceed without OTP.
          {otpHint ? ` ${otpHint}` : ""}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Label>OTP</Label>
            <Input
              value={otp}
              onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6-digit code"
              inputMode="numeric"
              className="mt-1"
            />
          </div>
          <Button type="button" variant="outline" disabled={otpSending} onClick={onSendOtp}>
            {otpSending ? "Sending…" : "Send OTP"}
          </Button>
          <Button
            className="shrink-0"
            disabled={
              disabled ||
              (requireSales && !value) ||
              // OTP only required when assigning a salesperson via the primary confirm action
              (!!value && otp.length !== 6)
            }
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
        {value || requireSales ? (
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            disabled={disabled || (requireSales && !value)}
            onClick={onConfirmWithoutOtp}
          >
            Proceed without OTP
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function receptionApiError(d: unknown, fallback: string, status?: number) {
  if (status === 401) return "Your session expired. Sign in again, then retry this action.";
  if (!d || typeof d !== "object") return fallback;
  const err = (d as { error?: unknown }).error;
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object") {
    const flat = err as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
    const first = flat.formErrors?.[0] || Object.values(flat.fieldErrors || {}).flat()[0];
    if (first) return first;
  }
  return fallback;
}

const TAB_META: Record<ReceptionDeskTab, { title: string; description: string }> = {
  walkin: {
    title: "Check-in desk",
    description:
      "Look up the visitor, confirm which project they came for, then assign a salesperson.",
  },
  eoi: {
    title: "CRM platform leads",
    description:
      "Search platform leads (Walk-ins, Partner, EOI), create, assign, or book from Goyal CRM.",
  },
  visits: {
    title: "Site visit check-ins",
    description: "Filter check-ins and reassign the salesperson when needed.",
  },
};

export function ReceptionDesk({ tab }: { tab: ReceptionDeskTab }) {
  // Walk-in / local (Rudra Step 3)
  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState<LocalLead[]>([]);
  const [scenario, setScenario] = useState<SearchScenario>("empty_query");
  const [partnerOptions, setPartnerOptions] = useState<PartnerOption[]>([]);
  const [selectedPartnerKey, setSelectedPartnerKey] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState("");
  /** Which match drives check-in: partner (may have linked CRM) or CRM-only. */
  const [selectedKind, setSelectedKind] = useState<"partner" | "crm">("partner");
  const [selectedCrmId, setSelectedCrmId] = useState("");
  const [assignSalesId, setAssignSalesId] = useState("");
  const [siteVisitOtp, setSiteVisitOtp] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [searched, setSearched] = useState(false);
  const [titanResult, setTitanResult] = useState<{
    found?: boolean;
    leadId?: string;
    customerName?: string;
    phone?: string;
    [key: string]: unknown;
  } | null>(null);
  const [eoiIdentityHint, setEoiIdentityHint] = useState<{
    leadId: string;
    customerName?: string | null;
    primaryPhone?: string | null;
    primaryEmail?: string | null;
  } | null>(null);
  const [goyalEoiHits, setGoyalEoiHits] = useState<EoiLead[]>([]);
  const [goyalEoiSearchError, setGoyalEoiSearchError] = useState("");
  const [sales, setSales] = useState<Array<{ id: string; name: string }>>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitRange, setVisitRange] = useState<VisitRange>("today");
  const [visitFrom, setVisitFrom] = useState("");
  const [visitTo, setVisitTo] = useState("");
  const [reassignVisitId, setReassignVisitId] = useState<string | null>(null);
  const [reassignSalesId, setReassignSalesId] = useState("");
  const [reassignBusy, setReassignBusy] = useState(false);
  const [walkIn, setWalkIn] = useState({
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    projectId: "",
    projectName: "",
  });
  const [walkInSalesId, setWalkInSalesId] = useState("");
  const [walkInErrors, setWalkInErrors] = useState<{
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    project?: string;
  }>({});
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [projectsError, setProjectsError] = useState("");
  const [currentProjectId, setCurrentProjectId] = useState("");
  const currentDeskProject =
    projects.find((p) => p.id === currentProjectId) || projects[0];

  // EOI CRM
  const [eoiLeads, setEoiLeads] = useState<EoiLead[]>([]);
  const [eoiSearch, setEoiSearch] = useState("");
  const [eoiPhone, setEoiPhone] = useState("");
  const [eoiMine, setEoiMine] = useState(false);
  const [eoiBookedFilter, setEoiBookedFilter] = useState<"all" | "false" | "true">("all");
  /** Platform Leads source tab: walk_in | partner_leads | (empty = all) */
  const [eoiSourceFilter, setEoiSourceFilter] = useState<"" | "walk_in" | "partner_leads">("");
  const [showCreateKyc, setShowCreateKyc] = useState(false);
  const [eoiPage, setEoiPage] = useState(1);
  const [eoiTotal, setEoiTotal] = useState<number | null>(null);
  const [eoiLoading, setEoiLoading] = useState(false);
  const [eoiError, setEoiError] = useState("");
  const [eoiHint, setEoiHint] = useState("");
  const [eoiCaps, setEoiCaps] = useState<{
    staffApi: boolean;
    webhookCreate: boolean;
    webhookList?: boolean;
    canBook?: boolean;
  } | null>(null);
  const [recentCreates, setRecentCreates] = useState<EoiLead[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreate);
  const [createBusy, setCreateBusy] = useState(false);
  const [selected, setSelected] = useState<EoiLead | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [bookForm, setBookForm] = useState(emptyBook);
  const [bookBusy, setBookBusy] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignLead, setAssignLead] = useState<EoiLead | null>(null);
  const [eoiAssignSalesId, setEoiAssignSalesId] = useState("");
  const [eoiAssignOtp, setEoiAssignOtp] = useState("");
  const [eoiOtpSending, setEoiOtpSending] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);

  const canUseStaffEoi = eoiCaps?.staffApi === true;
  const canListEoi =
    eoiCaps == null || eoiCaps.webhookList || eoiCaps.webhookCreate || eoiCaps.staffApi;
  const canCreateEoi = eoiCaps == null || eoiCaps.webhookCreate || eoiCaps.staffApi;
  const canBookWithStaff = eoiCaps?.canBook === true || canUseStaffEoi;
  const looksLikeUuid = (id: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const canBookLead = (lead: EoiLead) =>
    canBookWithStaff && Boolean(lead.id) && looksLikeUuid(String(lead.id));

  const refreshVisits = useCallback(async () => {
    const params = new URLSearchParams();
    if (visitFrom || visitTo) {
      if (visitFrom) params.set("from", visitFrom);
      if (visitTo) params.set("to", visitTo);
    } else {
      params.set("range", visitRange);
    }
    try {
      const res = await fetch(`/api/visits/today?${params.toString()}`);
      const v = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(receptionApiError(v, "Could not load site visits. Check your connection and click Refresh.", res.status));
        return;
      }
      setVisits(Array.isArray(v.visits) ? v.visits : []);
    } catch {
      toast.error("Could not load site visits. Check your connection and click Refresh.");
    }
  }, [visitRange, visitFrom, visitTo]);

  const reassignVisit = async () => {
    if (!reassignVisitId || !reassignSalesId) {
      toast.error("Select a salesperson before saving this change.");
      return;
    }
    setReassignBusy(true);
    try {
      const res = await fetch(`/api/visits/${reassignVisitId}/reassign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ salesUserId: reassignSalesId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(receptionApiError(d, "Could not change the salesperson. Select another salesperson and try again.", res.status));
        return;
      }
      toast.success(`Assigned to ${d.salesUser?.name ?? "salesperson"}`);
      setReassignVisitId(null);
      setReassignSalesId("");
      await refreshVisits();
    } finally {
      setReassignBusy(false);
    }
  };

  const searchLocal = async () => {
    try {
    const res = await fetch(`/api/leads/search?q=${encodeURIComponent(query)}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(receptionApiError(d, "Search failed. Check the Lead ID, mobile number, or email and try again.", res.status));
      return;
    }
    const nextLeads: LocalLead[] = d.leads ?? [];
    const nextPartners: PartnerOption[] = d.partnerOptions ?? [];
    const nextScenario = (d.scenario ?? "not_found") as SearchScenario;
    const nextGoyal: EoiLead[] = Array.isArray(d.goyalEoiLeads) ? d.goyalEoiLeads : [];
    const nextTitan = (d.titanResult as typeof titanResult) ?? null;
    const nextCrmOpts = buildCrmMatchOptions(nextTitan, nextGoyal);
    setLeads(nextLeads);
    setPartnerOptions(nextPartners);
    setScenario(nextScenario);
    setTitanResult(nextTitan);
    setEoiIdentityHint(
      d.eoiIdentity && typeof d.eoiIdentity === "object"
        ? (d.eoiIdentity as {
            leadId: string;
            customerName?: string | null;
            primaryPhone?: string | null;
            primaryEmail?: string | null;
          })
        : null
    );
    setGoyalEoiHits(nextGoyal);
    setGoyalEoiSearchError(typeof d.goyalEoiError === "string" ? d.goyalEoiError : "");
    setSearched(true);
    setSelectedLeadId(nextLeads[0]?.id ?? nextPartners[0]?.leadId ?? "");
    if (nextPartners.length > 0) {
      // CP selected → auto-link CRM (Presales / Titan preferred)
      setSelectedKind("partner");
      setSelectedPartnerKey(partnerOptionKey(nextPartners[0]));
      setSelectedCrmId(defaultCrmKey(nextCrmOpts));
    } else if (nextCrmOpts.length > 0) {
      // CRM alone — do not auto-select any CP
      setSelectedKind("crm");
      setSelectedPartnerKey("");
      setSelectedCrmId(defaultCrmKey(nextCrmOpts));
    } else {
      setSelectedKind("partner");
      setSelectedPartnerKey(nextLeads[0]?.cpId ?? "");
      setSelectedCrmId("");
    }
    setAssignSalesId("");
    setSiteVisitOtp("");
    setEoiAssignOtp("");

    if (nextScenario === "not_found") {
      const digits = query.replace(/\D/g, "");
      setWalkIn((w) => ({
        ...w,
        customerPhone:
          digits.length === 10 || (digits.length === 12 && digits.startsWith("91"))
            ? digits.slice(-10)
            : digits.length > 10
              ? `+${digits}`
              : digits.length >= 8
                ? digits
                : query,
      }));
    }
    } catch {
      toast.error("Could not search. Check your connection and try again.");
    }
  };

  const loadEoi = useCallback(async (page = 1) => {
    setEoiLoading(true);
    setEoiError("");
    setEoiHint("");
    const params = new URLSearchParams({
      page: String(page),
      limit: "20",
    });
    // Do not send source=eoi — CRM stores Partner punches as partner_leads and
    // rejects source=eoi with HTTP 400. Optional explicit filter via UI later.
    const searchTrim = eoiSearch.trim();
    const phoneTrim = eoiPhone.trim();
    const searchDigits = searchTrim.replace(/\D/g, "");
    const searchIsPhoneOnly =
      searchDigits.length >= 10 && !/[A-Za-z@]/.test(searchTrim);
    const searchIsEmail = searchTrim.includes("@");
    if (phoneTrim) {
      params.set("phone", phoneTrim);
      if (searchTrim && !searchIsPhoneOnly && !searchIsEmail) params.set("search", searchTrim);
      if (searchIsEmail) params.set("email", searchTrim);
    } else if (searchIsPhoneOnly) {
      params.set(
        "phone",
        searchDigits.length === 10 || (searchDigits.length === 12 && searchDigits.startsWith("91"))
          ? searchDigits.slice(-10)
          : searchTrim.startsWith("+") || searchDigits.length > 10
            ? `+${searchDigits}`
            : searchDigits,
      );
    } else if (searchIsEmail) {
      params.set("email", searchTrim);
      params.set("search", searchTrim);
    } else if (searchTrim) {
      params.set("search", searchTrim);
    }
    if (eoiBookedFilter !== "all") params.set("booked", eoiBookedFilter);
    // Prefer server-side Walk-ins filter; fall back to client filter if CRM rejects source.
    if (eoiSourceFilter && eoiSourceFilter !== "walk_in") {
      params.set("source", eoiSourceFilter);
    } else if (eoiSourceFilter === "walk_in") {
      params.set("source", "walk_in");
    }

    const url = eoiMine ? `/api/eoi/my-leads?${params}` : `/api/eoi/leads?${params}`;

    try {
      let res = await fetch(url);
      let d = await res.json();
      // CRM may not accept source=walk_in yet — retry without source and filter client-side.
      if (!res.ok && eoiSourceFilter === "walk_in" && (res.status === 400 || res.status === 422)) {
        params.delete("source");
        const retryUrl = eoiMine
          ? `/api/eoi/my-leads?${params}`
          : `/api/eoi/leads?${params}`;
        res = await fetch(retryUrl);
        d = await res.json();
      }
      if (d.capabilities) {
        setEoiCaps({
          staffApi: Boolean(d.capabilities.staffApi),
          webhookCreate: Boolean(d.capabilities.webhookCreate),
          webhookList: Boolean(d.capabilities.webhookList ?? d.capabilities.webhookCreate),
          canBook: Boolean(d.capabilities.canBook ?? d.capabilities.staffApi),
        });
      }
      if (!res.ok) {
        setEoiLeads([]);
        setEoiTotal(null);
        setEoiError(typeof d.error === "string" ? d.error : "Failed to load EOI leads");
        setEoiHint(typeof d.hint === "string" ? d.hint : "");
        // My-leads / staff-only path rejected
        if (eoiMine && (res.status === 401 || res.status === 403)) {
          setEoiCaps((prev) => ({
            staffApi: false,
            webhookCreate: Boolean(d.capabilities?.webhookCreate ?? prev?.webhookCreate),
            webhookList: Boolean(
              d.capabilities?.webhookList ?? d.capabilities?.webhookCreate ?? prev?.webhookList
            ),
            canBook: false,
          }));
        }
        return;
      }
      let nextLeads: EoiLead[] = d.leads ?? [];
      // Soft client filter if CRM ignores source=walk_in (stores as partner_leads / eoi).
      if (eoiSourceFilter === "walk_in") {
        nextLeads = nextLeads.filter((l) => {
          const src = String(l.source || "").toLowerCase();
          const enquiry = String(l.sourceOfEnquiry || "");
          const code = String(l.leadCode || "");
          const notes = String((l as { notes?: string }).notes || "");
          return (
            src === "walk_in" ||
            src === "direct_walkin" ||
            /^direct walk-?in/i.test(enquiry) ||
            /WALKIN-/i.test(enquiry) ||
            /WALKIN-/i.test(code) ||
            /Direct Walk-in/i.test(notes)
          );
        });
      }
      setEoiLeads(nextLeads);
      setEoiTotal(
        eoiSourceFilter === "walk_in" ? nextLeads.length : d.total ?? null
      );
      setEoiPage(d.page ?? page);
    } catch {
      setEoiError("Failed to reach CRM");
      setEoiLeads([]);
    } finally {
      setEoiLoading(false);
    }
  }, [eoiSearch, eoiPhone, eoiBookedFilter, eoiMine, eoiSourceFilter]);

  useEffect(() => {
    fetch("/api/salespersons/available")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          toast.error(receptionApiError(d, "Could not load salespersons. Refresh the page and try again.", r.status));
          return;
        }
        setSales(d.sales ?? []);
      })
      .catch(() => toast.error("Could not load salespersons. Check your connection and refresh the page."));
    fetch("/api/projects")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          const message = receptionApiError(
            d,
            "Could not load your assigned projects. Refresh the page. If this continues, ask admin to assign projects to your reception account.",
            r.status,
          );
          setProjects([]);
          setProjectsError(message);
          toast.error(message);
          return;
        }
        const list = Array.isArray(d.projects) ? d.projects : [];
        const next = list
          .filter((p: { id?: string; name?: string }) => p?.id && p?.name)
          .map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
        setProjects(next);
        if (next.length === 0) {
          setProjectsError("No projects are assigned to this reception account. Ask admin to assign projects, then refresh.");
        } else {
          setProjectsError("");
        }
        const stored =
          typeof window !== "undefined"
            ? window.localStorage.getItem("reception.currentProjectId") || ""
            : "";
        // Default Current project to the site being visited: last desk choice, else the first assigned project.
        const preferred =
          next.find((p: { id: string }) => p.id === stored) || next[0] || null;
        if (preferred) {
          setCurrentProjectId(preferred.id);
          if (typeof window !== "undefined") {
            window.localStorage.setItem("reception.currentProjectId", preferred.id);
          }
          setWalkIn((w) =>
            w.projectId
              ? w
              : { ...w, projectId: preferred.id, projectName: preferred.name },
          );
        }
      })
      .catch(() => {
        const message = "Could not load your assigned projects. Check your connection and refresh the page.";
        setProjects([]);
        setProjectsError(message);
        toast.error(message);
      });
  }, []);

  useEffect(() => {
    void refreshVisits();
  }, [refreshVisits]);

  useEffect(() => {
    if (tab === "eoi") void loadEoi(1);
  }, [tab, loadEoi]);

  const formatWalkInError = (d: unknown) =>
    receptionApiError(d, "Could not register this walk-in. Enter the visitor name, mobile, and project, then try again.");

  const walkInPhoneError = (phone: string) => {
    const trimmed = phone.trim();
    if (!trimmed) return "Enter the visitor's mobile number.";
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) {
      return "Enter a valid mobile number. India: 10 digits. Other countries: include country code, for example +14155552671.";
    }
    return undefined;
  };

  const validateWalkIn = () => {
    const next: typeof walkInErrors = {};
    if (!walkIn.customerName.trim()) next.customerName = "Enter the visitor's full name.";
    else if (walkIn.customerName.trim().length < 2) {
      next.customerName = "Enter the visitor's full name (at least 2 characters).";
    }
    const phoneError = walkInPhoneError(walkIn.customerPhone);
    if (phoneError) next.customerPhone = phoneError;
    if (walkIn.customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(walkIn.customerEmail.trim())) {
      next.customerEmail = "Enter a valid email address, or leave email blank.";
    }
    if (!(walkIn.projectId || currentProjectId) && projects.length > 0) {
      next.project = "Select Current project at the top of this desk so the walk-in is recorded against the site being visited.";
    }
    setWalkInErrors(next);
    const first = next.customerName || next.customerPhone || next.customerEmail || next.project;
    if (first) toast.error(first);
    return !first;
  };

  const registerWalkIn = async (alsoAssign = false, opts?: { skipOtp?: boolean }) => {
    if (!validateWalkIn()) return;
    const deskProject =
      projects.find((p) => p.id === (walkIn.projectId || currentProjectId)) ||
      projects[0];
    const payload = {
      customerName: walkIn.customerName,
      customerPhone: walkIn.customerPhone,
      customerEmail: walkIn.customerEmail || undefined,
      projectId: deskProject?.id || walkIn.projectId || undefined,
      projectName: deskProject?.name || walkIn.projectName || undefined,
    };
    // Server auto-picks a project when omitted — never block the button path.
    let res: Response;
    try {
      res = await fetch("/api/leads/walkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      toast.error("Could not register this walk-in. Check your connection and try again.");
      return;
    }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(formatWalkInError(d));
      return;
    }
    if (d.crmSynced) {
      toast.success(`Walk-in sent to CRM: ${d.lead.leadId}`);
    } else {
      toast.success(`Walk-in registered: ${d.lead.leadId}`);
      if (typeof d.crmError === "string" && d.crmError) {
        toast.warning("CRM sync pending", { description: d.crmError });
      }
    }
    if (alsoAssign && walkInSalesId && d.lead?.id) {
      const assigned = await assign(
        d.lead.id,
        walkInSalesId,
        {
          projectId: walkIn.projectId || d.lead.project?.id,
          projectName: walkIn.projectName || d.lead.project?.name,
        },
        opts
      );
      if (!assigned) {
        setSelectedLeadId(d.lead.id);
        void refreshVisits();
        return;
      }
    }
    setWalkInErrors({});
    const resetDeskProject =
      projects.find((p) => p.id === currentProjectId) || projects[0];
    setWalkIn({
      customerName: "",
      customerPhone: "",
      customerEmail: "",
      projectId: resetDeskProject?.id || "",
      projectName: resetDeskProject?.name || "",
    });
    setWalkInSalesId("");
    void refreshVisits();
  };

  const assign = async (
    leadId: string,
    salesUserId: string,
    partner?: {
      visitingPartnerCpId?: string;
      visitingPartnerName?: string;
      eoiCpLeadId?: string;
      projectId?: string;
      projectName?: string;
    },
    opts?: { skipOtp?: boolean }
  ): Promise<boolean> => {
    const skipOtp = !!opts?.skipOtp;
    if (!salesUserId) {
      toast.error("Select a salesperson before checking this visitor in.");
      return false;
    }
    if (!skipOtp && !/^\d{6}$/.test(siteVisitOtp)) {
      toast.error("Enter the 6-digit OTP sent to the customer email, or choose Proceed without OTP.");
      return false;
    }
    const visitProject =
      projects.find((p) => p.id === currentProjectId) ||
      (projects.length === 1 ? projects[0] : undefined);
    if (!visitProject) {
      toast.error("Select Current project at the top of this desk before checking in. The site visit is recorded against the site being visited, not the project on the lead.");
      return false;
    }
    let res: Response;
    try {
      res = await fetch(`/api/leads/${leadId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesUserId,
          otp: skipOtp ? undefined : siteVisitOtp,
          skipOtp: skipOtp || undefined,
          visitingPartnerCpId: partner?.visitingPartnerCpId,
          visitingPartnerName: partner?.visitingPartnerName,
          eoiCpLeadId: partner?.eoiCpLeadId,
          projectId: visitProject.id,
          projectName: visitProject.name,
        }),
      });
    } catch {
      toast.error("Could not check in this visitor. Check your connection and try again.");
      return false;
    }
    if (res.ok) {
      const d = await res.json().catch(() => ({}));
      if (d.crmSynced) {
        toast.success(
          skipOtp
            ? "Assigned without OTP — site visit checked in (CRM synced)"
            : "Assigned — site visit checked in (CRM synced)"
        );
      } else {
        toast.success(
          skipOtp
            ? "Assigned without OTP — site visit checked in locally"
            : "Assigned to salesperson — site visit checked in locally"
        );
        if (typeof d.crmError === "string" && d.crmError) {
          toast.warning("CRM site-visit not synced", { description: d.crmError });
        }
      }
      await searchLocal();
      await refreshVisits();
      setAssignSalesId("");
      setSiteVisitOtp("");
      return true;
    }
    const err = await res.json().catch(() => ({}));
    toast.error(receptionApiError(err, "Could not check in this visitor. Select a salesperson and try again.", res.status));
    return false;
  };

  const sendLeadOtp = async (leadId: string) => {
    if (!leadId) {
      toast.error("Select a lead first, then send the OTP to the customer email.");
      return;
    }
    setOtpSending(true);
    try {
      const visitProject =
        projects.find((p) => p.id === currentProjectId) ||
        (projects.length === 1 ? projects[0] : undefined);
      const res = await fetch(`/api/leads/${leadId}/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: visitProject?.id,
          projectName: visitProject?.name,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(receptionApiError(d, "Could not send OTP. Confirm the customer email is correct, or use Proceed without OTP.", res.status));
        if (typeof d.devOtp === "string") setSiteVisitOtp(d.devOtp);
        return;
      }
      toast.success(`OTP sent to ${d.email || "customer"}`);
      if (typeof d.devOtp === "string") setSiteVisitOtp(d.devOtp);
    } catch {
      toast.error("Could not send OTP. Check your connection, then try again or use Proceed without OTP.");
    } finally {
      setOtpSending(false);
    }
  };

  const sendCrmLeadOtp = async (crmLead: EoiLead) => {
    if (!crmLead?.id) {
      toast.error("Select the CRM lead for this visitor, then send OTP.");
      return;
    }
    setOtpSending(true);
    try {
      const res = await fetch(`/api/eoi/leads/${crmLead.id}/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: crmLead.email || undefined,
          projectName: currentDeskProject?.name,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(typeof d.error === "string" ? d.error : "Could not send OTP");
        if (typeof d.devOtp === "string") {
          setSiteVisitOtp(d.devOtp);
          setEoiAssignOtp(d.devOtp);
        }
        return;
      }
      toast.success(`OTP sent to ${d.email || "customer"}`);
      if (typeof d.devOtp === "string") {
        setSiteVisitOtp(d.devOtp);
        setEoiAssignOtp(d.devOtp);
      }
    } finally {
      setOtpSending(false);
    }
  };

  const materializeFromTitan = async (opts: {
    cpId?: string;
    partnerName?: string;
    publicLeadId?: string;
    tag?: string;
  }) => {
    const titanCrmId = String(titanResult?.leadId ?? opts.publicLeadId ?? "").trim();
    if (!titanCrmId) {
      toast.error("This CRM lead has no usable ID. Search again, or register the visitor as a walk-in.");
      return null;
    }
    const res = await fetch("/api/leads/from-titan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titanCrmId,
        customerName: String(titanResult?.customerName ?? "Titan Guest"),
        customerPhone: String(titanResult?.phone ?? query),
        cpId: opts.cpId,
        partnerName: opts.partnerName,
        intentType: opts.tag,
        publicLeadId: opts.publicLeadId || titanCrmId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(typeof d.error === "string" ? d.error : "Could not save Titan lead locally");
      return null;
    }
    return d.lead as { id: string; leadId: string };
  };

  const materializeFromEoi = async (opts: {
    cpId: string;
    partnerName?: string;
    publicLeadId: string;
    eoiCpLeadId: string;
    projectId?: string;
    projectName?: string;
    tag?: string;
    titanCrmId?: string;
  }) => {
    const name =
      eoiIdentityHint?.customerName ||
      leads[0]?.customerName ||
      String(titanResult?.customerName ?? "Partner guest");
    const phoneFromQuery = (() => {
      // Never treat Lead ID digits (e.g. EOI-xxx123) as a phone number
      if (/^(EOI-|LEAD-)/i.test(query.trim())) return "";
      const digits = query.replace(/\D/g, "");
      if (digits.length === 10 || (digits.length === 12 && digits.startsWith("91"))) return digits.slice(-10);
      if (digits.length > 10) return `+${digits}`;
      return digits.length >= 8 ? digits : "";
    })();
    const phone =
      eoiIdentityHint?.primaryPhone ||
      leads[0]?.customerPhone ||
      String(titanResult?.phone ?? "") ||
      phoneFromQuery;
    const email =
      eoiIdentityHint?.primaryEmail || leads[0]?.customerEmail || undefined;
    const res = await fetch("/api/leads/from-eoi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicLeadId: opts.publicLeadId,
        eoiCpLeadId: opts.eoiCpLeadId,
        customerName: name,
        customerPhone: phone,
        customerEmail: email || "",
        cpId: opts.cpId,
        partnerName: opts.partnerName,
        projectId: opts.projectId,
        projectName: opts.projectName,
        intentType: opts.tag,
        titanCrmId: opts.titanCrmId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(typeof d.error === "string" ? d.error : "Could not save EOI lead locally");
      return null;
    }
    if (d.crmSynced === false && typeof d.crmError === "string" && d.crmError) {
      toast.warning("Saved locally — CRM sync pending", { description: d.crmError });
    }
    return d.lead as { id: string; leadId: string };
  };

  /** Materialize selected EOI/Titan row if needed, then send OTP — never block on "resolve first". */
  const sendOtpForSelection = async () => {
    if (selectedKind === "crm") {
      const crmOpts = buildCrmMatchOptions(titanResult, goyalEoiHits);
      const crmOpt =
        crmOpts.find((o) => o.key === selectedCrmId) || crmOpts[0];
      if (!crmOpt) {
        toast.error("Select the CRM lead for this visitor, then send OTP.");
        return;
      }
      if (crmOpt.source === "goyal" && crmOpt.goyal) {
        await sendCrmLeadOtp(crmOpt.goyal);
        return;
      }
      // Titan CRM (Presales) alone — materialize locally then OTP
      let leadId =
        selectedLeadId ||
        leads.find((l) => l.titanCrmId && String(l.titanCrmId) === crmOpt.leadCode)
          ?.id ||
        leads[0]?.id ||
        "";
      if (!leadId && titanResult?.found) {
        const created = await materializeFromTitan({
          publicLeadId: crmOpt.leadCode || String(titanResult.leadId ?? ""),
        });
        if (!created) return;
        leadId = created.id;
        setSelectedLeadId(leadId);
      }
      if (!leadId) {
        toast.error("Could not save this CRM lead for check-in. Search again, then send OTP or use Proceed without OTP.");
        return;
      }
      await sendLeadOtp(leadId);
      return;
    }

    const opt =
      partnerOptions.find((p) => partnerOptionKey(p) === selectedPartnerKey) ||
      partnerOptions[0];
    let leadId =
      selectedLeadId ||
      opt?.leadId ||
      leads.find((l) => l.eoiCpLeadId && l.eoiCpLeadId === opt?.eoiCpLeadId)?.id ||
      leads[0]?.id ||
      "";

    if (!leadId && opt?.eoiCpLeadId && opt.publicLeadId) {
      const created = await materializeFromEoi({
        cpId: opt.cpId,
        partnerName: opt.partnerName,
        publicLeadId: opt.publicLeadId,
        eoiCpLeadId: opt.eoiCpLeadId,
        projectId: opt.projectId,
        projectName: opt.projectName,
        tag: opt.tag,
        titanCrmId:
          crmMatchOptions.find((c) => c.key === selectedCrmId)?.leadCode ||
          undefined,
      });
      if (!created) return;
      leadId = created.id;
      setSelectedLeadId(leadId);
    } else if (!leadId && titanResult?.found) {
      const created = await materializeFromTitan({
        cpId: opt?.cpId,
        partnerName: opt?.partnerName,
        publicLeadId: opt?.publicLeadId || String(titanResult.leadId ?? ""),
        tag: opt?.tag,
      });
      if (!created) return;
      leadId = created.id;
      setSelectedLeadId(leadId);
    }

    if (!leadId) {
      toast.error("Select a Partner Portal or CRM lead first, then check in.");
      return;
    }
    await sendLeadOtp(leadId);
  };

  const confirmAndAssign = async (opts?: { skipOtp?: boolean }) => {
    const skipOtp = !!opts?.skipOtp;
    if (!currentProjectId && projects.length !== 1) {
      toast.error("Select Current project at the top of this desk before checking in. The site visit is recorded against the site being visited, not the project on the lead.");
      return;
    }
    if (selectedKind === "crm") {
      const crmOpts = buildCrmMatchOptions(titanResult, goyalEoiHits);
      const crmOpt =
        crmOpts.find((o) => o.key === selectedCrmId) || crmOpts[0];
      if (!crmOpt) {
        toast.error("Select the CRM lead for this visitor, then check in.");
        return;
      }
      if (!assignSalesId) {
        toast.error("Select a salesperson before checking this visitor in.");
        return;
      }
      if (!skipOtp && !/^\d{6}$/.test(siteVisitOtp)) {
        toast.error("Enter the 6-digit OTP sent to the customer email, or choose Proceed without OTP.");
        return;
      }

      if (crmOpt.source === "goyal" && crmOpt.goyal) {
        const crm = crmOpt.goyal;
        setAssignLead(crm);
        setEoiAssignSalesId(assignSalesId);
        setEoiAssignOtp(siteVisitOtp);
        setAssignBusy(true);
        try {
          const res = await fetch(`/api/eoi/leads/${crm.id}/assign`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              salesUserId: assignSalesId,
              otp: skipOtp ? undefined : siteVisitOtp,
              skipOtp: skipOtp || undefined,
              fullName: crm.fullName || undefined,
              phone: crm.phone || undefined,
              email: crm.email || undefined,
              projectId: currentDeskProject?.id,
              projectName: currentDeskProject?.name,
              leadCode: crm.leadCode || undefined,
            }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) {
            toast.error(receptionApiError(d, "Could not check in this visitor. Select a salesperson and try again.", res.status));
            return;
          }
          toast.success(
            d.crmSynced
              ? `Assigned to ${d.lead?.assignedSales?.name ?? "sales"} — site visit synced to CRM`
              : `Assigned to ${d.lead?.assignedSales?.name ?? "sales"}`
          );
          if (!d.crmSynced && typeof d.crmError === "string" && d.crmError) {
            toast.warning("CRM site-visit not synced", { description: d.crmError });
          }
          setSiteVisitOtp("");
          setAssignSalesId("");
          await searchLocal();
          await refreshVisits();
        } finally {
          setAssignBusy(false);
        }
        return;
      }

      // Titan CRM (Presales) alone — no CP auto-selected
      let leadId =
        selectedLeadId ||
        leads.find((l) => l.titanCrmId && String(l.titanCrmId) === crmOpt.leadCode)
          ?.id ||
        leads[0]?.id ||
        "";
      if (!leadId && titanResult?.found) {
        const created = await materializeFromTitan({
          publicLeadId: crmOpt.leadCode || String(titanResult.leadId ?? ""),
        });
        if (!created) return;
        leadId = created.id;
        setSelectedLeadId(leadId);
      }
      if (!leadId) {
        toast.error("Could not save this CRM lead for check-in. Search again, then select the lead and try again.");
        return;
      }
      await assign(leadId, assignSalesId, {}, { skipOtp });
      return;
    }

    if (!assignSalesId) {
      toast.error("Select a salesperson before checking this visitor in.");
      return;
    }
    let leadId = selectedLeadId;

    if (scenario === "found_multi_partner") {
      const opt = partnerOptions.find((p) => partnerOptionKey(p) === selectedPartnerKey);
      if (!opt) {
        toast.error("Select which partner and project they are visiting for today, then check in.");
        return;
      }
      leadId =
        opt.leadId ||
        leads.find((l) => l.eoiCpLeadId && l.eoiCpLeadId === opt.eoiCpLeadId)?.id ||
        leads.find((l) => l.cpId === opt.cpId)?.id ||
        leadId;
      if (!leadId) {
        if (opt.eoiCpLeadId && opt.publicLeadId) {
          const created = await materializeFromEoi({
            cpId: opt.cpId,
            partnerName: opt.partnerName,
            publicLeadId: opt.publicLeadId,
            eoiCpLeadId: opt.eoiCpLeadId,
            projectId: opt.projectId,
            projectName: opt.projectName,
            tag: opt.tag,
          });
          if (!created) return;
          leadId = created.id;
        } else {
          const created = await materializeFromTitan({
            cpId: opt.cpId,
            partnerName: opt.partnerName,
            publicLeadId: opt.publicLeadId,
            tag: opt.tag,
          });
          if (!created) return;
          leadId = created.id;
        }
      }
      await assign(
        leadId,
        assignSalesId,
        {
          visitingPartnerCpId: opt.cpId,
          visitingPartnerName: opt.partnerName,
          eoiCpLeadId: opt.eoiCpLeadId,
          projectId: opt.projectId,
          projectName: opt.projectName,
        },
        { skipOtp }
      );
      return;
    }

    if (!leadId && leads[0]) leadId = leads[0].id;

    // EOI identity only (no local row yet)
    if (!leadId && partnerOptions[0]?.eoiCpLeadId && partnerOptions[0]?.publicLeadId) {
      const opt =
        partnerOptions.find((p) => partnerOptionKey(p) === selectedPartnerKey) ||
        partnerOptions[0];
      const created = await materializeFromEoi({
        cpId: opt.cpId,
        partnerName: opt.partnerName,
        publicLeadId: opt.publicLeadId,
        eoiCpLeadId: opt.eoiCpLeadId!,
        projectId: opt.projectId,
        projectName: opt.projectName,
        tag: opt.tag,
      });
      if (!created) return;
      leadId = created.id;
      await assign(
        leadId,
        assignSalesId,
        {
          visitingPartnerCpId: opt.cpId,
          visitingPartnerName: opt.partnerName,
          eoiCpLeadId: opt.eoiCpLeadId,
          projectId: opt.projectId,
          projectName: opt.projectName,
        },
        { skipOtp }
      );
      return;
    }

    // Titan-only single partner / single hit — materialize then assign
    if (!leadId && titanResult?.found) {
      const opt =
        partnerOptions.find((p) => partnerOptionKey(p) === selectedPartnerKey) ||
        partnerOptions[0];
      const created = await materializeFromTitan({
        cpId: opt?.cpId,
        partnerName: opt?.partnerName,
        publicLeadId: opt?.publicLeadId || String(titanResult.leadId ?? ""),
        tag: opt?.tag,
      });
      if (!created) return;
      leadId = created.id;
      await assign(
        leadId,
        assignSalesId,
        {
          visitingPartnerCpId: opt?.cpId,
          visitingPartnerName: opt?.partnerName,
          eoiCpLeadId: opt?.eoiCpLeadId,
          projectId: opt?.projectId,
          projectName: opt?.projectName,
        },
        { skipOtp }
      );
      return;
    }

    if (!leadId) {
      toast.error("Select a lead first, then continue.");
      return;
    }
    const lead = leads.find((l) => l.id === leadId) ?? leads[0];
    const opt =
      partnerOptions.find((p) => partnerOptionKey(p) === selectedPartnerKey) ||
      partnerOptions.find((p) => p.cpId === lead?.cpId) ||
      partnerOptions[0];
    await assign(
      leadId,
      assignSalesId,
      {
        visitingPartnerCpId: opt?.cpId ?? lead?.cpId ?? undefined,
        visitingPartnerName:
          opt?.partnerName ?? lead?.visitingCp?.partnerName ?? undefined,
        eoiCpLeadId: opt?.eoiCpLeadId,
        projectId: opt?.projectId,
        projectName: opt?.projectName ?? lead?.project?.name,
      },
      { skipOtp }
    );
  };

  const formatStamp = (iso?: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  const crmMatchOptions = buildCrmMatchOptions(titanResult, goyalEoiHits);

  const createEoi = async () => {
    setCreateBusy(true);
    try {
      const optional = {
        email: createForm.email || undefined,
        projectName: createForm.projectName || undefined,
        city: createForm.city || undefined,
        dateOfBirth: createForm.dateOfBirth || undefined,
        maritalStatus: createForm.maritalStatus || undefined,
        nationality: createForm.nationality || undefined,
        communicationAddress: createForm.communicationAddress || undefined,
        permanentAddress: createForm.permanentAddress || undefined,
        occupation: createForm.occupation || undefined,
        organizationName: createForm.organizationName || undefined,
        designation: createForm.designation || undefined,
        sourceOfFund: createForm.sourceOfFund || undefined,
        sourceOfEnquiry: createForm.sourceOfEnquiry || undefined,
      };
      const res = await fetch("/api/eoi/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: createForm.fullName,
          phone: createForm.phone,
          ...optional,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(typeof d.error === "string" ? d.error : "Create failed");
        return;
      }
      const lead = d.lead as EoiLead | undefined;
      const code = lead?.leadCode ? ` ${lead.leadCode}` : "";
      const via = d.via === "webhook" ? " (webhook)" : d.via === "staff" ? " (staff API)" : "";
      toast.success(
        d.lead?.duplicate
          ? `EOI lead already exists${code}`
          : `EOI lead created${code}${via}`
      );
      if (lead) {
        setRecentCreates((prev) => [lead, ...prev.filter((x) => x.id !== lead.id)].slice(0, 8));
      }
      setCreateOpen(false);
      setCreateForm(emptyCreate);
      setShowCreateKyc(false);
      void loadEoi(1);
    } finally {
      setCreateBusy(false);
    }
  };

  const openDetail = async (lead: EoiLead) => {
    setSelected(lead);
    setDetailOpen(true);
    try {
      const res = await fetch(`/api/eoi/leads/${lead.id}`);
      const d = await res.json();
      if (res.ok && d.lead) setSelected(d.lead);
    } catch {
      /* keep list row */
    }
  };

  const openBook = (lead: EoiLead) => {
    setSelected(lead);
    setBookForm({
      ...emptyBook,
      dateOfBirth: lead.dateOfBirth ?? "",
      maritalStatus: lead.maritalStatus ?? "",
      nationality: lead.nationality || "Indian",
      communicationAddress: lead.communicationAddress ?? "",
      permanentAddress: lead.permanentAddress ?? "",
      occupation: lead.occupation ?? "",
      organizationName: lead.organizationName ?? "",
      designation: lead.designation ?? "",
      sourceOfFund: lead.sourceOfFund ?? "",
      sourceOfEnquiry: lead.sourceOfEnquiry ?? "",
    });
    setBookOpen(true);
  };

  const openAssignEoi = (lead: EoiLead) => {
    setAssignLead(lead);
    setEoiAssignSalesId("");
    setEoiAssignOtp("");
    setAssignOpen(true);
  };

  const submitAssignEoi = async (opts?: { skipOtp?: boolean }) => {
    if (!assignLead || !eoiAssignSalesId) {
      toast.error("Select a salesperson before checking this visitor in.");
      return;
    }
    const skipOtp = !!opts?.skipOtp;
    if (!skipOtp && !/^\d{6}$/.test(eoiAssignOtp)) {
      toast.error("Enter the 6-digit OTP sent to the customer email, or choose Proceed without OTP.");
      return;
    }
    setAssignBusy(true);
    try {
      const res = await fetch(`/api/eoi/leads/${assignLead.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesUserId: eoiAssignSalesId,
          otp: skipOtp ? undefined : eoiAssignOtp,
          skipOtp: skipOtp || undefined,
          fullName: assignLead.fullName,
          phone: assignLead.phone,
          email: assignLead.email || undefined,
          projectId: currentDeskProject?.id,
          projectName: currentDeskProject?.name,
          leadCode: assignLead.leadCode,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(receptionApiError(d, "Could not check in this visitor. Select a salesperson and try again.", res.status));
        return;
      }
      toast.success(
        d.crmSynced
          ? skipOtp
            ? `Assigned without OTP to ${d.lead?.assignedSales?.name ?? "sales"} — site visit synced to CRM`
            : `Assigned to ${d.lead?.assignedSales?.name ?? "sales"} — site visit synced to CRM`
          : skipOtp
            ? `Assigned without OTP to ${d.lead?.assignedSales?.name ?? "sales"} — local site visit checked in`
            : `Assigned to ${d.lead?.assignedSales?.name ?? "sales"} — local site visit checked in`
      );
      if (!d.crmSynced && typeof d.crmError === "string" && d.crmError) {
        toast.warning("CRM site-visit not synced", { description: d.crmError });
      }
      setAssignOpen(false);
      setAssignLead(null);
      setEoiAssignSalesId("");
      setEoiAssignOtp("");
      void loadEoi(1);
      void refreshVisits();
    } finally {
      setAssignBusy(false);
    }
  };

  const submitBook = async () => {
    if (!selected) return;
    setBookBusy(true);
    try {
      const res = await fetch(`/api/eoi/leads/${selected.id}/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          booked: true,
          ...bookForm,
          projectId: currentDeskProject?.id,
          projectName: currentDeskProject?.name,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(
          typeof d.error === "string"
            ? d.hint
              ? `${d.error} — ${d.hint}`
              : d.error
            : "Booking failed"
        );
        return;
      }
      toast.success("Lead marked as booked");
      setBookOpen(false);
      setDetailOpen(false);
      void loadEoi(eoiPage);
    } finally {
      setBookBusy(false);
    }
  };

  const totalPages =
    eoiTotal != null && eoiTotal > 0 ? Math.max(1, Math.ceil(eoiTotal / 20)) : null;

  return (
    <div className="p-4 md:p-6">
      <Toaster richColors />
      <PageHeader
        title={TAB_META[tab].title}
        description={TAB_META[tab].description}
      />

      <div className="space-y-6">

        {tab === "eoi" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
              <div className="min-w-[180px] flex-1">
                <Label>Search</Label>
                <Input
                  placeholder="Name, lead code, email…"
                  value={eoiSearch}
                  onChange={(e) => setEoiSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void loadEoi(1)}
                />
              </div>
              <div className="min-w-[140px]">
                <Label>Phone</Label>
                <Input
                  placeholder="Phone"
                  value={eoiPhone}
                  onChange={(e) => setEoiPhone(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void loadEoi(1)}
                />
              </div>
              <div>
                <Label>Booked</Label>
                <select
                  className="mt-1 block w-36 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  value={eoiBookedFilter}
                  onChange={(e) => setEoiBookedFilter(e.target.value as typeof eoiBookedFilter)}
                >
                  <option value="all">All</option>
                  <option value="false">Not booked</option>
                  <option value="true">Booked</option>
                </select>
              </div>
              <label className="mb-2 flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={eoiMine}
                  onChange={(e) => setEoiMine(e.target.checked)}
                  disabled={!canUseStaffEoi}
                />
                My leads
              </label>
              <Button onClick={() => void loadEoi(1)} disabled={eoiLoading}>
                {eoiLoading ? "Loading…" : "Refresh"}
              </Button>
              <Button onClick={() => setCreateOpen(true)} disabled={!canCreateEoi}>
                Create EOI lead
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "" as const, label: "All platform leads" },
                  { id: "walk_in" as const, label: "Walk-ins" },
                  { id: "partner_leads" as const, label: "Partner leads" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id || "all"}
                  type="button"
                  onClick={() => setEoiSourceFilter(t.id)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    eoiSourceFilter === t.id
                      ? "bg-gray-900 text-white"
                      : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {eoiCaps && eoiCaps.webhookList && !eoiCaps.staffApi && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                Listing/creating CRM leads works with your Partner token. CRM{" "}
                <strong>Book</strong> and <strong>Site visit</strong> need a staff login JWT in{" "}
                <code className="rounded bg-amber-100 px-1">GOYAL_CRM_API_TOKEN</code> (not the
                Partner/Bearer access key — that returns 403). Assign still records a local site
                visit and notifies the Partner Portal.
              </div>
            )}

            {eoiError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {eoiError}
                {eoiHint ? <p className="mt-1 text-amber-800/80">{eoiHint}</p> : null}
              </div>
            )}

            {recentCreates.length > 0 && (
              <div className="rounded-xl border bg-white p-4">
                <h3 className="text-sm font-semibold text-gray-900">Recently punched</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  Local session list after create (also refresh the CRM table below).
                </p>
                <ul className="mt-3 divide-y text-sm">
                  {recentCreates.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium">{l.fullName}</span>
                        <span className="text-gray-500"> · {l.phone}</span>
                        {l.leadCode ? (
                          <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs">
                            {l.leadCode}
                          </span>
                        ) : null}
                      </span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => void openDetail(l)}>
                          View
                        </Button>
                        {canBookLead(l) && !l.booked ? (
                          <Button size="sm" variant="outline" onClick={() => openBook(l)}>
                            Book
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {eoiLeads.length === 0 && !eoiLoading && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                        {eoiError
                          ? canListEoi
                            ? "Could not load leads — check EOI_API_KEY (Bearer/api_key) or GOYAL_CRM_API_TOKEN (staff JWT)"
                            : "CRM list unavailable — set EOI_API_KEY and/or GOYAL_CRM_API_TOKEN"
                          : "No CRM / EOI leads found"}
                      </td>
                    </tr>
                  )}
                  {eoiLeads.map((l) => (
                    <tr key={l.id} className="border-b last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{l.fullName || "—"}</p>
                        <p className="text-xs text-gray-500">{l.leadCode || l.id.slice(0, 8)}</p>
                      </td>
                      <td className="px-4 py-3">{l.phone || "—"}</td>
                      <td className="px-4 py-3">
                        <p>{l.projectName || "—"}</p>
                        {l.city ? <p className="text-xs text-gray-500">{l.city}</p> : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            l.booked
                              ? "inline-flex rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-medium text-success-600"
                              : "inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600"
                          }
                        >
                          {l.booked ? "Booked" : "Open"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => void openDetail(l)}>
                            View
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => openAssignEoi(l)}>
                            Assign
                          </Button>
                          {!l.booked && canBookLead(l) && (
                            <Button size="sm" onClick={() => openBook(l)}>
                              Book
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages && totalPages > 1 && (
              <div className="flex items-center justify-between text-sm text-gray-600">
                <span>
                  Page {eoiPage}
                  {eoiTotal != null ? ` · ${eoiTotal} total` : ""}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={eoiPage <= 1 || eoiLoading}
                    onClick={() => void loadEoi(eoiPage - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={eoiPage >= totalPages || eoiLoading}
                    onClick={() => void loadEoi(eoiPage + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "walkin" && (
          <div className="mx-auto max-w-3xl space-y-5">
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <label className="mb-4 block text-sm font-medium text-gray-700">
                Current project
                <select
                  className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm"
                  value={currentProjectId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const name = projects.find((p) => p.id === id)?.name || "";
                    setCurrentProjectId(id);
                    if (id) window.localStorage.setItem("reception.currentProjectId", id);
                    else window.localStorage.removeItem("reception.currentProjectId");
                    if (id) setWalkIn((w) => ({ ...w, projectId: id, projectName: name }));
                  }}
                >
                  <option value="">Select the site being visited…</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {projectsError ? (
                  <p className="mt-1 text-sm text-red-600">{projectsError}</p>
                ) : (
                  <p className="mt-1 text-xs font-normal text-gray-500">
                    This is the site being visited. Change it if this desk is covering another project today.
                  </p>
                )}
              </label>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Step 1 of 2
              </p>
              <h2 className="mt-1 text-lg font-semibold text-gray-900">Find the visitor</h2>
                <p className="mt-1 text-sm text-gray-500">
                Ask for Lead ID, mobile number, or email.
              </p>
              {!currentProjectId && projects.length > 0 ? (
                <p className="mt-2 text-sm text-amber-800">
                  Select Current project before searching. Site visits are recorded against the site being visited, not the project the lead was punched on.
                </p>
              ) : currentProjectId ? (
                <p className="mt-2 text-sm text-gray-600">
                  Site visits will be recorded against{" "}
                  <span className="font-medium text-gray-900">
                    {projects.find((p) => p.id === currentProjectId)?.name || "the current project"}
                  </span>
                  , even if the lead was punched on another project.
                </p>
              ) : null}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Input
                  className="flex-1"
                  placeholder="e.g. EOI-000123, 98XXXXXXXX, name@email.com"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void searchLocal()}
                />
                <Button
                  className="sm:min-w-[120px]"
                  onClick={() => void searchLocal()}
                  disabled={!query.trim()}
                >
                  Search
                </Button>
              </div>
            </div>

            {searched &&
              (() => {
                const visitorName =
                  eoiIdentityHint?.customerName ||
                  leads[0]?.customerName ||
                  (titanResult?.customerName ? String(titanResult.customerName) : null) ||
                  goyalEoiHits[0]?.fullName ||
                  null;
                const visitorPhone =
                  eoiIdentityHint?.primaryPhone ||
                  leads[0]?.customerPhone ||
                  (titanResult?.phone ? String(titanResult.phone) : null) ||
                  goyalEoiHits[0]?.phone ||
                  null;
                const visitorEmail =
                  eoiIdentityHint?.primaryEmail ||
                  leads[0]?.customerEmail ||
                  goyalEoiHits[0]?.email ||
                  null;
                const visitorLeadId =
                  eoiIdentityHint?.leadId ||
                  leads[0]?.leadId ||
                  (titanResult?.leadId ? String(titanResult.leadId) : null) ||
                  goyalEoiHits[0]?.leadCode ||
                  null;

                return visitorName || visitorPhone || visitorLeadId ? (
                  <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                      Visitor
                    </p>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-gray-900">
                      {visitorName || "Visitor found"}
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <FieldRow label="Lead ID" value={visitorLeadId} />
                      <FieldRow label="Mobile" value={visitorPhone} />
                      <FieldRow label="Email" value={visitorEmail} />
                    </div>
                  </div>
                ) : null;
              })()}

            {searched && scenario === "titan_needs_partner" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                <p className="font-semibold text-amber-950">Partner not linked yet</p>
                <p className="mt-1 text-sm text-amber-900/90">
                  This lead is in Titan, but no channel partner is attached. Ask the partner to
                  register in the Partner Portal, then search again.
                </p>
              </div>
            )}

            {searched &&
              (partnerOptions.length > 0 ||
                goyalEoiHits.length > 0 ||
                titanResult?.found === true ||
                scenario === "found_single" ||
                scenario === "found_multi_partner" ||
                scenario === "found_goyal_eoi") &&
              (partnerOptions.length > 0 ||
                goyalEoiHits.length > 0 ||
                leads.length > 0 ||
                titanResult?.found === true ||
                Boolean(eoiIdentityHint)) && (
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <StepLabel step={1} title="Select which lead to proceed with" />
                <p className="mb-4 text-sm text-gray-500">
                  Partner Portal and CRM (Presales) matches are listed separately. Selecting a
                  channel partner auto-links the CRM lead. Selecting CRM alone does not select a
                  partner.
                </p>
                <div className="space-y-2">
                  {(partnerOptions.length > 0
                    ? partnerOptions
                    : leads.length > 0 || titanResult?.found || eoiIdentityHint
                      ? [
                          {
                            key: "fallback",
                            leadId: leads[0]?.id ?? null,
                            publicLeadId: leads[0]?.leadId ?? String(titanResult?.leadId ?? eoiIdentityHint?.leadId ?? ""),
                            cpId: leads[0]?.cpId ?? partnerOptions[0]?.cpId ?? "",
                            partnerName:
                              leads[0]?.visitingCp?.partnerName ||
                              "No partner on file",
                            submittedAt: "",
                            source: leads[0]?.source ?? "LOCAL",
                            projectName: leads[0]?.project?.name,
                            projectId: undefined,
                            eoiCpLeadId: leads[0]?.eoiCpLeadId ?? undefined,
                          } satisfies PartnerOption,
                        ]
                      : []
                  ).map((p) => {
                    const key = partnerOptionKey(p);
                    const selected =
                      selectedKind === "partner" &&
                      (partnerOptions.length <= 1
                        ? selectedPartnerKey === key || !selectedPartnerKey
                        : selectedPartnerKey === key);
                    return (
                      <label
                        key={`partner-${key}`}
                        className={`block cursor-pointer rounded-xl border p-4 transition ${
                          selected
                            ? "border-gray-900 bg-gray-50 ring-1 ring-gray-900"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            className="mt-1"
                            name="partner-match"
                            checked={selected}
                            onChange={() => {
                              setSelectedKind("partner");
                              setSelectedPartnerKey(key);
                              // CP → auto-select CRM (Presales / Titan preferred)
                              setSelectedCrmId(defaultCrmKey(crmMatchOptions));
                              if (p.leadId) setSelectedLeadId(p.leadId);
                              else setSelectedLeadId("");
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusChip tone="info">Partner Portal</StatusChip>
                              <p className="text-base font-semibold text-gray-900">
                                {p.partnerName || "Channel Partner"}
                              </p>
                              {p.journeyStatus === "BOOKED" ? (
                                <StatusChip tone="ok">Booked</StatusChip>
                              ) : p.siteVisitStatus === "COMPLETED" ? (
                                <>
                                  <StatusChip tone="info">Site visit done</StatusChip>
                                  {(() => {
                                    const raw =
                                      (p as PartnerOption & { siteVisitDate?: string })
                                        .siteVisitDate ||
                                      (p as PartnerOption & { submittedAt?: string }).submittedAt;
                                    if (!raw) return null;
                                    const doneAt = new Date(raw).getTime();
                                    if (!Number.isFinite(doneAt)) return null;
                                    const left = Math.max(
                                      0,
                                      doneAt + 15 * 86_400_000 - Date.now()
                                    );
                                    const days = Math.ceil(left / 86_400_000);
                                    return left > 0 ? (
                                      <StatusChip tone="info">
                                        Relevant · {days}d left
                                      </StatusChip>
                                    ) : (
                                      <StatusChip>Relevance ended</StatusChip>
                                    );
                                  })()}
                                </>
                              ) : (
                                <StatusChip>Open</StatusChip>
                              )}
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <FieldRow label="Channel partner" value={p.partnerName} />
                              <FieldRow
                                label="Punched project"
                                value={p.projectName || p.tag || "Not specified"}
                              />
                              <FieldRow label="Lead ID" value={p.publicLeadId || leads[0]?.leadId} />
                              <FieldRow
                                label="Punched on"
                                value={p.submittedAt ? formatStamp(p.submittedAt) : undefined}
                              />
                              <FieldRow
                                label="Source"
                                value={
                                  p.source === "CHANNEL_PARTNER"
                                    ? "Partner Portal (EOI_CP)"
                                    : p.source || undefined
                                }
                              />
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}

                  {crmMatchOptions.map((opt) => {
                    // Linked highlight when CP is primary; exclusive when CRM-only
                    const selected = selectedCrmId === opt.key;
                    const linked =
                      selectedKind === "partner" && selected && Boolean(selectedPartnerKey);
                    return (
                      <label
                        key={`crm-${opt.key}`}
                        className={`block cursor-pointer rounded-xl border p-4 transition ${
                          selected
                            ? "border-gray-900 bg-gray-50 ring-1 ring-gray-900"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            className="mt-1"
                            name="crm-match"
                            checked={selected}
                            onChange={() => {
                              // CRM alone — clear CP (no auto reverse-link)
                              setSelectedKind("crm");
                              setSelectedCrmId(opt.key);
                              setSelectedPartnerKey("");
                              setSelectedLeadId("");
                              if (opt.goyal) setAssignLead(opt.goyal);
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusChip>
                                {opt.source === "titan" ? "CRM (Presales)" : "Goyal CRM"}
                              </StatusChip>
                              {linked ? (
                                <StatusChip tone="info">Linked to partner</StatusChip>
                              ) : null}
                              <p className="text-base font-semibold text-gray-900">
                                {opt.title}
                              </p>
                              {opt.goyal?.booked ? (
                                <StatusChip tone="ok">Already booked</StatusChip>
                              ) : null}
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <FieldRow label="Lead" value={opt.leadCode} />
                              <FieldRow label="Project" value={opt.projectName || "—"} />
                              <FieldRow label="Mobile" value={opt.phone || "—"} />
                              <FieldRow label="Email" value={opt.email || "—"} />
                              <FieldRow
                                label="Source"
                                value={opt.sourceHint || "Not on CRM lead"}
                              />
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {leads.length > 0 && leads[0]?.visitHistory && leads[0].visitHistory.length > 0 ? (
                  <details className="mt-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3">
                    <summary className="cursor-pointer text-xs font-medium text-gray-700">
                      Previous site visits ({leads[0].visitHistory.length})
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {leads[0].visitHistory.slice(0, 5).map((v) => (
                        <li key={v.id} className="text-xs text-gray-600">
                          {formatStamp(v.checkedInAt)}
                          {v.projectName ? ` · ${v.projectName}` : ""}
                          {v.visitingCpName ? ` · ${v.visitingCpName}` : ""}
                          {v.salesUserName ? ` · ${v.salesUserName}` : ""}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}

                <SalesAssignRow
                  value={assignSalesId}
                  onChange={setAssignSalesId}
                  sales={sales}
                  onConfirm={() => void confirmAndAssign()}
                  onConfirmWithoutOtp={() => void confirmAndAssign({ skipOtp: true })}
                  confirmLabel={
                    selectedKind === "crm" ? "Assign CRM lead" : "Check in visitor"
                  }
                  disabled={
                    selectedKind === "partner"
                      ? !(selectedPartnerKey || partnerOptions.length === 1 || leads[0])
                      : !selectedCrmId
                  }
                  otp={siteVisitOtp}
                  onOtpChange={setSiteVisitOtp}
                  otpSending={otpSending}
                  otpHint={
                    selectedKind === "crm"
                      ? "OTP goes to the CRM / Presales lead email."
                      : "OTP goes to the Partner Portal / local lead email."
                  }
                  onSendOtp={() => void sendOtpForSelection()}
                />
              </div>
            )}

            {searched &&
              scenario === "not_found" &&
              goyalEoiSearchError &&
              !/invalid|revoked|unauthorized|not configured/i.test(goyalEoiSearchError) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                CRM search failed: {goyalEoiSearchError}
              </div>
            )}

            {searched && scenario === "not_found" && (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-5 shadow-sm">
                <StepLabel step={1} title="No match — register as walk-in" />
                <p className="mb-4 text-sm text-gray-500">
                  No partner or CRM lead found. Register the visitor and assign a salesperson.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label>Project *</Label>
                    {projects.length > 0 ? (
                      <select
                        className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm"
                        value={walkIn.projectId}
                        onChange={(e) => {
                          const id = e.target.value;
                          const name = projects.find((p) => p.id === id)?.name || "";
                          setWalkIn({ ...walkIn, projectId: id, projectName: name });
                        }}
                      >
                        <option value="">Select project…</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        className="mt-1"
                        placeholder="e.g. Orchid Life"
                        value={walkIn.projectName}
                        onChange={(e) =>
                          setWalkIn({ ...walkIn, projectId: "", projectName: e.target.value })
                        }
                      />
                    )}
                    {walkInErrors.project ? (
                      <p className="mt-1 text-xs text-red-600">{walkInErrors.project}</p>
                    ) : null}
                  </div>
                  <div>
                    <Label>Full name *</Label>
                    <Input
                      value={walkIn.customerName}
                      onChange={(e) => setWalkIn({ ...walkIn, customerName: e.target.value })}
                    />
                    {walkInErrors.customerName ? (
                      <p className="mt-1 text-xs text-red-600">{walkInErrors.customerName}</p>
                    ) : null}
                  </div>
                  <div>
                    <Label>Mobile *</Label>
                    <Input
                      value={walkIn.customerPhone}
                      placeholder="India: 10 digits. Other countries: + and country code"
                      onChange={(e) => setWalkIn({ ...walkIn, customerPhone: e.target.value })}
                    />
                    {walkInErrors.customerPhone ? (
                      <p className="mt-1 text-xs text-red-600">{walkInErrors.customerPhone}</p>
                    ) : (
                      <p className="mt-1 text-xs text-gray-500">
                        India: 10 digits. Other countries: include + and country code, for example +14155552671.
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Email (optional)</Label>
                    <Input
                      value={walkIn.customerEmail}
                      onChange={(e) => setWalkIn({ ...walkIn, customerEmail: e.target.value })}
                    />
                    {walkInErrors.customerEmail ? (
                      <p className="mt-1 text-xs text-red-600">{walkInErrors.customerEmail}</p>
                    ) : null}
                  </div>
                </div>
                <SalesAssignRow
                  value={walkInSalesId}
                  onChange={setWalkInSalesId}
                  sales={sales}
                  onConfirm={() => void registerWalkIn(Boolean(walkInSalesId))}
                  onConfirmWithoutOtp={() =>
                    void registerWalkIn(Boolean(walkInSalesId), { skipOtp: true })
                  }
                  confirmLabel={walkInSalesId ? "Register & check in" : "Register walk-in"}
                  requireSales={false}
                  otp={siteVisitOtp}
                  onOtpChange={setSiteVisitOtp}
                  otpSending={otpSending}
                  otpHint="Email required on the walk-in form before OTP."
                  onSendOtp={async () => {
                    if (!validateWalkIn()) return;
                    if (!walkIn.customerEmail.trim()) {
                      setWalkInErrors((current) => ({
                        ...current,
                        customerEmail: "Enter the visitor's email to send OTP, or register without OTP.",
                      }));
                      toast.error("Enter the visitor's email to send OTP, or register without OTP.");
                      return;
                    }
                    try {
                      const res = await fetch("/api/leads/walkin", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          customerName: walkIn.customerName,
                          customerPhone: walkIn.customerPhone,
                          customerEmail: walkIn.customerEmail || undefined,
                          projectId: walkIn.projectId || undefined,
                          projectName: walkIn.projectName || undefined,
                        }),
                      });
                      const d = await res.json().catch(() => ({}));
                      if (!res.ok) {
                        toast.error(formatWalkInError(d));
                        return;
                      }
                      if (d.lead?.id) {
                        setSelectedLeadId(d.lead.id);
                        await sendLeadOtp(d.lead.id);
                      }
                    } catch {
                      toast.error("Could not register this walk-in to send OTP. Check your connection and try again.");
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}

        {tab === "visits" && (
          <div className="mx-auto max-w-5xl rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="space-y-3 border-b border-gray-100 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Site visit check-ins</h2>
                  <p className="mt-0.5 text-sm text-gray-500">
                    {visits.length === 0
                      ? "No visitors in this range."
                      : `${visits.length} visitor${visits.length === 1 ? "" : "s"}`}
                  </p>
                </div>
                <Button variant="outline" onClick={() => void refreshVisits()}>
                  Refresh
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["today", "Today"],
                    ["7d", "Last 7 days"],
                    ["30d", "Last 30 days"],
                    ["all", "All"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setVisitFrom("");
                      setVisitTo("");
                      setVisitRange(value);
                    }}
                    className={
                      !visitFrom && !visitTo && visitRange === value
                        ? "rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white"
                        : "rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label>From</Label>
                  <Input
                    type="date"
                    className="mt-1"
                    value={visitFrom}
                    onChange={(e) => setVisitFrom(e.target.value)}
                  />
                </div>
                <div>
                  <Label>To</Label>
                  <Input
                    type="date"
                    className="mt-1"
                    value={visitTo}
                    onChange={(e) => setVisitTo(e.target.value)}
                  />
                </div>
                {(visitFrom || visitTo) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setVisitFrom("");
                      setVisitTo("");
                      setVisitRange("today");
                    }}
                  >
                    Clear dates
                  </Button>
                )}
              </div>
            </div>
            {visits.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-gray-500">
                Check-ins from the desk will appear here.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Visitor</th>
                      <th className="px-5 py-3 font-semibold">Project</th>
                      <th className="px-5 py-3 font-semibold">Partner</th>
                      <th className="px-5 py-3 font-semibold">Salesperson</th>
                      <th className="px-5 py-3 font-semibold">When</th>
                      <th className="px-5 py-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visits.map((v) => (
                      <tr key={v.id} className="border-b border-gray-100 last:border-0">
                        <td className="px-5 py-3">
                          <p className="font-medium text-gray-900">
                            {v.lead?.customerName ?? "Unknown"}
                            {v.lead?.isPresales ? (
                              <span className="ml-2">
                                <StatusChip tone="info">Presales</StatusChip>
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-gray-500">
                            {v.lead?.leadId || "—"}
                            {v.lead?.customerPhone ? ` · ${v.lead.customerPhone}` : ""}
                          </p>
                        </td>
                        <td className="px-5 py-3 text-gray-800">{v.projectName || "—"}</td>
                        <td className="px-5 py-3 text-gray-800">
                          {v.visitingCpName || "—"}
                        </td>
                        <td className="px-5 py-3 text-gray-800">
                          {v.salesUser?.name ?? "Unassigned"}
                        </td>
                        <td className="px-5 py-3 text-gray-600">
                          {formatVisitWhen(v.checkedInAt)}
                        </td>
                        <td className="px-5 py-3">
                          <Button
                            variant="outline"
                            className="h-8 px-2 text-xs"
                            onClick={() => {
                              setReassignVisitId(v.id);
                              setReassignSalesId(v.salesUser?.id ?? "");
                            }}
                          >
                            Change sales
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create EOI lead"
        description={
          canUseStaffEoi
            ? "Staff API POST /leads/eoi (falls back to webhook if unauthorized)."
            : "Website webhook punch-in (set GOYAL_CRM_API_TOKEN for staff create/list/book)."
        }
        className="sm:max-w-xl"
      >
        <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
          <div>
            <Label>Full name *</Label>
            <Input
              value={createForm.fullName}
              onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
            />
          </div>
          <div>
            <Label>Phone *</Label>
            <Input
              value={createForm.phone}
              onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
            />
          </div>
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              value={createForm.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
            />
          </div>
          <div>
            <Label>Project name</Label>
            <Input
              value={createForm.projectName}
              onChange={(e) => setCreateForm({ ...createForm, projectName: e.target.value })}
            />
          </div>
          <div>
            <Label>City</Label>
            <Input
              value={createForm.city}
              onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })}
            />
          </div>

          <button
            type="button"
            className="text-sm font-medium text-brand-700 hover:underline"
            onClick={() => setShowCreateKyc((v) => !v)}
          >
            {showCreateKyc ? "Hide optional KYC" : "Add optional KYC (saved for booking)"}
          </button>

          {showCreateKyc && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["dateOfBirth", "Date of birth", "date"],
                  ["maritalStatus", "Marital status", "text"],
                  ["nationality", "Nationality", "text"],
                  ["occupation", "Occupation", "text"],
                  ["organizationName", "Organization", "text"],
                  ["designation", "Designation", "text"],
                  ["sourceOfFund", "Source of fund", "text"],
                  ["sourceOfEnquiry", "Source of enquiry", "text"],
                ] as const
              ).map(([key, label, type]) => (
                <div key={key}>
                  <Label>{label}</Label>
                  <Input
                    type={type}
                    value={createForm[key]}
                    onChange={(e) => setCreateForm({ ...createForm, [key]: e.target.value })}
                  />
                </div>
              ))}
              <div className="sm:col-span-2">
                <Label>Communication address</Label>
                <Input
                  value={createForm.communicationAddress}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, communicationAddress: e.target.value })
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Permanent address</Label>
                <Input
                  value={createForm.permanentAddress}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, permanentAddress: e.target.value })
                  }
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={createBusy || !createForm.fullName || !createForm.phone}
              onClick={() => void createEoi()}
            >
              {createBusy ? "Creating…" : "Create"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={detailOpen}
        onOpenChange={setDetailOpen}
        title={selected?.fullName || "EOI lead"}
        description={selected?.leadCode || selected?.id}
        className="sm:max-w-lg"
      >
        {selected && (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              <div>
                <dt className="text-xs text-gray-500">Phone</dt>
                <dd>{selected.phone || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Email</dt>
                <dd>{selected.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Project</dt>
                <dd>{selected.projectName || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">City</dt>
                <dd>{selected.city || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Status</dt>
                <dd>{selected.booked ? `Booked ${selected.bookedDate || ""}` : "Open"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Source</dt>
                <dd>{selected.source || "eoi"}</dd>
              </div>
              {(
                [
                  ["dateOfBirth", "Date of birth"],
                  ["maritalStatus", "Marital status"],
                  ["nationality", "Nationality"],
                  ["occupation", "Occupation"],
                  ["organizationName", "Organization"],
                  ["designation", "Designation"],
                  ["sourceOfFund", "Source of fund"],
                  ["sourceOfEnquiry", "Source of enquiry"],
                  ["communicationAddress", "Communication address"],
                  ["permanentAddress", "Permanent address"],
                ] as const
              ).map(([key, label]) =>
                selected[key] ? (
                  <div key={key} className={key.includes("Address") ? "col-span-2" : ""}>
                    <dt className="text-xs text-gray-500">{label}</dt>
                    <dd>{selected[key]}</dd>
                  </div>
                ) : null
              )}
            </dl>
            {!selected.booked && canBookLead(selected) && (
              <Button className="w-full" onClick={() => { setDetailOpen(false); openBook(selected); }}>
                Book with KYC
              </Button>
            )}
            <Button
              className="w-full"
              variant="outline"
              onClick={() => {
                setDetailOpen(false);
                openAssignEoi(selected);
              }}
            >
              Assign to salesperson
            </Button>
            {!selected.booked && !canBookLead(selected) && (
              <p className="text-xs text-amber-800">
                CRM book needs GOYAL_CRM_API_TOKEN. You can still assign to sales for Direct Booking.
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={bookOpen}
        onOpenChange={setBookOpen}
        title="Book EOI lead"
        description="KYC fields are required when booking an EOI lead."
        className="sm:max-w-xl"
      >
        <div className="grid max-h-[60vh] gap-3 overflow-y-auto sm:grid-cols-2">
          {(
            [
              ["bookedDate", "Booked date", "date"],
              ["dateOfBirth", "Date of birth *", "date"],
              ["maritalStatus", "Marital status *", "text"],
              ["nationality", "Nationality *", "text"],
              ["occupation", "Occupation *", "text"],
              ["organizationName", "Organization *", "text"],
              ["designation", "Designation *", "text"],
              ["sourceOfFund", "Source of fund *", "text"],
              ["sourceOfEnquiry", "Source of enquiry *", "text"],
            ] as const
          ).map(([key, label, type]) => (
            <div key={key} className={key.includes("Address") ? "sm:col-span-2" : ""}>
              <Label>{label}</Label>
              <Input
                type={type}
                value={bookForm[key]}
                onChange={(e) => setBookForm({ ...bookForm, [key]: e.target.value })}
              />
            </div>
          ))}
          <div className="sm:col-span-2">
            <Label>Communication address *</Label>
            <Input
              value={bookForm.communicationAddress}
              onChange={(e) => setBookForm({ ...bookForm, communicationAddress: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Permanent address *</Label>
            <Input
              value={bookForm.permanentAddress}
              onChange={(e) => setBookForm({ ...bookForm, permanentAddress: e.target.value })}
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setBookOpen(false)}>
            Cancel
          </Button>
          <Button disabled={bookBusy} onClick={() => void submitBook()}>
            {bookBusy ? "Booking…" : "Confirm book"}
          </Button>
        </div>
      </Modal>

      <Modal
        open={assignOpen}
        onOpenChange={setAssignOpen}
        title="Assign to salesperson"
        description="Lead appears in that salesperson's Direct Booking — they can mark site visit or booked in CRM."
        className="sm:max-w-md"
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            {assignLead?.fullName} · {assignLead?.phone}
            {assignLead?.leadCode ? ` · ${assignLead.leadCode}` : ""}
          </p>
          <div>
            <Label>Salesperson</Label>
            <select
              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              value={eoiAssignSalesId}
              onChange={(e) => setEoiAssignSalesId(e.target.value)}
            >
              <option value="">Select…</option>
              {sales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Customer OTP</Label>
            <p className="mt-0.5 text-xs text-gray-500">
              Optional — send a code, or assign without OTP below.
            </p>
            <div className="mt-1 flex gap-2">
              <Input
                value={eoiAssignOtp}
                onChange={(e) => setEoiAssignOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit code"
                inputMode="numeric"
              />
              <Button
                type="button"
                variant="outline"
                disabled={eoiOtpSending || !assignLead}
                onClick={async () => {
                  if (!assignLead) return;
                  setEoiOtpSending(true);
                  try {
                    const res = await fetch(`/api/eoi/leads/${assignLead.id}/otp/send`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        email: assignLead.email || undefined,
                        projectName: currentDeskProject?.name,
                      }),
                    });
                    const d = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      toast.error(typeof d.error === "string" ? d.error : "Could not send OTP");
                      if (typeof d.devOtp === "string") setEoiAssignOtp(d.devOtp);
                      return;
                    }
                    toast.success(`OTP sent to ${d.email || "customer"}`);
                    if (typeof d.devOtp === "string") setEoiAssignOtp(d.devOtp);
                  } finally {
                    setEoiOtpSending(false);
                  }
                }}
              >
                {eoiOtpSending ? "Sending…" : "Send OTP"}
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              disabled={assignBusy || !eoiAssignSalesId}
              onClick={() => void submitAssignEoi({ skipOtp: true })}
            >
              {assignBusy ? "Assigning…" : "Proceed without OTP"}
            </Button>
            <Button
              disabled={assignBusy || !eoiAssignSalesId || eoiAssignOtp.length !== 6}
              onClick={() => void submitAssignEoi()}
            >
              {assignBusy ? "Assigning…" : "Assign"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(reassignVisitId)}
        onOpenChange={(open) => {
          if (!open) {
            setReassignVisitId(null);
            setReassignSalesId("");
          }
        }}
        title="Change salesperson"
        description="Updates this check-in and the lead’s assigned sales member."
        className="sm:max-w-md"
      >
        <div className="space-y-3">
          <div>
            <Label>Sales team member</Label>
            <select
              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              value={reassignSalesId}
              onChange={(e) => setReassignSalesId(e.target.value)}
            >
              <option value="">Select salesperson…</option>
              {sales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                setReassignVisitId(null);
                setReassignSalesId("");
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={reassignBusy || !reassignSalesId}
              onClick={() => void reassignVisit()}
            >
              {reassignBusy ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

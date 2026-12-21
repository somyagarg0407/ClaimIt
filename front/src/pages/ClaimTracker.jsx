import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FileCheck2,
  FileText,
  History,
  Info,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/shared/EmptyState";
import { ApplicationProgressTracker } from "@/components/claims/ApplicationProgressTracker";
import { StatusUpdateDialog } from "@/components/claims/StatusUpdateDialog";
import { DeleteClaimDialog } from "@/components/claims/DeleteClaimDialog";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import {
  DOCUMENT_STATUSES,
  DOCUMENT_STATUS_META,
  STATUS_META,
  formatDateTime,
  formatShortDate,
  getDocumentStats,
  normalizeClaimStatus,
  normalizeDocumentStatus,
} from "@/lib/claims";
import { cn } from "@/lib/utils";

function ClaimTracker() {
  const { claimId } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshNotifications } = useNotifications();
  const toast = useToast();

  const [fetchState, setFetchState] = useState("loading"); // loading | ready | notfound | error
  const [claim, setClaim] = useState(null);

  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [applicationIdInput, setApplicationIdInput] = useState("");
  const [savingAppId, setSavingAppId] = useState(false);

  const [notesInput, setNotesInput] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  const [updatingDocId, setUpdatingDocId] = useState(null);
  const [timelineOrder, setTimelineOrder] = useState("newest"); // newest | oldest

  usePageTitle(
    claim?.scheme?.name ? `${claim.scheme.name} — Tracker` : "Application Tracker"
  );

  const fetchClaim = useCallback(async () => {
    if (!token || !claimId) return;
    setFetchState("loading");
    try {
      const data = await apiRequest(`/claims/${claimId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setClaim(data.claim);
      setApplicationIdInput(data.claim.applicationId || "");
      setNotesInput(data.claim.notes || "");
      setFetchState("ready");
    } catch (err) {
      if (err.status === 404 || err.status === 400 || err.status === 403) {
        setFetchState("notfound");
      } else {
        setFetchState("error");
      }
    }
  }, [claimId, token]);

  useEffect(() => {
    fetchClaim();
  }, [fetchClaim]);

  const normalizedStatus = normalizeClaimStatus(claim?.status);
  const statusMeta =
    STATUS_META[normalizedStatus] || STATUS_META["Planning to Apply"];
  const StatusIcon = statusMeta.icon;

  const docStats = useMemo(
    () => getDocumentStats(claim?.documents || []),
    [claim?.documents]
  );

  const sortedTimeline = useMemo(() => {
    const items = [...(claim?.timeline || [])];
    items.sort((a, b) => {
      const tA = new Date(a.createdAt).getTime();
      const tB = new Date(b.createdAt).getTime();
      return timelineOrder === "newest" ? tB - tA : tA - tB;
    });
    return items;
  }, [claim?.timeline, timelineOrder]);

  const appIdDirty = applicationIdInput.trim() !== (claim?.applicationId || "").trim();
  const notesDirty = notesInput.trim() !== (claim?.notes || "").trim();

  async function handleUpdateStatus(payload) {
    setUpdatingStatus(true);
    try {
      const data = await apiRequest(`/claims/${claimId}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      setClaim(data.claim);
      setApplicationIdInput(data.claim.applicationId || "");
      setStatusModalOpen(false);
      refreshNotifications();
      toast.success(
        "Status updated",
        `Application status changed to ${data.claim.status}.`
      );
    } catch (err) {
      toast.error("Failed to update status", err.message || "Please try again.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleSaveApplicationId(e) {
    e.preventDefault();
    if (!appIdDirty) return;
    setSavingAppId(true);
    try {
      const data = await apiRequest(`/claims/${claimId}/application-id`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ applicationId: applicationIdInput.trim() }),
      });
      setClaim(data.claim);
      setApplicationIdInput(data.claim.applicationId || "");
      toast.success(
        "Application ID saved",
        data.claim.applicationId
          ? `Recorded ID: ${data.claim.applicationId}`
          : "Application ID cleared."
      );
    } catch (err) {
      toast.error(
        "Failed to save Application ID",
        err.message || "Please try again."
      );
    } finally {
      setSavingAppId(false);
    }
  }

  async function handleDocumentStatusChange(docId, newStatus) {
    const currentDoc = (claim?.documents || []).find((d) => d._id === docId);
    if (!currentDoc || normalizeDocumentStatus(currentDoc.status) === newStatus) {
      return;
    }

    setUpdatingDocId(docId);
    try {
      const data = await apiRequest(
        `/claims/${claimId}/documents/${docId}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ status: newStatus }),
        }
      );
      setClaim(data.claim);
      refreshNotifications();
      toast.success(
        "Checklist updated",
        `${currentDoc.name} marked as ${newStatus}.`
      );
    } catch (err) {
      toast.error(
        "Could not update document",
        err.message || "Please try again."
      );
    } finally {
      setUpdatingDocId(null);
    }
  }

  async function handleSaveNotes(e) {
    e.preventDefault();
    if (!notesDirty) return;
    setSavingNotes(true);
    try {
      const data = await apiRequest(`/claims/${claimId}/notes`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ notes: notesInput }),
      });
      setClaim(data.claim);
      setNotesInput(data.claim.notes || "");
      toast.success("Notes saved", "Your personal notes have been updated.");
    } catch (err) {
      toast.error("Failed to save notes", err.message || "Please try again.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleDeleteClaim() {
    setDeleting(true);
    setDeleteError("");
    try {
      await apiRequest(`/claims/${claimId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setDeleteModalOpen(false);
      toast.success("Removed from My Claims", "Application tracking stopped.");
      navigate("/my-claims");
    } catch (err) {
      const msg = err.message || "Could not remove claim. Please try again.";
      setDeleteError(msg);
      toast.error("Could not remove claim", msg);
      setDeleting(false);
    }
  }

  if (fetchState === "loading") {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex flex-col gap-6">
          <div className="h-5 w-36 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-44 w-full animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-32 w-full animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-2xl bg-gray-100 lg:col-span-2 dark:bg-white/[0.06]" />
            <div className="h-72 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
          </div>
        </Container>
      </Section>
    );
  }

  if (fetchState === "notfound" || fetchState === "error" || !claim) {
    return (
      <Section className="pt-16 pb-28">
        <Container>
          <EmptyState
            icon={AlertTriangle}
            title={
              fetchState === "error"
                ? "Couldn't load application tracker"
                : "Tracked application not found"
            }
            description={
              fetchState === "error"
                ? "We ran into a connection issue loading this tracker. Please try again."
                : "This tracked application doesn't exist or belongs to another account."
            }
            actionLabel={fetchState === "error" ? "Retry" : "Back to My Claims"}
            onAction={
              fetchState === "error"
                ? fetchClaim
                : () => navigate("/my-claims")
            }
          />
        </Container>
      </Section>
    );
  }

  const scheme = claim.scheme || {};
  const portalUrl = scheme.officialLinks?.applicationPortal;
  const officialWebsite = scheme.officialLinks?.officialWebsite;
  const categories = Array.isArray(scheme.category)
    ? scheme.category
    : scheme.category
    ? [scheme.category]
    : [];

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        {/* Top Breadcrumb Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/my-claims"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-brand-700 dark:text-[#B5B5B5] dark:hover:text-brand-400"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            Back to My Claims
          </Link>

          <div className="flex items-center gap-2">
            {scheme._id && (
              <Button
                as={Link}
                to={`/schemes/${scheme._id}`}
                variant="ghost"
                size="sm"
              >
                View Scheme Details
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDeleteModalOpen(true)}
              className="text-gray-500 hover:text-ink dark:text-[#8A8A8A] dark:hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        </div>

        {/* A. APPLICATION OVERVIEW */}
        <Card className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {categories.map((cat) => (
                  <Badge key={cat} variant="outline" size="sm">
                    {cat}
                  </Badge>
                ))}
                <Badge
                  variant={statusMeta.badgeVariant}
                  size="sm"
                  className={statusMeta.badgeClass}
                >
                  <StatusIcon className="h-3 w-3" strokeWidth={2} />
                  {normalizedStatus}
                </Badge>
              </div>

              <h1 className="text-balance font-display text-2xl font-bold text-ink sm:text-3xl dark:text-white">
                {scheme.name || "Tracked Government Scheme"}
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {statusMeta.description}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row lg:shrink-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setStatusModalOpen(true)}
              >
                <RefreshCw className="h-4 w-4" strokeWidth={2} />
                Update Status
              </Button>

              {portalUrl && (
                <Button
                  as="a"
                  href={portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Official Application Portal
                  <ExternalLink className="h-4 w-4" strokeWidth={2} />
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-gray-100 pt-6 sm:grid-cols-2 lg:grid-cols-4 dark:border-white/[0.06]">
            <OverviewStat
              icon={ShieldCheck}
              label="Estimated Benefit"
              value={scheme.estimatedBenefit || "--"}
            />
            <OverviewStat
              icon={Building2}
              label="Department"
              value={scheme.department || "--"}
            />
            <OverviewStat
              icon={Calendar}
              label="Tracking Started"
              value={formatShortDate(claim.createdAt)}
            />
            <OverviewStat
              icon={Clock}
              label="Official Portal"
              value={
                portalUrl ? (
                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-brand-700 underline-offset-4 hover:underline dark:text-brand-400"
                  >
                    <span className="truncate max-w-[200px]">{portalUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                ) : (
                  "Not listed on scheme"
                )
              }
            />
          </div>

          {/* Application ID (optional, user-entered) */}
          <form
            onSubmit={handleSaveApplicationId}
            className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4 sm:flex-row sm:items-end dark:border-white/[0.06] dark:bg-white/[0.03]"
          >
            <div className="flex-1">
              <Input
                label="Application Reference / Acknowledgement ID (optional)"
                name="applicationId"
                value={applicationIdInput}
                onChange={(e) => setApplicationIdInput(e.target.value)}
                placeholder="Enter your official reference number after submitting on the portal"
                maxLength={100}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              disabled={!appIdDirty || savingAppId}
              className="sm:shrink-0"
            >
              <Check className="h-4 w-4" />
              {savingAppId ? "Saving..." : "Save ID"}
            </Button>
          </form>

          {!portalUrl && officialWebsite && (
            <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
              Official website:{" "}
              <a
                href={officialWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-700 underline-offset-4 hover:underline dark:text-brand-400"
              >
                {officialWebsite}
              </a>
            </p>
          )}
        </Card>

        {/* B. APPLICATION PROGRESS */}
        <Card className="flex flex-col gap-5 p-6 sm:p-8">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                Application Progress
              </h2>
              <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                Reflects the status you have confirmed for this application.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStatusModalOpen(true)}
            >
              Change Status
            </Button>
          </div>

          <ApplicationProgressTracker status={normalizedStatus} />
        </Card>

        {/* Main 2-column Tracker Body */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Left 2 cols: Document Checklist + Personal Notes */}
          <div className="flex flex-col gap-8 lg:col-span-2">
            {/* C. DOCUMENT CHECKLIST */}
            <Card className="flex flex-col gap-5 p-6 sm:p-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <FileCheck2 className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                      Document Checklist
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                      Track preparation of required scheme documents.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-start sm:items-end">
                  <span className="tabular-mono text-sm font-semibold text-ink dark:text-white">
                    {docStats.total > 0
                      ? `${docStats.preparedCount} of ${docStats.total} documents ready`
                      : "No documents listed"}
                  </span>
                  {docStats.submitted > 0 && (
                    <span className="text-[11px] font-medium text-brand-700 dark:text-brand-400">
                      {docStats.submitted} marked submitted
                    </span>
                  )}
                </div>
              </div>

              {docStats.total > 0 && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-brand-700 transition-all duration-300 dark:bg-brand-400"
                    style={{ width: `${docStats.percent}%` }}
                  />
                </div>
              )}

              {claim.documents && claim.documents.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {claim.documents.map((doc) => {
                    const currentDocStatus = normalizeDocumentStatus(doc.status);
                    const docMeta =
                      DOCUMENT_STATUS_META[currentDocStatus] ||
                      DOCUMENT_STATUS_META["Not Prepared"];
                    const isUpdatingThis = updatingDocId === doc._id;

                    return (
                      <div
                        key={doc._id}
                        className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50/50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-white/[0.03]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText
                            className={cn(
                              "h-4 w-4 shrink-0",
                              currentDocStatus === "Not Prepared"
                                ? "text-gray-400 dark:text-[#8A8A8A]"
                                : "text-brand-700 dark:text-brand-400"
                            )}
                            strokeWidth={2}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink dark:text-white">
                              {doc.name}
                            </p>
                            <div className="mt-1 flex items-center gap-2 sm:hidden">
                              <Badge variant={docMeta.badgeVariant} size="sm">
                                {docMeta.label}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                          {DOCUMENT_STATUSES.map((opt) => {
                            const active = currentDocStatus === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={isUpdatingThis}
                                onClick={() =>
                                  handleDocumentStatusChange(doc._id, opt)
                                }
                                aria-pressed={active}
                                className={cn(
                                  "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
                                  active
                                    ? "bg-brand-800 text-white shadow-sm"
                                    : "text-gray-500 hover:bg-gray-50 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white",
                                  isUpdatingThis && "opacity-60"
                                )}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500 dark:border-white/[0.08] dark:text-[#8A8A8A]">
                  No specific required documents are listed for this scheme. Check the official portal before applying.
                </div>
              )}

              <div className="flex items-start gap-2 rounded-xl bg-brand-25/60 px-3.5 py-2.5 text-xs text-brand-800 dark:bg-brand-600/10 dark:text-brand-300">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>
                  For your privacy, ClaimIt never asks you to upload sensitive government documents. Keep your checklist updated as you prepare and submit files on the official portal.
                </span>
              </div>
            </Card>

            {/* E. PERSONAL NOTES */}
            <Card className="flex flex-col gap-4 p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <NotebookPen className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                      Personal Notes
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                      Private reminders visible only to your account.
                    </p>
                  </div>
                </div>
                {!notesDirty && claim.notes && (
                  <span className="flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveNotes} className="flex flex-col gap-3">
                <textarea
                  rows={4}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  maxLength={5000}
                  placeholder="e.g., Need to visit the local tehsil office for income certificate, follow up next Tuesday..."
                  aria-label="Personal notes"
                  className="w-full rounded-xl border border-gray-200 bg-white p-3.5 text-sm leading-relaxed text-ink placeholder:text-gray-400 transition-colors focus:border-brand-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#111111] dark:text-white dark:placeholder:text-[#8A8A8A] dark:focus:border-brand-500"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-400 dark:text-[#8A8A8A]">
                    {notesInput.length}/5000 characters
                  </span>
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    disabled={!notesDirty || savingNotes}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {savingNotes ? "Saving..." : "Save Notes"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          {/* Right Col: Next Steps / Guidance + Activity Timeline */}
          <div className="flex flex-col gap-8">
            {/* D. NEXT STEPS / GUIDANCE */}
            <Card className="flex flex-col gap-4 p-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                  <Compass className="h-4 w-4" strokeWidth={2} />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                    Next Steps
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                    Suggested steps for {normalizedStatus}
                  </p>
                </div>
              </div>

              <ul className="flex flex-col gap-3">
                {statusMeta.guidance.map((tip, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400"
                      strokeWidth={2}
                    />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>

              <p className="border-t border-gray-100 pt-3 text-[11px] leading-relaxed text-gray-400 dark:border-white/[0.06] dark:text-[#8A8A8A]">
                General workflow guidance only — always follow official instructions published on the scheme&apos;s government portal.
              </p>
            </Card>

            {/* F. APPLICATION TIMELINE */}
            <Card className="flex flex-col gap-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <History className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                      Activity Timeline
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                      {sortedTimeline.length} recorded event
                      {sortedTimeline.length === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setTimelineOrder((prev) =>
                      prev === "newest" ? "oldest" : "newest"
                    )
                  }
                  className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                >
                  {timelineOrder === "newest" ? "Newest first" : "Oldest first"}
                </button>
              </div>

              {sortedTimeline.length > 0 ? (
                <ol className="relative flex flex-col gap-4 border-l border-gray-200 pl-4 ml-2 dark:border-white/[0.08]">
                  {sortedTimeline.map((entry, idx) => (
                    <li key={entry._id || idx} className="relative flex flex-col gap-1">
                      <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-700 dark:border-[#0A0A0A] dark:bg-brand-400" />
                      <span className="text-xs font-semibold text-ink dark:text-white">
                        {entry.event}
                      </span>
                      <p className="text-xs leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                        {entry.description}
                      </p>
                      <time className="text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">
                        {formatDateTime(entry.createdAt)}
                      </time>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                  No activity recorded yet.
                </p>
              )}
            </Card>
          </div>
        </div>
      </Container>

      <StatusUpdateDialog
        open={statusModalOpen}
        claim={claim}
        loading={updatingStatus}
        onClose={() => setStatusModalOpen(false)}
        onConfirm={handleUpdateStatus}
      />

      <DeleteClaimDialog
        open={deleteModalOpen}
        schemeName={scheme.name}
        loading={deleting}
        error={deleteError}
        onClose={() => {
          setDeleteError("");
          setDeleteModalOpen(false);
        }}
        onConfirm={handleDeleteClaim}
      />
    </Section>
  );
}

function OverviewStat({ icon: Icon, label, value }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
        <Icon className="h-3.5 w-3.5" strokeWidth={2} />
        {label}
      </span>
      <div className="text-sm font-semibold text-ink dark:text-white">
        {value}
      </div>
    </div>
  );
}

export default ClaimTracker;

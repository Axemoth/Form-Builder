"use client";

import { LoadingState } from "~/components/layout/loading-state";

import { useState } from "react";
import { useParams } from "next/navigation";
import { trpc } from "~/trpc/client";
import { FormWorkspaceHeader } from "~/components/layout/form-workspace-header";
import {
  Trophy,
  Loader2,
  Calendar,
  Clock,
  User,
  Globe,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { format } from "date-fns";

export default function FormResponsesPage() {
  const params = useParams();
  const formId = params.formId as string;

  // States
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [emailSearch, setEmailSearch] = useState("");
  const [expandedResponse, setExpandedResponse] = useState<string | null>(null);

  // Fetch Form details (for workspace header)
  const { data: form, isLoading: isFormLoading } = trpc.form.getFormById.useQuery(
    { id: formId },
    { refetchOnWindowFocus: false },
  );

  // Fetch responses with filter/pagination
  const {
    data: responsesData,
    isLoading: isResponsesLoading,
    refetch: refetchResponses,
  } = trpc.form.getFormResponses.useQuery(
    {
      formId,
      page,
      limit,
      respondentEmail: emailSearch || undefined,
    },
    {
      refetchOnWindowFocus: false,
    },
  );

  // CSV Exporter lazy query
  const { refetch: fetchCsvContent, isFetching: isExporting } =
    trpc.form.exportResponsesToCsv.useQuery({ formId }, { enabled: false });

  const responses = responsesData?.responses || [];
  const totalResponses = responsesData?.total || 0;
  const totalPages = Math.ceil(totalResponses / limit) || 1;

  const handleExport = async () => {
    try {
      const res = await fetchCsvContent();
      if (res.isSuccess && res.data?.csvContent) {
        const blob = new Blob([res.data.csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `${form?.slug || "axeform"}-responses.csv`);
        link.style.visibility = "hidden";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success("Responses exported successfully.");
      } else {
        toast.error("There are no responses to export.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("Unable to export responses.");
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmailSearch(e.target.value);
    setPage(1); // Reset to page 1 on search
  };

  const toggleExpandResponse = (resId: string) => {
    if (expandedResponse === resId) {
      setExpandedResponse(null);
    } else {
      setExpandedResponse(resId);
    }
  };

  if (isFormLoading) {
    return <LoadingState label="Loading responses…" />;
  }

  if (!form) {
    return (
      <div className="text-center py-20 bg-white/20 border border-blue-600/30 rounded-2xl max-w-md mx-auto p-6">
        <h3 className="font-sans text-lg font-bold text-blue-600 mb-2">Form unavailable</h3>
        <p className="text-xs text-slate-800/50">Check your access to this form and try again.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Shared navigation header */}
      <FormWorkspaceHeader
        formId={formId}
        title={form.title}
        status={form.status}
        slug={form.slug}
        activeTab="responses"
      />

      {/* Stats and Filter Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 bg-white/45 border border-slate-200/30 rounded-2xl shadow-md">
        {/* Total counts and CSV action */}
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-600/15 border border-blue-600/25 flex items-center justify-center text-blue-600">
              <Trophy className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h4 className="text-[10px] text-slate-800/50 font-mono uppercase tracking-wider">
              Total responses
              </h4>
              <p className="font-sans text-xl font-bold text-slate-800">
                {totalResponses} {totalResponses === 1 ? "Response" : "Responses"}
              </p>
            </div>
          </div>

          <Button
            onClick={handleExport}
            disabled={totalResponses === 0 || isExporting}
            className="workspace-primary text-xs h-10 rounded-xl px-4 flex items-center gap-2"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-slate-50" />
                Exporting…
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-slate-50" />
                Download CSV
              </>
            )}
          </Button>
        </div>

        {/* Search filter input */}
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-800/40" />
          <Input
            value={emailSearch}
            onChange={handleSearchChange}
            placeholder="Search by respondent email..."
            className="bg-slate-50/60 border-slate-200 text-slate-800 pl-9 pr-4 py-2 rounded-xl text-xs w-full focus:border-blue-600/45 focus:ring-0"
          />
        </div>
      </div>

      {/* Responses Cargo Log */}
      {isResponsesLoading ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-800/45 gap-2.5">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs font-sans">Loading responses…</p>
        </div>
      ) : responses.length === 0 ? (
        <div className="text-center py-16 bg-white/15 border-2 border-dashed border-slate-200/60 rounded-2xl text-slate-800/35">
          <Trophy className="w-10 h-10 mx-auto stroke-1 text-slate-800/25 mb-4 animate-pulse" />
          <h4 className="font-sans font-semibold text-sm text-slate-800/80 mb-1">
            {emailSearch ? "No matching responses" : "No responses yet"}
          </h4>
          <p className="text-xs max-w-xs mx-auto leading-relaxed">
            {emailSearch
              ? "Try another email address or clear your search."
              : "Share your form link to start collecting responses."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {responses.map((res, index) => {
            const isExpanded = expandedResponse === res.id;
            const completionTimeStr = res.metadata?.completionTime
              ? `${res.metadata.completionTime}s`
              : "Unknown";
            const country = res.metadata?.country;
            const countryStr = country && country !== "Grand Line" ? country : "Unknown";
            const submissionDateStr = format(new Date(res.submittedAt), "PPP p");

            return (
              <div
                key={res.id}
                className={`bg-white/30 border rounded-2xl hover:border-blue-600/30 transition-all duration-300 overflow-hidden ${
                  isExpanded ? "border-blue-600/40 shadow-lg" : "border-slate-200/50"
                }`}
              >
                {/* Header Summary Row */}
                <div
                  onClick={() => toggleExpandResponse(res.id)}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-600/10 border border-blue-600/30 flex items-center justify-center text-blue-600 font-sans font-bold text-xs shadow-inner">
                      #{totalResponses - (page - 1) * limit - index}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-blue-600/70" />
                        {res.respondentEmail || "Anonymous respondent"}
                      </h4>
                      <p className="text-[10px] text-slate-800/40 font-mono flex items-center gap-1.5 mt-1 flex-wrap">
                        <Calendar className="w-3 h-3 text-blue-600/70" />
                        {submissionDateStr}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap text-[10px] font-mono text-slate-800/50 sm:self-auto self-start pl-12 sm:pl-0">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-blue-600" />
                      Speed: {completionTimeStr}
                    </span>
                    <span className="flex items-center gap-1">
                      <Globe className="w-3 h-3 text-emerald-600" />
                      Location: {countryStr}
                    </span>
                    <span className="text-[10px] font-bold text-blue-600 font-sans bg-blue-600/5 border border-blue-600/10 px-2 py-0.5 rounded">
                      {res.answers.length} {res.answers.length === 1 ? "Answer" : "Answers"}
                    </span>
                  </div>
                </div>

                {/* Collapsible Details Area */}
                {isExpanded && (
                  <div className="border-t border-slate-200/30 bg-slate-50/30 px-6 py-5 space-y-4 animate-slide-down">
                    <div className="flex items-center gap-1.5 pb-2 border-b border-slate-200/20">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
                      <h5 className="text-[9px] font-bold uppercase tracking-wider text-blue-600 font-sans">
                        Response details
                      </h5>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {res.answers.map((answer, i) => {
                        let renderValue = "";
                        if (Array.isArray(answer.value)) {
                          renderValue = answer.value.join(", ");
                        } else if (typeof answer.value === "boolean") {
                          renderValue = answer.value ? "✅ Checked (True)" : "❌ Unchecked (False)";
                        } else {
                          renderValue = String(answer.value);
                        }

                        return (
                          <div
                            key={i}
                            className="bg-white/40 p-4 border border-slate-200/40 rounded-xl space-y-1.5"
                          >
                            <span className="text-[10px] font-bold uppercase tracking-wide text-blue-600/80 font-sans block">
                              {answer.fieldLabel}
                            </span>
                            <span className="text-xs text-slate-800 font-medium block">
                              {renderValue || (
                                <span className="italic text-slate-800/30">Blank</span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Metadata summary */}
                    <div className="pt-4 border-t border-slate-200/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-[9px] font-mono text-slate-800/30">
                      <span>Response ID: {res.id}</span>
                      <span className="truncate max-w-sm">
                        User Agent: {res.metadata?.userAgent || "Unknown"}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-6 border-t border-slate-200/10 select-none">
          <Button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="bg-white border border-slate-200 hover:bg-slate-200 text-slate-800 disabled:opacity-30 rounded-xl p-2.5 h-10 w-10 flex items-center justify-center shrink-0"
          >
            <ChevronLeft className="w-4 h-4 text-blue-600" />
          </Button>

          <span className="text-xs font-bold font-sans text-slate-800">
            Page {page} of {totalPages}
          </span>

          <Button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="bg-white border border-slate-200 hover:bg-slate-200 text-slate-800 disabled:opacity-30 rounded-xl p-2.5 h-10 w-10 flex items-center justify-center shrink-0"
          >
            <ChevronRight className="w-4 h-4 text-blue-600" />
          </Button>
        </div>
      )}
    </div>
  );
}

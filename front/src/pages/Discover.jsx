import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Compass } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { SearchBar } from "@/components/shared/SearchBar";
import { CategoryChip } from "@/components/shared/CategoryChip";
import { FilterPanel, DEFAULT_FILTERS } from "@/components/shared/FilterPanel";
import { RecommendationBanner } from "@/components/shared/RecommendationBanner";
import { SchemeResultCard } from "@/components/shared/SchemeResultCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { AiDiscoverySection } from "@/components/ai/AiDiscoverySection";
import { CATEGORIES } from "@/lib/schemes";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

const PAGE_SIZE = 9;

/*
  Maps a FilterPanel value to a backend query parameter string.
  Returns undefined when the value is at its "all/any" default so we
  don't send unnecessary noise to the backend.
*/
function filterToParam(defaults, key, value) {
  if (defaults[key] && value === defaults[key]) return undefined;
  return value || undefined;
}

const AGE_MAPPING = {
  "0–18": "0-18",
  "18–25": "18-25",
  "26–40": "26-40",
  "41–60": "41-60",
  "60+": "60+",
};

const INCOME_MAPPING = {
  "Below ₹1L": "0-100000",
  "₹1L – ₹3L": "100000-300000",
  "₹3L – ₹6L": "300000-600000",
  "₹6L – ₹10L": "600000-1000000",
  "Above ₹10L": "1000000+",
};

function Discover() {
  usePageTitle("Discover");
  const { token } = useAuth();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All Schemes");
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const filterPanelRef = useRef(null);

  const [schemes, setSchemes] = useState([]);
  const [savedIds, setSavedIds] = useState(() => new Set());
  const [pagination, setPagination] = useState({ currentPage: 1, totalPages: 1, totalSchemes: 0 });
  const [status, setStatus] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setSavedIds(new Set());
      return undefined;
    }

    const controller = new AbortController();
    apiRequest("/saved-schemes", {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((res) => {
        const ids = new Set(
          (res.data || [])
            .map((item) => item.scheme?._id || item.scheme)
            .filter(Boolean)
            .map(String)
        );
        setSavedIds(ids);
      })
      .catch(() => {
        // Keep Discover usable even if saved-schemes pre-fetch fails
      });

    return () => controller.abort();
  }, [token]);

  const handleBookmarkChange = useCallback((schemeId, isSaved) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (isSaved) next.add(String(schemeId));
      else next.delete(String(schemeId));
      return next;
    });
  }, []);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch("");
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchSchemes = useCallback(async (searchVal, category, filtersVal, pageNum, signal) => {
    setStatus("loading");
    setErrorMessage("");
    try {
      const params = new URLSearchParams();
      if (searchVal.trim()) params.set("search", searchVal.trim());
      if (category !== "All Schemes") params.set("category", category);
      
      const state = filterToParam(DEFAULT_FILTERS, "state", filtersVal.state);
      if (state) params.set("state", state);
      
      const gender = filterToParam(DEFAULT_FILTERS, "gender", filtersVal.gender);
      if (gender) params.set("gender", gender);
      
      const occupation = filterToParam(DEFAULT_FILTERS, "occupation", filtersVal.occupation);
      if (occupation) params.set("occupation", occupation);

      const ageLabel = filterToParam(DEFAULT_FILTERS, "age", filtersVal.age);
      if (ageLabel && AGE_MAPPING[ageLabel]) {
        params.set("age", AGE_MAPPING[ageLabel]);
      }

      const incomeLabel = filterToParam(DEFAULT_FILTERS, "income", filtersVal.income);
      if (incomeLabel && INCOME_MAPPING[incomeLabel]) {
        params.set("income", INCOME_MAPPING[incomeLabel]);
      }

      const casteCategory = filterToParam(DEFAULT_FILTERS, "category", filtersVal.category);
      if (casteCategory) params.set("casteCategory", casteCategory);

      const benefitType = filterToParam(DEFAULT_FILTERS, "benefitType", filtersVal.benefitType);
      if (benefitType) params.set("benefitType", benefitType);

      params.set("page", String(pageNum));
      params.set("limit", String(PAGE_SIZE));
      params.set("sort", "newest");

      const data = await apiRequest(`/schemes?${params.toString()}`, { signal });
      setSchemes(data.schemes || []);
      setPagination(data.pagination || { currentPage: 1, totalPages: 1, totalSchemes: 0 });
      setStatus("ready");
    } catch (err) {
      if (err?.name === "AbortError") return;
      setErrorMessage(
        err?.message ||
          "There was a problem connecting to the server. Please check your connection and try again."
      );
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchSchemes(debouncedSearch, activeCategory, filters, page, controller.signal);
    return () => controller.abort();
  }, [fetchSchemes, debouncedSearch, activeCategory, filters, page]);

  function handleSearchChange(value) { setSearch(value); setPage(1); }
  function handleCategoryChange(label) { setActiveCategory(label); setPage(1); }
  function handleFilterChange(key, value) { setFilters((prev) => ({ ...prev, [key]: value })); setPage(1); }
  function handleClearAll() { setSearch(""); setActiveCategory("All Schemes"); setFilters(DEFAULT_FILTERS); setPage(1); }

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-10">
        <div className="flex flex-col items-start gap-4">
          <Badge variant="soft">
            <Compass className="h-3.5 w-3.5" />
            Verified Schemes, One Search
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Discover Schemes
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Search and filter every government scheme, scholarship and subsidy available to you.
          </p>
        </div>

        <AiDiscoverySection />

        <div className="flex flex-col gap-6">
          <SearchBar value={search} onChange={handleSearchChange} />
          <div className="no-scrollbar -mx-6 flex gap-2.5 overflow-x-auto px-6 sm:mx-0 sm:flex-wrap sm:px-0">
            {CATEGORIES.map((cat) => (
              <CategoryChip key={cat.label} label={cat.label} icon={cat.icon}
                active={activeCategory === cat.label} onClick={() => handleCategoryChange(cat.label)} />
            ))}
          </div>
          <div ref={filterPanelRef}>
            <FilterPanel values={filters} onChange={handleFilterChange}
              onReset={() => { setFilters(DEFAULT_FILTERS); setPage(1); }} />
          </div>
        </div>

        {status === "ready" && pagination.totalSchemes > 0 && (
          <RecommendationBanner
            matchCount={pagination.totalSchemes}
            onImprove={() => filterPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
          />
        )}

        {status === "loading" && <DiscoverSkeleton />}

        {status === "error" && (
          <EmptyState icon={AlertTriangle} title="Couldn't load schemes"
            description={errorMessage || "There was a problem connecting to the server. Please check your connection and try again."}
            actionLabel="Retry" onAction={() => fetchSchemes(debouncedSearch, activeCategory, filters, page)} />
        )}

        {status === "ready" && schemes.length > 0 && (
          <div className="flex flex-col gap-8">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {schemes.map((scheme) => (
                <SchemeResultCard
                  key={scheme._id}
                  schemeId={scheme._id}
                  title={scheme.name}
                  category={scheme.category}
                  description={scheme.description?.shortDescription}
                  benefit={scheme.estimatedBenefit}
                  initialSaved={savedIds.has(String(scheme._id))}
                  onBookmarkChange={handleBookmarkChange}
                />
              ))}
            </div>
            <Pagination page={pagination.currentPage} totalPages={pagination.totalPages}
              onChange={(p) => setPage(p)} />
          </div>
        )}

        {status === "ready" && schemes.length === 0 && (
          <EmptyState title="No schemes match your search"
            description="Try a different keyword, clear the category filter, or reset everything to see all schemes."
            actionLabel="Clear all filters" onAction={handleClearAll} />
        )}
      </Container>
    </Section>
  );
}

function DiscoverSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-5 rounded-2xl border border-[#DBD2C6] bg-white p-5 sm:p-6 shadow-[0_2px_6px_rgba(23,100,95,0.06),0_10px_24px_-12px_rgba(23,100,95,0.16)] dark:border-white/[0.14] dark:bg-[#111418]">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
            <div className="flex flex-1 flex-col gap-2 pt-0.5">
              <div className="h-3 w-16 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
              <div className="h-4 w-3/4 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className="h-3 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-3 w-4/5 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          </div>
          <div className="h-16 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
        </div>
      ))}
    </div>
  );
}

export default Discover;

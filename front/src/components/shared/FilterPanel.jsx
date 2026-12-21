import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

/**
 * Filter definitions for the Discover results. UI only, per the product
 * brief — these don't affect the result set yet; they'll plug into the
 * real query once the Node/Express API exists.
 */
const FILTER_FIELDS = [
  {
    key: "state",
    label: "State",
    options: [
      "All States",
      "Andhra Pradesh",
      "Arunachal Pradesh",
      "Assam",
      "Bihar",
      "Chhattisgarh",
      "Goa",
      "Gujarat",
      "Haryana",
      "Himachal Pradesh",
      "Jharkhand",
      "Karnataka",
      "Kerala",
      "Madhya Pradesh",
      "Maharashtra",
      "Manipur",
      "Meghalaya",
      "Mizoram",
      "Nagaland",
      "Odisha",
      "Punjab",
      "Rajasthan",
      "Sikkim",
      "Tamil Nadu",
      "Telangana",
      "Tripura",
      "Uttar Pradesh",
      "Uttarakhand",
      "West Bengal",
      "Andaman and Nicobar Islands",
      "Chandigarh",
      "Dadra and Nagar Haveli and Daman and Diu",
      "Delhi",
      "Jammu and Kashmir",
      "Ladakh",
      "Lakshadweep",
      "Puducherry",
    ],
  },
  {
    key: "age",
    label: "Age",
    options: ["Any Age", "0–18", "18–25", "26–40", "41–60", "60+"],
  },
  {
    key: "gender",
    label: "Gender",
    options: ["Any Gender", "Male", "Female", "Other"],
  },
  {
    key: "occupation",
    label: "Occupation",
    options: [
      "Any Occupation",
      "Farmer",
      "Student",
      "Salaried",
      "Self-employed",
      "Unemployed",
      "Homemaker",
      "Senior Citizen",
    ],
  },
  {
    key: "income",
    label: "Annual Income",
    options: ["Any Income", "Below ₹1L", "₹1L – ₹3L", "₹3L – ₹6L", "₹6L – ₹10L", "Above ₹10L"],
  },
  {
    key: "category",
    label: "Category",
    options: [
      "All Categories",
      "General",
      "OBC",
      "SC",
      "ST",
      "EWS",
      "Other"
    ],
  },
  {
    key: "benefitType",
    label: "Benefit Type",
    options: [
      "Any Type",
      "Cash Transfer",
      "Subsidy",
      "Insurance",
      "Pension",
      "Scholarship",
      "Loan / Credit",
      "Healthcare Cover",
      "Housing Support",
    ],
  },
];

const DEFAULT_FILTERS = FILTER_FIELDS.reduce(
  (acc, field) => ({ ...acc, [field.key]: field.options[0] }),
  {}
);

function FilterPanel({ values = DEFAULT_FILTERS, onChange, onReset }) {
  const [expanded, setExpanded] = useState(true);

  const activeFilters = FILTER_FIELDS.filter(
    (field) => values[field.key] && values[field.key] !== DEFAULT_FILTERS[field.key]
  );

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink transition-colors hover:text-brand-700 dark:text-white dark:hover:text-brand-300"
        >
          <SlidersHorizontal className="h-4 w-4 text-brand-600 dark:text-brand-400" strokeWidth={2} />
          <span>Refine your results</span>
          {activeFilters.length > 0 && (
            <Badge variant="soft" size="sm" className="tabular-mono">
              {activeFilters.length} active
            </Badge>
          )}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-4 w-4 text-gray-400 transition-transform duration-200 dark:text-[#8A8A8A]",
              expanded && "rotate-180"
            )}
          />
        </button>

        {activeFilters.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset ({activeFilters.length})
          </Button>
        )}
      </div>

      {activeFilters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {activeFilters.map((field) => (
            <button
              key={field.key}
              type="button"
              onClick={() => onChange?.(field.key, DEFAULT_FILTERS[field.key])}
              aria-label={`Remove ${field.label}: ${values[field.key]}`}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-brand-200 bg-brand-25 px-3 py-1 text-xs font-medium text-brand-800 transition-colors hover:border-brand-400 dark:border-brand-500/30 dark:bg-brand-600/15 dark:text-brand-300"
            >
              <span className="text-brand-600/80 dark:text-brand-400">{field.label}:</span>
              <span>{values[field.key]}</span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="filter-grid"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {FILTER_FIELDS.map((field) => (
                <Select
                  key={field.key}
                  label={field.label}
                  value={values[field.key]}
                  onChange={(e) => onChange?.(field.key, e.target.value)}
                  options={field.options}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const FIELD_BY_KEY = FILTER_FIELDS.reduce(
  (acc, field) => ({ ...acc, [field.key]: field }),
  {}
);

export { FilterPanel, DEFAULT_FILTERS, FILTER_FIELDS, FIELD_BY_KEY };

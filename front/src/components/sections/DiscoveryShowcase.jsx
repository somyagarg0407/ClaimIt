import { useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Info,
  Search,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

const DISCOVERY_SCENARIOS = [
  {
    id: "student-mp",
    label: "Student Scholarship",
    query:
      "I am a student from Madhya Pradesh looking for scholarship opportunities.",
    summary:
      "Showing schemes supporting enrolled students based on education level, income limits, and domicile criteria.",
    results: [
      {
        name: "National Scholarship Scheme",
        category: "Education",
        department: "Ministry of Education",
        benefit: "₹10,000 to ₹1,25,000 per annum",
        compatibility: "Potentially Eligible",
        reason:
          "Matches Student occupation across all states; subject to family income ≤ ₹8,00,000 and marks verification.",
      },
      {
        name: "Prime Minister's Scholarship Scheme (PMSS)",
        category: "Students",
        department: "Kendriya Sainik Board (KSB)",
        benefit: "₹30,000/yr (Boys) · ₹36,000/yr (Girls)",
        compatibility: "Potentially Eligible",
        reason:
          "Covers AICTE/UGC technical courses nationwide; requires Ex-Servicemen dependent verification.",
      },
    ],
  },
  {
    id: "farmer-support",
    label: "Farmer Income & Credit",
    query:
      "I am a small farmer looking for direct income support and farm credit.",
    summary:
      "Found active agriculture schemes providing direct bank transfers and institutional credit support.",
    results: [
      {
        name: "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)",
        category: "Farmers",
        department: "Ministry of Agriculture & Farmers Welfare",
        benefit: "₹6,000/year in 3 equal ₹2,000 DBT installments",
        compatibility: "Eligible",
        reason:
          "Matches Farmer occupation nationwide for families with cultivable landholding records.",
      },
      {
        name: "Kisan Credit Card (KCC)",
        category: "Farmers",
        department: "Participating Commercial & Rural Banks",
        benefit: "Revolving agricultural credit up to bank-assessed limit",
        compatibility: "Eligible",
        reason:
          "Available to owner-cultivators, tenant farmers, and sharecroppers through participating banks.",
      },
    ],
  },
  {
    id: "urban-housing",
    label: "Urban Housing",
    query:
      "Looking for urban housing subsidy for a low-income household without a pucca house.",
    summary:
      "Matched central urban housing schemes evaluated by household income tier and property ownership rules.",
    results: [
      {
        name: "Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0)",
        category: "Housing",
        department: "Ministry of Housing and Urban Affairs",
        benefit: "Up to ₹2,50,000 BLC assistance for EWS households",
        compatibility: "Potentially Eligible",
        reason:
          "Covers urban EWS/LIG/MIG households up to ₹9,00,000/year with no existing pucca house.",
      },
      {
        name: "Pradhan Mantri Awas Yojana (PMAY)",
        category: "Housing",
        department: "Ministry of Housing and Urban Affairs",
        benefit: "Interest subsidy up to ₹2,67,000 on home loans",
        compatibility: "Eligible",
        reason:
          "Credit-linked interest subsidy for first-time eligible homebuyers.",
      },
    ],
  },
];

function DiscoveryShowcase() {
  const [selectedId, setSelectedId] = useState(DISCOVERY_SCENARIOS[0].id);
  const active =
    DISCOVERY_SCENARIOS.find((s) => s.id === selectedId) || DISCOVERY_SCENARIOS[0];

  return (
    <Section>
      <Container>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.95fr_1.15fr] lg:gap-14">
          {/* Narrative */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-start gap-5"
          >
            <Badge variant="soft">
              <ClaimItAiIcon className="h-3.5 w-3.5" />
              AI-Powered Scheme Discovery
            </Badge>

            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Describe your situation in plain language
            </h2>

            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Instead of guessing official scheme names or browsing dozens of
              ministries, type what you need. ClaimIt combines natural-language
              search with structured filters and your saved profile.
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {DISCOVERY_SCENARIOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                    selectedId === item.id
                      ? "border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-600/15 dark:text-brand-300"
                      : "border-gray-200 bg-white text-gray-600 hover:border-brand-300 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5]"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button as={Link} to="/discover" variant="secondary" className="mt-1">
              Try Scheme Discovery
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>

          {/* Realistic Product UI Preview */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
          >
            <Card className="overflow-hidden p-0 shadow-card dark:shadow-card-dark">
              {/* Top window bar */}
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink dark:text-white">
                  <ClaimItAiIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                  ClaimIt AI Discovery
                </span>
                <span className="tabular-mono text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                  /discover
                </span>
              </div>

              <div className="flex flex-col gap-5 p-5 sm:p-6">
                {/* Search query box */}
                <div className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-25/50 px-4 py-3 dark:border-brand-600/30 dark:bg-brand-600/[0.08]">
                  <Search className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
                  <p className="text-sm font-medium leading-snug text-ink dark:text-white">
                    &ldquo;{active.query}&rdquo;
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                  {active.summary}
                </p>

                {/* Result Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {active.results.map((scheme) => (
                    <div
                      key={scheme.name}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/50 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" size="sm">
                            {scheme.category}
                          </Badge>
                          <Badge
                            variant={scheme.compatibility === "Eligible" ? "solid" : "soft"}
                            size="sm"
                          >
                            {scheme.compatibility === "Eligible" ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <Info className="h-3 w-3" />
                            )}
                            {scheme.compatibility}
                          </Badge>
                        </div>

                        <h3 className="font-display line-clamp-2 text-sm font-semibold text-ink dark:text-white">
                          {scheme.name}
                        </h3>

                        <span className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{scheme.department}</span>
                        </span>

                        <div className="rounded-lg border border-gray-100 bg-white px-3 py-2 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
                          <span className="block text-[10px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
                            Benefit
                          </span>
                          <span className="line-clamp-2 text-xs font-semibold text-ink dark:text-white">
                            {scheme.benefit}
                          </span>
                        </div>

                        <p className="line-clamp-3 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                          {scheme.reason}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      </Container>
    </Section>
  );
}

export { DiscoveryShowcase };

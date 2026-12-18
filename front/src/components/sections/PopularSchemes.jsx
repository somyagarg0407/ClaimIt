import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  GraduationCap,
  HandCoins,
  Home,
  ShieldPlus,
  Wheat,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SchemeCard } from "@/components/shared/SchemeCard";

const POPULAR_SCHEMES = [
  {
    icon: Wheat,
    name: "PM Kisan Samman Nidhi",
    category: "Farmers",
    department: "Ministry of Agriculture & Farmers Welfare",
    description:
      "Direct income support transferred into bank accounts of eligible landholding farmer families.",
    benefit: "₹6,000 per year in three ₹2,000 installments",
  },
  {
    icon: ShieldPlus,
    name: "Ayushman Bharat (PM-JAY)",
    category: "Healthcare",
    department: "Ministry of Health & Family Welfare",
    description:
      "Cashless secondary and tertiary hospitalization coverage at empaneled public and private hospitals.",
    benefit: "Health cover up to ₹5,00,000 per family per year",
  },
  {
    icon: GraduationCap,
    name: "National Scholarship Scheme",
    category: "Education",
    department: "Ministry of Education",
    description:
      "Pre-matric, post-matric, and merit-based scholarships for students from eligible income households.",
    benefit: "₹10,000 to ₹1,25,000 per annum",
  },
  {
    icon: Briefcase,
    name: "Pradhan Mantri Mudra Yojana",
    category: "Business",
    department: "Ministry of Finance",
    description:
      "Collateral-free institutional credit for non-farm micro and small enterprises across three tiers.",
    benefit: "Collateral-free loans up to ₹20,00,000",
  },
  {
    icon: HandCoins,
    name: "Atal Pension Yojana",
    category: "Senior Citizens",
    department: "Ministry of Finance",
    description:
      "Contribution-based retirement pension scheme guaranteeing fixed monthly payouts from age 60.",
    benefit: "Guaranteed monthly pension of ₹1,000 to ₹5,000",
  },
  {
    icon: Home,
    name: "Pradhan Mantri Awas Yojana",
    category: "Housing",
    department: "Ministry of Housing & Urban Affairs",
    description:
      "Interest subsidy and construction assistance helping eligible families build or purchase a home.",
    benefit: "Interest subsidy up to ₹2,67,000 on home loans",
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1], delay },
  }),
};

function PopularSchemes() {
  return (
    <Section className="border-t border-ivory-border bg-brand-25/45 dark:border-white/[0.06] dark:bg-brand-600/[0.03]">
      <Container>
        <div className="mb-14 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
          <div className="flex max-w-xl flex-col gap-4">
            <Badge variant="outline">Featured Schemes</Badge>
            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Explore widely used central &amp; state programs
            </h2>
            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Browse verified schemes in our catalog with structured benefits,
              clear eligibility conditions, and official portal links.
            </p>
          </div>
          <Button as={Link} to="/discover" variant="secondary" className="shrink-0">
            View all schemes
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR_SCHEMES.map((scheme, i) => (
            <motion.div
              key={scheme.name}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.2 }}
              variants={fadeUp}
              custom={i * 0.05}
              className="h-full"
            >
              <Link
                to={`/discover`}
                className="block h-full rounded-2xl focus-visible:outline-none"
              >
                <SchemeCard {...scheme} />
              </Link>
            </motion.div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

export { PopularSchemes };

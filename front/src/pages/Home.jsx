import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Hero } from "@/components/sections/Hero";
import { ProductIntro } from "@/components/sections/ProductIntro";
import { DiscoveryShowcase } from "@/components/sections/DiscoveryShowcase";
import { EligibilityShowcase } from "@/components/sections/EligibilityShowcase";
import { TrackingShowcase } from "@/components/sections/TrackingShowcase";
import { AskAiShowcase } from "@/components/sections/AskAiShowcase";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { PopularSchemes } from "@/components/sections/PopularSchemes";
import { TrustTransparency } from "@/components/sections/TrustTransparency";
import { usePageTitle } from "@/lib/usePageTitle";

function Home() {
  const location = useLocation();
  usePageTitle("Home");

  // Supports legacy /#how-it-works anchor links smoothly.
  useEffect(() => {
    if (location.hash !== "#how-it-works") return;
    const target = document.getElementById("how-it-works");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash]);

  return (
    <>
      <Hero />
      <ProductIntro />
      <DiscoveryShowcase />
      <EligibilityShowcase />
      <TrackingShowcase />
      <AskAiShowcase />
      <HowItWorks />
      <PopularSchemes />
      <TrustTransparency />
    </>
  );
}

export default Home;

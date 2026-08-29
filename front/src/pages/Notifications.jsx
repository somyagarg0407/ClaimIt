import { Bell, CheckCheck } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { AccountTabs } from "@/components/shared/AccountTabs";
import { EmptyState } from "@/components/shared/EmptyState";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useEffect } from "react";

function Notifications() {
  usePageTitle("Notifications");
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/login");
    }
  }, [isAuthenticated, navigate]);

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <Bell className="h-3.5 w-3.5" />
            Stay Updated
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Notifications
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            New matches, claim updates, and reminders — all in one place.
          </p>
        </div>

        <AccountTabs />

        <EmptyState
          icon={CheckCheck}
          title="No new notifications"
          description="You're all caught up! New scheme matches, claim updates, and reminders will show up here."
        />
      </Container>
    </Section>
  );
}

export default Notifications;

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Lock,
  Mail,
  Send,
  Settings as SettingsIcon,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { AccountTabs } from "@/components/shared/AccountTabs";
import { FormSection } from "@/components/shared/FormSection";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import {
  DEFAULT_PREFERENCES,
  PREFERENCE_ROWS,
} from "@/lib/notifications";

const LANGUAGE_OPTIONS = [
  "English",
  "Hindi",
  "Tamil",
  "Telugu",
  "Bengali",
  "Marathi",
  "Gujarati",
  "Kannada",
  "Malayalam",
  "Punjabi",
];

function Settings() {
  usePageTitle("Settings");
  const { token, user, refreshUser } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  const [email, setEmail] = useState(user?.email || "");
  const [emailVerified, setEmailVerified] = useState(Boolean(user?.emailVerified));
  const [language, setLanguage] = useState(user?.language || "English");
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadPreferences() {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        setError("");
        const data = await apiRequest("/users/preferences", {
          headers: { Authorization: `Bearer ${token}` },
        });
        setEmail(data.email || user?.email || "");
        setEmailVerified(Boolean(data.emailVerified));
        setLanguage(data.language || "English");
        setPreferences(data.notificationPreferences || DEFAULT_PREFERENCES);
      } catch (err) {
        setError(err.message || "Could not load notification settings.");
      } finally {
        setLoading(false);
      }
    }

    loadPreferences();
  }, [token, user?.email]);

  function toggleChannel(prefKey, channel, checked) {
    setPreferences((prev) => ({
      ...prev,
      [prefKey]: {
        ...(prev[prefKey] || { inApp: true, email: true }),
        [channel]: checked,
      },
    }));
    setSavedAt(null);
  }

  async function handleSave() {
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const data = await apiRequest("/users/preferences", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          language,
          notificationPreferences: preferences,
        }),
      });

      setPreferences(data.notificationPreferences || preferences);
      setLanguage(data.language || language);
      setSavedAt(new Date());
      await refreshUser();
      toast.success(
        "Preferences saved",
        "Your notification channels have been updated."
      );
    } catch (err) {
      setError(err.message || "Failed to save settings.");
      toast.error("Could not save settings", err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleResendVerification() {
    if (!token) return;
    setResendingVerification(true);
    try {
      const data = await apiRequest("/auth/resend-verification", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data.emailVerified) {
        setEmailVerified(true);
        await refreshUser();
      }
      toast.success("Verification email", data.message);
    } catch (err) {
      toast.error(
        "Verification email not sent",
        err.message || "Please check server email configuration."
      );
    } finally {
      setResendingVerification(false);
    }
  }

  if (loading) {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex min-h-[360px] items-center justify-center">
          <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">
            Loading your settings…
          </p>
        </Container>
      </Section>
    );
  }

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <SettingsIcon className="h-3.5 w-3.5" />
            Account Settings
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Settings
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Manage your account, notification channels, and language preferences.
          </p>
        </div>

        <AccountTabs />

        {error && (
          <div
            role="alert"
            className="mx-auto w-full max-w-3xl rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-ink dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col gap-6">
          {/* Account & Email Verification */}
          <FormSection
            title="Account & Email Verification"
            description="Application emails are sent only to your verified registered email address."
          >
            <div className="flex flex-col gap-3 rounded-xl border border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 text-gray-400" strokeWidth={2} />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink dark:text-white">
                      {email || "No email set"}
                    </span>
                    {emailVerified ? (
                      <Badge variant="soft" size="sm">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline" size="sm">
                        <AlertCircle className="h-3 w-3" />
                        Not Verified
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                    {emailVerified
                      ? "Your email address is verified and eligible to receive enabled email notifications."
                      : "Verify your email address before ClaimIt can send application reminders by email."}
                  </span>
                </div>
              </div>

              {!emailVerified && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={resendingVerification}
                  onClick={handleResendVerification}
                  className="shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  {resendingVerification
                    ? "Sending..."
                    : "Send Verification Email"}
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-gray-100 px-4 py-3.5 dark:border-white/[0.06]">
              <div className="flex items-center gap-3">
                <Lock className="h-4 w-4 text-gray-400" strokeWidth={2} />
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-ink dark:text-white">
                    Password
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                    Protected with bcrypt encryption
                  </span>
                </div>
              </div>
              <Button variant="outline" size="sm" disabled>
                Managed on Login
              </Button>
            </div>
          </FormSection>

          {/* Notification Channel Preferences */}
          <FormSection
            title="Notification Preferences"
            description="Choose whether you want In-App and Email notifications for each activity type."
          >
            <div className="overflow-hidden rounded-xl border border-gray-100 dark:border-white/[0.06]">
              <div className="hidden grid-cols-[1fr_100px_100px] items-center gap-4 border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-gray-500 sm:grid dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-[#8A8A8A]">
                <span>Notification Type</span>
                <span className="flex items-center justify-center gap-1.5">
                  <Bell className="h-3.5 w-3.5" />
                  In-App
                </span>
                <span className="flex items-center justify-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </span>
              </div>

              <div className="divide-y divide-gray-100 dark:divide-white/[0.06]">
                {PREFERENCE_ROWS.map((row) => {
                  const current = preferences[row.key] || {
                    inApp: true,
                    email: false,
                  };

                  return (
                    <div
                      key={row.key}
                      className="flex flex-col gap-3 px-4 py-4 sm:grid sm:grid-cols-[1fr_100px_100px] sm:items-center sm:gap-4"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium text-ink dark:text-white">
                          {row.label}
                        </span>
                        <span className="text-xs leading-relaxed text-gray-500 dark:text-[#8A8A8A]">
                          {row.description}
                        </span>
                      </div>

                      <div className="flex items-center justify-between sm:justify-center">
                        <span className="text-xs font-medium text-gray-500 sm:hidden dark:text-[#8A8A8A]">
                          In-App
                        </span>
                        <Switch
                          name={`${row.key}-inApp`}
                          aria-label={`${row.label} in-app notifications`}
                          checked={Boolean(current.inApp)}
                          onChange={(e) =>
                            toggleChannel(row.key, "inApp", e.target.checked)
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between sm:justify-center">
                        <span className="text-xs font-medium text-gray-500 sm:hidden dark:text-[#8A8A8A]">
                          Email
                        </span>
                        <Switch
                          name={`${row.key}-email`}
                          aria-label={`${row.label} email notifications`}
                          checked={Boolean(current.email)}
                          onChange={(e) =>
                            toggleChannel(row.key, "email", e.target.checked)
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </FormSection>

          {/* Language Preference */}
          <FormSection
            title="Language"
            description="Your preferred language across ClaimIt."
          >
            <Select
              label="Preferred Language"
              name="language"
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setSavedAt(null);
              }}
              options={LANGUAGE_OPTIONS}
            />
          </FormSection>

          <div className="flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
            {savedAt && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-400">
                <Check className="h-4 w-4" strokeWidth={2} />
                Saved
              </span>
            )}
            <Button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="w-full sm:w-auto"
            >
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default Settings;

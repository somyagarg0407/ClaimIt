import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Lock,
  Mail,
  Send,
  Settings as SettingsIcon,
  Trash2,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { SocialLoginButton } from "@/components/shared/SocialLoginButton";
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
  const navigate = useNavigate();
  const { token, user, refreshUser, logout } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteGoogleCredential, setDeleteGoogleCredential] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");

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
              <div className="flex min-w-0 items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" strokeWidth={2} />
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all text-sm font-medium text-ink dark:text-white">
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

            <div className="flex flex-col gap-3 rounded-xl border border-gray-100 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 dark:border-white/[0.06]">
              <div className="flex min-w-0 items-center gap-3">
                <Lock className="h-4 w-4 shrink-0 text-gray-400" strokeWidth={2} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-ink dark:text-white">
                    Password
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                    Protected with bcrypt encryption
                  </span>
                </div>
              </div>
              <Button variant="outline" size="sm" disabled className="self-start sm:self-auto shrink-0">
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

          {/* Danger Zone: Permanent Account Deletion */}
          <FormSection
            title="Danger Zone"
            description="Permanently delete your ClaimIt account and all associated records."
          >
            <div className="flex flex-col gap-3 rounded-xl border border-red-200/80 bg-red-50/40 px-4 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/40 dark:bg-red-950/15">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold text-ink dark:text-white">
                  Delete Account
                </span>
                <span className="text-xs leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                  Deletes your profile, saved schemes, tracked claims, notifications, and chat history permanently.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDeletePassword("");
                  setDeleteGoogleCredential("");
                  setDeleteAccountError("");
                  setDeleteAccountOpen(true);
                }}
                className="shrink-0 self-start border-red-300 text-red-700 hover:bg-red-50 sm:self-auto dark:border-red-800/60 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Account
              </Button>
            </div>
          </FormSection>
        </div>
      </Container>

      <ConfirmDialog
        open={deleteAccountOpen}
        onClose={() => {
          setDeleteGoogleCredential("");
          setDeleteAccountError("");
          setDeleteAccountOpen(false);
        }}
        onConfirm={async () => {
          setDeletingAccount(true);
          setDeleteAccountError("");
          try {
            await apiRequest("/users/me", {
              method: "DELETE",
              headers: { Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                confirmText: "DELETE",
                password: deletePassword,
                googleCredential: deleteGoogleCredential,
              }),
            });
            setDeleteAccountOpen(false);
            logout({ skipServerRevoke: true });
            toast.info("Account deleted", "Your ClaimIt account has been permanently removed.");
            navigate("/", { replace: true });
          } catch (err) {
            if (user?.hasPassword === false) {
              setDeleteGoogleCredential("");
            }
            setDeleteAccountError(
              err.message || "Could not verify deletion request. Please try again."
            );
          } finally {
            setDeletingAccount(false);
          }
        }}
        title="Permanently delete your account?"
        description="This action cannot be undone. All of your ClaimIt data—including profile details, saved schemes, tracked claims, notifications, and AI chats—will be permanently deleted."
        itemLabel={email || user?.email}
        confirmLabel="Delete Account Permanently"
        loadingLabel="Deleting Account..."
        loading={deletingAccount}
        error={deleteAccountError}
        requireTypedText="DELETE"
        confirmDisabled={
          user?.hasPassword === false
            ? !deleteGoogleCredential
            : !deletePassword
        }
        variant="destructive"
      >
        {user?.hasPassword === false ? (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-gray-600 dark:text-[#B5B5B5]">
              Re-authenticate with your Google account
            </span>
            {deleteGoogleCredential ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-xs font-semibold text-brand-800 dark:border-brand-500/30 dark:bg-brand-600/15 dark:text-brand-300">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Fresh Google verification complete
                </span>
                <button
                  type="button"
                  onClick={() => setDeleteGoogleCredential("")}
                  disabled={deletingAccount}
                  className="text-brand-700 underline dark:text-brand-300"
                >
                  Change
                </button>
              </div>
            ) : (
              <SocialLoginButton
                provider="google"
                label="Confirm with Google"
                loading={false}
                disabled={deletingAccount}
                onCredential={(cred) => {
                  setDeleteGoogleCredential(cred);
                  setDeleteAccountError("");
                }}
                onError={(msg) =>
                  setDeleteAccountError(
                    msg || "Google verification failed. Please try again."
                  )
                }
              />
            )}
          </div>
        ) : (
          <PasswordInput
            label="Re-enter your current password"
            name="deleteAccountPassword"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            disabled={deletingAccount}
          />
        )}
      </ConfirmDialog>
    </Section>
  );
}

export default Settings;

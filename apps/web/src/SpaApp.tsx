import { useCallback, useEffect, useState } from 'react';
import { NoticeBar, useCurrentUser, useSpaLanguage } from '@rexezuge/web';
import { LocalizedCurrentUserGate } from '@rexezuge/web/i18n';
import type { ActiveView, CurrentUser } from './types';
import { Header } from './components/layout/Header';
import { SpaViewRouter } from './components/layout/SpaViewRouter';
import { ConfirmDeleteModal } from './components/modals/ConfirmDeleteModal';
import { AuditLogsModal } from './components/modals/AuditLogsModal';
import { IntegrationDeliveryLogsModal } from './components/modals/IntegrationDeliveryLogsModal';
import { NoticeContext } from './contexts/NoticeContext';
import { UserContext } from './contexts/UserContext';
import { MailboxCallbacksContext } from './contexts/MailboxCallbacksContext';
import { useNotice } from './hooks/useNotice';
import { useMailboxes } from './hooks/useMailboxes';
import { useContextAudit } from './hooks/useContextAudit';
import { useActions } from './hooks/useActions';
import { useAuditLogs } from './hooks/useAuditLogs';
import { useAnalytics } from './hooks/useAnalytics';
import { useProcessing } from './hooks/useProcessing';
import { useActivity } from './hooks/useActivity';
import { useChat } from './hooks/useChat';
import { getUrlParam, useSyncedUrl } from './hooks/useSyncedUrl';
import { useMailboxCallbacksValue } from './hooks/useMailboxCallbacksValue';
import { spaI18n } from './i18n';
import { currentUserClient, updatePreferredLanguage } from './services/userService';
import type { ApplicationContextDocumentStatus, EmailActionStatus } from './types';

// Read URL params synchronously before first render so useState initializers can use them
const initialView = getUrlParam('view', 'mailboxes') as ActiveView;
const initialAppId = getUrlParam('appId', '');
const initialStatus = getUrlParam('status', '');
const initialActionId = getUrlParam('actionId', '');
const initialLogDocId = getUrlParam('logDocId', '');

/**
 * Screen-reader prefixes for the transient notice banner, keyed by kind.
 *
 * Passed in rather than defaulted because the label is user-facing text and this
 * repo's user-facing text is translated: `NoticeBar` cannot invent an English
 * string for a locale it does not know about. These are the two kinds the hook
 * produces, so no other keys are needed — adding a kind makes this a type error
 * rather than a silently unlabelled announcement.
 */
const NOTICE_STATUS_LABELS = { success: 'Success', error: 'Error' } as const;

export default function SpaApp() {
  const [activeView, setActiveView] = useState<ActiveView>(initialView);
  const [isBusy, setIsBusy] = useState(false);

  const { notice, showNotice } = useNotice();
  const session = useCurrentUser<CurrentUser>(currentUserClient);
  // A language change returns the updated account; it replaces the loaded one
  // rather than re-fetching, so the shell does not flash its loading state.
  const [updatedUser, setUser] = useState<CurrentUser | null>(null);
  const user = updatedUser ?? session.user;
  const authorized = user !== null;
  const {
    language,
    status: languageStatus,
    pending: languagePending,
    changeLanguage,
  } = useSpaLanguage({
    preferred: user?.preferredLanguage,
    supported: spaI18n.supported,
    storageKey: spaI18n.storageKey,
    runtime: spaI18n,
    persist: async (tag: string): Promise<void> => {
      setUser(await updatePreferredLanguage(tag));
    },
  });

  useEffect(() => {
    if (languageStatus === 'error') showNotice('error', 'Unable To Load Language.');
  }, [languageStatus, showNotice]);

  const handleLanguageChange = useCallback(
    (tag: string) => {
      void changeLanguage(tag).then((saved) => {
        if (!saved) showNotice('error', 'Unable To Save Language.');
      });
    },
    [changeLanguage, showNotice],
  );
  const auditLogs = useAuditLogs({ showNotice });

  const contextAudit = useContextAudit({ showNotice });
  const actions = useActions({ setIsBusy, showNotice });
  const analytics = useAnalytics({ showNotice });
  const processing = useProcessing({ showNotice });
  const activity = useActivity({ showNotice });
  const chat = useChat({ showNotice });

  const mailboxes = useMailboxes({
    setIsBusy,
    showNotice,
    onContextChanged: () => {
      void contextAudit.loadContextAudit();
    },
  });

  // Seed URL-provided values into their domains once on mount
  useEffect(() => {
    if (initialView === 'context' && initialAppId) contextAudit.setAuditApplicationId(initialAppId);
    if (initialView === 'context' && initialStatus) contextAudit.setAuditStatus(initialStatus as ApplicationContextDocumentStatus);
    if (initialView === 'actions' && initialAppId) actions.setActionApplicationId(initialAppId);
    if (initialView === 'actions' && initialStatus) actions.setActionStatus(initialStatus as EmailActionStatus);
    if (initialView === 'actions' && initialActionId) actions.setSelectedActionId(initialActionId);
    if (initialView === 'mailboxes' && initialAppId) mailboxes.setSelectedApplicationId(initialAppId);
    if (initialView === 'context' && initialLogDocId) void auditLogs.openAuditLogs(initialLogDocId);
  }, []);

  // Load applications once the user is authorized
  useEffect(() => {
    if (authorized) {
      mailboxes.loadApplications().catch(() => {});
    }
  }, [authorized]);

  // Load view-specific data when the active view becomes visible
  useEffect(() => {
    if (!authorized) return;
    switch (activeView) {
      case 'context': {
        void contextAudit.loadContextAudit();
        break;
      }
      case 'actions': {
        void actions.loadActions();
        break;
      }
      case 'analytics': {
        void analytics.loadAnalytics();
        break;
      }
      case 'processing': {
        void processing.loadProcessing();
        break;
      }
      case 'activity': {
        void activity.loadActivity();
        break;
      }
      default: {
        break;
      }
    }
  }, [activeView, authorized]);

  // Sync current state back to the URL
  const appIdByView: Record<ActiveView, string> = {
    mailboxes: mailboxes.selectedApplicationId,
    context: contextAudit.auditApplicationId,
    actions: actions.actionApplicationId,
    activity: activity.activityApplicationId,
    chat: chat.chatApplicationId,
    analytics: analytics.analyticsApplicationId,
    processing: processing.processingApplicationId,
    help: '',
  };
  const effectiveAppId = appIdByView[activeView];

  useSyncedUrl({
    view: activeView,
    appId: effectiveAppId,
    status: activeView === 'context' ? contextAudit.auditStatus : activeView === 'actions' ? actions.actionStatus : '',
    actionId: activeView === 'actions' ? actions.selectedActionId : '',
    logDocId: activeView === 'context' ? (auditLogs.auditLogDocumentId ?? '') : '',
  });

  const mailboxCallbacksValue = useMailboxCallbacksValue(mailboxes, contextAudit, isBusy, setActiveView);

  const router = (
    <SpaViewRouter
      activeView={activeView}
      mailboxes={mailboxes}
      contextAudit={contextAudit}
      actions={actions}
      analytics={analytics}
      processing={processing}
      activity={activity}
      chat={chat}
      auditLogs={auditLogs}
      isBusy={isBusy}
    />
  );

  // The kit's gate owns the pre-user states: loading, sign-in on 401/403 only, a retry screen (calling `reload`) for
  // any other failure. Its labels are the kit's, so the app keeps no locale keys for it.
  return (
    <LocalizedCurrentUserGate state={session}>
      {(sessionUser) => {
        const shellUser = user ?? sessionUser;
        return (
          <NoticeContext.Provider value={{ showNotice }}>
            <UserContext.Provider value={shellUser}>
              <div className="min-h-screen bg-[var(--color-surface-base)] text-[var(--color-text-primary)]">
                <Header
                  activeView={activeView}
                  onViewChange={setActiveView}
                  userEmail={shellUser.email}
                  aiUsage={shellUser.aiUsage}
                  language={languageStatus === 'error' ? 'unknown' : language}
                  onLanguageChange={handleLanguageChange}
                  languageDisabled={languagePending || languageStatus !== 'ready'}
                />

                {notice && <NoticeBar notice={notice} statusLabels={NOTICE_STATUS_LABELS} />}

                {activeView === 'mailboxes' ? (
                  <MailboxCallbacksContext.Provider value={mailboxCallbacksValue}>{router}</MailboxCallbacksContext.Provider>
                ) : (
                  router
                )}

                {mailboxes.confirmDelete && typeof document !== 'undefined' && (
                  <ConfirmDeleteModal
                    displayName={mailboxes.confirmDelete.displayName}
                    onConfirm={() => {
                      const { applicationId } = mailboxes.confirmDelete!;
                      mailboxes.setConfirmDelete(null);
                      void mailboxes.deleteApplication(applicationId);
                    }}
                    onCancel={() => mailboxes.setConfirmDelete(null)}
                  />
                )}

                {auditLogs.auditLogDocumentId && typeof document !== 'undefined' && (
                  <AuditLogsModal
                    logs={auditLogs.auditLogs}
                    cursor={auditLogs.auditLogsCursor}
                    loading={auditLogs.loadingAuditLogs}
                    onClose={auditLogs.closeAuditLogs}
                    onLoadMore={auditLogs.loadMoreAuditLogs}
                    onRefresh={auditLogs.refreshAuditLogs}
                  />
                )}

                {mailboxes.openDeliveryLogsIntegrationId && typeof document !== 'undefined' && (
                  <IntegrationDeliveryLogsModal
                    logs={mailboxes.deliveryLogsByIntegrationId[mailboxes.openDeliveryLogsIntegrationId] ?? []}
                    loading={mailboxes.loadingDeliveryLogs}
                    onClose={mailboxes.closeDeliveryLogs}
                  />
                )}
              </div>
            </UserContext.Provider>
          </NoticeContext.Provider>
        );
      }}
    </LocalizedCurrentUserGate>
  );
}

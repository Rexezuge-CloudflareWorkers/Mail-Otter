import { useTranslation } from 'react-i18next';
import { Button, Unauthorized } from '@rexezuge/web';
import type { UseCurrentUserResult } from '@rexezuge/web';
import type { CurrentUser } from '../../types';

type SessionError = UseCurrentUserResult<CurrentUser>['error'];

interface SessionGateProps {
  loading: boolean;
  error: SessionError;
  onRetry: () => void;
}

/**
 * Whether a `/user/me` failure means "not signed in".
 *
 * Only 401 and 403 do. A 5xx or a dropped connection means we could not find
 * out, and showing the sign-in prompt for those sent a signed-in operator to
 * Cloudflare Access for nothing — the bug the kit's `useCurrentUser` exists to
 * fix, which this shell re-introduced by treating every failure as `authorized
 * === false`.
 */
function isUnauthorizedError(error: SessionError): boolean {
  return error !== null && (error.status === 401 || error.status === 403);
}

/**
 * What the shell renders before it has a user: a spinner while the request is
 * in flight, the sign-in prompt for 401/403, and a retryable error otherwise.
 */
function SessionGate({ loading, error, onRetry }: Readonly<SessionGateProps>) {
  const { t } = useTranslation();

  if (loading || error === null) {
    return (
      <div className="min-h-screen bg-[var(--color-surface-base)] flex items-center justify-center">
        <div className="h-10 w-10 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (isUnauthorizedError(error)) {
    return (
      <Unauthorized
        title={t('unauthorized.title', 'Access Required')}
        message={t('unauthorized.message', 'You Must Authenticate To Access This Application.')}
        actionLabel={t('unauthorized.action', 'Authenticate with Cloudflare Zero Trust')}
      />
    );
  }

  return (
    <div
      role="alert"
      className="min-h-screen bg-[var(--color-surface-base)] flex flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h1 className="text-xl font-semibold text-[var(--color-text-primary)]">{t('sessionError.title', 'Unable To Load Your Account')}</h1>
      <p className="text-sm text-[var(--color-text-secondary)]">
        {t('sessionError.message', 'We Could Not Check Your Session. Please Try Again.')}
      </p>
      <Button onClick={onRetry}>{t('common.retry', 'Retry')}</Button>
    </div>
  );
}

export { SessionGate, isUnauthorizedError };

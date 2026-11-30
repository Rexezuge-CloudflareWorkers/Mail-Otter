import { EmailEventsDispatcher } from '@rexezuge/runtime';
import type { WorkflowBindingLike } from '@rexezuge/runtime';
import type { EmailQueueMessage } from '@mail-otter/shared/model';
import { logTokenAdjacentError } from '@mail-otter/shared/utils';

/**
 * Queue to Workflow fan-out for provider webhook events.
 *
 * Deterministic instance ids (`emw_` + sha256(queue:messageId), 60 hex chars),
 * the batch-then-per-message dispatch and the strict "workflow/instance already
 * exists" duplicate matcher are the kit's `EmailEventsDispatcher`; this class
 * names the binding.
 */
class EmailEventsDispatcherWorker extends EmailEventsDispatcher<EmailQueueMessage> {
  protected workflowFor(env: Env): WorkflowBindingLike<EmailQueueMessage> {
    return env.EMAIL_PROCESSING_WORKFLOW;
  }

  /**
   * Never log the caught value here.
   *
   * A queue message body *is* an email, and the failure path runs after the
   * message has been decoded, so an interpolated error can carry headers, an
   * `Authorization` value, or the message body itself.
   */
  protected override reportUnhandled(message: string): void {
    logTokenAdjacentError('error', message);
  }
}

export { EmailEventsDispatcherWorker };

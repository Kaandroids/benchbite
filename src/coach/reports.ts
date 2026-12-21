// Reports of Bite's answers (#944, ADR 0231): the user says what is wrong with one, and why in their
// own words if they like. Row level security takes only Bite's answers in the user's own chats.
import { useMutation } from '@tanstack/react-query';

import { Constants, type Database } from '@/lib/database.types';
import { isDbError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type ReportReason = Database['public']['Enums']['coach_answer_report_reason'];

/** The reasons to choose from, in the order the sheet lists them. */
export const REPORT_REASONS: readonly ReportReason[] =
  Constants.public.Enums.coach_answer_report_reason;

/** The longest note a report keeps, as `coach_answer_reports.note` does. */
export const MAX_REPORT_NOTE = 1000;

export type AnswerReport = {
  /** The stored id of Bite's answer. */
  messageId: number;
  reason: ReportReason;
  note: string;
};

/** Sends a report of an answer; one reported before, as from another device, counts as sent. */
export function useReportAnswer() {
  return useMutation({
    meta: { where: 'Could not report the answer' },
    mutationFn: async ({ messageId, reason, note }: AnswerReport) => {
      const text = note.trim().slice(0, MAX_REPORT_NOTE);
      const { error } = await supabase
        .from('coach_answer_reports')
        .insert({ message_id: messageId, reason, ...(text && { note: text }) });
      if (error && !isDbError(error, 'uniqueViolation')) {
        throw error;
      }
    },
  });
}

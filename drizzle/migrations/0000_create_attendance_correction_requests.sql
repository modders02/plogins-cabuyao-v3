CREATE TABLE public.attendance_correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL,
  attendance_record_id uuid NOT NULL REFERENCES public.attendance_records(id) ON DELETE RESTRICT,
  proposed_at timestamp with time zone NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid,
  reviewer_note text CHECK (reviewer_note IS NULL OR length(reviewer_note) <= 2000),
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT attendance_correction_requests_review_state_check CHECK (
    (status = 'pending' AND reviewed_by IS NULL AND reviewer_note IS NULL AND reviewed_at IS NULL)
    OR (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);

CREATE INDEX attendance_correction_requests_requester_created_idx
  ON public.attendance_correction_requests (requester_id, created_at DESC);
CREATE INDEX attendance_correction_requests_attendance_record_idx
  ON public.attendance_correction_requests (attendance_record_id);
CREATE INDEX attendance_correction_requests_status_created_idx
  ON public.attendance_correction_requests (status, created_at DESC);

GRANT SELECT, INSERT ON public.attendance_correction_requests TO authenticated;
GRANT UPDATE (status, reviewed_by, reviewer_note, reviewed_at) ON public.attendance_correction_requests TO authenticated;
GRANT ALL ON public.attendance_correction_requests TO service_role;

ALTER TABLE public.attendance_correction_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Requesters and admins can view correction requests"
  ON public.attendance_correction_requests
  FOR SELECT
  TO authenticated
  USING (
    requester_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );

CREATE POLICY "Users can request corrections to their own attendance"
  ON public.attendance_correction_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    requester_id = (select auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewer_note IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.attendance_records AS ar
      WHERE ar.id = attendance_correction_requests.attendance_record_id
        AND ar.student_id = (select auth.uid())
    )
  );

CREATE POLICY "Admins can review pending correction requests"
  ON public.attendance_correction_requests
  FOR UPDATE
  TO authenticated
  USING (
    status = 'pending'
    AND (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  )
  WITH CHECK (
    status IN ('approved', 'rejected')
    AND reviewed_by = (select auth.uid())
    AND reviewed_at IS NOT NULL
    AND (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );
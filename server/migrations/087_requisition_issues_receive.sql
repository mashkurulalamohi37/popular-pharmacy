-- Requisition issue (supplier store) and receive (requesting store) workflow.
-- Semantics (pharmacy): requisition_from_store_uuid = requesting store (Issue To / indent from).
--                       requisition_to_store_uuid   = fulfilling store (Issue By / supplies).
-- requisition_status: 0 draft, 1 submitted, 3 issued (awaiting receive), 2 received.

CREATE TABLE IF NOT EXISTS public.requisition_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_pk_no bigint NOT NULL REFERENCES public.edih_requisition_master(requisition_pk_no) ON DELETE CASCADE,
  issue_number text NOT NULL,
  issue_date date NOT NULL DEFAULT (CURRENT_DATE),
  issuing_location_id uuid NOT NULL REFERENCES public.locations(id),
  requesting_location_id uuid NOT NULL REFERENCES public.locations(id),
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT requisition_issues_number_uniq UNIQUE (issue_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_requisition_issues_one_per_req
  ON public.requisition_issues (requisition_pk_no);

CREATE INDEX IF NOT EXISTS idx_requisition_issues_issuing_loc
  ON public.requisition_issues (issuing_location_id);

CREATE TABLE IF NOT EXISTS public.requisition_issue_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.requisition_issues(id) ON DELETE CASCADE,
  requisitiondtl_pk_no bigint NOT NULL REFERENCES public.edih_requisition_details(requisitiondtl_pk_no),
  medicine_id uuid NULL REFERENCES public.medicines(id),
  batch_id text NOT NULL,
  issue_qty double precision NOT NULL CHECK (issue_qty > 0),
  received_qty double precision NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  CONSTRAINT requisition_issue_lines_recv_lte_issue CHECK (received_qty <= issue_qty)
);

CREATE INDEX IF NOT EXISTS idx_requisition_issue_lines_issue
  ON public.requisition_issue_lines (issue_id);

CREATE INDEX IF NOT EXISTS idx_requisition_issue_lines_reqdtl
  ON public.requisition_issue_lines (requisitiondtl_pk_no);

COMMENT ON TABLE public.requisition_issues IS
  'Store-to-store issue against a submitted requisition; stock leaves issuing_location_id.';
COMMENT ON TABLE public.requisition_issue_lines IS
  'FIFO batch slices for an issue; receive credits requesting store by batch_id metadata.';

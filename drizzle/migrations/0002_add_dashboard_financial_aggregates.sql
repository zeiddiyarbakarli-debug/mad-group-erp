CREATE VIEW public.dashboard_cash_flow WITH (security_invoker = true) AS
SELECT date_trunc('month', transaction_date)::date AS month, currency, direction, SUM(amount) AS total
FROM public.ledger_entries
GROUP BY date_trunc('month', transaction_date)::date, currency, direction;
CREATE INDEX idx_change_orders_requested_by ON public.change_orders(requested_by);
CREATE INDEX idx_change_orders_decided_by ON public.change_orders(decided_by);
CREATE INDEX idx_contractor_extracts_contractor ON public.contractor_extracts(contractor_id);
CREATE INDEX idx_contractor_extracts_project ON public.contractor_extracts(project_id);
CREATE INDEX idx_contractor_extracts_unit ON public.contractor_extracts(unit_id);
CREATE INDEX idx_extract_items_extract ON public.contractor_extract_items(extract_id);
CREATE INDEX idx_extract_items_task ON public.contractor_extract_items(task_id);
CREATE INDEX idx_ledger_project ON public.ledger_entries(project_id);
CREATE INDEX idx_ledger_unit ON public.ledger_entries(unit_id);
CREATE INDEX idx_ledger_recorded_by ON public.ledger_entries(recorded_by);
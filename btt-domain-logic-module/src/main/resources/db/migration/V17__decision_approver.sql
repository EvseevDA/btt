ALTER TABLE decision ADD COLUMN approver_id uuid REFERENCES "user" (id);

-- У завершённых решений фиксируем сотрудника, который их согласовал.
UPDATE decision
SET approver_id = approved_by_id
WHERE approved_by_id IS NOT NULL;

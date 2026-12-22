-- Development database only. Gives each test account its role from its address; safe to run again.
-- Create the users first (Authentication > Users > Add user), for example admin@dev.example.
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, m.role::public.app_role
FROM auth.users u
JOIN (VALUES ('admin@dev.example','super_admin'), ('accountant@dev.example','accountant'),
             ('supervisor@dev.example','engineering_supervisor'), ('engineer@dev.example','site_engineer'),
             ('contractor@dev.example','contractor'), ('craftsman@dev.example','craftsman'),
             ('client@dev.example','client')) AS m(email, role) ON lower(u.email) = m.email
WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id);

-- The client owns the first sample unit; the contractor has the sample task.
INSERT INTO public.unit_clients (unit_id, client_id)
SELECT 'de000000-0000-4000-8000-000000000011', id FROM auth.users WHERE lower(email) = 'client@dev.example'
ON CONFLICT DO NOTHING;
UPDATE public.tasks SET assignee_id = (SELECT id FROM auth.users WHERE lower(email) = 'contractor@dev.example')
WHERE id = 'de000000-0000-4000-8000-000000000031' AND assignee_id IS NULL;

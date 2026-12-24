-- A request that failed only because of a passing fault may run again, with a fresh time to answer it.
GRANT UPDATE (expires_at) ON proposals TO app_worker;

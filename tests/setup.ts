// Set required env vars before any module is loaded
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/vouchr_test';
process.env.VOUCHR_CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
process.env.JWT_SECRET = 'test-jwt-secret-for-testing-only';

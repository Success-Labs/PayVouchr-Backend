# Contributing to PayVouchr Backend

Thanks for your interest in contributing!

## Getting Started

1. Fork the repository and clone your fork.
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env` and fill in the required values.
4. Run migrations: `npm run migrate`
5. Start the dev server: `npm run dev`

## Workflow

1. Create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature
   ```
2. Make your changes. Keep commits focused and atomic.
3. Add or update tests for any changed behaviour.
4. Ensure all checks pass before opening a PR:
   ```bash
   npm test
   npx tsc --noEmit
   ```
5. Open a pull request against `main` with a clear description of what changed and why.

## Code Style

- TypeScript strict mode is enabled — no `any` unless unavoidable.
- Follow the existing file and folder structure (`controllers`, `services`, `routes`, etc.).
- Use the Winston logger (`src/utils/logger.ts`) instead of `console.log`.
- Keep route handlers thin; business logic belongs in services.

## Tests

- Tests live in `tests/` and use Jest + Supertest.
- Mock all external dependencies (DB, Twilio, SMTP, Soroban RPC) — no real network calls in tests.
- Run with coverage: `npm run test:coverage`

## Pull Request Guidelines

- PR titles should be concise (under 70 characters).
- Reference any related issues in the PR description.
- One logical change per PR — avoid bundling unrelated fixes.
- A maintainer will review within a few business days.

## Reporting Issues

Open a GitHub issue with:
- A clear description of the problem.
- Steps to reproduce.
- Expected vs actual behaviour.
- Relevant logs or error messages.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).

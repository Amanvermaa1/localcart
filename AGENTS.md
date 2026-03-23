# LocalCart Project Conventions

## Commands

```bash
# Install all dependencies
npm install

# Run database migrations
npm run db:migrate

# Seed sample data
npm run db:seed

# Start development (both frontend + backend)
npm run dev

# Run only backend
npm run dev:backend

# Run only frontend
npm run dev:frontend
```

## Tech Stack

- **Frontend:** React 18, Vite, vanilla CSS
- **Backend:** Node.js, Express, ES Modules
- **Database:** PostgreSQL

## API Conventions

- Base URL: `/api/v1`
- JSON responses with proper status codes
- Error format: `{ error: "message" }`

## Database

- UUID primary keys
- Timestamps with `created_at` and `last_updated`
- Spatial queries using Haversine formula for distance

## File Organization

- Backend: `backend/src/` with `db/`, `services/`, `routes/` subdirs
- Frontend: `frontend/src/` with component-based structure

## Testing

Run backend tests:
```bash
npm test --workspace=backend
```

## Linting

```bash
# Will be added
npm run lint
```

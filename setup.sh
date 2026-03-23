#!/bin/bash

echo "Setting up LocalCart..."

echo ""
echo "1. Installing dependencies..."
npm install

echo ""
echo "2. Creating PostgreSQL database..."
createdb localcart 2>/dev/null || echo "Database may already exist"

echo ""
echo "3. Running migrations..."
cd backend && npm run migrate
cd ..

echo ""
echo "4. Seeding sample data..."
cd backend && npm run seed
cd ..

echo ""
echo "Setup complete!"
echo ""
echo "To start the development server:"
echo "  npm run dev"
echo ""
echo "Frontend: http://localhost:3000"
echo "Backend:  http://localhost:3001"

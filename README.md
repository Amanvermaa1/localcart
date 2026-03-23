# LocalCart - Smart Savings Assistant

> Find the cheapest place to buy your grocery list nearby

A hyperlocal grocery price comparison app that helps users find the best deals in their neighborhood.

---

# 1. Problem Definition

### Core Problem

Users don't know:
- Which nearby shop has the lowest price for groceries
- Whether it's worth splitting purchases across shops
- Real-time price changes in local markets

### Target Users

**Start narrow:**
- Urban middle-class families (price-sensitive + digital)
- Students / bachelors
- Bulk buyers (hostels, PGs)

**Later:**
- Small restaurants / cloud kitchens

---

# 2. Core MVP Idea

### Version 1 (Keep it tight)

**Input:**
- User enters grocery list

**Output:**
- Price comparison across nearby stores
- Cheapest total cart

### Key Features (MVP)

- Search items (rice, milk, atta)
- Show prices from local stores
- Distance + price comparison
- Total cart optimization

---

# 3. Product Evolution Roadmap

### Phase 1: Price Comparison Tool
- Static comparison
- No checkout

### Phase 2: Smart Cart
- "Buy from Shop A + Shop B → save ₹X"

### Phase 3: Marketplace
- Place order directly
- Shops fulfill locally

### Phase 4: Hyperlocal Network
- Logistics layer (like Dunzo / Porter style)
- Real-time pricing + delivery

---

# 4. Feature Add-ons

## Must-have Add-ons
- Price history charts
- Alerts (milk price dropped)
- Substitute suggestions (cheaper brand)

## Smart Features
- AI shopping assistant: "Optimize my monthly groceries under ₹3000"
- Budget mode
- Auto-repeat orders

## Monetization Add-ons
- Sponsored listings (shops)
- Commission per order
- Subscription for bulk buyers

---

# 5. Tech Stack

### Frontend
- React + Vite (fast development)
- Mobile-first responsive design

### Backend
- Node.js + Express

### Database
- PostgreSQL (structured pricing data)

### Search
- PostgreSQL LIKE queries (start simple)

### Hosting
- Self-hosted or Supabase

---

# 6. API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/health | Health check |
| POST | /api/cart/compare | Compare prices for items |
| GET | /api/stores | List nearby stores |
| GET | /api/stores/:id | Store details |
| GET | /api/products | Search products |
| POST | /api/admin/prices | Update price |

### POST /api/cart/compare

**Request:**
```json
{
  "items": ["milk", "rice", "atta"],
  "location": { "lat": 28.6139, "lng": 77.2090 }
}
```

**Response:**
```json
{
  "stores": [
    {
      "store_id": "1",
      "store_name": "Gupta Store",
      "distance_km": 0.8,
      "total_price": 285,
      "missing_items": [],
      "last_updated": "2026-03-20T10:00:00Z"
    }
  ],
  "best_store_id": "1",
  "best_store_name": "Gupta Store",
  "savings": 40
}
```

---

# 7. Database Schema

### Users
```sql
users
- id (uuid, pk)
- phone_number
- created_at
```

### Stores
```sql
stores
- id (uuid, pk)
- name
- latitude
- longitude
- address
- created_at
```

### Products
```sql
products
- id (uuid, pk)
- name (e.g., "milk", "rice")
- category
- created_at
```

### Prices (CORE TABLE)
```sql
prices
- id (uuid, pk)
- store_id (fk → stores)
- product_id (fk → products)
- price (float)
- last_updated (timestamp)
```

### Store_Products (availability tracking)
```sql
store_products
- id
- store_id
- product_id
- is_available (boolean)
```

---

# 8. Data Strategy (The Hardest Part)

This project is **not a tech problem — it's a data problem**

### Options to get data:

#### 1. Manual onboarding (best start)
- Visit shops and collect prices manually
- Enter via simple admin panel

#### 2. Shopkeeper app
- Shops update prices via web form
- Incentive: "More visibility = more customers"

#### 3. Crowdsourcing
- Users upload bills → extract prices
- Reward system (coins/cashback)

#### 4. Scraping (for online stores)
- Blinkit / Zepto / BigBasket (careful with legality)

### Golden Rule:
> Bad data = dead product

---

# 9. Go-To-Market Strategy

### Start hyperlocal (VERY important)

Pick:
- One area (e.g., East Delhi / Noida sector)
- 5-10 shops max
- 50 products max

### Acquire shops first
- Visit local shops
- Offer: Free visibility + more customers

### Then users
- WhatsApp groups
- Local communities
- Referral incentives

---

# 10. User Flow

1. User opens app
2. Adds grocery list
3. Sees:
   - Cheapest store
   - Other nearby options
4. Click → directions OR view details

---

# 11. Screens

### Home Screen
```
--------------------------------
📍 Your Location

[ Add items (milk, rice...)  🔍 ]

Your List:
- Milk     ❌
- Rice     ❌
- Atta     ❌

-------------------------------
[ Compare Prices ]
--------------------------------
```

### Results Screen (CORE VALUE)
```
--------------------------------
🏆 Best Deal

Gupta Store
📍 0.8 km
💰 ₹285
🕒 Updated 2 hrs ago

[ View Details ]

--------------------------------

Other Stores:

Sharma Mart
₹310 | 1.2 km

Verma Store
₹325 | 0.5 km

--------------------------------
```

### Store Details
```
--------------------------------
Gupta Store
📍 0.8 km

Items:
Milk → ₹50
Rice → ₹120
Atta → ₹115

-------------------------------
[ Open in Maps ]
--------------------------------
```

---

# 12. Core Technical Challenges

### 1. Product Matching
"Sugar" ≠ "Tata Sugar 1kg"

Solution:
- Build product normalization layer
- Use fuzzy matching (later)

### 2. Price Freshness
Local shops don't update prices often

Solution:
- Timestamp prices
- Show "last updated X hours ago"

### 3. Trust
Users won't trust wrong prices

Solution:
- Confidence score
- Verified shops badge

---

# 13. Risks (Be honest)

- Shops not updating prices
- Thin margins → low monetization early
- Logistics complexity (if marketplace)
- Data freshness

---

# 14. Strategic Insight

Your real product is NOT:
> "grocery comparison"

Your real product is:
> **"Local price intelligence system"**

---

# Quick Start

### Prerequisites
- Node.js 18+
- PostgreSQL 14+

### Setup

1. **Install dependencies:**
```bash
npm install
```

2. **Configure database:**
Update `backend/.env` with your PostgreSQL credentials:
```
DATABASE_URL=postgresql://user:password@localhost:5432/localcart
```

3. **Create database:**
```bash
createdb localcart
```

4. **Run migrations:**
```bash
npm run db:migrate
```

5. **Seed sample data:**
```bash
npm run db:seed
```

6. **Start development:**
```bash
npm run dev
```

The app will be available at:
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001

---

# Project Structure

```
localcart/
├── backend/
│   ├── src/
│   │   ├── index.js          # Express server + APIs
│   │   ├── db/
│   │   │   ├── db.js         # PostgreSQL connection
│   │   │   ├── migrate.js    # Schema migrations
│   │   │   └── seed.js        # Sample stores + products
│   │   └── services/
│   │       └── priceService.js  # Price comparison engine
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx           # Main app
│   │   ├── main.jsx         # Entry point
│   │   └── index.css        # Styles
│   └── package.json
├── package.json              # Workspace root
├── README.md                 # This file
├── AGENTS.md                 # Project conventions
├── setup.bat                 # Windows setup
├── setup.sh                  # Unix setup
└── .gitignore
```

---

# What Makes You Win

### Focus:
- Accuracy > Features
- Simplicity > Complexity
- Hyperlocal > Scale

### Your Edge:
- Local data (others don't have)
- Trust (if data is correct)
- Simplicity

---

# Strategic Direction

We chose: **"Smart Savings Assistant (Hyperlocal)"**

NOT just comparison → but:
> "Tell me how to spend less on groceries nearby"

This gives you:
- Clear differentiation
- Strong retention
- Future marketplace path

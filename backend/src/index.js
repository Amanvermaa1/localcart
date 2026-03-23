import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from './db/db.js';
import { comparePrices, getPriceHistory } from './services/priceService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use('/admin', express.static(path.join(__dirname, '../../frontend/admin.html')));
app.use('/shopkeeper', express.static(path.join(__dirname, '../../frontend/shopkeeper.html')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/api/cart/compare', async (req, res) => {
  try {
    const { items, location } = req.body;
    
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Items array is required' });
    }
    
    const userLat = location?.lat || 28.6139;
    const userLng = location?.lng || 77.2090;
    
    const result = await comparePrices(items, userLat, userLng);
    
    res.json(result);
  } catch (error) {
    console.error('Compare error:', error);
    res.status(500).json({ error: 'Failed to compare prices' });
  }
});

app.get('/api/stores', async (req, res) => {
  try {
    const { lat, lng, radius = 5 } = req.query;
    
    let query = `
      SELECT 
        id, name, latitude, longitude, address,
        (6371 * acos(cos(radians($1)) * cos(radians(latitude)) * 
         cos(radians(longitude) - radians($2)) + 
         sin(radians($1)) * sin(radians(latitude)))) AS distance
      FROM stores
      WHERE (
        (6371 * acos(cos(radians($1)) * cos(radians(latitude)) * 
         cos(radians(longitude) - radians($2)) + 
         sin(radians($1)) * sin(radians(latitude))))
      ) <= $3
      ORDER BY distance
    `;
    
    const result = await pool.query(query, [lat || 28.6139, lng || 77.2090, radius]);
    
    res.json({
      stores: result.rows.map(row => ({
        id: row.id,
        name: row.name,
        latitude: parseFloat(row.latitude),
        longitude: parseFloat(row.longitude),
        address: row.address,
        distance_km: Math.round(parseFloat(row.distance) * 100) / 100
      }))
    });
  } catch (error) {
    console.error('Stores error:', error);
    res.status(500).json({ error: 'Failed to fetch stores' });
  }
});

app.get('/api/stores/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const storeResult = await pool.query(`
      SELECT id, name, latitude, longitude, address, created_at
      FROM stores WHERE id = $1
    `, [id]);
    
    if (storeResult.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    
    const store = storeResult.rows[0];
    
    const pricesResult = await pool.query(`
      SELECT p.id, p.name, pr.price, pr.last_updated
      FROM prices pr
      JOIN products p ON pr.product_id = p.id
      WHERE pr.store_id = $1
      ORDER BY p.name
    `, [id]);
    
    res.json({
      id: store.id,
      name: store.name,
      latitude: parseFloat(store.latitude),
      longitude: parseFloat(store.longitude),
      address: store.address,
      products: pricesResult.rows.map(row => ({
        name: row.name,
        price: parseFloat(row.price),
        last_updated: row.last_updated
      }))
    });
  } catch (error) {
    console.error('Store detail error:', error);
    res.status(500).json({ error: 'Failed to fetch store details' });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const { search } = req.query;
    
    let query = 'SELECT id, name, category FROM products';
    let params = [];
    
    if (search) {
      const searchTerm = search.trim().toLowerCase();
      query += ` WHERE LOWER(name) LIKE $1 OR LOWER(name) LIKE $2 OR LOWER(name) LIKE $3`;
      params = [`%${searchTerm}%`, `${searchTerm}%`, `%${searchTerm.replace(/\s+/g, '%')}%`];
    }
    
    query += ' ORDER BY LENGTH(name), name LIMIT 20';
    
    const result = await pool.query(query, params);
    
    res.json({ products: result.rows });
  } catch (error) {
    console.error('Products error:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

app.post('/api/admin/prices', async (req, res) => {
  try {
    const { store_id, product_id, price } = req.body;
    
    if (!store_id || !product_id || price === undefined) {
      return res.status(400).json({ error: 'store_id, product_id, and price are required' });
    }
    
    const result = await pool.query(`
      INSERT INTO prices (store_id, product_id, price, last_updated)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (store_id, product_id) 
      DO UPDATE SET price = $3, last_updated = NOW()
      RETURNING *
    `, [store_id, product_id, price]);
    
    res.json({ success: true, price: result.rows[0] });
  } catch (error) {
    console.error('Price update error:', error);
    res.status(500).json({ error: 'Failed to update price' });
  }
});

app.post('/api/admin/stores', async (req, res) => {
  try {
    const { name, latitude, longitude, address } = req.body;
    
    if (!name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'name, latitude, and longitude are required' });
    }
    
    const result = await pool.query(`
      INSERT INTO stores (name, latitude, longitude, address)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [name, latitude, longitude, address || '']);
    
    res.json({ success: true, store: result.rows[0] });
  } catch (error) {
    console.error('Store creation error:', error);
    res.status(500).json({ error: 'Failed to create store' });
  }
});

app.put('/api/admin/stores/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, latitude, longitude, address } = req.body;
    
    const result = await pool.query(`
      UPDATE stores 
      SET name = COALESCE($1, name),
          latitude = COALESCE($2, latitude),
          longitude = COALESCE($3, longitude),
          address = COALESCE($4, address)
      WHERE id = $5
      RETURNING *
    `, [name, latitude, longitude, address, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    
    res.json({ success: true, store: result.rows[0] });
  } catch (error) {
    console.error('Store update error:', error);
    res.status(500).json({ error: 'Failed to update store' });
  }
});

app.delete('/api/admin/stores/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    await pool.query('DELETE FROM stores WHERE id = $1', [id]);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Store delete error:', error);
    res.status(500).json({ error: 'Failed to delete store' });
  }
});

app.get('/api/admin/stores', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.*, 
             COUNT(DISTINCT p.id) as product_count,
             MAX(p.last_updated) as last_price_update
      FROM stores s
      LEFT JOIN prices p ON s.id = p.store_id
      GROUP BY s.id
      ORDER BY s.created_at DESC
    `);
    
    res.json({ stores: result.rows });
  } catch (error) {
    console.error('Admin stores error:', error);
    res.status(500).json({ error: 'Failed to fetch stores' });
  }
});

app.post('/api/admin/products', async (req, res) => {
  try {
    const { name, category } = req.body;
    
    if (!name) {
      return res.status(400).json({ error: 'name is required' });
    }
    
    const result = await pool.query(`
      INSERT INTO products (name, category)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      RETURNING *
    `, [name, category || 'General']);
    
    res.json({ success: true, product: result.rows[0] });
  } catch (error) {
    console.error('Product creation error:', error);
    res.status(500).json({ error: 'Failed to create product' });
  }
});

app.get('/api/admin/products', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.*, COUNT(pr.id) as store_count
      FROM products p
      LEFT JOIN prices pr ON p.id = pr.product_id
      GROUP BY p.id
      ORDER BY p.name
    `);
    
    res.json({ products: result.rows });
  } catch (error) {
    console.error('Admin products error:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

app.get('/api/admin/store/:id/prices', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query(`
      SELECT p.id as product_id, p.name, pr.price, pr.last_updated
      FROM prices pr
      JOIN products p ON pr.product_id = p.id
      WHERE pr.store_id = $1
      ORDER BY p.name
    `, [id]);
    
    res.json({ prices: result.rows });
  } catch (error) {
    console.error('Store prices error:', error);
    res.status(500).json({ error: 'Failed to fetch store prices' });
  }
});

app.get('/api/price-history/:storeId/:productId', async (req, res) => {
  try {
    const { storeId, productId } = req.params;
    const { days = 30 } = req.query;
    
    const history = await getPriceHistory(storeId, productId, parseInt(days));
    res.json(history);
  } catch (error) {
    console.error('Price history error:', error);
    res.status(500).json({ error: 'Failed to fetch price history' });
  }
});

app.post('/api/admin/alternatives', async (req, res) => {
  try {
    const { product_id, alternative_id, is_cheaper = true } = req.body;
    
    if (!product_id || !alternative_id) {
      return res.status(400).json({ error: 'product_id and alternative_id are required' });
    }
    
    const result = await pool.query(`
      INSERT INTO product_alternatives (product_id, alternative_id, is_cheaper)
      VALUES ($1, $2, $3)
      ON CONFLICT (product_id, alternative_id) 
      DO UPDATE SET is_cheaper = $3
      RETURNING *
    `, [product_id, alternative_id, is_cheaper]);
    
    res.json({ success: true, alternative: result.rows[0] });
  } catch (error) {
    console.error('Alternative creation error:', error);
    res.status(500).json({ error: 'Failed to create alternative' });
  }
});

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

app.post('/api/auth/send-otp', async (req, res) => {
  try {
    const { phone_number } = req.body;
    
    if (!phone_number || !/^\d{10}$/.test(phone_number)) {
      return res.status(400).json({ error: 'Valid 10-digit phone number required' });
    }
    
    const otp = generateOTP();
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    
    await pool.query(`
      INSERT INTO users (phone_number, verification_code, verification_expires)
      VALUES ($1, $2, $3)
      ON CONFLICT (phone_number) 
      DO UPDATE SET verification_code = $2, verification_expires = $3, is_verified = false
    `, [phone_number, otp, expires]);
    
    console.log(`OTP for ${phone_number}: ${otp}`);
    
    res.json({ 
      success: true, 
      message: 'OTP sent successfully',
      demo_otp: otp
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

app.post('/api/auth/verify-otp', async (req, res) => {
  try {
    const { phone_number, otp } = req.body;
    
    if (!phone_number || !otp) {
      return res.status(400).json({ error: 'Phone number and OTP required' });
    }
    
    const userResult = await pool.query(`
      SELECT id, verification_code, verification_expires
      FROM users
      WHERE phone_number = $1
    `, [phone_number]);
    
    if (userResult.rows.length === 0) {
      return res.status(400).json({ error: 'User not found' });
    }
    
    const user = userResult.rows[0];
    
    if (user.verification_code !== otp) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }
    
    if (new Date(user.verification_expires) < new Date()) {
      return res.status(400).json({ error: 'OTP expired' });
    }
    
    await pool.query(`
      UPDATE users 
      SET is_verified = true, verification_code = NULL, verification_expires = NULL, last_login = NOW()
      WHERE phone_number = $1
    `, [phone_number]);
    
    const updatedUser = await pool.query(`
      SELECT id, phone_number, name, is_verified, created_at
      FROM users WHERE phone_number = $1
    `, [phone_number]);
    
    res.json({ 
      success: true, 
      user: updatedUser.rows[0],
      token: Buffer.from(`${updatedUser.rows[0].id}:${Date.now()}`).toString('base64')
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'No authorization token' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const result = await pool.query(`
      SELECT id, phone_number, name, is_verified, created_at, last_login
      FROM users WHERE id = $1
    `, [userId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

app.post('/api/lists', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { name, items } = req.body;
    
    if (!name) {
      return res.status(400).json({ error: 'List name required' });
    }
    
    const result = await pool.query(`
      INSERT INTO saved_lists (user_id, name, items)
      VALUES ($1, $2, $3)
      RETURNING *
    `, [userId, name, JSON.stringify(items || [])]);
    
    res.json({ success: true, list: result.rows[0] });
  } catch (error) {
    console.error('Create list error:', error);
    res.status(500).json({ error: 'Failed to create list' });
  }
});

app.get('/api/lists', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const result = await pool.query(`
      SELECT * FROM saved_lists
      WHERE user_id = $1
      ORDER BY last_used DESC NULLS LAST, created_at DESC
    `, [userId]);
    
    res.json({ lists: result.rows });
  } catch (error) {
    console.error('Get lists error:', error);
    res.status(500).json({ error: 'Failed to get lists' });
  }
});

app.put('/api/lists/:id', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    const { id } = req.params;
    const { name, items } = req.body;
    
    const result = await pool.query(`
      UPDATE saved_lists
      SET name = COALESCE($1, name),
          items = COALESCE($2, items),
          last_used = NOW()
      WHERE id = $3 AND user_id = $4
      RETURNING *
    `, [name, items ? JSON.stringify(items) : null, id, userId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'List not found' });
    }
    
    res.json({ success: true, list: result.rows[0] });
  } catch (error) {
    console.error('Update list error:', error);
    res.status(500).json({ error: 'Failed to update list' });
  }
});

app.delete('/api/lists/:id', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    const { id } = req.params;
    
    await pool.query(`
      DELETE FROM saved_lists WHERE id = $1 AND user_id = $2
    `, [id, userId]);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Delete list error:', error);
    res.status(500).json({ error: 'Failed to delete list' });
  }
});

app.post('/api/reports/price', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    let userId = null;
    
    if (authHeader) {
      try {
        const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
        userId = token.split(':')[0];
      } catch (e) {}
    }
    
    const { store_id, product_id, price } = req.body;
    
    if (!store_id || !product_id || !price) {
      return res.status(400).json({ error: 'store_id, product_id, and price required' });
    }
    
    const result = await pool.query(`
      INSERT INTO price_reports (user_id, store_id, product_id, reported_price)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [userId, store_id, product_id, price]);
    
    const storeCheck = await pool.query(`
      SELECT COUNT(*) as report_count
      FROM price_reports
      WHERE store_id = $1 AND product_id = $2 AND is_verified = false
    `, [store_id, product_id]);
    
    if (parseInt(storeCheck.rows[0].report_count) >= 3) {
      const latestReport = await pool.query(`
        SELECT reported_price FROM price_reports
        WHERE store_id = $1 AND product_id = $2
        ORDER BY created_at DESC LIMIT 1
      `, [store_id, product_id]);
      
      if (latestReport.rows.length > 0) {
        await pool.query(`
          UPDATE prices SET price = $1, last_updated = NOW()
          WHERE store_id = $2 AND product_id = $3
        `, [latestReport.rows[0].reported_price, store_id, product_id]);
        
        await pool.query(`
          UPDATE price_reports SET is_verified = true
          WHERE store_id = $1 AND product_id = $2
        `, [store_id, product_id]);
      }
    }
    
    res.json({ 
      success: true, 
      report: result.rows[0],
      message: 'Price reported successfully'
    });
  } catch (error) {
    console.error('Price report error:', error);
    res.status(500).json({ error: 'Failed to report price' });
  }
});

app.post('/api/shopkeeper/register', async (req, res) => {
  try {
    const { phone_number, store_id, owner_name } = req.body;
    
    if (!phone_number || !store_id) {
      return res.status(400).json({ error: 'phone_number and store_id required' });
    }
    
    const storeCheck = await pool.query(`SELECT id, owner_phone FROM stores WHERE id = $1`, [store_id]);
    if (storeCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    
    await pool.query(`
      INSERT INTO shopkeeper_otp (phone_number, store_id, otp, expires_at)
      VALUES ($1, $2, $3, $4)
    `, [phone_number, store_id, otp, expires]);
    
    await pool.query(`
      UPDATE stores SET owner_phone = $1, owner_name = $2 WHERE id = $3
    `, [phone_number, owner_name || null, store_id]);
    
    console.log(`Shopkeeper OTP for ${phone_number}: ${otp}`);
    
    res.json({ success: true, message: 'OTP sent', demo_otp: otp });
  } catch (error) {
    console.error('Shopkeeper register error:', error);
    res.status(500).json({ error: 'Failed to register shopkeeper' });
  }
});

app.post('/api/shopkeeper/verify', async (req, res) => {
  try {
    const { phone_number, otp, store_id } = req.body;
    
    const otpCheck = await pool.query(`
      SELECT * FROM shopkeeper_otp
      WHERE phone_number = $1 AND store_id = $2 AND expires_at > NOW()
      ORDER BY created_at DESC LIMIT 1
    `, [phone_number, store_id]);
    
    if (otpCheck.rows.length === 0 || otpCheck.rows[0].otp !== otp) {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }
    
    await pool.query(`DELETE FROM shopkeeper_otp WHERE phone_number = $1`, [phone_number]);
    
    await pool.query(`
      INSERT INTO shopkeepers (phone_number, store_id)
      VALUES ($1, $2)
      ON CONFLICT (phone_number) DO UPDATE SET store_id = $2, is_active = true
    `, [phone_number, store_id]);
    
    await pool.query(`
      UPDATE stores SET is_verified = true, verification_status = 'verified' WHERE id = $1
    `, [store_id]);
    
    const statsCheck = await pool.query(`SELECT id FROM store_stats WHERE store_id = $1`, [store_id]);
    if (statsCheck.rows.length === 0) {
      await pool.query(`INSERT INTO store_stats (store_id, confidence_score) VALUES ($1, 75.00)`, [store_id]);
    }
    
    res.json({ success: true, message: 'Shop verified successfully' });
  } catch (error) {
    console.error('Shopkeeper verify error:', error);
    res.status(500).json({ error: 'Failed to verify' });
  }
});

app.get('/api/shopkeeper/dashboard', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const phone = req.headers['x-shopkeeper-phone'];
    if (!phone) {
      return res.status(400).json({ error: 'Shopkeeper phone required' });
    }
    
    const shopkeeper = await pool.query(`SELECT store_id FROM shopkeepers WHERE phone_number = $1`, [phone]);
    if (shopkeeper.rows.length === 0) {
      return res.status(404).json({ error: 'Shopkeeper not found' });
    }
    
    const storeId = shopkeeper.rows[0].store_id;
    
    const store = await pool.query(`
      SELECT s.*, ss.confidence_score, ss.total_searches, ss.rank_local, ss.avg_daily_searches
      FROM stores s
      LEFT JOIN store_stats ss ON s.id = ss.store_id
      WHERE s.id = $1
    `, [storeId]);
    
    const prices = await pool.query(`
      SELECT p.name as product_name, pr.price, pr.last_updated
      FROM prices pr
      JOIN products p ON pr.product_id = p.id
      WHERE pr.store_id = $1
      ORDER BY p.name
    `, [storeId]);
    
    const recentReports = await pool.query(`
      SELECT pr.*, p.name as product_name
      FROM price_reports pr
      JOIN products p ON pr.product_id = p.id
      WHERE pr.store_id = $1 AND pr.is_verified = false
      ORDER BY pr.created_at DESC LIMIT 10
    `, [storeId]);
    
    const today = new Date();
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const recentSearches = await pool.query(`
      SELECT COUNT(*) as count FROM price_reports
      WHERE store_id = $1 AND created_at > $2
    `, [storeId, weekAgo]);
    
    res.json({
      store: store.rows[0],
      prices: prices.rows,
      recent_reports: recentReports.rows,
      weekly_searches: parseInt(recentSearches.rows[0].count) || 0,
      is_verified: store.rows[0]?.is_verified || false
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard' });
  }
});

app.put('/api/shopkeeper/prices', async (req, res) => {
  try {
    const phone = req.headers['x-shopkeeper-phone'];
    if (!phone) {
      return res.status(400).json({ error: 'Shopkeeper phone required' });
    }
    
    const shopkeeper = await pool.query(`SELECT store_id FROM shopkeepers WHERE phone_number = $1`, [phone]);
    if (shopkeeper.rows.length === 0) {
      return res.status(404).json({ error: 'Shopkeeper not found' });
    }
    
    const storeId = shopkeeper.rows[0].store_id;
    const { prices } = req.body;
    
    if (!Array.isArray(prices)) {
      return res.status(400).json({ error: 'prices array required' });
    }
    
    for (const item of prices) {
      await pool.query(`
        INSERT INTO prices (store_id, product_id, price, last_updated)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (store_id, product_id) 
        DO UPDATE SET price = $3, last_updated = NOW()
      `, [storeId, item.product_id, item.price]);
      
      await pool.query(`
        INSERT INTO price_history (store_id, product_id, price)
        VALUES ($1, $2, $3)
      `, [storeId, item.product_id, item.price]);
    }
    
    await pool.query(`
      UPDATE store_stats SET 
        confidence_score = LEAST(100, confidence_score + 2),
        updated_at = NOW()
      WHERE store_id = $1
    `, [storeId]);
    
    res.json({ success: true, message: 'Prices updated' });
  } catch (error) {
    console.error('Price update error:', error);
    res.status(500).json({ error: 'Failed to update prices' });
  }
});

app.get('/api/stores/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;
    
    const stats = await pool.query(`
      SELECT ss.*, 
             (SELECT COUNT(*) FROM price_reports WHERE store_id = $1 AND is_verified = true) as verified_reports,
             (SELECT COUNT(*) FROM price_reports WHERE store_id = $1 AND is_verified = false) as pending_reports
      FROM store_stats ss
      WHERE ss.store_id = $1
    `, [id]);
    
    res.json({ stats: stats.rows[0] || null });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

app.post('/api/webhook/whatsapp', async (req, res) => {
  try {
    const { message, from } = req.body;
    
    if (!message || !from) {
      return res.status(400).json({ error: 'message and from required' });
    }
    
    const normalizedMsg = message.toLowerCase().trim();
    let response = '';
    
    if (normalizedMsg === 'hi' || normalizedMsg === 'hello' || normalizedMsg === 'start' || normalizedMsg === 'help') {
      response = `🏪 *LocalCart Shopkeeper Bot*

Welcome! Here are available commands:

*💰 PRICE COMMANDS*
Update: price milk 50
Bulk: bulk milk 45,rice 40,atta 35
View prices: prices

*📊 STATUS COMMANDS*
My status: status
Analytics: stats
My rank: rank

*🛒 INVENTORY*
Out of stock: oos milk
Back in stock: bis milk
View inventory: inventory

*📱 ACCOUNT*
Register: register SHOP_ID
Help: help

Example: price milk 50`;

    } else if (normalizedMsg.startsWith('price ')) {
      const parts = normalizedMsg.replace('price ', '').split(' ');
      const productName = parts.slice(0, -1).join(' ');
      const price = parts[parts.length - 1];
      
      if (!productName || !price || isNaN(parseFloat(price))) {
        response = '❌ Invalid format. Use: price PRODUCT PRICE\nExample: price milk 50';
      } else {
        const shopkeeper = await pool.query(`
          SELECT store_id FROM shopkeepers WHERE phone_number = $1
        `, [from]);
        
        if (shopkeeper.rows.length === 0) {
          response = '❌ Your number is not registered.\nSend: register SHOP_ID';
        } else {
          const product = await pool.query(`
            SELECT id, name FROM products WHERE LOWER(name) LIKE $1 LIMIT 1
          `, [`%${productName}%`]);
          
          if (product.rows.length === 0) {
            response = `❌ Product "${productName}" not found.\nTry: milk, rice, atta, sugar, tea`;
          } else {
            await pool.query(`
              INSERT INTO prices (store_id, product_id, price, last_updated)
              VALUES ($1, $2, $3, NOW())
              ON CONFLICT (store_id, product_id) 
              DO UPDATE SET price = $3, last_updated = NOW()
            `, [shopkeeper.rows[0].store_id, product.rows[0].id, parseFloat(price)]);
            
            await pool.query(`
              UPDATE store_stats SET 
                confidence_score = LEAST(100, confidence_score + 1),
                updated_at = NOW()
              WHERE store_id = $1
            `, [shopkeeper.rows[0].store_id]);
            
            response = `✅ Price updated!

Product: ${product.rows[0].name}
New Price: ₹${price}

Your store is now more visible!`;
          }
        }
      }
    } else if (normalizedMsg.startsWith('bulk ')) {
      const bulkPart = normalizedMsg.replace('bulk ', '');
      const items = bulkPart.split(',');
      const updates = [];
      
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.\nSend: register SHOP_ID';
      } else {
        for (const item of items) {
          const parts = item.trim().split(' ');
          const productName = parts.slice(0, -1).join(' ');
          const price = parts[parts.length - 1];
          
          if (productName && price && !isNaN(parseFloat(price))) {
            const product = await pool.query(`
              SELECT id, name FROM products WHERE LOWER(name) LIKE $1 LIMIT 1
            `, [`%${productName}%`]);
            
            if (product.rows.length > 0) {
              await pool.query(`
                INSERT INTO prices (store_id, product_id, price, last_updated)
                VALUES ($1, $2, $3, NOW())
                ON CONFLICT (store_id, product_id) 
                DO UPDATE SET price = $3, last_updated = NOW()
              `, [shopkeeper.rows[0].store_id, product.rows[0].id, parseFloat(price)]);
              
              updates.push(`${product.rows[0].name}: ₹${price}`);
            }
          }
        }
        
        if (updates.length > 0) {
          response = `✅ Bulk update done!\n\n${updates.join('\n')}\n\n${updates.length} prices updated.`;
        } else {
          response = '❌ No valid updates.\nFormat: bulk milk 45,rice 40,atta 35';
        }
      }
    } else if (normalizedMsg === 'prices') {
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const prices = await pool.query(`
          SELECT p.name, pr.price, pr.last_updated
          FROM prices pr
          JOIN products p ON pr.product_id = p.id
          WHERE pr.store_id = $1
          ORDER BY p.name
          LIMIT 10
        `, [shopkeeper.rows[0].store_id]);
        
        if (prices.rows.length === 0) {
          response = '📦 No prices set yet.\nUpdate prices using: price PRODUCT PRICE';
        } else {
          let priceList = '📋 *Your Current Prices*\n\n';
          prices.rows.forEach(row => {
            const hours = Math.round((Date.now() - new Date(row.last_updated).getTime()) / (1000 * 60 * 60));
            priceList += `${row.name}: ₹${row.price} (${hours}h ago)\n`;
          });
          response = priceList;
        }
      }
    } else if (normalizedMsg === 'status') {
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Your number is not registered.';
      } else {
        const store = await pool.query(`
          SELECT s.name, ss.confidence_score, ss.total_searches, ss.total_views
          FROM stores s
          LEFT JOIN store_stats ss ON s.id = ss.store_id
          WHERE s.id = $1
        `, [shopkeeper.rows[0].store_id]);
        
        if (store.rows.length > 0) {
          const s = store.rows[0];
          response = `📊 *Your Store Status*

🏪 Store: ${s.name}
⭐ Trust Score: ${s.confidence_score || 50}%
👁️ Total Views: ${s.total_views || 0}
🔍 Searches: ${s.total_searches || 0}

Keep updating prices to improve your score!`;
        }
      }
    } else if (normalizedMsg === 'stats') {
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const stats = await pool.query(`
          SELECT 
            COUNT(DISTINCT p.id) as total_products,
            AVG(pr.price) as avg_price,
            MAX(pr.last_updated) as last_update
          FROM prices pr
          JOIN products p ON pr.product_id = p.id
          WHERE pr.store_id = $1
        `, [shopkeeper.rows[0].store_id]);
        
        const s = stats.rows[0];
        response = `📈 *Analytics*

🛒 Products Listed: ${s.total_products || 0}
💵 Avg Price: ₹${s.avg_price ? Math.round(s.avg_price) : 0}
🕐 Last Update: ${s.last_update ? new Date(s.last_update).toLocaleDateString() : 'Never'}

💡 Tip: Update prices daily for better ranking!`;
      }
    } else if (normalizedMsg === 'rank') {
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const rank = await pool.query(`
          SELECT rank_local, confidence_score
          FROM store_stats
          WHERE store_id = $1
        `, [shopkeeper.rows[0].store_id]);
        
        if (rank.rows.length > 0) {
          response = `🏆 *Your Rank*

📍 Local Rank: #${rank.rows[0].rank_local || 'N/A'}
⭐ Trust Score: ${rank.rows[0].confidence_score || 50}%

💡 Higher trust score = better visibility!`;
        } else {
          response = '📊 No ranking data yet.\nStart updating prices to build your score!';
        }
      }
    } else if (normalizedMsg.startsWith('oos ')) {
      const productName = normalizedMsg.replace('oos ', '').trim();
      
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const product = await pool.query(`
          SELECT id FROM products WHERE LOWER(name) LIKE $1 LIMIT 1
        `, [`%${productName}%`]);
        
        if (product.rows.length > 0) {
          await pool.query(`
            UPDATE store_products SET is_available = false
            WHERE store_id = $1 AND product_id = $2
          `, [shopkeeper.rows[0].store_id, product.rows[0].id]);
          
          response = `📦 "${productName}" marked as out of stock.\n\nThis helps customers find stores with available items.`;
        } else {
          response = `❌ Product "${productName}" not found.`;
        }
      }
    } else if (normalizedMsg.startsWith('bis ')) {
      const productName = normalizedMsg.replace('bis ', '').trim();
      
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const product = await pool.query(`
          SELECT id FROM products WHERE LOWER(name) LIKE $1 LIMIT 1
        `, [`%${productName}%`]);
        
        if (product.rows.length > 0) {
          await pool.query(`
            UPDATE store_products SET is_available = true
            WHERE store_id = $1 AND product_id = $2
          `, [shopkeeper.rows[0].store_id, product.rows[0].id]);
          
          response = `✅ "${productName}" marked as back in stock!`;
        } else {
          response = `❌ Product "${productName}" not found.`;
        }
      }
    } else if (normalizedMsg === 'inventory') {
      const shopkeeper = await pool.query(`
        SELECT store_id FROM shopkeepers WHERE phone_number = $1
      `, [from]);
      
      if (shopkeeper.rows.length === 0) {
        response = '❌ Please register first.';
      } else {
        const inventory = await pool.query(`
          SELECT p.name, sp.is_available
          FROM store_products sp
          JOIN products p ON sp.product_id = p.id
          WHERE sp.store_id = $1
          ORDER BY p.name
        `, [shopkeeper.rows[0].store_id]);
        
        if (inventory.rows.length === 0) {
          response = '📦 No inventory data.\nSet prices to start tracking.';
        } else {
          const available = inventory.rows.filter(i => i.is_available);
          const unavailable = inventory.rows.filter(i => !i.is_available);
          
          response = `📦 *Inventory Status*

✅ Available: ${available.length}
❌ Out of Stock: ${unavailable.length}\n`;
          
          if (unavailable.length > 0) {
            response += `\nOut of stock:\n${unavailable.slice(0, 5).map(i => `• ${i.name}`).join('\n')}`;
            if (unavailable.length > 5) response += `\n...and ${unavailable.length - 5} more`;
          }
        }
      }
    } else if (normalizedMsg.startsWith('register ')) {
      const shopId = normalizedMsg.replace('register ', '').trim();
      response = '📝 *Registration*\n\nPlease visit:\nhttp://localhost:3001/shopkeeper\n\nEnter your Store ID: ' + shopId + '\n\nComplete verification to start managing your store!';
    } else {
      response = '❓ I didn\'t understand that.\n\nSend *help* for available commands.\n\nQuick start:\n• price milk 50\n• status\n• bulk milk 45,rice 40';
    }
    
    res.json({ response });
  } catch (error) {
    console.error('WhatsApp webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

app.post('/api/webhook/twilio', express.urlencoded({ extended: true }), async (req, res) => {
  const { From, Body } = req.body;
  
  const response = await fetch(`${req.protocol}://${req.get('host')}/api/webhook/whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: Body, from: From })
  });
  
  const data = await response.json();
  
  res.set('Content-Type', 'text/xml');
  res.send(`<Response><Message>${data.response || 'Sorry, something went wrong.'}</Message></Response>`);
});

app.post('/api/orders', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { store_id, items, delivery_address, delivery_phone, notes } = req.body;
    
    if (!store_id || !items || items.length === 0) {
      return res.status(400).json({ error: 'store_id and items are required' });
    }
    
    let subtotal = 0;
    const orderItems = [];
    
    for (const item of items) {
      const price = parseFloat(item.price) * (item.quantity || 1);
      subtotal += price;
      orderItems.push({
        product_id: item.product_id,
        product_name: item.name,
        quantity: item.quantity || 1,
        unit_price: parseFloat(item.price),
        total_price: price
      });
    }
    
    const delivery_fee = subtotal >= 500 ? 0 : 30;
    const total = subtotal + delivery_fee;
    
    const orderResult = await pool.query(`
      INSERT INTO orders (user_id, store_id, items, subtotal, delivery_fee, total, delivery_address, delivery_phone, notes, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
      RETURNING *
    `, [userId, store_id, JSON.stringify(items), subtotal, delivery_fee, total, delivery_address, delivery_phone, notes]);
    
    const order = orderResult.rows[0];
    
    for (const item of orderItems) {
      await pool.query(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [order.id, item.product_id, item.product_name, item.quantity, item.unit_price, item.total_price]);
    }
    
    res.json({ 
      success: true, 
      order: {
        id: order.id,
        store_id: order.store_id,
        subtotal: parseFloat(order.subtotal),
        delivery_fee: parseFloat(order.delivery_fee),
        total: parseFloat(order.total),
        status: order.status,
        created_at: order.created_at
      }
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

app.get('/api/orders', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const orders = await pool.query(`
      SELECT o.*, s.name as store_name, s.address as store_address
      FROM orders o
      LEFT JOIN stores s ON o.store_id = s.id
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC
    `, [userId]);
    
    res.json({ orders: orders.rows.map(o => ({
      ...o,
      subtotal: parseFloat(o.subtotal),
      delivery_fee: parseFloat(o.delivery_fee),
      total: parseFloat(o.total)
    }))});
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

app.get('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const order = await pool.query(`
      SELECT o.*, s.name as store_name, s.address as store_address, s.phone as store_phone
      FROM orders o
      LEFT JOIN stores s ON o.store_id = s.id
      WHERE o.id = $1 AND o.user_id = $2
    `, [id, userId]);
    
    if (order.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    const items = await pool.query(`
      SELECT * FROM order_items WHERE order_id = $1
    `, [id]);
    
    const payment = await pool.query(`
      SELECT * FROM payments WHERE order_id = $1
    `, [id]);
    
    res.json({ 
      order: {
        ...order.rows[0],
        subtotal: parseFloat(order.rows[0].subtotal),
        delivery_fee: parseFloat(order.rows[0].delivery_fee),
        total: parseFloat(order.rows[0].total)
      },
      items: items.rows,
      payment: payment.rows[0] || null
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

app.put('/api/orders/:id/cancel', async (req, res) => {
  try {
    const { id } = req.params;
    
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const order = await pool.query(`
      SELECT * FROM orders WHERE id = $1 AND user_id = $2
    `, [id, userId]);
    
    if (order.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    if (order.rows[0].status !== 'pending') {
      return res.status(400).json({ error: 'Cannot cancel order in current status' });
    }
    
    await pool.query(`
      UPDATE orders SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1
    `, [id]);
    
    res.json({ success: true, message: 'Order cancelled' });
  } catch (error) {
    console.error('Cancel order error:', error);
    res.status(500).json({ error: 'Failed to cancel order' });
  }
});

app.get('/api/stores/:id/orders', async (req, res) => {
  try {
    const { id } = req.params;
    
    const shopkeeperPhone = req.headers['x-shopkeeper-phone'];
    if (!shopkeeperPhone) {
      return res.status(401).json({ error: 'Shopkeeper authentication required' });
    }
    
    const shopkeeper = await pool.query(`
      SELECT store_id FROM shopkeepers WHERE phone_number = $1
    `, [shopkeeperPhone]);
    
    if (shopkeeper.rows.length === 0 || shopkeeper.rows[0].store_id !== id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const orders = await pool.query(`
      SELECT o.*, u.phone_number as customer_phone
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      WHERE o.store_id = $1
      ORDER BY o.created_at DESC
    `, [id]);
    
    res.json({ orders: orders.rows.map(o => ({
      ...o,
      subtotal: parseFloat(o.subtotal),
      delivery_fee: parseFloat(o.delivery_fee),
      total: parseFloat(o.total)
    }))});
  } catch (error) {
    console.error('Get store orders error:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

app.put('/api/stores/:storeId/orders/:orderId/status', async (req, res) => {
  try {
    const { storeId, orderId } = req.params;
    const { status } = req.body;
    
    const validStatuses = ['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    
    const shopkeeperPhone = req.headers['x-shopkeeper-phone'];
    if (!shopkeeperPhone) {
      return res.status(401).json({ error: 'Shopkeeper authentication required' });
    }
    
    const shopkeeper = await pool.query(`
      SELECT store_id FROM shopkeepers WHERE phone_number = $1
    `, [shopkeeperPhone]);
    
    if (shopkeeper.rows.length === 0 || shopkeeper.rows[0].store_id !== storeId) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const updateData = {
      status,
      updated_at: new Date()
    };
    
    if (status === 'fulfilled') {
      updateData.fulfilled_at = new Date();
    } else if (status === 'completed') {
      updateData.completed_at = new Date();
    }
    
    await pool.query(`
      UPDATE orders SET 
        status = $1, 
        updated_at = $2,
        fulfilled_at = COALESCE($3, fulfilled_at),
        completed_at = COALESCE($4, completed_at)
      WHERE id = $5 AND store_id = $6
    `, [status, updateData.updated_at, updateData.fulfilled_at, updateData.completed_at, orderId, storeId]);
    
    res.json({ success: true, message: `Order ${status}` });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ error: 'Failed to update order' });
  }
});

app.post('/api/payments/create-order', async (req, res) => {
  try {
    const { order_id, amount } = req.body;
    
    if (!order_id || !amount) {
      return res.status(400).json({ error: 'order_id and amount required' });
    }
    
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
    
    if (!razorpayKeyId || !razorpayKeySecret) {
      return res.status(500).json({ 
        error: 'Razorpay not configured',
        demo_mode: true,
        message: 'Payment integration is in demo mode. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env'
      });
    }
    
    const Razorpay = (await import('razorpay')).default;
    const razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpayKeySecret
    });
    
    const options = {
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: `order_${order_id}`,
      notes: {
        order_id
      }
    };
    
    const razorpayOrder = await razorpay.orders.create(options);
    
    await pool.query(`
      INSERT INTO payments (order_id, amount, razorpay_order_id, status)
      VALUES ($1, $2, $3, 'pending')
    `, [order_id, amount, razorpayOrder.id]);
    
    res.json({
      razorpay_order_id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency
    });
  } catch (error) {
    console.error('Create payment error:', error);
    res.status(500).json({ error: 'Failed to create payment' });
  }
});

app.post('/api/payments/verify', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, order_id } = req.body;
    
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
    
    if (!razorpayKeySecret) {
      await pool.query(`
        UPDATE payments SET status = 'completed', razorpay_payment_id = $1, updated_at = NOW()
        WHERE razorpay_order_id = $2
      `, [razorpay_payment_id, razorpay_order_id]);
      
      await pool.query(`
        UPDATE orders SET status = 'confirmed', updated_at = NOW()
        WHERE id = $1
      `, [order_id]);
      
      return res.json({ success: true, demo_mode: true });
    }
    
    const crypto = await import('crypto');
    const generatedSignature = crypto.createHmac('sha256', razorpayKeySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    
    if (generatedSignature !== razorpay_signature) {
      await pool.query(`
        UPDATE payments SET status = 'failed', razorpay_payment_id = $1, updated_at = NOW()
        WHERE razorpay_order_id = $2
      `, [razorpay_payment_id, razorpay_order_id]);
      
      return res.status(400).json({ error: 'Payment verification failed' });
    }
    
    await pool.query(`
      UPDATE payments SET 
        status = 'completed', 
        razorpay_payment_id = $1, 
        razorpay_signature = $2,
        updated_at = NOW()
      WHERE razorpay_order_id = $3
    `, [razorpay_payment_id, razorpay_signature, razorpay_order_id]);
    
    await pool.query(`
      UPDATE orders SET status = 'confirmed', updated_at = NOW()
      WHERE id = $1
    `, [order_id]);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({ error: 'Payment verification failed' });
  }
});

app.get('/api/payments/methods', (req, res) => {
  res.json({
    methods: ['upi', 'card', 'netbanking', 'wallet', 'emi', 'paylater'],
    currency: 'INR'
  });
});

app.post('/api/budgets', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { name, monthly_limit, categories } = req.body;
    
    if (!name || !monthly_limit) {
      return res.status(400).json({ error: 'name and monthly_limit required' });
    }
    
    const result = await pool.query(`
      INSERT INTO budgets (user_id, name, monthly_limit, categories)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [userId, name, monthly_limit, JSON.stringify(categories || [])]);
    
    res.json({ success: true, budget: result.rows[0] });
  } catch (error) {
    console.error('Create budget error:', error);
    res.status(500).json({ error: 'Failed to create budget' });
  }
});

app.get('/api/budgets', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const budgets = await pool.query(`
      SELECT * FROM budgets WHERE user_id = $1 AND is_active = true
    `, [userId]);
    
    const budgetAnalysis = await Promise.all(budgets.rows.map(async (budget) => {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      
      const spent = await pool.query(`
        SELECT COALESCE(SUM(total), 0) as total
        FROM orders
        WHERE user_id = $1 AND created_at >= $2
      `, [userId, startOfMonth]);
      
      const remaining = parseFloat(budget.monthly_limit) - parseFloat(spent.rows[0].total);
      const percentUsed = (parseFloat(spent.rows[0].total) / parseFloat(budget.monthly_limit)) * 100;
      
      return {
        ...budget,
        monthly_limit: parseFloat(budget.monthly_limit),
        spent: parseFloat(spent.rows[0].total),
        remaining: Math.max(0, remaining),
        percent_used: Math.min(100, percentUsed),
        days_remaining: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate()
      };
    }));
    
    res.json({ budgets: budgetAnalysis });
  } catch (error) {
    console.error('Get budgets error:', error);
    res.status(500).json({ error: 'Failed to fetch budgets' });
  }
});

app.get('/api/budgets/optimize', async (req, res) => {
  try {
    const { budget } = req.query;
    const budgetAmount = parseFloat(budget) || 3000;
    
    const stores = await pool.query(`
      SELECT s.id, s.name, s.latitude, s.longitude,
             COUNT(p.id) as product_count,
             AVG(p.price) as avg_price
      FROM stores s
      JOIN prices p ON s.id = p.store_id
      GROUP BY s.id
      HAVING COUNT(p.id) >= 10
      ORDER BY avg_price ASC
      LIMIT 5
    `);
    
    const optimizedCart = await pool.query(`
      WITH budget_products AS (
        SELECT DISTINCT ON (p.category) p.id, p.name, p.category,
               MIN(pr.price) as best_price,
               s.id as best_store_id,
               s.name as best_store_name
        FROM products p
        JOIN prices pr ON p.id = pr.product_id
        JOIN stores s ON pr.store_id = s.id
        GROUP BY p.id, p.category, s.id
        ORDER BY p.category, best_price ASC
      )
      SELECT * FROM budget_products
      LIMIT 20
    `);
    
    let total = 0;
    const cart = [];
    const byStore = {};
    
    for (const item of optimizedProducts.rows) {
      if (total + item.best_price <= budgetAmount) {
        total += item.best_price;
        cart.push(item);
        if (!byStore[item.best_store_id]) {
          byStore[item.best_store_id] = { store: item.best_store_name, items: [], total: 0 };
        }
        byStore[item.best_store_id].items.push(item.name);
        byStore[item.best_store_id].total += item.best_price;
      }
    }
    
    res.json({
      budget: budgetAmount,
      optimized_total: Math.round(total * 100) / 100,
      savings: Math.round((budgetAmount - total) * 100) / 100,
      items_count: cart.length,
      cart: cart.map(c => ({
        name: c.name,
        category: c.category,
        price: parseFloat(c.best_price),
        store: c.best_store_name
      })),
      by_store: Object.values(byStore)
    });
  } catch (error) {
    console.error('Budget optimize error:', error);
    res.status(500).json({ error: 'Failed to optimize budget' });
  }
});

app.post('/api/auto-orders', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { name, items, store_id, frequency } = req.body;
    
    if (!name || !items || items.length === 0) {
      return res.status(400).json({ error: 'name and items required' });
    }
    
    const nextDate = new Date();
    if (frequency === 'daily') nextDate.setDate(nextDate.getDate() + 1);
    else if (frequency === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
    else if (frequency === 'biweekly') nextDate.setDate(nextDate.getDate() + 14);
    else nextDate.setDate(nextDate.getDate() + 30);
    
    const result = await pool.query(`
      INSERT INTO auto_orders (user_id, name, items, store_id, frequency, next_order_date)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `, [userId, name, JSON.stringify(items), store_id, frequency || 'weekly', nextDate]);
    
    res.json({ success: true, auto_order: result.rows[0] });
  } catch (error) {
    console.error('Create auto-order error:', error);
    res.status(500).json({ error: 'Failed to create auto-order' });
  }
});

app.get('/api/auto-orders', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const autoOrders = await pool.query(`
      SELECT ao.*, s.name as store_name
      FROM auto_orders ao
      LEFT JOIN stores s ON ao.store_id = s.id
      WHERE ao.user_id = $1 AND ao.is_active = true
      ORDER BY ao.next_order_date ASC
    `, [userId]);
    
    res.json({ auto_orders: autoOrders.rows });
  } catch (error) {
    console.error('Get auto-orders error:', error);
    res.status(500).json({ error: 'Failed to fetch auto-orders' });
  }
});

app.put('/api/auto-orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { is_active, items, frequency } = req.body;
    
    const result = await pool.query(`
      UPDATE auto_orders
      SET is_active = COALESCE($1, is_active),
          items = COALESCE($2, items),
          frequency = COALESCE($3, frequency),
          updated_at = NOW()
      WHERE id = $4 AND user_id = $5
      RETURNING *
    `, [is_active, items ? JSON.stringify(items) : null, frequency, id, userId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Auto-order not found' });
    }
    
    res.json({ success: true, auto_order: result.rows[0] });
  } catch (error) {
    console.error('Update auto-order error:', error);
    res.status(500).json({ error: 'Failed to update auto-order' });
  }
});

app.delete('/api/auto-orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    await pool.query(`
      UPDATE auto_orders SET is_active = false, updated_at = NOW()
      WHERE id = $1 AND user_id = $2
    `, [id, userId]);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Delete auto-order error:', error);
    res.status(500).json({ error: 'Failed to delete auto-order' });
  }
});

app.post('/api/push/register', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Authentication required' });
    
    const token = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
    const userId = token.split(':')[0];
    
    const { push_token, platform } = req.body;
    
    if (!push_token) {
      return res.status(400).json({ error: 'push_token required' });
    }
    
    await pool.query(`
      INSERT INTO push_tokens (user_id, token, platform)
      VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET token = $2, platform = $3, is_active = true
    `, [userId, push_token, platform || 'web']);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Register push error:', error);
    res.status(500).json({ error: 'Failed to register push token' });
  }
});

app.post('/api/notifications/send', async (req, res) => {
  try {
    const { user_id, title, body, data } = req.body;
    
    if (!user_id || !title || !body) {
      return res.status(400).json({ error: 'user_id, title, and body required' });
    }
    
    const tokenResult = await pool.query(`
      SELECT token, platform FROM push_tokens
      WHERE user_id = $1 AND is_active = true
    `, [user_id]);
    
    if (tokenResult.rows.length === 0) {
      return res.json({ success: false, message: 'No push token found' });
    }
    
    const { token, platform } = tokenResult.rows[0];
    
    let success = false;
    if (platform === 'android' || platform === 'ios') {
      const response = await fetch('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `key=${process.env.FCM_SERVER_KEY || ''}`
        },
        body: JSON.stringify({
          to: token,
          notification: { title, body },
          data: data || {}
        })
      });
      success = response.ok;
    } else {
      success = true;
    }
    
    res.json({ success, message: success ? 'Notification sent' : 'Failed to send' });
  } catch (error) {
    console.error('Send notification error:', error);
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

app.get('/api/orders/:id/tracking', async (req, res) => {
  try {
    const { id } = req.params;
    
    const tracking = await pool.query(`
      SELECT * FROM order_tracking
      WHERE order_id = $1
      ORDER BY created_at DESC
    `, [id]);
    
    const order = await pool.query(`
      SELECT o.*, s.name as store_name, s.latitude as store_lat, s.longitude as store_lng
      FROM orders o
      LEFT JOIN stores s ON o.store_id = s.id
      WHERE o.id = $1
    `, [id]);
    
    if (order.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    const currentStatus = order.rows[0].status;
    const estimatedDelivery = new Date(order.rows[0].created_at);
    estimatedDelivery.setMinutes(estimatedDelivery.getMinutes() + 45);
    
    const timeline = [
      { status: 'pending', label: 'Order Placed', completed: true, time: order.rows[0].created_at },
      { status: 'confirmed', label: 'Confirmed', completed: ['confirmed', 'preparing', 'ready', 'delivered', 'completed'].includes(currentStatus), time: null },
      { status: 'preparing', label: 'Preparing', completed: ['preparing', 'ready', 'delivered', 'completed'].includes(currentStatus), time: null },
      { status: 'ready', label: 'Ready', completed: ['ready', 'delivered', 'completed'].includes(currentStatus), time: null },
      { status: 'delivered', label: 'Out for Delivery', completed: ['delivered', 'completed'].includes(currentStatus), time: null },
      { status: 'completed', label: 'Delivered', completed: currentStatus === 'completed', time: order.rows[0].completed_at }
    ];
    
    res.json({
      order_id: id,
      current_status: currentStatus,
      estimated_delivery: estimatedDelivery,
      store_location: { lat: order.rows[0].store_lat, lng: order.rows[0].store_lng },
      timeline,
      tracking_history: tracking.rows
    });
  } catch (error) {
    console.error('Get tracking error:', error);
    res.status(500).json({ error: 'Failed to fetch tracking' });
  }
});

app.post('/api/stores/:id/sponsor', async (req, res) => {
  try {
    const { id } = req.params;
    const { daily_budget, cost_per_click, start_date, end_date } = req.body;
    
    if (!daily_budget) {
      return res.status(400).json({ error: 'daily_budget required' });
    }
    
    const result = await pool.query(`
      INSERT INTO sponsored_stores (store_id, daily_budget, cost_per_click, start_date, end_date, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
      ON CONFLICT (store_id) DO UPDATE SET
        daily_budget = $2,
        cost_per_click = COALESCE($3, cost_per_click),
        start_date = COALESCE($4, start_date),
        end_date = COALESCE($5, end_date),
        is_active = true
      RETURNING *
    `, [id, daily_budget, cost_per_click || 2, start_date || new Date(), end_date]);
    
    res.json({ success: true, sponsored: result.rows[0] });
  } catch (error) {
    console.error('Sponsor store error:', error);
    res.status(500).json({ error: 'Failed to sponsor store' });
  }
});

app.get('/api/stores/sponsored', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT ss.*, s.name, s.latitude, s.longitude, s.address
      FROM sponsored_stores ss
      JOIN stores s ON ss.store_id = s.id
      WHERE ss.is_active = true
        AND (ss.start_date IS NULL OR ss.start_date <= CURRENT_DATE)
        AND (ss.end_date IS NULL OR ss.end_date >= CURRENT_DATE)
      ORDER BY ss.daily_budget DESC
    `);
    
    res.json({ stores: result.rows });
  } catch (error) {
    console.error('Get sponsored stores error:', error);
    res.status(500).json({ error: 'Failed to fetch sponsored stores' });
  }
});

app.listen(PORT, () => {
  console.log(`LocalCart API running on port ${PORT}`);
});

import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const seed = async () => {
  const client = await pool.connect();
  
  try {
    console.log('Seeding database...');
    
    await client.query('DELETE FROM prices');
    await client.query('DELETE FROM store_products');
    await client.query('DELETE FROM products');
    await client.query('DELETE FROM stores');
    
    const stores = await client.query(`
      INSERT INTO stores (name, latitude, longitude, address) VALUES
      ('Gupta General Store', 28.6139, 77.2090, 'Shop 12, Main Market, Sector 15'),
      ('Sharma Kirana Mart', 28.6145, 77.2085, 'Block B, Near Metro Station'),
      ('Verma Super Mart', 28.6125, 77.2100, 'Ground Floor, City Plaza'),
      ('Patel Brothers', 28.6150, 77.2075, 'Shop 5, Community Center'),
      ('Singh Provision Store', 28.6135, 77.2110, 'Near Bus Stand, Sector 16')
      RETURNING id, name;
    `);
    
    const storeIds = stores.rows.map(s => s.id);
    
    const products = await client.query(`
      INSERT INTO products (name, category) VALUES
      ('Milk', 'Dairy'),
      ('Rice', 'Grains'),
      ('Wheat Flour (Atta)', 'Grains'),
      ('Sugar', 'Sweeteners'),
      ('Cooking Oil', 'Oils'),
      ('Salt', 'Spices'),
      ('Turmeric Powder', 'Spices'),
      ('Red Chilli Powder', 'Spices'),
      ('Tea', 'Beverages'),
      ('Coffee', 'Beverages'),
      ('Bread', 'Bakery'),
      ('Eggs', 'Protein'),
      ('Potatoes', 'Vegetables'),
      ('Onions', 'Vegetables'),
      ('Tomatoes', 'Vegetables'),
      ('Toor Dal', 'Pulses'),
      ('Chana Dal', 'Pulses'),
      ('Moong Dal', 'Pulses'),
      ('Besan', 'Flours'),
      ('Sooji', 'Flours'),
      ('Maida', 'Flours'),
      ('Poha', 'Snacks'),
      ('Oats', 'Breakfast'),
      ('Corn Flakes', 'Breakfast'),
      ('Biscuits', 'Snacks'),
      ('Namkeen', 'Snacks'),
      ('Mustard Oil', 'Oils'),
      ('Ghee', 'Dairy'),
      ('Curd', 'Dairy'),
      ('Butter', 'Dairy'),
      ('Paneer', 'Dairy'),
      ('Maggi', 'Instant Food'),
      ('Ketchup', 'Sauces'),
      ('Pickle', 'Pickles'),
      ('Handwash', 'Household'),
      ('Detergent', 'Household'),
      ('Floor Cleaner', 'Household'),
      ('Dishwash Bar', 'Household'),
      ('Shampoo', 'Personal Care'),
      ('Soap', 'Personal Care'),
      ('Toothpaste', 'Personal Care'),
      ('Toilet Paper', 'Personal Care'),
      ('Mosquito Coil', 'Household'),
      ('Matchbox', 'Household'),
      ('Light Bulb', 'Electrical'),
      ('Batteries', 'Electrical'),
      ('Colgate', 'Personal Care'),
      ('Dabur Honey', 'Sweeteners'),
      ('Badam', 'Dry Fruits')
      RETURNING id, name;
    `);
    
    const productIds = {};
    products.rows.forEach(p => {
      productIds[p.name] = p.id;
    });
    
    const priceData = {};
    
    storeIds.forEach((storeId, storeIndex) => {
      priceData[storeId] = {};
      
      Object.keys(productIds).forEach(productName => {
        const basePrice = getBasePrice(productName);
        const variation = (Math.random() - 0.5) * 0.2;
        const price = Math.round(basePrice * (1 + variation) * 100) / 100;
        priceData[storeId][productName] = price;
      });
    });
    
    for (const storeId of storeIds) {
      for (const [productName, price] of Object.entries(priceData[storeId])) {
        await client.query(`
          INSERT INTO prices (store_id, product_id, price, last_updated)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (store_id, product_id) DO UPDATE SET price = $3, last_updated = $4
        `, [storeId, productIds[productName], price, new Date(Date.now() - Math.random() * 48 * 60 * 60 * 1000)]);
        
        await client.query(`
          INSERT INTO store_products (store_id, product_id, is_available)
          VALUES ($1, $2, true)
          ON CONFLICT (store_id, product_id) DO UPDATE SET is_available = true
        `, [storeId, productIds[productName]]);
      }
    }
    
    const alternatives = [
      { product: 'Milk', alternative: 'Curd', is_cheaper: true },
      { product: 'Tea', alternative: 'Coffee', is_cheaper: true },
      { product: 'Sugar', alternative: 'Dabur Honey', is_cheaper: false },
      { product: 'Cooking Oil', alternative: 'Mustard Oil', is_cheaper: true },
      { product: 'Toor Dal', alternative: 'Chana Dal', is_cheaper: true },
      { product: 'Toor Dal', alternative: 'Moong Dal', is_cheaper: true },
      { product: 'Oats', alternative: 'Corn Flakes', is_cheaper: true },
      { product: 'Sooji', alternative: 'Besan', is_cheaper: true },
      { product: 'Poha', alternative: 'Oats', is_cheaper: true },
      { product: 'Biscuits', alternative: 'Namkeen', is_cheaper: true },
    ];
    
    for (const alt of alternatives) {
      if (productIds[alt.product] && productIds[alt.alternative]) {
        await client.query(`
          INSERT INTO product_alternatives (product_id, alternative_id, is_cheaper)
          VALUES ($1, $2, $3)
          ON CONFLICT DO NOTHING
        `, [productIds[alt.product], productIds[alt.alternative], alt.is_cheaper]);
      }
    }
    
    console.log('Seed completed!');
    console.log(`Created ${storeIds.length} stores`);
    console.log(`Created ${Object.keys(productIds).length} products`);
    console.log(`Created ${alternatives.length} product alternatives`);
    
  } catch (error) {
    console.error('Seed failed:', error);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
};

function getBasePrice(productName) {
  const prices = {
    'Milk': 60,
    'Rice': 45,
    'Wheat Flour (Atta)': 42,
    'Sugar': 45,
    'Cooking Oil': 180,
    'Salt': 25,
    'Turmeric Powder': 35,
    'Red Chilli Powder': 40,
    'Tea': 250,
    'Coffee': 350,
    'Bread': 35,
    'Eggs': 60,
    'Potatoes': 30,
    'Onions': 35,
    'Tomatoes': 40,
    'Toor Dal': 120,
    'Chana Dal': 85,
    'Moong Dal': 110,
    'Besan': 75,
    'Sooji': 40,
    'Maida': 40,
    'Poha': 50,
    'Oats': 120,
    'Corn Flakes': 150,
    'Biscuits': 30,
    'Namkeen': 45,
    'Mustard Oil': 160,
    'Ghee': 500,
    'Curd': 50,
    'Butter': 250,
    'Paneer': 200,
    'Maggi': 25,
    'Ketchup': 120,
    'Pickle': 80,
    'Handwash': 150,
    'Detergent': 180,
    'Floor Cleaner': 100,
    'Dishwash Bar': 40,
    'Shampoo': 180,
    'Soap': 40,
    'Toothpaste': 80,
    'Toilet Paper': 60,
    'Mosquito Coil': 50,
    'Matchbox': 20,
    'Light Bulb': 35,
    'Batteries': 50,
    'Colgate': 80,
    'Dabur Honey': 250,
    'Badam': 450
  };
  return prices[productName] || 50;
}

seed();

import pool from '../db/db.js';

const PRICE_FRESHNESS_HOURS = 72;
const MAX_STORES_FOR_SPLIT = 5;

export async function comparePrices(items, userLat, userLng) {
  const normalizedItems = items.map(item => item.toLowerCase().trim());
  
  const productQuery = await pool.query(`
    SELECT id, name FROM products 
    ORDER BY LENGTH(name)
  `);
  
  const productMap = {};
  productQuery.rows.forEach(p => {
    productMap[p.name.toLowerCase()] = p.id;
  });
  
  const itemToProductMap = {};
  const notFoundItems = [];
  
  for (const item of normalizedItems) {
    let matched = false;
    
    for (const [productName, productId] of Object.entries(productMap)) {
      if (
        productName === item ||
        productName.includes(item) ||
        item.includes(productName) ||
        levenshteinSimilarity(item, productName) > 0.7
      ) {
        itemToProductMap[item] = { id: productId, matchedName: productName };
        matched = true;
        break;
      }
    }
    
    if (!matched) {
      notFoundItems.push(item);
    }
  }
  
  const requestedProductIds = Object.values(itemToProductMap).map(m => m.id);
  
  if (requestedProductIds.length === 0) {
    return {
      stores: [],
      best_store_id: null,
      best_store_name: null,
      items_found: 0,
      items_not_found: notFoundItems,
      savings: 0,
      split_shopping: null
    };
  }
  
  const freshnessThreshold = new Date(Date.now() - PRICE_FRESHNESS_HOURS * 60 * 60 * 1000);
  
  const storesQuery = await pool.query(`
    SELECT 
      id, name, latitude, longitude, address,
      (6371 * acos(
        LEAST(1, GREATEST(-1, 
          cos(radians($1)) * cos(radians(latitude)) * 
          cos(radians(longitude) - radians($2)) + 
          sin(radians($1)) * sin(radians(latitude))
        ))
      )) AS distance
    FROM stores
    ORDER BY distance
    LIMIT 10
  `, [userLat, userLng]);
  
  const storeResults = [];
  
  for (const store of storesQuery.rows) {
    const pricesResult = await pool.query(`
      SELECT p.id, p.name, pr.price, pr.last_updated
      FROM prices pr
      JOIN products p ON pr.product_id = p.id
      WHERE pr.store_id = $1 AND pr.product_id = ANY($2)
    `, [store.id, requestedProductIds]);
    
    const priceMap = {};
    pricesResult.rows.forEach(row => {
      priceMap[row.product_id] = {
        name: row.name,
        price: parseFloat(row.price),
        last_updated: row.last_updated
      };
    });
    
    let totalPrice = 0;
    const itemPrices = [];
    const missingItems = [];
    const staleItems = [];
    let hasStaleData = false;
    
    for (const [item, matchData] of Object.entries(itemToProductMap)) {
      if (priceMap[matchData.id]) {
        const priceData = priceMap[matchData.id];
        const itemDate = new Date(priceData.last_updated);
        const isStale = itemDate < freshnessThreshold;
        
        if (isStale) {
          hasStaleData = true;
          staleItems.push(item);
        } else {
          totalPrice += priceData.price;
        }
        
        itemPrices.push({
          name: item,
          display_name: priceData.name,
          price: priceData.price,
          last_updated: priceData.last_updated,
          is_stale: isStale
        });
      } else {
        missingItems.push(item);
      }
    }
    
    const lastUpdated = pricesResult.rows.length > 0 
      ? pricesResult.rows.reduce((latest, row) => 
          row.last_updated > latest ? row.last_updated : latest, 
          pricesResult.rows[0].last_updated
        )
      : null;
    
    const hoursSinceUpdate = lastUpdated 
      ? Math.round((Date.now() - new Date(lastUpdated).getTime()) / (1000 * 60 * 60))
      : null;
    
    const isStale = hoursSinceUpdate !== null && hoursSinceUpdate > PRICE_FRESHNESS_HOURS;
    
    storeResults.push({
      store_id: store.id,
      store_name: store.name,
      latitude: parseFloat(store.latitude),
      longitude: parseFloat(store.longitude),
      distance_km: Math.round(parseFloat(store.distance) * 100) / 100,
      total_price: Math.round(totalPrice * 100) / 100,
      item_prices: itemPrices,
      missing_items: missingItems,
      stale_items: staleItems,
      items_found: itemPrices.filter(i => !i.is_stale).length,
      last_updated: lastUpdated,
      hours_since_update: hoursSinceUpdate,
      is_stale: isStale || missingItems.length > 0,
      data_freshness: isStale ? 'stale' : (hoursSinceUpdate !== null && hoursSinceUpdate < 24 ? 'fresh' : 'normal')
    });
  }
  
  storeResults.sort((a, b) => {
    if (a.is_stale !== b.is_stale) return a.is_stale ? 1 : -1;
    if (a.missing_items.length !== b.missing_items.length) return a.missing_items.length - b.missing_items.length;
    return a.total_price - b.total_price;
  });
  
  const bestStore = storeResults.find(s => !s.is_stale && s.missing_items.length === 0) || storeResults[0];
  const freshStores = storeResults.filter(s => !s.is_stale);
  
  const maxPrice = freshStores.length > 0 ? Math.max(...freshStores.map(s => s.total_price)) : 0;
  const minPrice = freshStores.length > 0 ? Math.min(...freshStores.map(s => s.total_price)) : 0;
  
  const splitShoppingResult = await calculateSplitShopping(storeResults, itemToProductMap, requestedProductIds);
  
  await recordPriceHistory(requestedProductIds, storeResults);
  
  const substitutions = await findSubstitutions(requestedProductIds, storeResults);
  
  return {
    stores: storeResults,
    best_store_id: bestStore?.store_id || null,
    best_store_name: bestStore?.store_name || null,
    items_found: Object.keys(itemToProductMap).length,
    items_not_found: notFoundItems,
    savings: Math.round((maxPrice - minPrice) * 100) / 100,
    freshness_note: hasStaleData ? `Some prices are older than ${PRICE_FRESHNESS_HOURS} hours` : null,
    split_shopping: splitShoppingResult,
    substitutions: substitutions
  };
}

async function calculateSplitShopping(storeResults, itemToProductMap, requestedProductIds) {
  if (storeResults.length < 2) return null;
  
  const freshStores = storeResults.filter(s => !s.is_stale && s.items_found > 0);
  if (freshStores.length < 2) return null;
  
  const storesToConsider = freshStores.slice(0, MAX_STORES_FOR_SPLIT);
  const items = Object.entries(itemToProductMap);
  
  let bestSingleStore = null;
  let bestSinglePrice = Infinity;
  
  for (const store of storesToConsider) {
    if (store.missing_items.length === 0 && store.total_price < bestSinglePrice) {
      bestSinglePrice = store.total_price;
      bestSingleStore = store;
    }
  }
  
  const itemPricesByStore = {};
  for (const store of storesToConsider) {
    for (const itemPrice of store.item_prices) {
      if (!itemPrice.is_stale) {
        const productId = itemToProductMap[itemPrice.name]?.id;
        if (productId) {
          if (!itemPricesByStore[productId]) {
            itemPricesByStore[productId] = [];
          }
          itemPricesByStore[productId].push({
            store_id: store.store_id,
            store_name: store.store_name,
            item_name: itemPrice.name,
            price: itemPrice.price,
            distance_km: store.distance_km
          });
        }
      }
    }
  }
  
  const greedySplit = greedySplitShopping(items, itemPricesByStore, storesToConsider);
  
  if (!greedySplit || !bestSingleStore) return null;
  
  const splitSavings = bestSinglePrice - greedySplit.total_price;
  
  if (splitSavings <= 5) return null;
  
  return {
    is_better: splitSavings > 0,
    total_price: Math.round(greedySplit.total_price * 100) / 100,
    savings: Math.round(splitSavings * 100) / 100,
    stores: greedySplit.storeBreakdown,
    items_by_store: greedySplit.itemsByStore,
    recommendation: splitSavings > 0 
      ? `Save ₹${Math.round(splitSavings)} by shopping at ${greedySplit.storeBreakdown.length} stores`
      : 'Single store is best option',
    effort_note: greedySplit.storeBreakdown.length > 2 
      ? 'Consider if the ₹' + Math.round(splitSavings) + ' savings is worth visiting ' + greedySplit.storeBreakdown.length + ' stores'
      : null
  };
}

function greedySplitShopping(items, itemPricesByStore, stores) {
  const storeTotals = {};
  const itemsByStore = {};
  const assignedItems = new Set();
  
  for (const store of stores) {
    storeTotals[store.store_id] = 0;
    itemsByStore[store.store_id] = [];
  }
  
  const sortedItems = items.sort((a, b) => {
    const pricesA = itemPricesByStore[a[1].id] || [];
    const pricesB = itemPricesByStore[b[1].id] || [];
    const minA = Math.min(...pricesA.map(p => p.price), Infinity);
    const minB = Math.min(...pricesB.map(p => p.price), Infinity);
    return minB - minA;
  });
  
  for (const [itemName, matchData] of sortedItems) {
    const productId = matchData.id;
    const prices = itemPricesByStore[productId] || [];
    
    if (prices.length === 0) continue;
    
    prices.sort((a, b) => a.price - b.price);
    const bestPrice = prices[0];
    
    storeTotals[bestPrice.store_id] += bestPrice.price;
    itemsByStore[bestPrice.store_id].push({
      name: itemName,
      price: bestPrice.price
    });
    assignedItems.add(itemName);
  }
  
  const storeBreakdown = stores
    .filter(s => itemsByStore[s.store_id].length > 0)
    .map(s => ({
      store_id: s.store_id,
      store_name: s.store_name,
      distance_km: s.distance_km,
      items_count: itemsByStore[s.store_id].length,
      total: Math.round(storeTotals[s.store_id] * 100) / 100
    }));
  
  const totalPrice = Object.values(storeTotals).reduce((sum, val) => sum + val, 0);
  
  return {
    total_price: totalPrice,
    storeBreakdown,
    itemsByStore
  };
}

async function findSubstitutions(requestedProductIds, storeResults) {
  const substitutions = [];
  
  const alternativesQuery = await pool.query(`
    SELECT pa.*, p1.name as product_name, p2.name as alternative_name
    FROM product_alternatives pa
    JOIN products p1 ON pa.product_id = p1.id
    JOIN products p2 ON pa.alternative_id = p2.id
    WHERE pa.product_id = ANY($1) OR pa.alternative_id = ANY($1)
  `, [requestedProductIds]);
  
  if (alternativesQuery.rows.length === 0) {
    const nearbyProducts = await pool.query(`
      SELECT id, name FROM products 
      WHERE id != ALL($1)
      LIMIT 20
    `, [requestedProductIds]);
    
    for (const product of nearbyProducts.rows) {
      const productId = product.id;
      
      for (const store of storeResults) {
        const currentPrice = store.item_prices.find(ip => 
          itemToProductMap && Object.values(itemToProductMap).some(m => m.id === productId)
        );
        
        const altPrice = store.item_prices.find(ip => ip.name.toLowerCase() === product.name.toLowerCase());
        
        if (altPrice && currentPrice && altPrice.price < currentPrice.price) {
          const savings = currentPrice.price - altPrice.price;
          if (savings > 5) {
            substitutions.push({
              original_item: currentPrice.name,
              alternative_item: product.name,
              potential_savings: Math.round(savings * 100) / 100,
              store_name: store.store_name,
              reason: 'Cheaper alternative available'
            });
          }
        }
      }
    }
  }
  
  return substitutions.slice(0, 5);
}

let itemToProductMap = {};

async function recordPriceHistory(productIds, storeResults) {
  try {
    for (const store of storeResults) {
      for (const itemPrice of store.item_prices) {
        const productId = Object.entries(itemToProductMap).find(
          ([name, data]) => name === itemPrice.name
        )?.[1]?.id || productIds[0];
        
        if (productId) {
          await pool.query(`
            INSERT INTO price_history (store_id, product_id, price, recorded_at)
            VALUES ($1, $2, $3, NOW())
          `, [store.store_id, productId, itemPrice.price]);
        }
      }
    }
  } catch (error) {
    console.error('Failed to record price history:', error);
  }
}

export async function getPriceHistory(storeId, productId, days = 30) {
  try {
    const result = await pool.query(`
      SELECT 
        price,
        recorded_at,
        DATE_TRUNC('day', recorded_at) as date
      FROM price_history
      WHERE store_id = $1 AND product_id = $2
        AND recorded_at > NOW() - INTERVAL '${days} days'
      ORDER BY recorded_at ASC
    `, [storeId, productId]);
    
    const dailyPrices = {};
    result.rows.forEach(row => {
      const dateKey = row.date.toISOString().split('T')[0];
      if (!dailyPrices[dateKey]) {
        dailyPrices[dateKey] = { date: dateKey, prices: [] };
      }
      dailyPrices[dateKey].prices.push(parseFloat(row.price));
    });
    
    const priceTrend = Object.values(dailyPrices).map(d => ({
      date: d.date,
      price: Math.round((d.prices.reduce((a, b) => a + b, 0) / d.prices.length) * 100) / 100,
      min: Math.min(...d.prices),
      max: Math.max(...d.prices)
    }));
    
    const trend = calculateTrend(priceTrend);
    
    return {
      trend,
      data: priceTrend,
      current: priceTrend[priceTrend.length - 1]?.price || null
    };
  } catch (error) {
    console.error('Failed to get price history:', error);
    return { trend: 'stable', data: [], current: null };
  }
}

function calculateTrend(priceHistory) {
  if (priceHistory.length < 2) return 'stable';
  
  const recentPrices = priceHistory.slice(-7);
  const olderPrices = priceHistory.slice(0, Math.min(7, priceHistory.length));
  
  if (olderPrices.length === 0) return 'stable';
  
  const recentAvg = recentPrices.reduce((a, b) => a + b.price, 0) / recentPrices.length;
  const olderAvg = olderPrices.reduce((a, b) => a + b.price, 0) / olderPrices.length;
  
  const percentChange = ((recentAvg - olderAvg) / olderAvg) * 100;
  
  if (percentChange > 5) return 'increasing';
  if (percentChange < -5) return 'decreasing';
  return 'stable';
}

function levenshteinSimilarity(str1, str2) {
  const len1 = str1.length;
  const len2 = str2.length;
  if (len1 === 0 || len2 === 0) return 0;
  
  const matrix = Array(len1 + 1).fill(null).map(() => Array(len2 + 1).fill(0));
  
  for (let i = 0; i <= len1; i++) matrix[i][0] = i;
  for (let j = 0; j <= len2; j++) matrix[0][j] = j;
  
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  
  return 1 - matrix[len1][len2] / Math.max(len1, len2);
}

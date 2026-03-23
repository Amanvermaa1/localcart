import { useState, useEffect } from 'react';

const API_BASE = '/api';

function App() {
  const [groceryItems, setGroceryItems] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedStore, setSelectedStore] = useState(null);
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [location, setLocation] = useState(null);
  const [locationName, setLocationName] = useState('Detecting location...');
  const [locationLoading, setLocationLoading] = useState(true);
  const [locationError, setLocationError] = useState(null);
  const [totalSavings, setTotalSavings] = useState(() => {
    const saved = sessionStorage.getItem('localcart_savings');
    return saved ? parseFloat(saved) : 0;
  });
  const [searchCount, setSearchCount] = useState(() => {
    const saved = sessionStorage.getItem('localcart_searches');
    return saved ? parseInt(saved) : 0;
  });
  const [priceAlerts, setPriceAlerts] = useState(() => {
    const saved = localStorage.getItem('localcart_alerts');
    return saved ? JSON.parse(saved) : [];
  });
  const [showAlertsModal, setShowAlertsModal] = useState(false);
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('localcart_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [showListsModal, setShowListsModal] = useState(false);
  const [savedLists, setSavedLists] = useState([]);
  const [newListName, setNewListName] = useState('');
  const [showBillScanner, setShowBillScanner] = useState(false);
  const [scannedItems, setScannedItems] = useState([]);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderStore, setOrderStore] = useState(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(null);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [userOrders, setUserOrders] = useState([]);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showAutoOrdersModal, setShowAutoOrdersModal] = useState(false);
  const [userBudgets, setUserBudgets] = useState([]);
  const [userAutoOrders, setUserAutoOrders] = useState([]);
  const [budgetAmount, setBudgetAmount] = useState(3000);
  const [optimizedCart, setOptimizedCart] = useState(null);
  const [newAutoOrderName, setNewAutoOrderName] = useState('');
  const [newAutoOrderFrequency, setNewAutoOrderFrequency] = useState('weekly');

  useEffect(() => {
    getUserLocation();
  }, []);

  useEffect(() => {
    if (searchQuery.length >= 2) {
      fetchSuggestions();
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [searchQuery]);

  const getUserLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation not supported');
      setLocationName('Location unavailable');
      setLocation({ lat: 28.6139, lng: 77.2090 });
      setLocationLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setLocation({ lat: latitude, lng: longitude });
        reverseGeocode(latitude, longitude);
        setLocationLoading(false);
      },
      (error) => {
        console.error('Geolocation error:', error);
        setLocationError(error.message);
        setLocationName('Using default location');
        setLocation({ lat: 28.6139, lng: 77.2090 });
        setLocationLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    );
  };

  const reverseGeocode = async (lat, lng) => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`
      );
      const data = await response.json();
      if (data.address) {
        const { neighbourhood, suburb, city, village } = data.address;
        const areaName = neighbourhood || suburb || city || village || 'Your Area';
        setLocationName(areaName);
      }
    } catch (error) {
      console.error('Reverse geocode error:', error);
      setLocationName('Your Location');
    }
  };

  const fetchSuggestions = async () => {
    try {
      const res = await fetch(`${API_BASE}/products?search=${encodeURIComponent(searchQuery)}`);
      const data = await res.json();
      setSuggestions(data.products || []);
      setShowSuggestions(true);
    } catch (error) {
      console.error('Failed to fetch suggestions:', error);
    }
  };

  const addItem = (item) => {
    const normalized = item.trim();
    if (normalized && !groceryItems.includes(normalized)) {
      setGroceryItems([...groceryItems, normalized]);
    }
    setSearchQuery('');
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const removeItem = (item) => {
    setGroceryItems(groceryItems.filter(i => i !== item));
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      addItem(searchQuery);
    }
  };

  const comparePrices = async () => {
    if (groceryItems.length === 0) return;
    
    setLoading(true);
    setResults(null);
    try {
      const userLocation = location || { lat: 28.6139, lng: 77.2090 };
      const res = await fetch(`${API_BASE}/cart/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: groceryItems, location: userLocation })
      });
      const data = await res.json();
      setResults(data);
      
      if (data.savings > 0) {
        const newTotalSavings = totalSavings + data.savings;
        setTotalSavings(newTotalSavings);
        sessionStorage.setItem('localcart_savings', newTotalSavings.toString());
        
        const newSearchCount = searchCount + 1;
        setSearchCount(newSearchCount);
        sessionStorage.setItem('localcart_searches', newSearchCount.toString());
      }
    } catch (error) {
      console.error('Failed to compare prices:', error);
    } finally {
      setLoading(false);
    }
  };

  const resetSavings = () => {
    setTotalSavings(0);
    setSearchCount(0);
    sessionStorage.removeItem('localcart_savings');
    sessionStorage.removeItem('localcart_searches');
  };

  const addPriceAlert = (itemName, targetPrice) => {
    const newAlert = {
      id: Date.now(),
      itemName: itemName.toLowerCase(),
      targetPrice: parseFloat(targetPrice),
      createdAt: new Date().toISOString()
    };
    const updatedAlerts = [...priceAlerts, newAlert];
    setPriceAlerts(updatedAlerts);
    localStorage.setItem('localcart_alerts', JSON.stringify(updatedAlerts));
  };

  const removePriceAlert = (alertId) => {
    const updatedAlerts = priceAlerts.filter(a => a.id !== alertId);
    setPriceAlerts(updatedAlerts);
    localStorage.setItem('localcart_alerts', JSON.stringify(updatedAlerts));
  };

  const checkPriceAlerts = (storeResults) => {
    const triggeredAlerts = [];
    for (const alert of priceAlerts) {
      for (const store of storeResults) {
        const matchingItem = store.item_prices?.find(
          ip => ip.name.toLowerCase().includes(alert.itemName)
        );
        if (matchingItem && matchingItem.price <= alert.targetPrice) {
          triggeredAlerts.push({
            ...alert,
            storeName: store.store_name,
            currentPrice: matchingItem.price,
            savings: alert.targetPrice - matchingItem.price
          });
        }
      }
    }
    return triggeredAlerts;
  };

  const addAlertFromResults = (itemName, currentPrice) => {
    const suggestedPrice = Math.round(currentPrice * 0.9);
    if (window.confirm(`Set price alert for "${itemName}" at ₹${suggestedPrice} or below?`)) {
      addPriceAlert(itemName, suggestedPrice);
    }
  };

  const getAuthToken = () => localStorage.getItem('localcart_token');

  const sendOTP = async () => {
    if (!/^\d{10}$/.test(phoneNumber)) {
      alert('Please enter a valid 10-digit phone number');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: phoneNumber })
      });
      const data = await res.json();
      if (data.success) {
        setOtpSent(true);
        if (data.demo_otp) alert(`Demo OTP: ${data.demo_otp}`);
      }
    } catch (error) {
      console.error('Send OTP error:', error);
    } finally {
      setAuthLoading(false);
    }
  };

  const verifyOTP = async () => {
    if (!otp || otp.length !== 6) {
      alert('Please enter the 6-digit OTP');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: phoneNumber, otp })
      });
      const data = await res.json();
      if (data.success) {
        setUser(data.user);
        localStorage.setItem('localcart_user', JSON.stringify(data.user));
        localStorage.setItem('localcart_token', `Bearer ${data.token}`);
        setShowAuthModal(false);
        setPhoneNumber('');
        setOtp('');
        setOtpSent(false);
      }
    } catch (error) {
      console.error('Verify OTP error:', error);
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('localcart_user');
    localStorage.removeItem('localcart_token');
  };

  const fetchSavedLists = async () => {
    const token = getAuthToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/lists`, {
        headers: { 'Authorization': token }
      });
      const data = await res.json();
      setSavedLists(data.lists || []);
    } catch (error) {
      console.error('Fetch lists error:', error);
    }
  };

  const createList = async () => {
    if (!newListName.trim()) return;
    const token = getAuthToken();
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/lists`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': token
        },
        body: JSON.stringify({ name: newListName, items: groceryItems })
      });
      const data = await res.json();
      if (data.success) {
        setNewListName('');
        fetchSavedLists();
      }
    } catch (error) {
      console.error('Create list error:', error);
    }
  };

  const loadList = (list) => {
    setGroceryItems(list.items || []);
    setShowListsModal(false);
  };

  const handleBillUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setScanLoading(true);
    setScanProgress(0);
    setScannedItems([]);
    
    try {
      const Tesseract = await import('tesseract.js');
      
      const result = await Tesseract.recognize(file, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            setScanProgress(Math.round(m.progress * 100));
          }
        }
      });
      
      const text = result.data.text;
      const extractedItems = extractItemsFromText(text);
      setScannedItems(extractedItems);
      
    } catch (error) {
      console.error('OCR Error:', error);
      alert('Failed to scan bill. Please try again.');
    } finally {
      setScanLoading(false);
    }
  };

  const extractItemsFromText = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    const items = [];
    const knownProducts = ['milk', 'rice', 'atta', 'wheat', 'sugar', 'oil', 'tea', 'coffee', 
      'bread', 'eggs', 'potato', 'onion', 'tomato', 'dal', 'besan', 'sooji', 'maida',
      'poha', 'oats', 'biscuit', 'namkeen', 'ghee', 'curd', 'butter', 'paneer', 'maggi',
      'ketchup', 'pickle', 'shampoo', 'soap', 'toothpaste', 'detergent', 'salt', 'turmeric',
      'chilli', 'masala', 'refined', 'mustard', 'groundnut', 'sunflower', 'badam', 'pista'];
    
    const priceRegex = /(\d+)[.,]?(\d{0,2})/g;
    
    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      
      for (const product of knownProducts) {
        if (lowerLine.includes(product)) {
          const matches = line.match(priceRegex);
          const price = matches ? parseFloat(matches[matches.length - 1]) : null;
          
          if (price && price > 0 && price < 10000) {
            const cleanName = product.charAt(0).toUpperCase() + product.slice(1);
            if (!items.includes(cleanName)) {
              items.push(cleanName);
            }
            break;
          }
        }
      }
    }
    
    return items.length > 0 ? items : [];
  };

  const addScannedItems = () => {
    const newItems = scannedItems.filter(item => !groceryItems.includes(item));
    setGroceryItems([...groceryItems, ...newItems]);
    setShowBillScanner(false);
    setScannedItems([]);
  };

  const openOrderModal = (store) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setOrderStore(store);
    setDeliveryPhone(user?.phone_number || '');
    setShowOrderModal(true);
  };

  const placeOrder = async () => {
    if (!orderStore || !user) return;
    
    if (!deliveryPhone || deliveryPhone.length !== 10) {
      alert('Please enter a valid 10-digit phone number');
      return;
    }
    
    setOrdering(true);
    
    try {
      const token = localStorage.getItem('localcart_token');
      const items = orderStore.item_prices.filter(ip => !ip.is_stale).map(ip => ({
        product_id: ip.product_id,
        name: ip.name,
        price: ip.price,
        quantity: 1
      }));
      
      const totalAmount = orderStore.total_price >= 500 ? orderStore.total_price : orderStore.total_price + 30;
      
      const orderRes = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token
        },
        body: JSON.stringify({
          store_id: orderStore.store_id,
          items,
          delivery_address: deliveryAddress,
          delivery_phone: deliveryPhone,
          notes: orderNotes
        })
      });
      
      const orderData = await orderRes.json();
      
      if (!orderData.success) {
        alert(orderData.error || 'Failed to place order');
        setOrdering(false);
        return;
      }
      
      const paymentRes = await fetch(`${API_BASE}/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderData.order.id,
          amount: totalAmount
        })
      });
      
      const paymentData = await paymentRes.json();
      
      if (paymentData.demo_mode || !paymentData.razorpay_order_id) {
        setOrderSuccess(orderData.order);
        setShowOrderModal(false);
        setOrdering(false);
        return;
      }
      
      const Razorpay = (await import('razorpay')).default;
      
      const options = {
        key: 'rzp_test_XXXXXXXXXX',
        amount: paymentData.amount,
        currency: paymentData.currency,
        name: 'LocalCart',
        description: `Order from ${orderStore.store_name}`,
        order_id: paymentData.razorpay_order_id,
        prefill: {
          name: user?.name || '',
          email: '',
          contact: deliveryPhone
        },
        theme: {
          color: '#10B981'
        },
        handler: async function (response) {
          try {
            const verifyRes = await fetch(`${API_BASE}/payments/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                order_id: orderData.order.id
              })
            });
            
            const verifyData = await verifyRes.json();
            
            if (verifyData.success) {
              setOrderSuccess(orderData.order);
              setShowOrderModal(false);
            } else {
              alert('Payment verification failed. Please contact support.');
            }
          } catch (error) {
            alert('Payment verification failed. Please contact support.');
          }
        },
        modal: {
          ondismiss: function() {
            setOrdering(false);
          }
        }
      };
      
      const rzp = new Razorpay(options);
      rzp.on('payment.failed', function (response) {
        alert(`Payment failed: ${response.error.description}`);
        setOrdering(false);
      });
      
      rzp.open();
    } catch (error) {
      console.error('Order error:', error);
      alert('Failed to place order. Please try again.');
    } finally {
      setOrdering(false);
    }
  };

  const fetchUserOrders = async () => {
    const token = localStorage.getItem('localcart_token');
    if (!token) return;
    
    try {
      const res = await fetch(`${API_BASE}/orders`, {
        headers: { 'Authorization': token }
      });
      const data = await res.json();
      setUserOrders(data.orders || []);
    } catch (error) {
      console.error('Fetch orders error:', error);
    }
  };

  const getStatusColor = (status) => {
    const colors = {
      pending: '#F59E0B',
      confirmed: '#3B82F6',
      preparing: '#8B5CF6',
      ready: '#10B981',
      delivered: '#10B981',
      completed: '#059669',
      cancelled: '#EF4444'
    };
    return colors[status] || '#6B7280';
  };

  const getStatusText = (status) => {
    const texts = {
      pending: 'Pending',
      confirmed: 'Confirmed',
      preparing: 'Preparing',
      ready: 'Ready for Pickup',
      delivered: 'Delivered',
      completed: 'Completed',
      cancelled: 'Cancelled'
    };
    return texts[status] || status;
  };

  const fetchBudgets = async () => {
    const token = localStorage.getItem('localcart_token');
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/budgets`, {
        headers: { 'Authorization': token }
      });
      const data = await res.json();
      setUserBudgets(data.budgets || []);
    } catch (error) {
      console.error('Fetch budgets error:', error);
    }
  };

  const optimizeBudget = async () => {
    try {
      const res = await fetch(`${API_BASE}/budgets/optimize?budget=${budgetAmount}`);
      const data = await res.json();
      setOptimizedCart(data);
    } catch (error) {
      console.error('Optimize budget error:', error);
    }
  };

  const fetchAutoOrders = async () => {
    const token = localStorage.getItem('localcart_token');
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/auto-orders`, {
        headers: { 'Authorization': token }
      });
      const data = await res.json();
      setUserAutoOrders(data.auto_orders || []);
    } catch (error) {
      console.error('Fetch auto-orders error:', error);
    }
  };

  const createAutoOrder = async () => {
    if (!newAutoOrderName.trim() || groceryItems.length === 0) {
      alert('Please enter a name and add items to your list');
      return;
    }
    const token = localStorage.getItem('localcart_token');
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/auto-orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token
        },
        body: JSON.stringify({
          name: newAutoOrderName,
          items: groceryItems,
          frequency: newAutoOrderFrequency
        })
      });
      const data = await res.json();
      if (data.success) {
        setNewAutoOrderName('');
        fetchAutoOrders();
        alert('Auto-order created successfully!');
      }
    } catch (error) {
      console.error('Create auto-order error:', error);
    }
  };

  const deleteAutoOrder = async (id) => {
    const token = localStorage.getItem('localcart_token');
    try {
      await fetch(`${API_BASE}/auto-orders/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': token }
      });
      fetchAutoOrders();
    } catch (error) {
      console.error('Delete auto-order error:', error);
    }
  };

  const deleteList = async (listId) => {
    const token = getAuthToken();
    try {
      await fetch(`${API_BASE}/lists/${listId}`, {
        method: 'DELETE',
        headers: { 'Authorization': token }
      });
      fetchSavedLists();
    } catch (error) {
      console.error('Delete list error:', error);
    }
  };

  const openStoreDetails = (store) => {
    setSelectedStore(store);
    setShowStoreModal(true);
  };

  const getLastUpdatedText = (hours) => {
    if (hours === null || hours === undefined) return 'Never';
    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const getFreshnessColor = (freshness) => {
    switch (freshness) {
      case 'fresh': return '#10B981';
      case 'normal': return '#F59E0B';
      case 'stale': return '#EF4444';
      default: return '#6B7280';
    }
  };

  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <h1>LocalCart</h1>
          <p>Find the cheapest groceries near you</p>
        </div>
        <div className="header-actions">
          {totalSavings > 0 && (
            <div className="savings-tracker" onClick={resetSavings} title="Click to reset">
              <div className="savings-amount">₹{totalSavings}</div>
              <div className="savings-label">saved</div>
            </div>
          )}
          <button className="alerts-btn" onClick={() => setShowAlertsModal(true)} title="Price Alerts">
            🔔
            {priceAlerts.length > 0 && <span className="alerts-count">{priceAlerts.length}</span>}
          </button>
          {user ? (
            <>
              <button className="header-btn" onClick={() => { fetchUserOrders(); setShowOrdersModal(true); }} title="My Orders">
                📦
              </button>
              <button className="header-btn" onClick={() => { fetchBudgets(); setShowBudgetModal(true); }} title="Budget Planner">
                💰
              </button>
              <button className="header-btn" onClick={() => { fetchAutoOrders(); setShowAutoOrdersModal(true); }} title="Auto Orders">
                🔄
              </button>
              <button className="header-btn" onClick={() => { fetchSavedLists(); setShowListsModal(true); }} title="My Lists">
                📋
              </button>
              <button className="header-btn" onClick={() => setShowBillScanner(true)} title="Scan Bill">📷</button>
              <button className="header-btn" onClick={logout} title="Logout">🚪</button>
            </>
          ) : (
            <>
              <button className="header-btn" onClick={() => setShowBillScanner(true)} title="Scan Bill">📷</button>
              <button className="header-btn" onClick={() => { fetchBudgets(); setShowBudgetModal(true); }} title="Budget Planner">💰</button>
              <button className="header-btn auth-btn" onClick={() => setShowAuthModal(true)} title="Login">👤</button>
            </>
          )}
        </div>
      </header>

      <div className="location-bar">
        {locationLoading ? (
          <span className="location-loading">⏳ Detecting location...</span>
        ) : locationError ? (
          <span className="location-error">📍 {locationName}</span>
        ) : (
          <span>📍 {locationName}</span>
        )}
        <button className="location-refresh" onClick={getUserLocation} title="Refresh location">🔄</button>
      </div>

      <main className="main-content">
        <form className="search-bar" onSubmit={handleSearchSubmit}>
          <input
            type="text"
            placeholder="Add items (milk, rice...)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => searchQuery.length >= 2 && setShowSuggestions(true)}
          />
          <button type="submit">+</button>
        </form>

        {showSuggestions && suggestions.length > 0 && (
          <div className="suggestions">
            {suggestions.map((product) => (
              <div key={product.id} className="suggestion-item" onClick={() => addItem(product.name)}>
                {product.name}
              </div>
            ))}
          </div>
        )}

        {groceryItems.length > 0 && (
          <div className="grocery-list">
            <h3>Your List ({groceryItems.length})</h3>
            <div className="grocery-items">
              {groceryItems.map((item) => (
                <div key={item} className="grocery-item">
                  <span>{item}</span>
                  <button onClick={() => removeItem(item)}>×</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {groceryItems.length === 0 && (
          <div className="empty-list">
            <div className="empty-list-icon">🛒</div>
            <p>Add items to your list to start comparing prices</p>
          </div>
        )}

        <button 
          className="compare-btn" 
          onClick={comparePrices}
          disabled={groceryItems.length === 0 || loading}
        >
          {loading ? 'Comparing...' : 'Compare Prices'}
        </button>

        {loading && (
          <div className="loading">
            <div className="loading-spinner"></div>
            <p>Finding best deals nearby...</p>
          </div>
        )}

        {results && !loading && (
          <div className="results-section">
            <div className="results-header">
              <h2>Nearby Stores</h2>
              {results.savings > 0 && (
                <span className="savings-badge">Save up to ₹{results.savings}</span>
              )}
            </div>

            {results.freshness_note && (
              <div className="freshness-warning">⚠️ {results.freshness_note}</div>
            )}

            {results.split_shopping && results.split_shopping.is_better && (
              <div className="split-shopping-card">
                <div className="split-header">
                  <span className="split-icon">🛒</span>
                  <div>
                    <div className="split-title">Split Shopping Recommended</div>
                    <div className="split-savings">Save ₹{results.split_shopping.savings}</div>
                  </div>
                </div>
                <p className="split-recommendation">{results.split_shopping.recommendation}</p>
                <div className="split-stores">
                  {results.split_shopping.stores.map((store, idx) => (
                    <div key={idx} className="split-store-item">
                      <span>{store.store_name}</span>
                      <span>{store.items_count} items • ₹{store.total}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {results.substitutions && results.substitutions.length > 0 && (
              <div className="substitutions-section">
                <h3>💡 Cheaper Alternatives</h3>
                {results.substitutions.slice(0, 3).map((sub, idx) => (
                  <div key={idx} className="substitution-item">
                    <span className="sub-original">{sub.original_item}</span>
                    <span className="sub-arrow">→</span>
                    <span className="sub-alt">{sub.alternative_item}</span>
                    <span className="sub-savings">Save ₹{sub.potential_savings}</span>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const triggered = checkPriceAlerts(results.stores);
              return triggered.length > 0 && (
                <div className="alerts-triggered">
                  <h3>🎉 Price Alert! {triggered.length} deals found</h3>
                  {triggered.map((alert, idx) => (
                    <div key={idx} className="alert-triggered-item">
                      <span className="alert-item-name">{alert.itemName}</span>
                      <span className="alert-store">at {alert.storeName}</span>
                      <span className="alert-price">₹{alert.currentPrice}</span>
                    </div>
                  ))}
                </div>
              );
            })()}

            {results.stores.length === 0 ? (
              <div className="empty-list">
                <div className="empty-list-icon">🏪</div>
                <p>No stores found with your items</p>
              </div>
            ) : (
              results.stores.map((store, index) => (
                <div key={store.store_id} className={`store-card ${index === 0 ? 'best' : ''}`}>
                  {index === 0 && <div className="best-badge">BEST DEAL</div>}
                  
                  <div className="store-header">
                    <div>
                      <div className="store-name">{store.store_name}</div>
                      <div className="store-distance">📍 {store.distance_km} km</div>
                    </div>
                    <div className="store-price">
                      <div className="total-price">₹{store.total_price}</div>
                      <div className="price-label">total</div>
                    </div>
                  </div>

                  <div className="store-meta">
                    <span style={{ color: getFreshnessColor(store.data_freshness) }}>
                      {store.is_stale ? '⚠️' : '✓'} {store.items_found} items found
                    </span>
                    <span style={{ color: getFreshnessColor(store.data_freshness) }}>
                      🕒 {getLastUpdatedText(store.hours_since_update)}
                    </span>
                  </div>

                  {store.missing_items.length > 0 && (
                    <div className="missing-items">Missing: {store.missing_items.join(', ')}</div>
                  )}

                  {store.item_prices && (
                    <details style={{marginTop: '8px', fontSize: '12px', color: '#6B7280'}}>
                      <summary style={{cursor: 'pointer', color: '#3B82F6'}}>View price breakdown</summary>
                      <div className="item-breakdown">
                        {store.item_prices.map((item, i) => (
                          <div key={i} className="item-row">
                            <span>{item.name}</span>
                            <span>₹{item.price}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  <div className="store-actions">
                    <button className="btn-primary" onClick={() => openStoreDetails(store)}>View Details</button>
                    {user && !store.is_stale && store.items_found > 0 && (
                      <button className="btn-secondary" onClick={() => openOrderModal(store)}>🛒 Order</button>
                    )}
                    <button className="btn-secondary" onClick={() => {
                      const lat = store.latitude || 28.6139;
                      const lng = store.longitude || 77.2090;
                      window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
                    }}>📍 Directions</button>
                  </div>
                </div>
              ))
            )}

            {results.items_not_found?.length > 0 && (
              <div style={{marginTop: '16px', padding: '12px', background: '#FEF3C7', borderRadius: '8px', fontSize: '13px'}}>
                <strong>Items not found:</strong> {results.items_not_found.join(', ')}
              </div>
            )}
          </div>
        )}
      </main>

      {showStoreModal && selectedStore && (
        <div className="modal-overlay" onClick={() => setShowStoreModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{selectedStore.store_name}</h2>
              <button className="modal-close" onClick={() => setShowStoreModal(false)}>×</button>
            </div>
            
            <p style={{color: '#6B7280', marginBottom: '16px'}}>📍 {selectedStore.distance_km} km away</p>

            <h3 style={{marginBottom: '12px'}}>Price Details</h3>
            
            {selectedStore.item_prices?.map((item, index) => (
              <div key={index} className="item-detail-row">
                <span style={{textTransform: 'capitalize'}}>{item.name}</span>
                <span style={{fontWeight: '600', color: '#10B981'}}>₹{item.price}</span>
              </div>
            ))}

            <div className="item-detail-row" style={{marginTop: '16px', paddingTop: '16px', borderTop: '2px solid #E5E7EB', fontWeight: '700', fontSize: '18px'}}>
              <span>Total</span>
              <span style={{color: '#10B981'}}>₹{selectedStore.total_price}</span>
            </div>

            <button 
              className="btn-primary" 
              style={{marginTop: '20px', width: '100%'}}
              onClick={() => {
                const lat = selectedStore.latitude || 28.6139;
                const lng = selectedStore.longitude || 77.2090;
                window.open(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`, '_blank');
              }}
            >
              Open in Google Maps
            </button>
          </div>
        </div>
      )}

      {showAlertsModal && (
        <div className="modal-overlay" onClick={() => setShowAlertsModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Price Alerts</h2>
              <button className="modal-close" onClick={() => setShowAlertsModal(false)}>×</button>
            </div>
            
            {priceAlerts.length === 0 ? (
              <p style={{color: '#6B7280', textAlign: 'center', padding: '20px'}}>
                No price alerts set. Tap 🔔 on any item to get notified when price drops.
              </p>
            ) : (
              <>
                <p style={{fontSize: '13px', color: '#6B7280', marginBottom: '16px'}}>
                  You'll be notified when these items drop below your target price.
                </p>
                {priceAlerts.map((alert) => (
                  <div key={alert.id} className="alert-list-item">
                    <div>
                      <div className="alert-item">{alert.itemName}</div>
                      <div className="alert-target">Target: ₹{alert.targetPrice}</div>
                    </div>
                    <button className="btn-danger btn-sm" onClick={() => removePriceAlert(alert.id)}>Remove</button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {showAuthModal && (
        <div className="modal-overlay" onClick={() => setShowAuthModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{otpSent ? 'Enter OTP' : 'Login'}</h2>
              <button className="modal-close" onClick={() => { setShowAuthModal(false); setPhoneNumber(''); setOtp(''); setOtpSent(false); }}>×</button>
            </div>
            
            {otpSent ? (
              <div className="auth-form">
                <p style={{marginBottom: '16px', color: '#6B7280'}}>Enter the OTP sent to {phoneNumber}</p>
                <div className="form-group">
                  <input type="text" placeholder="Enter 6-digit OTP" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} />
                </div>
                <button className="btn btn-primary" onClick={verifyOTP} disabled={authLoading} style={{width: '100%', marginBottom: '12px'}}>
                  {authLoading ? 'Verifying...' : 'Verify OTP'}
                </button>
                <button className="btn btn-secondary" onClick={() => { setOtpSent(false); setOtp(''); }} style={{width: '100%'}}>Resend OTP</button>
              </div>
            ) : (
              <div className="auth-form">
                <p style={{marginBottom: '16px', color: '#6B7280'}}>Enter your phone number to login</p>
                <div className="form-group">
                  <input type="tel" placeholder="10-digit mobile number" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10))} maxLength={10} />
                </div>
                <button className="btn btn-primary" onClick={sendOTP} disabled={authLoading} style={{width: '100%'}}>
                  {authLoading ? 'Sending...' : 'Send OTP'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showListsModal && (
        <div className="modal-overlay" onClick={() => setShowListsModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>My Lists</h2>
              <button className="modal-close" onClick={() => setShowListsModal(false)}>×</button>
            </div>
            
            <div className="save-list-form">
              <input type="text" placeholder="New list name..." value={newListName} onChange={(e) => setNewListName(e.target.value)} />
              <button className="btn btn-primary" onClick={createList}>Save</button>
            </div>
            
            {savedLists.length === 0 ? (
              <p style={{textAlign: 'center', color: '#6B7280', padding: '20px'}}>No saved lists yet. Create one above!</p>
            ) : (
              <div className="saved-lists">
                {savedLists.map((list) => (
                  <div key={list.id} className="saved-list-item">
                    <div className="list-info" onClick={() => loadList(list)}>
                      <div className="list-name">{list.name}</div>
                      <div className="list-meta">{list.items?.length || 0} items</div>
                    </div>
                    <button className="btn-danger btn-sm" onClick={() => deleteList(list.id)}>Delete</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showBillScanner && (
        <div className="modal-overlay" onClick={() => setShowBillScanner(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📷 Scan Bill</h2>
              <button className="modal-close" onClick={() => setShowBillScanner(false)}>×</button>
            </div>
            
            {!scanLoading && scannedItems.length === 0 && (
              <div className="scan-upload-area">
                <label className="upload-label">
                  <div style={{fontSize: '48px', marginBottom: '12px'}}>🧾</div>
                  <div style={{fontWeight: '600', marginBottom: '4px'}}>Upload a bill image</div>
                  <div style={{fontSize: '13px', color: '#6B7280'}}>Take a photo or select an image of your grocery bill</div>
                  <input type="file" accept="image/*" onChange={handleBillUpload} style={{display: 'none'}} />
                </label>
              </div>
            )}
            
            {scanLoading && (
              <div className="loading">
                <div className="loading-spinner"></div>
                <p>Scanning bill...</p>
                <div style={{width: '200px', background: '#E5E7EB', borderRadius: '4px', height: '8px', margin: '16px auto'}}>
                  <div style={{width: `${scanProgress}%`, background: '#10B981', borderRadius: '4px', height: '100%', transition: 'width 0.3s'}}></div>
                </div>
                <p style={{fontSize: '12px', color: '#6B7280'}}>{scanProgress}% complete</p>
              </div>
            )}
            
            {!scanLoading && scannedItems.length > 0 && (
              <div>
                <p style={{marginBottom: '16px', color: '#6B7280'}}>Found {scannedItems.length} items:</p>
                <div className="scanned-items" style={{marginBottom: '16px'}}>
                  {scannedItems.map((item) => (
                    <span key={item} className="scanned-item-tag">{item}</span>
                  ))}
                </div>
                <div style={{display: 'flex', gap: '8px'}}>
                  <button className="btn btn-primary" style={{flex: 1}} onClick={addScannedItems}>
                    Add to List ({scannedItems.length})
                  </button>
                  <button className="btn btn-secondary" style={{flex: 1}} onClick={() => setScannedItems([])}>
                    Scan Again
                  </button>
                </div>
              </div>
            )}
            
            {!scanLoading && scannedItems.length === 0 && (
              <p style={{textAlign: 'center', color: '#6B7280', padding: '20px', fontSize: '13px'}}>
                Tip: Make sure the bill is clear and well-lit for best results
              </p>
            )}
          </div>
        </div>
      )}

      {showOrderModal && orderStore && (
        <div className="modal-overlay" onClick={() => setShowOrderModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>🛒 Place Order</h2>
              <button className="modal-close" onClick={() => setShowOrderModal(false)}>×</button>
            </div>
            
            <div style={{marginBottom: '16px', padding: '12px', background: '#F0FDF4', borderRadius: '8px'}}>
              <div style={{fontWeight: '600'}}>{orderStore.store_name}</div>
              <div style={{fontSize: '13px', color: '#6B7280'}}>📍 {orderStore.distance_km} km away</div>
            </div>
            
            <div style={{marginBottom: '16px'}}>
              <h4 style={{marginBottom: '8px'}}>Order Summary</h4>
              {orderStore.item_prices?.filter(ip => !ip.is_stale).map((item, idx) => (
                <div key={idx} className="item-row">
                  <span style={{textTransform: 'capitalize'}}>{item.name}</span>
                  <span>₹{item.price}</span>
                </div>
              ))}
              <div className="item-row" style={{borderTop: '2px solid #E5E7EB', marginTop: '8px', paddingTop: '8px'}}>
                <span style={{fontWeight: '600'}}>Subtotal</span>
                <span style={{fontWeight: '600', color: '#10B981'}}>₹{orderStore.total_price}</span>
              </div>
              <div className="item-row">
                <span>Delivery Fee</span>
                <span>{orderStore.total_price >= 500 ? 'FREE' : '₹30'}</span>
              </div>
              <div className="item-row" style={{fontWeight: '700', fontSize: '16px'}}>
                <span>Total</span>
                <span style={{color: '#10B981'}}>₹{orderStore.total_price >= 500 ? orderStore.total_price : orderStore.total_price + 30}</span>
              </div>
            </div>
            
            <div className="form-group">
              <label style={{display: 'block', marginBottom: '4px', fontWeight: '500'}}>Phone Number *</label>
              <input 
                type="tel" 
                value={deliveryPhone} 
                onChange={(e) => setDeliveryPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile number"
                style={{width: '100%', padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px'}}
              />
            </div>
            
            <div className="form-group">
              <label style={{display: 'block', marginBottom: '4px', fontWeight: '500'}}>Delivery Address</label>
              <textarea 
                value={deliveryAddress} 
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Enter your delivery address"
                rows={2}
                style={{width: '100%', padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px', resize: 'none'}}
              />
            </div>
            
            <div className="form-group">
              <label style={{display: 'block', marginBottom: '4px', fontWeight: '500'}}>Notes (Optional)</label>
              <input 
                type="text" 
                value={orderNotes} 
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Any special instructions"
                style={{width: '100%', padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px'}}
              />
            </div>
            
            <button 
              className="btn btn-primary" 
              style={{width: '100%', padding: '14px'}}
              onClick={placeOrder}
              disabled={ordering}
            >
              {ordering ? 'Placing Order...' : 'Place Order'}
            </button>
          </div>
        </div>
      )}

      {orderSuccess && (
        <div className="modal-overlay" onClick={() => setOrderSuccess(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>✅ Order Placed!</h2>
              <button className="modal-close" onClick={() => setOrderSuccess(null)}>×</button>
            </div>
            
            <div style={{textAlign: 'center', padding: '20px 0'}}>
              <div style={{fontSize: '48px', marginBottom: '16px'}}>🎉</div>
              <h3 style={{marginBottom: '8px'}}>Thank you for your order!</h3>
              <p style={{color: '#6B7280', marginBottom: '16px'}}>Order ID: {orderSuccess.id?.slice(0, 8)}</p>
            </div>
            
            <div style={{background: '#F3F4F6', padding: '16px', borderRadius: '12px', marginBottom: '16px'}}>
              <div className="item-row">
                <span>Subtotal</span>
                <span>₹{orderSuccess.subtotal}</span>
              </div>
              <div className="item-row">
                <span>Delivery Fee</span>
                <span>{orderSuccess.delivery_fee === 0 ? 'FREE' : `₹${orderSuccess.delivery_fee}`}</span>
              </div>
              <div className="item-row" style={{fontWeight: '700', fontSize: '18px'}}>
                <span>Total Paid</span>
                <span style={{color: '#10B981'}}>₹{orderSuccess.total}</span>
              </div>
            </div>
            
            <p style={{fontSize: '13px', color: '#6B7280', textAlign: 'center', marginBottom: '16px'}}>
              The store will confirm your order shortly. You'll receive updates on your registered phone number.
            </p>
            
            <button 
              className="btn btn-primary" 
              style={{width: '100%'}}
              onClick={() => {
                setOrderSuccess(null);
                setShowOrdersModal(true);
                fetchUserOrders();
              }}
            >
              View My Orders
            </button>
          </div>
        </div>
      )}

      {showOrdersModal && (
        <div className="modal-overlay" onClick={() => setShowOrdersModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📦 My Orders</h2>
              <button className="modal-close" onClick={() => setShowOrdersModal(false)}>×</button>
            </div>
            
            <button 
              className="btn btn-secondary" 
              style={{width: '100%', marginBottom: '16px'}}
              onClick={fetchUserOrders}
            >
              🔄 Refresh
            </button>
            
            {userOrders.length === 0 ? (
              <p style={{textAlign: 'center', color: '#6B7280', padding: '40px 0'}}>
                No orders yet. Start shopping!
              </p>
            ) : (
              <div style={{maxHeight: '400px', overflowY: 'auto'}}>
                {userOrders.map((order) => (
                  <div key={order.id} style={{border: '1px solid #E5E7EB', borderRadius: '12px', padding: '16px', marginBottom: '12px'}}>
                    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px'}}>
                      <div style={{fontWeight: '600'}}>{order.store_name || 'Store'}</div>
                      <span style={{
                        background: getStatusColor(order.status),
                        color: 'white',
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '11px',
                        fontWeight: '600'
                      }}>
                        {getStatusText(order.status)}
                      </span>
                    </div>
                    <div className="item-row">
                      <span>Items</span>
                      <span>{(order.items || []).length} items</span>
                    </div>
                    <div className="item-row" style={{fontWeight: '700'}}>
                      <span>Total</span>
                      <span style={{color: '#10B981'}}>₹{order.total}</span>
                    </div>
                    <div style={{fontSize: '12px', color: '#6B7280', marginTop: '8px'}}>
                      {new Date(order.created_at).toLocaleDateString()} at {new Date(order.created_at).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
              )}
            </div>
          </div>
        )}

      {showBudgetModal && (
        <div className="modal-overlay" onClick={() => setShowBudgetModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>💰 Budget Planner</h2>
              <button className="modal-close" onClick={() => setShowBudgetModal(false)}>×</button>
            </div>
            
            {user && (
              <div style={{marginBottom: '20px'}}>
                <h4 style={{marginBottom: '12px'}}>Your Budgets</h4>
                {userBudgets.length === 0 ? (
                  <p style={{color: '#6B7280', fontSize: '13px'}}>No budgets set yet</p>
                ) : (
                  userBudgets.map((budget) => (
                    <div key={budget.id} style={{background: '#F3F4F6', padding: '12px', borderRadius: '8px', marginBottom: '8px'}}>
                      <div style={{display: 'flex', justifyContent: 'space-between', marginBottom: '8px'}}>
                        <span style={{fontWeight: '600'}}>{budget.name}</span>
                        <span style={{color: '#10B981'}}>₹{budget.monthly_limit}</span>
                      </div>
                      <div style={{background: '#E5E7EB', borderRadius: '4px', height: '8px', marginBottom: '4px'}}>
                        <div style={{background: budget.percent_used > 80 ? '#EF4444' : '#10B981', borderRadius: '4px', height: '100%', width: `${budget.percent_used}%`}}></div>
                      </div>
                      <div style={{display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#6B7280'}}>
                        <span>Spent: ₹{budget.spent}</span>
                        <span>{budget.days_remaining} days left</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
            
            <div style={{borderTop: '2px solid #E5E7EB', paddingTop: '20px'}}>
              <h4 style={{marginBottom: '12px'}}>🎯 Optimize Your Cart</h4>
              <p style={{color: '#6B7280', fontSize: '13px', marginBottom: '12px'}}>
                Enter your monthly budget and we'll find the best products within your budget
              </p>
              
              <div style={{display: 'flex', gap: '8px', marginBottom: '16px'}}>
                <input 
                  type="number" 
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(parseInt(e.target.value) || 0)}
                  placeholder="Budget amount"
                  style={{flex: 1, padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px'}}
                />
                <button className="btn btn-primary" onClick={optimizeBudget}>Optimize</button>
              </div>
              
              {optimizedCart && (
                <div style={{background: '#F0FDF4', padding: '16px', borderRadius: '12px', marginTop: '16px'}}>
                  <div style={{textAlign: 'center', marginBottom: '16px'}}>
                    <div style={{fontSize: '32px', fontWeight: '700', color: '#10B981'}}>₹{optimizedCart.optimized_total}</div>
                    <div style={{fontSize: '13px', color: '#6B7280'}}>Total for {optimizedCart.items_count} items</div>
                  </div>
                  
                  {optimizedCart.savings > 0 && (
                    <div style={{background: '#D1FAE5', padding: '8px 12px', borderRadius: '8px', textAlign: 'center', marginBottom: '12px'}}>
                      <span style={{color: '#065F46', fontWeight: '600'}}>💰 Save ₹{optimizedCart.savings} with optimized cart!</span>
                    </div>
                  )}
                  
                  <div style={{maxHeight: '200px', overflowY: 'auto'}}>
                    {optimizedCart.cart?.slice(0, 10).map((item, idx) => (
                      <div key={idx} className="item-row">
                        <span>{item.name}</span>
                        <div>
                          <span style={{fontWeight: '600', color: '#10B981'}}>₹{item.price}</span>
                          <span style={{fontSize: '11px', color: '#6B7280', marginLeft: '8px'}}>@{item.store}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  
                  <button 
                    className="btn btn-primary" 
                    style={{width: '100%', marginTop: '12px'}}
                    onClick={() => {
                      if (optimizedCart.cart) {
                        const items = optimizedCart.cart.map(c => c.name);
                        setGroceryItems(items);
                        setShowBudgetModal(false);
                      }
                    }}
                  >
                    Add to List
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showAutoOrdersModal && (
        <div className="modal-overlay" onClick={() => setShowAutoOrdersModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>🔄 Auto Orders</h2>
              <button className="modal-close" onClick={() => setShowAutoOrdersModal(false)}>×</button>
            </div>
            
            {user ? (
              <>
                <div style={{marginBottom: '20px'}}>
                  <h4 style={{marginBottom: '12px'}}>Create Auto Order</h4>
                  <p style={{color: '#6B7280', fontSize: '13px', marginBottom: '12px'}}>
                    Set up recurring orders for your regular groceries
                  </p>
                  
                  {groceryItems.length > 0 && (
                    <div style={{background: '#F3F4F6', padding: '12px', borderRadius: '8px', marginBottom: '12px'}}>
                      <div style={{fontSize: '12px', color: '#6B7280', marginBottom: '4px'}}>Current list:</div>
                      <div style={{fontSize: '13px'}}>{groceryItems.slice(0, 5).join(', ')}{groceryItems.length > 5 ? '...' : ''}</div>
                    </div>
                  )}
                  
                  <div className="form-group">
                    <input 
                      type="text" 
                      value={newAutoOrderName}
                      onChange={(e) => setNewAutoOrderName(e.target.value)}
                      placeholder="e.g., Weekly Groceries"
                      style={{width: '100%', padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px', marginBottom: '8px'}}
                    />
                  </div>
                  
                  <select 
                    value={newAutoOrderFrequency}
                    onChange={(e) => setNewAutoOrderFrequency(e.target.value)}
                    style={{width: '100%', padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px', marginBottom: '12px'}}
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="biweekly">Bi-weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                  
                  <button className="btn btn-primary" style={{width: '100%'}} onClick={createAutoOrder}>
                    Create Auto Order
                  </button>
                </div>
                
                <div style={{borderTop: '2px solid #E5E7EB', paddingTop: '20px'}}>
                  <h4 style={{marginBottom: '12px'}}>Your Auto Orders</h4>
                  {userAutoOrders.length === 0 ? (
                    <p style={{color: '#6B7280', textAlign: 'center', padding: '20px'}}>
                      No auto orders yet
                    </p>
                  ) : (
                    userAutoOrders.map((order) => (
                      <div key={order.id} style={{border: '1px solid #E5E7EB', borderRadius: '8px', padding: '12px', marginBottom: '8px'}}>
                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                          <div>
                            <div style={{fontWeight: '600'}}>{order.name}</div>
                            <div style={{fontSize: '12px', color: '#6B7280'}}>
                              {order.frequency} • Next: {new Date(order.next_order_date).toLocaleDateString()}
                            </div>
                          </div>
                          <button 
                            className="btn btn-danger btn-sm"
                            onClick={() => deleteAutoOrder(order.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div style={{textAlign: 'center', padding: '40px 0'}}>
                <div style={{fontSize: '48px', marginBottom: '12px'}}>🔐</div>
                <p style={{marginBottom: '16px', color: '#6B7280'}}>Login to create auto orders</p>
                <button className="btn btn-primary" onClick={() => { setShowAutoOrdersModal(false); setShowAuthModal(true); }}>
                  Login
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

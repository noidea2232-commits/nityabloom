/* NityaBloom Shared State, Cart Persistence, Portal Lock, Orders, Quotes & Tactile Chrome */
(function (global) {
  'use strict';

  var KEYS = {
    USER: 'nb_auth_user_v1',
    ZONE: 'nb_zone_location_v1',
    PORTAL: 'nb_active_portal_v1',
    CART: 'nb_cart_v1',
    SELECTED_PRODUCT: 'nb_selected_product_v1',
    SEARCH_QUERY: 'nb_search_query_v1',
    ADDRESSES: 'nb_addresses_v1',
    ORDERS: 'nb_orders_v1',
    QUOTES: 'nb_custom_quotes_v1',
    SELECTED_QUOTE: 'nb_selected_quote_v1',
    SELECTED_ORDER: 'nb_selected_order_v1'
  };

  var ZONES = [
    {
      id: 1,
      name: 'Zone 1',
      area: 'Indiranagar & Koramangala',
      eta: '30–40 min Express',
      defaultAddress: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
      shortArea: 'Indiranagar, 560038'
    },
    {
      id: 2,
      name: 'Zone 2',
      area: 'Malleswaram & Sadashivanagar',
      eta: '35–45 min Morning Dispatch',
      defaultAddress: '8th Cross, Sampige Road, Malleswaram, Bengaluru 560003',
      shortArea: 'Malleswaram, 560003'
    },
    {
      id: 3,
      name: 'Zone 3',
      area: 'Jayanagar & JP Nagar',
      eta: '35–45 min Morning Dispatch',
      defaultAddress: '28th Main, 4th Block, Jayanagar, Bengaluru 560011',
      shortArea: 'Jayanagar, 560011'
    },
    {
      id: 4,
      name: 'Zone 4',
      area: 'Whitefield & Marathahalli',
      eta: '45–60 min Hub Express',
      defaultAddress: 'ITPL Main Road, Brookefield, Whitefield, Bengaluru 560066',
      shortArea: 'Whitefield, 560066'
    },
    {
      id: 5,
      name: 'Zone 5',
      area: 'HSR Layout & Electronic City',
      eta: '40–55 min Morning Dispatch',
      defaultAddress: '27th Main, Sector 1, HSR Layout, Bengaluru 560102',
      shortArea: 'HSR Layout, 560102'
    }
  ];

  var PRODUCTS = {
    'home:marigold': {
      id: 'home:marigold',
      name: 'Gendu Marigold',
      category: 'Pooja Fresh · Flowers',
      desc: 'Bright orange morning-harvested Gendu Marigold blooms cut before dawn and packed in breathable banana leaves for torans and daily pooja.',
      img: '../../images/prod_marigold.jpg',
      inStock: true,
      packs: [
        { label: '250 g', packKey: '250g', price: 35 },
        { label: '500 g', packKey: '500g', price: 65, default: true },
        { label: '1 kg', packKey: '1kg', price: 120 },
        { label: '2 kg', packKey: '2kg', price: 230 }
      ]
    },
    'home:jasmine': {
      id: 'home:jasmine',
      name: 'Madurai Malli Jasmine String',
      category: 'Pooja Fresh · Flowers',
      desc: 'Hand-strung before 5:00 AM with tight white buds and wrapped in fresh banana leaf to hold fragrance through evening aarti.',
      img: '../../images/prod_jasmine.jpg',
      inStock: true,
      packs: [
        { label: 'String (1m)', packKey: '1m String', price: 120, default: true },
        { label: '250 g', packKey: '250g', price: 185 },
        { label: '500 g', packKey: '500g', price: 350 },
        { label: '1 kg', packKey: '1kg', price: 680 }
      ]
    },
    'home:tomato': {
      id: 'home:tomato',
      name: 'Nati Tomato',
      category: 'Farm Fresh · Vegetables',
      desc: 'Vine-ripened tangy Nati tomatoes harvested from Kolar farms this morning, sorted by hand for daily kitchen prep.',
      img: '../../images/prod_tomato.jpg',
      inStock: true,
      packs: [
        { label: '500 g', packKey: '500g', price: 24 },
        { label: '1 kg', packKey: '1kg', price: 42, default: true },
        { label: '2 kg', packKey: '2kg', price: 80 }
      ]
    },
    'home:banana': {
      id: 'home:banana',
      name: 'Yelakki Banana',
      category: 'Orchard Pick · Fruits',
      desc: 'Sweet, thin-skinned Yelakki bananas ideal for naivedyam offerings and daily family snacking.',
      img: '../../images/prod_banana.jpg',
      inStock: true,
      packs: [
        { label: 'Bunch', packKey: 'Bunch', price: 88, default: true },
        { label: '500 g', packKey: '500g', price: 52 },
        { label: '1 kg', packKey: '1kg', price: 95 }
      ]
    },
    'home:camphor': {
      id: 'home:camphor',
      name: 'Bhimseni Camphor',
      category: 'Pooja Essentials · Pure',
      desc: '100% pure pine-derived Bhimseni camphor crystals that burn cleanly without residue during daily aarti.',
      img: '../../images/prod_camphor.jpg',
      inStock: false,
      packs: [
        { label: '250 g', packKey: '250g', price: 145, default: true },
        { label: '500 g', packKey: '500g', price: 280 }
      ]
    }
  };

  var DEFAULT_CART = {
    initialized: true,
    items: {
      'home:jasmine': {
        id: 'home:jasmine',
        portal: 'home',
        name: 'Madurai Malli Jasmine String',
        shortName: 'Jasmine string',
        pack: '1m String',
        price: 120,
        qty: 1,
        img: '../../images/home_shop_jasmine.jpg'
      },
      'hotel:onion': {
        id: 'hotel:onion',
        portal: 'hotel',
        name: 'Nashik Red Onion',
        shortName: 'Nashik Red Onion',
        pack: '25 kg bag',
        price: 750,
        perKg: 30,
        qty: 2,
        img: '../../images/prod_onion.jpg'
      },
      'hotel:potato': {
        id: 'hotel:potato',
        portal: 'hotel',
        name: 'Kolar Potato',
        shortName: 'Kolar Potato',
        pack: '30 kg bag',
        price: 660,
        perKg: 22,
        qty: 1,
        img: '../../images/prod_potato.jpg'
      },
      'hotel:tomato': {
        id: 'hotel:tomato',
        portal: 'hotel',
        name: 'Nati Tomato',
        shortName: 'Nati Tomato',
        pack: 'Bulk crate',
        price: 740,
        perKg: 37,
        qty: 1,
        img: '../../images/prod_tomato.jpg'
      }
    }
  };

  var DEFAULT_ADDRESSES = {
    home: [
      { id: 'addr-h1', label: 'Home', name: 'Kavitha Subramanian', address: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038' },
      { id: 'addr-h2', label: 'Parents', name: 'Subramanian R.', address: '4th Block, Jayanagar, Bengaluru 560011' }
    ],
    hotel: [
      { id: 'addr-b1', label: 'Main Kitchen', name: 'Udupi Grand · Receiving Bay 2', address: '80 Feet Road, Koramangala, Bengaluru 560034' },
      { id: 'addr-b2', label: 'Canteen Annex', name: 'Udupi Grand Tech Park Canteen', address: 'Outer Ring Road, Bellandur, Bengaluru 560103' }
    ],
    custom: [
      { id: 'addr-c1', label: 'Event Venue', name: 'Sri Lakshmi Temple Hall', address: '8th Cross, Malleswaram, Bengaluru 560003' },
      { id: 'addr-c2', label: 'Sabha Hall', name: 'Jayanagar 4th Block Function', address: '28th Main, Jayanagar, Bengaluru 560011' }
    ]
  };

  var DEFAULT_ORDERS = {
    home: [
      { id: 'NB-10482', status: 'active', badge: 'Out for delivery', meta: 'Today, 6:15 AM · 30-40 min Express · Jasmine string, Gendu Marigold, Nati Tomato', total: 842, address: '12th Main, Indiranagar, Bengaluru 560038' },
      { id: 'NB-10449', status: 'delivered', badge: 'Delivered', meta: '30 Nov 2026 · Within 1 hour · Yelakki Banana, Bhimseni Camphor', total: 233, address: '12th Main, Indiranagar, Bengaluru 560038' },
      { id: 'NB-10391', status: 'delivered', badge: 'Delivered', meta: '26 Nov 2026 · Evening · Gendu Marigold (500 g)', total: 65, address: '4th Block, Jayanagar, Bengaluru 560011' },
      { id: 'NB-10355', status: 'cancelled', badge: 'Cancelled', meta: '21 Nov 2026 · Night · Nati Tomato (1 kg)', total: 42, address: '12th Main, Indiranagar, Bengaluru 560038' }
    ],
    hotel: [
      { id: '#NB-HC-4082', window: 'Mon, 30 Nov · Within 24 hours', summary: '2 Onion bags, 1 Potato bag, 1 Tomato crate', total: 2900, status: 'Delivered' },
      { id: '#NB-HC-4109', window: 'Wed, 2 Dec · Within 24 hours', summary: '2 Banana crates, 1 Rice flower crate', total: 2900, status: 'Scheduled' },
      { id: '#NB-HC-4134', window: 'Fri, 4 Dec · Scheduled 3-day window', summary: '3 Onion bags, 2 Tomato crates', total: 3730, status: 'Awaiting confirmation' }
    ]
  };

  var DEFAULT_QUOTES = [
    {
      id: 'NB-Q-2048',
      date: '2 Dec 2026',
      title: 'Malleswaram Temple Hall',
      delivery: '6 Dec 2026, 5:30 AM – 6:30 AM · 8th Cross, Malleswaram',
      status: 'Pending',
      items: [
        { name: 'Gendu Marigold Garland (2m)', qty: 25, unit: 'garland', rate: 0 },
        { name: 'Madurai Malli Jasmine String', qty: 40, unit: 'm', rate: 0 },
        { name: 'Banana Leaves (Whole)', qty: 200, unit: 'bunch', rate: 0 },
        { name: 'Paneer Rose Petals', qty: 12, unit: 'kg', rate: 0 }
      ],
      deliveryFee: 0,
      total: 0
    },
    {
      id: 'NB-Q-2041',
      date: '1 Dec 2026',
      title: 'Jayanagar 4th Block Function',
      delivery: '6 Dec 2026, 5:30 AM – 6:30 AM · 28th Main, Jayanagar',
      status: 'Quoted',
      items: [
        { name: 'Gendu Marigold Garland (2m)', qty: 25, unit: 'garland', rate: 140 },
        { name: 'Madurai Malli Jasmine String (m)', qty: 40, unit: 'm', rate: 95 },
        { name: 'Bhimseni Camphor (250 g pack)', qty: 3, unit: 'pack', rate: 300 }
      ],
      deliveryFee: 250,
      total: 8450
    },
    {
      id: 'NB-Q-2019',
      date: '24 Nov 2026',
      title: 'Basavanagudi',
      delivery: '25 Nov 2026, 5:30 AM – 6:30 AM · DVG Road, Basavanagudi',
      status: 'Paid',
      items: [
        { name: 'Gendu Marigold Garland (2m)', qty: 20, unit: 'garland', rate: 140 },
        { name: 'Madurai Malli Jasmine String (m)', qty: 30, unit: 'm', rate: 95 }
      ],
      deliveryFee: 200,
      total: 5850
    }
  ];

  function readJSON(key, fallback) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, val) {
    try {
      global.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  function getUser() { return readJSON(KEYS.USER, null); }
  function setUser(user) { writeJSON(KEYS.USER, user); }
  function getZone() { return readJSON(KEYS.ZONE, null); }
  function setZone(zoneObj) { writeJSON(KEYS.ZONE, zoneObj); }

  function getActivePortal() {
    try { return global.localStorage.getItem(KEYS.PORTAL) || null; } catch (e) { return null; }
  }

  function setActivePortal(portal) {
    try {
      if (portal) global.localStorage.setItem(KEYS.PORTAL, portal);
      else global.localStorage.removeItem(KEYS.PORTAL);
    } catch (e) {}
    notifyParentShell();
  }

  function clearPortalLock() { setActivePortal(null); }

  function logoutAll() {
    try {
      global.localStorage.removeItem(KEYS.PORTAL);
      global.localStorage.removeItem(KEYS.USER);
      global.localStorage.removeItem(KEYS.ZONE);
    } catch (e) {}
    notifyParentShell();
  }

  function notifyParentShell() {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbSyncPortalLock === 'function') {
        global.parent.nbSyncPortalLock();
      }
    } catch (e) {}
  }

  function navigate(screenId, fallbackHref) {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbGo === 'function') {
        global.parent.nbGo(screenId);
        return;
      }
    } catch (e) {}
    global.location.href = fallbackHref || ('../' + screenId + '/code.html');
  }

  function getSelectedProduct() {
    try { return global.localStorage.getItem(KEYS.SELECTED_PRODUCT) || 'home:jasmine'; } catch (e) { return 'home:jasmine'; }
  }

  function setSelectedProduct(pid) {
    try { if (pid) global.localStorage.setItem(KEYS.SELECTED_PRODUCT, pid); } catch (e) {}
  }

  function getSearchQuery() {
    try { return global.localStorage.getItem(KEYS.SEARCH_QUERY) || ''; } catch (e) { return ''; }
  }

  function setSearchQuery(q) {
    try {
      if (q) global.localStorage.setItem(KEYS.SEARCH_QUERY, q);
      else global.localStorage.removeItem(KEYS.SEARCH_QUERY);
    } catch (e) {}
  }

  function getAddresses(portal) {
    var all = readJSON(KEYS.ADDRESSES, null);
    if (!all) {
      all = JSON.parse(JSON.stringify(DEFAULT_ADDRESSES));
      writeJSON(KEYS.ADDRESSES, all);
    }
    var p = portal || 'home';
    return all[p] || [];
  }

  function addAddress(portal, entry) {
    var all = readJSON(KEYS.ADDRESSES, null) || JSON.parse(JSON.stringify(DEFAULT_ADDRESSES));
    var p = portal || 'home';
    if (!all[p]) all[p] = [];
    var item = {
      id: 'addr-' + Date.now(),
      label: entry.label || 'Saved',
      name: entry.name || 'Customer',
      address: entry.address
    };
    all[p].unshift(item);
    writeJSON(KEYS.ADDRESSES, all);
    return item;
  }

  function getOrders(portal) {
    var all = readJSON(KEYS.ORDERS, null);
    if (!all) {
      all = JSON.parse(JSON.stringify(DEFAULT_ORDERS));
      writeJSON(KEYS.ORDERS, all);
    }
    return all[portal || 'home'] || [];
  }

  function addOrder(portal, order) {
    var all = readJSON(KEYS.ORDERS, null) || JSON.parse(JSON.stringify(DEFAULT_ORDERS));
    var p = portal || 'home';
    if (!all[p]) all[p] = [];
    all[p].unshift(order);
    writeJSON(KEYS.ORDERS, all);
    try { global.localStorage.setItem(KEYS.SELECTED_ORDER, order.id); } catch (e) {}
    return order;
  }

  function getSelectedOrder() {
    try { return global.localStorage.getItem(KEYS.SELECTED_ORDER) || null; } catch (e) { return null; }
  }

  function setSelectedOrder(id) {
    try { if (id) global.localStorage.setItem(KEYS.SELECTED_ORDER, id); } catch (e) {}
  }

  function getQuotes() {
    var list = readJSON(KEYS.QUOTES, null);
    if (!list) {
      list = JSON.parse(JSON.stringify(DEFAULT_QUOTES));
      writeJSON(KEYS.QUOTES, list);
    }
    return list;
  }

  function addQuote(quote) {
    var list = getQuotes();
    list.unshift(quote);
    writeJSON(KEYS.QUOTES, list);
    return quote;
  }

  function markQuotePaid(quoteId) {
    var list = getQuotes();
    var found = null;
    list.forEach(function (q) {
      if (q.id === quoteId) {
        q.status = 'Paid';
        found = q;
      }
    });
    writeJSON(KEYS.QUOTES, list);
    return found;
  }

  function getSelectedQuoteId() {
    try { return global.localStorage.getItem(KEYS.SELECTED_QUOTE) || 'NB-Q-2041'; } catch (e) { return 'NB-Q-2041'; }
  }

  function setSelectedQuoteId(id) {
    try { if (id) global.localStorage.setItem(KEYS.SELECTED_QUOTE, id); } catch (e) {}
  }

  function getCartStore() {
    var store = readJSON(KEYS.CART, null);
    if (!store || !store.items) {
      store = JSON.parse(JSON.stringify(DEFAULT_CART));
      writeJSON(KEYS.CART, store);
    }
    return store;
  }

  function saveCartStore(store) { writeJSON(KEYS.CART, store); }

  function getPortalItems(portal) {
    var store = getCartStore();
    var p = portal || 'home';
    return Object.keys(store.items)
      .map(function (k) { return store.items[k]; })
      .filter(function (item) { return item && item.portal === p && item.qty > 0; });
  }

  function getItem(productId) {
    var store = getCartStore();
    return store.items[productId] || null;
  }

  function getPortalSummary(portal) {
    var items = getPortalItems(portal);
    var count = 0;
    var total = 0;
    items.forEach(function (it) {
      count += Number(it.qty) || 0;
      total += (Number(it.qty) || 0) * (Number(it.price) || 0);
    });
    return { count: count, total: total, items: items };
  }

  function addToCart(productId, meta) {
    if (!productId) return null;
    var store = getCartStore();
    var existing = store.items[productId];
    var info = meta || {};
    var portal = info.portal || (existing && existing.portal) || (productId.indexOf('hotel:') === 0 ? 'hotel' : productId.indexOf('custom:') === 0 ? 'custom' : 'home');
    if (existing) {
      existing.qty = (Number(existing.qty) || 0) + (Number(info.delta) || 1);
      if (info.pack) existing.pack = info.pack;
      if (typeof info.price === 'number' && !isNaN(info.price)) existing.price = info.price;
      if (info.name) existing.name = info.name;
      if (info.img) existing.img = info.img;
    } else {
      store.items[productId] = {
        id: productId,
        portal: portal,
        name: info.name || 'Fresh Item',
        shortName: info.shortName || info.name || 'Fresh Item',
        pack: info.pack || 'Standard',
        price: Number(info.price) || 0,
        qty: Number(info.qty) || 1,
        img: info.img || '../../images/prod_marigold.jpg'
      };
    }
    saveCartStore(store);
    dispatchCartChanged(portal, store.items[productId]);
    return store.items[productId];
  }

  function updateCartQty(productId, newQty, meta) {
    var store = getCartStore();
    var existing = store.items[productId];
    var qty = Math.max(0, Number(newQty) || 0);
    var portal = (existing && existing.portal) || (meta && meta.portal) || 'home';
    if (qty === 0) {
      delete store.items[productId];
    } else if (existing) {
      existing.qty = qty;
      if (meta && meta.pack) existing.pack = meta.pack;
      if (meta && typeof meta.price === 'number' && !isNaN(meta.price)) existing.price = meta.price;
    } else if (meta) {
      store.items[productId] = {
        id: productId,
        portal: portal,
        name: meta.name || 'Fresh Item',
        shortName: meta.shortName || meta.name || 'Fresh Item',
        pack: meta.pack || 'Standard',
        price: Number(meta.price) || 0,
        qty: qty,
        img: meta.img || '../../images/prod_marigold.jpg'
      };
    }
    saveCartStore(store);
    dispatchCartChanged(portal, store.items[productId] || null);
    return qty;
  }

  function clearPortalCart(portal) {
    var store = getCartStore();
    var p = portal || 'home';
    Object.keys(store.items).forEach(function (k) {
      if (store.items[k] && store.items[k].portal === p) {
        delete store.items[k];
      }
    });
    saveCartStore(store);
    dispatchCartChanged(p, null);
  }

  function dispatchCartChanged(portal, item) {
    try {
      global.dispatchEvent(new CustomEvent('nb:cart-changed', {
        detail: { portal: portal, item: item, summary: getPortalSummary(portal) }
      }));
    } catch (e) {}
  }

  function formatINR(num) {
    return '₹' + (Number(num) || 0).toLocaleString('en-IN');
  }

  function animateHeaderCart(portal) {
    var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var summary = getPortalSummary(portal || detectPortalFromPage());
    var countEl = document.getElementById('header-cart-count');
    var cartBtn = document.getElementById('header-cart-btn') || document.getElementById('sticky-panel-cart-btn');
    if (countEl) {
      countEl.setAttribute('aria-live', 'polite');
      countEl.textContent = String(summary.count);
      if (!reduceMotion) {
        countEl.classList.remove('nb-badge-pop');
        void countEl.offsetWidth;
        countEl.classList.add('nb-badge-pop');
      }
    }
    if (cartBtn && !reduceMotion) {
      cartBtn.classList.remove('nb-header-cart-bounce');
      void cartBtn.offsetWidth;
      cartBtn.classList.add('nb-header-cart-bounce');
    }
  }

  function detectPortalFromPage() {
    var title = (document.title || '').toLowerCase();
    var href = (global.location.href || '').toLowerCase();
    if (title.indexOf('hotel') !== -1 || href.indexOf('hotel_canteen') !== -1) return 'hotel';
    if (title.indexOf('custom') !== -1 || href.indexOf('nityabloom_custom') !== -1) return 'custom';
    if (title.indexOf('home') !== -1 || href.indexOf('nityabloom_home') !== -1) return 'home';
    return null;
  }

  function openAddressesModal(portal) {
    var p = portal || detectPortalFromPage() || 'home';
    var existing = document.getElementById('nb-addr-modal-backdrop');
    if (existing) existing.remove();

    var backdrop = document.createElement('div');
    backdrop.id = 'nb-addr-modal-backdrop';
    backdrop.setAttribute('data-nb-local', 'true');
    backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(43,38,34,0.28);z-index:80;display:flex;align-items:center;justify-content:center;padding:16px;';

    var titleMap = {
      home: 'Saved home addresses',
      hotel: 'Kitchen & receiving bays',
      custom: 'Saved event & temple venues'
    };

    var card = document.createElement('section');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.style.cssText = 'width:100%;max-width:480px;max-height:90dvh;overflow-y:auto;background:#E8E4DD;color:#2B2622;border-radius:28px;padding:24px;box-shadow:16px 16px 36px rgba(120,110,95,0.35),-8px -8px 24px #FFFFFF;display:flex;flex-direction:column;gap:16px;font-family:"Nunito",sans-serif;';

    function renderModalBody() {
      var list = getAddresses(p);
      var zone = getZone();
      card.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
          '<h2 style="font-family:\'Fraunces\',sans-serif;font-weight:600;font-size:24px;line-height:30px;margin:0;color:#2B2622;">' + (titleMap[p] || 'Saved addresses') + '</h2>' +
          '<button type="button" id="nb-addr-close" data-nb-local="true" aria-label="Close addresses" style="min-width:44px;min-height:44px;border:0;border-radius:22px;background:#E8E4DD;color:#2B2622;box-shadow:4px 4px 9px #CBC5BA,-4px -4px 9px #FFFFFF;cursor:pointer;font-weight:800;">✕</button>' +
        '</div>' +
        (zone && zone.address ? '<div style="background:#EFEBE4;border-radius:20px;padding:12px 14px;box-shadow:inset 4px 4px 9px #CBC5BA,inset -4px -4px 9px #FFFFFF;font-size:13px;"><strong style="color:#2B2622;">Active Zone ' + zone.zoneId + ':</strong> <span style="color:#5C554D;">' + zone.address + '</span></div>' : '') +
        '<div id="nb-addr-list" style="display:flex;flex-direction:column;gap:10px;">' +
          list.map(function (a) {
            return '<div style="background:#EFEBE4;border-radius:20px;padding:12px 14px;box-shadow:inset 4px 4px 9px #CBC5BA,inset -4px -4px 9px #FFFFFF;display:flex;flex-direction:column;gap:4px;">' +
              '<span style="align-self:flex-start;padding:2px 10px;border-radius:22px;background:' + (p === 'hotel' ? '#DCE8CC' : p === 'custom' ? '#EADFC8' : '#EFC7A4') + ';font-size:12px;font-weight:700;color:#2B2622;">' + a.label + '</span>' +
              '<span style="font-weight:700;font-size:14px;color:#2B2622;">' + a.name + '</span>' +
              '<span style="font-size:13px;color:#5C554D;">' + a.address + '</span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<form id="nb-addr-add-form" data-nb-local="true" style="display:flex;flex-direction:column;gap:10px;padding-top:6px;">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            '<input id="nb-addr-label" type="text" placeholder="Label (e.g. Gate 2)" required style="min-height:44px;padding:8px 12px;border:0;border-radius:20px;background:#E8E4DD;color:#2B2622;box-shadow:inset 4px 4px 9px #CBC5BA,inset -4px -4px 9px #FFFFFF;font-size:14px;">' +
            '<input id="nb-addr-name" type="text" placeholder="Contact / Bay" required style="min-height:44px;padding:8px 12px;border:0;border-radius:20px;background:#E8E4DD;color:#2B2622;box-shadow:inset 4px 4px 9px #CBC5BA,inset -4px -4px 9px #FFFFFF;font-size:14px;">' +
          '</div>' +
          '<input id="nb-addr-text" type="text" placeholder="Full Bengaluru address &amp; pincode" required style="min-height:44px;padding:8px 12px;border:0;border-radius:20px;background:#E8E4DD;color:#2B2622;box-shadow:inset 4px 4px 9px #CBC5BA,inset -4px -4px 9px #FFFFFF;font-size:14px;">' +
          '<button type="submit" data-nb-local="true" style="min-height:44px;border:0;border-radius:22px;background:#C74A17;color:#FFFFFF;font-weight:800;font-size:14px;box-shadow:6px 6px 14px #CBC5BA,-6px -6px 14px #FFFFFF;cursor:pointer;">Save address</button>' +
        '</form>';

      card.querySelector('#nb-addr-close').addEventListener('click', function () { backdrop.remove(); });
      card.querySelector('#nb-addr-add-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var l = (card.querySelector('#nb-addr-label').value || '').trim();
        var n = (card.querySelector('#nb-addr-name').value || '').trim();
        var t = (card.querySelector('#nb-addr-text').value || '').trim();
        if (!t) return;
        addAddress(p, { label: l || 'Saved', name: n || 'NityaBloom Contact', address: t });
        renderModalBody();
      });
    }

    renderModalBody();
    backdrop.appendChild(card);
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
  }

  function hydrateProfileChrome() {
    var user = getUser();
    var zone = getZone();

    if (user && user.name) {
      document.querySelectorAll('details summary span[data-design-text-token="tabular-md"]').forEach(function (el) {
        el.textContent = user.name;
      });
    }

    if (zone && zone.shortArea) {
      document.querySelectorAll('header [data-lucide="map-pin"]').forEach(function (pin) {
        var wrapper = pin.parentElement;
        var span = wrapper && wrapper.querySelector('span');
        if (span) span.textContent = zone.shortArea;
      });
    }

    // Bind logout links & Saved addresses links cleanly inside active portal
    document.querySelectorAll('a').forEach(function (a) {
      var txt = (a.textContent || '').trim().toLowerCase();
      var href = a.getAttribute('href') || '';
      if (txt === 'log out' || txt === 'logout') {
        a.addEventListener('click', function () {
          clearPortalLock();
        });
      }
      if (href === '#addresses' || txt === 'saved addresses') {
        var portal = detectPortalFromPage();
        if (portal === 'hotel' || portal === 'custom' || href === '#addresses') {
          a.setAttribute('data-nb-local', 'true');
          a.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (portal === 'home' && !href.startsWith('#')) {
              navigate('nityabloom_home_account', '../nityabloom_home_account/code.html');
            } else if (portal === 'home') {
              navigate('nityabloom_home_account', '../nityabloom_home_account/code.html');
            } else {
              openAddressesModal(portal);
            }
          });
        }
      }
    });

    // Sync header cart count from persisted localStorage on page load
    var portal = detectPortalFromPage();
    if (portal === 'home' || portal === 'hotel') {
      var summary = getPortalSummary(portal);
      var countEl = document.getElementById('header-cart-count');
      if (countEl) {
        countEl.setAttribute('aria-live', 'polite');
        countEl.textContent = String(summary.count);
      }
    }

    // Add tactile press pulse for .section-tactile and .card-wake
    var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      document.addEventListener('pointerdown', function (e) {
        var card = e.target.closest('.card-wake');
        if (card && !e.target.closest('button, a, input, select, textarea')) {
          card.classList.add('is-card-pressed');
          setTimeout(function () { card.classList.remove('is-card-pressed'); }, 180);
        }
        var sec = e.target.closest('.section-tactile');
        if (sec && !e.target.closest('button, a, input, select, textarea')) {
          sec.classList.add('is-section-pressed');
          setTimeout(function () { sec.classList.remove('is-section-pressed'); }, 180);
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', hydrateProfileChrome);

  global.addToCart = addToCart;
  global.NityaBloomState = {
    ZONES: ZONES,
    PRODUCTS: PRODUCTS,
    getUser: getUser,
    setUser: setUser,
    getZone: getZone,
    setZone: setZone,
    getActivePortal: getActivePortal,
    setActivePortal: setActivePortal,
    clearPortalLock: clearPortalLock,
    logoutAll: logoutAll,
    navigate: navigate,
    getSelectedProduct: getSelectedProduct,
    setSelectedProduct: setSelectedProduct,
    getSearchQuery: getSearchQuery,
    setSearchQuery: setSearchQuery,
    getAddresses: getAddresses,
    addAddress: addAddress,
    openAddressesModal: openAddressesModal,
    getOrders: getOrders,
    addOrder: addOrder,
    getSelectedOrder: getSelectedOrder,
    setSelectedOrder: setSelectedOrder,
    getQuotes: getQuotes,
    addQuote: addQuote,
    markQuotePaid: markQuotePaid,
    getSelectedQuoteId: getSelectedQuoteId,
    setSelectedQuoteId: setSelectedQuoteId,
    getItem: getItem,
    getPortalItems: getPortalItems,
    getPortalSummary: getPortalSummary,
    addToCart: addToCart,
    updateCartQty: updateCartQty,
    clearPortalCart: clearPortalCart,
    animateHeaderCart: animateHeaderCart,
    formatINR: formatINR,
    detectPortalFromPage: detectPortalFromPage
  };
})(window);

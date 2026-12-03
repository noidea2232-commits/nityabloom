/* NityaBloom Shared State, Unified API Client, Cart Persistence, Portal Lock & Tactile Chrome */
(function (global) {
  'use strict';

  var KEYS = {
    USER: 'nb_auth_user_v1',
    ZONE: 'nb_zone_location_v1',
    PORTAL: 'nb_active_portal_v1',
    CART: 'nb_cart_v1',
    LAST_ORDER: 'nb_last_order_v1',
    LAST_TRACK_TOKEN: 'nb_last_tracking_token_v1'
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

  function getUser() {
    return readJSON(KEYS.USER, null);
  }

  function setUser(user) {
    writeJSON(KEYS.USER, user);
  }

  function getZone() {
    return readJSON(KEYS.ZONE, null);
  }

  function setZone(zoneObj) {
    writeJSON(KEYS.ZONE, zoneObj);
  }

  function getActivePortal() {
    try {
      return global.localStorage.getItem(KEYS.PORTAL) || null;
    } catch (e) {
      return null;
    }
  }

  function setActivePortal(portal) {
    try {
      if (portal) global.localStorage.setItem(KEYS.PORTAL, portal);
      else global.localStorage.removeItem(KEYS.PORTAL);
    } catch (e) {}
    notifyParentShell();
  }

  function clearPortalLock() {
    setActivePortal(null);
  }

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

  function navigateToScreen(screenId, query) {
    var qs = query ? (query.charAt(0) === '?' ? query : '?' + query) : '';
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbGo === 'function') {
        if (qs) {
          try {
            global.sessionStorage.setItem('nb_nav_query', qs);
          } catch (e) {}
        }
        global.parent.nbGo(screenId);
        return;
      }
    } catch (e) {}
    global.location.href = '../' + screenId + '/code.html' + qs;
  }

  // ============================================================================
  // UNIFIED API CLIENT (Same-origin HttpOnly 60-day Cookie Auth)
  // ============================================================================

  async function nbApi(path, options) {
    var opts = Object.assign({ credentials: 'include' }, options || {});
    var headers = Object.assign({}, opts.headers || {});
    if (opts.body && typeof opts.body !== 'string' && !(opts.body instanceof FormData)) {
      opts.body = JSON.stringify(opts.body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    } else if (typeof opts.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    opts.headers = headers;

    var res = await fetch(path, opts);
    var data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }

    if (!res.ok) {
      var msg = (data && (data.error || data.message)) || ('Request failed (' + res.status + ')');
      var err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function sendWhatsAppOtp(phone, fullName) {
    var res = await nbApi('/api/auth/send-otp', {
      method: 'POST',
      body: { phone: phone, full_name: fullName }
    });
    var existing = getUser() || {};
    setUser(Object.assign({}, existing, {
      name: fullName || existing.name || '',
      phone: phone,
      phone_e164: res.phone_e164,
      otpCode: res.dev_otp || undefined
    }));
    return res;
  }

  async function verifyWhatsAppOtp(phone, otp, fullName, categoryMode) {
    var res = await nbApi('/api/auth/verify-otp', {
      method: 'POST',
      body: {
        phone: phone,
        otp: otp,
        full_name: fullName,
        category_mode: categoryMode
      }
    });
    if (res && res.user) {
      setUser({
        id: res.user.id,
        name: res.user.full_name,
        phone: (res.user.phone_e164 || '').replace(/^\+91/, ''),
        phone_e164: res.user.phone_e164,
        role: res.user.role,
        category_mode: res.user.category_mode,
        default_zone_id: res.user.default_zone_id,
        verified: true
      });
    }
    if (res && res.saved_zone) {
      setZone({
        zoneId: res.saved_zone.id,
        name: res.saved_zone.name,
        area: res.saved_zone.area,
        shortArea: res.saved_zone.short_area,
        address1: res.saved_zone.default_address
      });
    }
    if (res && res.active_portal) {
      setActivePortal(res.active_portal);
    }
    return res;
  }

  async function hydrateSession() {
    try {
      var res = await nbApi('/api/auth/me', { method: 'GET' });
      if (res && res.user) {
        setUser({
          id: res.user.id,
          name: res.user.full_name,
          phone: (res.user.phone_e164 || '').replace(/^\+91/, ''),
          phone_e164: res.user.phone_e164,
          role: res.user.role,
          category_mode: res.user.category_mode,
          default_zone_id: res.user.default_zone_id,
          saved_addresses: res.user.saved_addresses || [],
          verified: true
        });
        if (res.saved_zone) {
          setZone({
            zoneId: res.saved_zone.id,
            name: res.saved_zone.name,
            area: res.saved_zone.area,
            shortArea: res.saved_zone.short_area,
            address1: res.saved_zone.default_address
          });
        }
        return res;
      }
    } catch (e) {
      // Unauthenticated (401) or offline fallback
    }
    return null;
  }

  async function logoutSession() {
    try {
      await nbApi('/api/auth/logout', { method: 'POST' });
    } catch (e) {}
    logoutAll();
  }

  async function fetchZonesAndSlots(mode) {
    var qs = mode ? '?mode=' + encodeURIComponent(mode) : '';
    return nbApi('/api/zones' + qs, { method: 'GET' });
  }

  async function checkPincode(pincode) {
    return nbApi('/api/zones/check-pincode', {
      method: 'POST',
      body: { pincode: pincode }
    });
  }

  async function fetchDynamicCatalog(opts) {
    var o = opts || {};
    var params = new URLSearchParams();
    if (o.mode) params.set('mode', o.mode);
    if (o.zoneId) params.set('zone_id', String(o.zoneId));
    if (o.slotId) params.set('slot_id', String(o.slotId));
    if (o.category) params.set('category', o.category);
    if (o.q) params.set('q', o.q);
    return nbApi('/api/catalog?' + params.toString(), { method: 'GET' });
  }

  async function createOrderAndPay(opts) {
    var orderRes = await nbApi('/api/orders', {
      method: 'POST',
      body: {
        category_mode: opts.categoryMode || 'home',
        zone_id: opts.zoneId || null,
        slot_id: opts.slotId,
        pincode: opts.pincode,
        delivery_address: opts.address,
        items: opts.items
      }
    });

    if (orderRes && orderRes.order) {
      writeJSON(KEYS.LAST_ORDER, orderRes.order);
      if (orderRes.order.tracking_token) {
        try {
          global.localStorage.setItem(KEYS.LAST_TRACK_TOKEN, orderRes.order.tracking_token);
        } catch (e) {}
      }
    }

    var payRes = await nbApi('/api/payments/phonepe/initiate', {
      method: 'POST',
      body: { order_number: orderRes.order.order_number }
    });

    if (payRes.mock) {
      await nbApi('/api/payments/mock-complete', {
        method: 'POST',
        body: { merchant_txn_id: payRes.merchant_txn_id, code: 'PAYMENT_SUCCESS' }
      });
      return { order: orderRes.order, payment: payRes, completedMock: true };
    }

    if (payRes.redirect_url) {
      global.location.href = payRes.redirect_url;
    }
    return { order: orderRes.order, payment: payRes, completedMock: false };
  }

  async function submitCustomQuotation(opts) {
    return nbApi('/api/quotations', {
      method: 'POST',
      body: {
        zone_id: opts.zoneId || null,
        delivery_date: opts.deliveryDate,
        delivery_address: opts.deliveryAddress,
        notes: opts.notes || '',
        items: opts.items
      }
    });
  }

  async function approveAndPayQuotation(quoteNumber) {
    await nbApi('/api/quotations/' + encodeURIComponent(quoteNumber) + '/approve', {
      method: 'POST'
    });
    var payRes = await nbApi('/api/payments/phonepe/initiate', {
      method: 'POST',
      body: { quote_number: quoteNumber }
    });
    if (payRes.mock) {
      await nbApi('/api/payments/mock-complete', {
        method: 'POST',
        body: { merchant_txn_id: payRes.merchant_txn_id, code: 'PAYMENT_SUCCESS' }
      });
      return { payment: payRes, completedMock: true };
    }
    if (payRes.redirect_url) {
      global.location.href = payRes.redirect_url;
    }
    return { payment: payRes, completedMock: false };
  }

  // ============================================================================
  // CART & CHROME HELPERS
  // ============================================================================

  function getCartStore() {
    var store = readJSON(KEYS.CART, null);
    if (!store || !store.items) {
      store = JSON.parse(JSON.stringify(DEFAULT_CART));
      writeJSON(KEYS.CART, store);
    }
    return store;
  }

  function saveCartStore(store) {
    writeJSON(KEYS.CART, store);
  }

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

    // Bind logout links so they clear the portal lock and revoke server session cleanly
    document.querySelectorAll('a').forEach(function (a) {
      var txt = (a.textContent || '').trim().toLowerCase();
      if (txt === 'log out' || txt === 'logout') {
        a.addEventListener('click', function () {
          logoutSession();
        });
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

    // Hydrate 60-day session silently in background
    hydrateSession();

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
  global.nbApi = nbApi;
  global.NityaBloomState = {
    ZONES: ZONES,
    getUser: getUser,
    setUser: setUser,
    getZone: getZone,
    setZone: setZone,
    getActivePortal: getActivePortal,
    setActivePortal: setActivePortal,
    clearPortalLock: clearPortalLock,
    logoutAll: logoutAll,
    getItem: getItem,
    getPortalItems: getPortalItems,
    getPortalSummary: getPortalSummary,
    addToCart: addToCart,
    updateCartQty: updateCartQty,
    animateHeaderCart: animateHeaderCart,
    formatINR: formatINR,
    detectPortalFromPage: detectPortalFromPage,
    navigateToScreen: navigateToScreen,
    // API Client & Auth/Checkout Helpers
    nbApi: nbApi,
    sendWhatsAppOtp: sendWhatsAppOtp,
    verifyWhatsAppOtp: verifyWhatsAppOtp,
    hydrateSession: hydrateSession,
    logoutSession: logoutSession,
    fetchZonesAndSlots: fetchZonesAndSlots,
    checkPincode: checkPincode,
    fetchDynamicCatalog: fetchDynamicCatalog,
    createOrderAndPay: createOrderAndPay,
    submitCustomQuotation: submitCustomQuotation,
    approveAndPayQuotation: approveAndPayQuotation
  };
  global.NBState = global.NityaBloomState;
})(window);

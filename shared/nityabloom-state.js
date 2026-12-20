/* NityaBloom Shared State, Cart Persistence, Portal Lock, Admin Sync, Live GPS & Delivery Telemetry */
(function (global) {
  'use strict';

  var CONFIG = global.NITYABLOOM_CONFIG = Object.assign({
    CONTACT_CTA_HREF: '#contact-placeholder',
    CONTACT_CTA_LABEL: 'Need help? Contact us',
    CONTACT_PHONE_PLACEHOLDER: '+91 00000 00000 (placeholder)',
    WHATSAPP_SHARE_PLACEHOLDER: 'https://wa.me/?text='
  }, global.NITYABLOOM_CONFIG || {});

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
    SELECTED_ORDER: 'nb_selected_order_v1',
    CATALOG_DRAFT: 'nb_admin_catalog_draft_v1',
    CATALOG_PUBLISHED: 'nb_admin_catalog_pub_v1',
    CATALOG_META: 'nb_admin_catalog_meta_v1',
    PRICING_CONFIG: 'nb_pricing_config_v1',
    RIDERS: 'nb_riders_v1',
    CUSTOMERS: 'nb_admin_customers_v1',
    HOTEL_WINDOW: 'nb_hotel_window_v1'
  };

  var ZONES = [
    {
      id: 1,
      name: 'Zone 1',
      area: 'Malur',
      eta: '30–40 min Express',
      defaultAddress: 'Main Road, Near Railway Station, Malur, 563130',
      shortArea: 'Malur, 563130',
      lat: 13.0037,
      lng: 77.9383
    },
    {
      id: 2,
      name: 'Zone 2',
      area: 'Chikka Tirupathi',
      eta: '35–45 min Morning Dispatch',
      defaultAddress: 'Temple Street, Chikka Tirupathi, 563160',
      shortArea: 'Chikka Tirupathi, 563160',
      lat: 12.8936,
      lng: 77.8689
    },
    {
      id: 3,
      name: 'Zone 3',
      area: 'Varthur',
      eta: '35–45 min Morning Dispatch',
      defaultAddress: 'Varthur Main Road, Near Police Station, Bengaluru 560087',
      shortArea: 'Varthur, 560087',
      lat: 12.9406,
      lng: 77.7469
    },
    {
      id: 4,
      name: 'Zone 4',
      area: 'Yeshwanthpur',
      eta: '45–60 min Hub Express',
      defaultAddress: 'APMC Yard Road, Yeshwanthpur, Bengaluru 560022',
      shortArea: 'Yeshwanthpur, 560022',
      lat: 13.0250,
      lng: 77.5340
    },
    {
      id: 5,
      name: 'Zone 5',
      area: 'Jayanagar & JP Nagar',
      eta: '40–55 min Morning Dispatch',
      defaultAddress: '28th Main, 4th Block, Jayanagar, Bengaluru 560011',
      shortArea: 'Jayanagar, 560011',
      lat: 12.9299,
      lng: 77.5838
    }
  ];

  var PRODUCTS = {
    'home:marigold': {
      id: 'home:marigold',
      name: 'Gendu Marigold',
      category: 'Pooja Fresh · Flowers',
      shopCat: 'Flowers',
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
      shopCat: 'Flowers',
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
      shopCat: 'Vegetables',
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
      shopCat: 'Fruits',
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
      shopCat: 'Pooja essentials',
      desc: '100% pure pine-derived Bhimseni camphor crystals that burn cleanly without residue during daily aarti.',
      img: '../../images/prod_camphor.jpg',
      inStock: false,
      packs: [
        { label: '250 g', packKey: '250g', price: 145, default: true },
        { label: '500 g', packKey: '500g', price: 280 }
      ]
    }
  };

  var DEFAULT_CATALOG = {
    home: {
      categories: ['Flowers', 'Vegetables', 'Fruits', 'Pooja essentials'],
      items: [
        { id: 'h1', clientId: 'home:marigold', name: 'Gendu Marigold', category: 'Flowers', img: '../../images/prod_marigold.jpg', desc: 'Bright orange morning-harvested Gendu Marigold blooms cut before dawn and packed in breathable banana leaves for torans and daily pooja.', packs: [{ label: '250 g', packKey: '250g', price: 35 }, { label: '500 g', packKey: '500g', price: 65, default: true }, { label: '1 kg', packKey: '1kg', price: 120 }, { label: '2 kg', packKey: '2kg', price: 230 }], stock: 'in', vis: 'visible' },
        { id: 'h2', clientId: 'home:jasmine', name: 'Madurai Malli Jasmine String', category: 'Flowers', img: '../../images/prod_jasmine.jpg', desc: 'Hand-strung before 5:00 AM with tight white buds and wrapped in fresh banana leaf to hold fragrance through evening aarti.', packs: [{ label: '1 m String', packKey: '1m String', price: 120, default: true }, { label: '250 g', packKey: '250g', price: 185 }, { label: '500 g', packKey: '500g', price: 350 }], stock: 'in', vis: 'visible' },
        { id: 'h3', clientId: 'home:tomato', name: 'Nati Tomato', category: 'Vegetables', img: '../../images/prod_tomato.jpg', desc: 'Vine-ripened tangy Nati tomatoes harvested from Kolar farms this morning, sorted by hand for daily kitchen prep.', packs: [{ label: '500 g', packKey: '500g', price: 24 }, { label: '1 kg', packKey: '1kg', price: 42, default: true }, { label: '2 kg', packKey: '2kg', price: 80 }], stock: 'in', vis: 'visible' },
        { id: 'h4', clientId: 'home:banana', name: 'Yelakki Banana', category: 'Fruits', img: '../../images/prod_banana.jpg', desc: 'Sweet, thin-skinned Yelakki bananas ideal for naivedyam offerings and daily family snacking.', packs: [{ label: 'Bunch', packKey: 'Bunch', price: 88, default: true }, { label: '500 g', packKey: '500g', price: 52 }, { label: '1 kg', packKey: '1kg', price: 95 }], stock: 'in', vis: 'visible' },
        { id: 'h5', clientId: 'home:camphor', name: 'Bhimseni Camphor', category: 'Pooja essentials', img: '../../images/prod_camphor.jpg', desc: '100% pure pine-derived Bhimseni camphor crystals that burn cleanly without residue during daily aarti.', packs: [{ label: '250 g', packKey: '250g', price: 145, default: true }, { label: '500 g', packKey: '500g', price: 280 }], stock: 'out', vis: 'visible' }
      ]
    },
    hotel: {
      categories: ['Vegetables', 'Fruits', 'Flowers'],
      items: [
        { id: 'hc1', clientId: 'hotel:onion', name: 'Nashik Red Onion', category: 'Vegetables', img: '../../images/prod_onion.jpg', desc: 'Graded dry red onions for commercial kitchens.', packs: [{ label: '25 kg bag', perKg: 30, price: 750, default: true }, { label: '50 kg sack', perKg: 28, price: 1400 }], stock: 'in', vis: 'visible' },
        { id: 'hc2', clientId: 'hotel:potato', name: 'Kolar Potato', category: 'Vegetables', img: '../../images/prod_potato.jpg', desc: 'Washed medium-large cooking potatoes.', packs: [{ label: '30 kg bag', perKg: 22, price: 660, default: true }, { label: '50 kg sack', perKg: 21, price: 1050 }], stock: 'in', vis: 'visible' },
        { id: 'hc3', clientId: 'hotel:tomato', name: 'Nati Tomato', category: 'Vegetables', img: '../../images/prod_tomato.jpg', desc: '20 kg vented crate for kitchen prep.', packs: [{ label: 'Bulk crate', perKg: 37, price: 740, default: true }, { label: '25 kg crate', perKg: 35, price: 875 }], stock: 'in', vis: 'visible' },
        { id: 'hc4', clientId: 'hotel:banana', name: 'Banana bunches', category: 'Fruits', img: '../../images/prod_banana.jpg', desc: '10-dozen ripening-graded bunches.', packs: [{ label: '10 dozen', perKg: 95, price: 950, default: true }, { label: '20 dozen', perKg: 90, price: 1800 }], stock: 'in', vis: 'visible' },
        { id: 'hc5', clientId: 'hotel:rice-flowers', name: 'Rice flowers', category: 'Flowers', img: '../../images/prod_rice_flowers.jpg', desc: 'Fresh temple & reception decor blooms.', packs: [{ label: 'Bulk crate', perKg: 100, price: 1000, default: true }, { label: 'Double crate', perKg: 95, price: 1900 }], stock: 'in', vis: 'visible' }
      ]
    },
    custom: {
      categories: ['Event Garlands', 'Bulk Pooja Kits', 'Produce Hampers'],
      items: [
        { id: 'c1', clientId: 'custom:marigold-garland', name: 'Gendu Marigold Garland (2m)', category: 'Event Garlands', img: '../../images/prod_marigold.jpg', desc: 'Thick 2-meter event garlands made to order.', packs: [{ label: '1 garland', price: 140, default: true }, { label: '25 pcs', price: 3500 }], stock: 'in', vis: 'visible' },
        { id: 'c2', clientId: 'custom:jasmine-string', name: 'Madurai Malli Jasmine String', category: 'Event Garlands', img: '../../images/prod_jasmine.jpg', desc: 'Event-grade fresh jasmine strands.', packs: [{ label: '1 m', price: 95, default: true }, { label: '40 m', price: 3800 }], stock: 'in', vis: 'visible' },
        { id: 'c3', clientId: 'custom:camphor-bulk', name: 'Bhimseni Camphor Bulk Pack', category: 'Bulk Pooja Kits', img: '../../images/prod_camphor.jpg', desc: 'Temple & festival camphor packs.', packs: [{ label: '250 g pack', price: 300, default: true }, { label: '1 kg', price: 1150 }], stock: 'in', vis: 'visible' }
      ]
    }
  };

  var DEFAULT_PRICING_CONFIG = {
    home: {
      rates: [
        { id: 'r1', clientId: 'home:marigold', packMatch: '500', item: 'Gendu Marigold (500 g)', category: 'Flowers', yesterday: 60, today: 65 },
        { id: 'r2', clientId: 'home:jasmine', packMatch: '1', item: 'Madurai Malli Jasmine (1 m)', category: 'Flowers', yesterday: 110, today: 120 },
        { id: 'r3', clientId: 'home:tomato', packMatch: '1 kg', item: 'Nati Tomato (1 kg)', category: 'Vegetables', yesterday: 46, today: 42 },
        { id: 'r4', clientId: 'home:banana', packMatch: 'Bunch', item: 'Yelakki Banana (Bunch)', category: 'Fruits', yesterday: 82, today: 88 },
        { id: 'r5', clientId: 'home:camphor', packMatch: '250', item: 'Bhimseni Camphor (250 g)', category: 'Pooja essentials', yesterday: 145, today: 145 },
        { id: 'r6', item: 'Curry Leaves (250 g)', category: 'Vegetables', yesterday: 22, today: 25 },
        { id: 'r7', item: 'Pooja Betel Leaves (20 pcs)', category: 'Pooja essentials', yesterday: 30, today: 35 }
      ],
      zones: [
        { id: 'z1', name: 'Zone 1 — Malur', areas: 'Malur, Kolar Road, Malur Town', fee: 29, adj: 0 },
        { id: 'z2', name: 'Zone 2 — Chikka Tirupathi', areas: 'Chikka Tirupathi, Sarjapur-Malur Rd', fee: 39, adj: 2 },
        { id: 'z3', name: 'Zone 3 — Varthur', areas: 'Varthur, Whitefield Main Rd, Gunjur', fee: 39, adj: 3 },
        { id: 'z4', name: 'Zone 4 — Yeshwanthpur', areas: 'Yeshwanthpur, Tumkur Rd, Malleswaram West', fee: 59, adj: 5 },
        { id: 'z5', name: 'Zone 5 — Jayanagar & JP Nagar', areas: 'Jayanagar, JP Nagar, BTM, Basavanagudi', fee: 49, adj: 4 }
      ],
      slots: [
        { id: 's1', name: '30-40 min Express', window: 'Dispatched from nearest zone hub', fee: 29, enabled: true },
        { id: 's2', name: 'Within 1 hour', window: 'Next scheduled neighbourhood run', fee: 15, enabled: true },
        { id: 's3', name: 'Evening', window: '5:00 PM – 7:00 PM before evening aarti', fee: 0, enabled: true },
        { id: 's4', name: 'Night', window: '8:00 PM – 10:00 PM for next morning', fee: 0, enabled: true }
      ]
    },
    hotel: {
      rates: [
        { id: 'hr1', clientId: 'hotel:onion', packMatch: '25', item: 'Nashik Red Onion (25 kg bag)', category: 'Vegetables', yesterday: 720, today: 750 },
        { id: 'hr2', clientId: 'hotel:potato', packMatch: '30', item: 'Kolar Potato (30 kg bag)', category: 'Vegetables', yesterday: 640, today: 660 },
        { id: 'hr3', clientId: 'hotel:tomato', packMatch: 'Bulk', item: 'Nati Tomato (Bulk crate)', category: 'Vegetables', yesterday: 760, today: 740 },
        { id: 'hr4', clientId: 'hotel:banana', packMatch: '10', item: 'Banana bunches (10 dozen)', category: 'Fruits', yesterday: 920, today: 950 },
        { id: 'hr5', clientId: 'hotel:rice-flowers', packMatch: 'Bulk', item: 'Rice flowers (Bulk crate)', category: 'Flowers', yesterday: 960, today: 1000 }
      ],
      zones: [
        { id: 'hz1', name: 'Zone 1 — Kitchen Hub', areas: 'Koramangala, Indiranagar, MG Road, Ulsoor', fee: 92, adj: 0 },
        { id: 'hz2', name: 'Zone 2 — Tech Corridor', areas: 'Bellandur, Whitefield, Outer Ring Road', fee: 140, adj: 2 }
      ],
      slots: [
        { id: 'hs1', name: 'Within 24 hours', window: 'Next morning 5:00 AM – 8:00 AM', fee: 92, enabled: true },
        { id: 'hs2', name: 'Within 48 hours', window: '48-hour morning dispatch', fee: 45, enabled: true },
        { id: 'hs3', name: 'Scheduled 3-day window', window: 'Tue / Thu / Sat 5:00 AM', fee: 0, enabled: true }
      ]
    },
    custom: {
      rates: [
        { id: 'cr1', item: 'Gendu Marigold Garland (2m)', category: 'Event Garlands', yesterday: 135, today: 140 },
        { id: 'cr2', item: 'Madurai Jasmine String (1 m)', category: 'Event Garlands', yesterday: 90, today: 95 },
        { id: 'cr3', item: 'Bhimseni Camphor (250 g pack)', category: 'Bulk Pooja Kits', yesterday: 300, today: 300 }
      ],
      zones: [
        { id: 'cz1', name: 'Bengaluru City Van', areas: 'All BBMP limits', fee: 250, adj: 0 },
        { id: 'cz2', name: 'Outskirts & Resorts', areas: 'Devanahalli, Kanakapura Rd, Mysore Rd', fee: 550, adj: 5 }
      ],
      customSettings: {
        deliveryFee: 250,
        freeThreshold: 12000,
        quoteValidityHours: 48,
        advanceNoticeHours: 24
      }
    }
  };

  var DEFAULT_RIDERS = [
    { id: 'r1', name: 'Manjunath K.', phone: '+91 98455 11209', hub: 'Indiranagar Hub', vehicle: 'KA-03-HK-4821', duty: 'on', load: '1 active' },
    { id: 'r2', name: 'Suresh R.', phone: '+91 98451 88321', hub: 'Koramangala Hub', vehicle: 'KA-01-MJ-2204', duty: 'on', load: '0 active' },
    { id: 'r3', name: 'Prakash V.', phone: '+91 99001 45210', hub: 'Jayanagar Hub', vehicle: 'KA-05-NB-9102', duty: 'on', load: '1 active' },
    { id: 'r4', name: 'Raghavendra M.', phone: '+91 97400 77812', hub: 'Whitefield Hub', vehicle: 'KA-53-TW-1140', duty: 'off', load: 'Off shift' }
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
      {
        id: 'NB-10482',
        portal: 'home',
        customer: 'Ramesh Nair',
        phone: '+91 98450 12345',
        area: 'Indiranagar',
        zone: 'Zone 1 (+₹29)',
        slot: '30-40 min Express',
        itemsText: '2 × Jasmine string, 2 × Gendu Marigold (500 g), 1 × Nati Tomato (1 kg)',
        status: 'active',
        badge: 'Out for delivery',
        paymentStatus: 'Paid · TXN-PP-89241',
        rider: 'Manjunath K.',
        deliveryOtp: '7392',
        otpStatus: 'Pending verification',
        customerCoords: { lat: 12.9718, lng: 77.6412 },
        riderLocation: { lat: 12.9752, lng: 77.6384, etaMin: 12, distanceKm: 1.4, progress: 0.55 },
        dateISO: '2026-12-04',
        meta: 'Today, 6:15 AM · 30-40 min Express · Jasmine string, Gendu Marigold, Nati Tomato',
        total: 842,
        address: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038'
      },
      {
        id: 'NB-10449',
        portal: 'home',
        customer: 'Ramesh Nair',
        phone: '+91 98450 12345',
        area: 'Indiranagar',
        zone: 'Zone 1 (+₹15)',
        slot: 'Within 1 hour',
        itemsText: '1 × Yelakki Banana, 1 × Bhimseni Camphor',
        status: 'delivered',
        badge: 'Delivered',
        paymentStatus: 'Paid · TXN-PP-88912',
        rider: 'Suresh R.',
        deliveryOtp: '4821',
        otpStatus: 'Verified',
        dateISO: '2026-11-30',
        meta: '30 Nov 2026 · Within 1 hour · Yelakki Banana, Bhimseni Camphor',
        total: 233,
        address: '12th Main, Indiranagar, Bengaluru 560038'
      },
      {
        id: 'NB-10391',
        portal: 'home',
        customer: 'Subramanian R.',
        phone: '+91 97412 33098',
        area: 'Jayanagar',
        zone: 'Zone 3 (+₹39)',
        slot: 'Evening',
        itemsText: '1 × Gendu Marigold (500 g)',
        status: 'delivered',
        badge: 'Delivered',
        paymentStatus: 'Paid · TXN-PP-88401',
        rider: 'Prakash V.',
        deliveryOtp: '9104',
        otpStatus: 'Verified',
        dateISO: '2026-11-26',
        meta: '26 Nov 2026 · Evening · Gendu Marigold (500 g)',
        total: 65,
        address: '4th Block, Jayanagar, Bengaluru 560011'
      },
      {
        id: 'NB-10355',
        portal: 'home',
        customer: 'Kavitha Deshmukh',
        phone: '+91 97412 33098',
        area: 'HSR Layout',
        zone: 'Zone 5 (+₹49)',
        slot: 'Night',
        itemsText: '1 × Nati Tomato (1 kg)',
        status: 'cancelled',
        badge: 'Cancelled',
        paymentStatus: 'Refunded',
        rider: 'Unassigned',
        deliveryOtp: '0000',
        otpStatus: 'Not generated',
        dateISO: '2026-11-21',
        meta: '21 Nov 2026 · Night · Nati Tomato (1 kg)',
        total: 42,
        address: '27th Main, HSR Layout, Bengaluru 560102'
      }
    ],
    hotel: [
      {
        id: '#NB-HC-4109',
        portal: 'hotel',
        customer: 'Annapurna Catering',
        phone: '+91 98801 44510',
        area: 'Koramangala',
        zone: 'Zone 1 (+₹92)',
        slot: 'Within 24 hours',
        itemsText: '2 × Banana bunches, 1 × Rice flowers (Bulk crate)',
        window: 'Wed, 2 Dec · Within 24 hours',
        summary: '2 Banana crates, 1 Rice flower crate',
        total: 2900,
        paymentStatus: 'Paid · TXN-PP-89190',
        rider: 'Unassigned',
        deliveryOtp: '6194',
        otpStatus: 'Not generated',
        dateISO: '2026-12-04',
        status: 'Scheduled',
        badge: 'Scheduled',
        address: '80 Feet Road, Koramangala Receiving Bay 2, Bengaluru 560034'
      },
      {
        id: '#NB-HC-4134',
        portal: 'hotel',
        customer: 'Udupi Grand Kitchen',
        phone: '+91 98801 44510',
        area: 'Bellandur',
        zone: 'Zone 2 (+₹140)',
        slot: 'Scheduled 3-day window',
        itemsText: '3 × Onion bags, 2 × Tomato crates',
        window: 'Fri, 4 Dec · Scheduled 3-day window',
        summary: '3 Onion bags, 2 Tomato crates',
        total: 3730,
        paymentStatus: 'Paid · TXN-PP-89302',
        rider: 'Prakash V.',
        deliveryOtp: '5518',
        otpStatus: 'Pending verification',
        dateISO: '2026-12-04',
        status: 'Awaiting confirmation',
        badge: 'Awaiting confirmation',
        address: 'Outer Ring Road, Bellandur, Bengaluru 560103'
      },
      {
        id: '#NB-HC-4082',
        portal: 'hotel',
        customer: 'Udupi Grand Kitchen',
        phone: '+91 98801 44510',
        area: 'Koramangala',
        zone: 'Zone 1 (+₹92)',
        slot: 'Within 24 hours',
        itemsText: '2 × Onion bags, 1 × Potato bag, 1 × Tomato crate',
        window: 'Mon, 30 Nov · Within 24 hours',
        summary: '2 Onion bags, 1 Potato bag, 1 Tomato crate',
        total: 2900,
        paymentStatus: 'Paid · TXN-PP-88720',
        rider: 'Suresh R.',
        deliveryOtp: '3802',
        otpStatus: 'Verified',
        dateISO: '2026-11-30',
        status: 'Delivered',
        badge: 'Delivered',
        address: '80 Feet Road, Koramangala Receiving Bay 2, Bengaluru 560034'
      }
    ]
  };

  var DEFAULT_QUOTES = [
    {
      id: 'NB-Q-2048',
      customer: 'Lakshmi Narayanan',
      phone: '+91 98451 66210',
      date: '2 Dec 2026',
      title: 'Malleswaram Temple Hall',
      delivery: '6 Dec 2026, 5:30 AM – 6:30 AM · 8th Cross, Malleswaram',
      address: '8th Cross, Malleswaram, Bengaluru · 6 Dec, 5:30 AM',
      status: 'Pending',
      notes: 'Fresh morning harvest requested for temple pooja hall.',
      items: [
        { name: 'Gendu Marigold Garland (2m)', qty: 25, unit: 'garland', rate: 140 },
        { name: 'Madurai Malli Jasmine String', qty: 40, unit: 'm', rate: 95 },
        { name: 'Banana Leaves (Whole)', qty: 200, unit: 'bunch', rate: 25 },
        { name: 'Paneer Rose Petals', qty: 12, unit: 'kg', rate: 280 }
      ],
      deliveryFee: 250,
      total: 15910
    },
    {
      id: 'NB-Q-2041',
      customer: 'Sri Venkateshwara Sabha',
      phone: '+91 99002 77312',
      date: '1 Dec 2026',
      title: 'Jayanagar 4th Block Function',
      delivery: '6 Dec 2026, 5:30 AM – 6:30 AM · 28th Main, Jayanagar',
      address: '28th Main, Jayanagar 4th Block, Bengaluru · 6 Dec, 6:00 AM',
      status: 'Quoted',
      notes: 'Deliver to back temple gate before 6:00 AM.',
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
      customer: 'Annapurna Catering',
      phone: '+91 98801 44510',
      date: '24 Nov 2026',
      title: 'Basavanagudi',
      delivery: '25 Nov 2026, 5:30 AM – 6:30 AM · DVG Road, Basavanagudi',
      address: 'DVG Road, Basavanagudi, Bengaluru · 25 Nov, 5:30 AM',
      status: 'Paid',
      notes: 'Paid via PhonePe · TXN-PP-89012',
      items: [
        { name: 'Gendu Marigold Garland (2m)', qty: 20, unit: 'garland', rate: 140 },
        { name: 'Madurai Malli Jasmine String (m)', qty: 30, unit: 'm', rate: 95 }
      ],
      deliveryFee: 200,
      total: 5850
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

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

  function nbApi(path, opts) {
    var options = Object.assign({ credentials: 'include' }, opts || {});
    var headers = Object.assign({}, options.headers || {});
    if (options.body && typeof options.body !== 'string' && !(options.body instanceof FormData)) {
      options.body = JSON.stringify(options.body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    options.headers = headers;
    return fetch(path, options).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
          err.status = res.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  function fireBackground(promise) {
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {});
    }
  }

  function sendOtp(phone, name, turnstileToken) {
    return nbApi('/api/v1/auth/otp/send', {
      method: 'POST',
      body: { phone: phone, name: name, turnstileToken: turnstileToken }
    }).then(function (res) {
      var prev = getUser() || {};
      setUser(Object.assign({}, prev, {
        name: name || prev.name || '',
        phone: String(phone || '').replace(/\D/g, '').slice(-10),
        otpCode: res.dev_otp || undefined,
        whatsappConfigured: Boolean(res.whatsappConfigured),
        verified: false
      }));
      return res;
    });
  }

  function directEntry(phone, name) {
    return nbApi('/api/v1/auth/demo-entry', {
      method: 'POST',
      body: { phone: phone, name: name }
    }).then(function (res) {
      if (res && res.user) {
        setUser({
          id: res.user.id,
          name: res.user.name,
          phone: String(res.user.phone || '').replace(/^\+91/, ''),
          phone_e164: res.user.phone,
          role: res.user.role,
          verified: true
        });
        if (res.active_portal) {
          try { global.localStorage.setItem(KEYS.PORTAL, res.active_portal); } catch (e) {}
          notifyParentShell();
        }
      }
      return res;
    });
  }

  function verifyOtp(phone, otp, name) {
    return nbApi('/api/v1/auth/otp/verify', {
      method: 'POST',
      body: { phone: phone, otp: otp, name: name }
    }).then(function (res) {
      if (res && res.user) {
        setUser({
          id: res.user.id,
          name: res.user.name,
          phone: String(res.user.phone || '').replace(/^\+91/, ''),
          phone_e164: res.user.phone,
          role: res.user.role,
          verified: true
        });
        if (res.active_portal) {
          try { global.localStorage.setItem(KEYS.PORTAL, res.active_portal); } catch (e) {}
          notifyParentShell();
        }
      }
      return res;
    });
  }

  function initiatePhonePeCheckout(payload) {
    return nbApi('/api/v1/checkout/phonepe-init', {
      method: 'POST',
      body: payload
    });
  }

  var __nbConfigPromise = null;
  function getPublicConfig() {
    if (!__nbConfigPromise) {
      __nbConfigPromise = nbApi('/api/v1/config').catch(function () { return { googleMapsApiKey: null }; });
    }
    return __nbConfigPromise;
  }

  function initLiveGoogleMap(containerEl, initialOrder) {
    if (!containerEl) return;
    getPublicConfig().then(function (cfg) {
      if (!cfg || !cfg.googleMapsApiKey) return;
      function mountMap() {
        if (!global.google || !global.google.maps) return;
        var cust = (initialOrder && initialOrder.customerCoords) || { lat: 12.9718, lng: 77.6412 };
        var rider = (initialOrder && initialOrder.riderLocation) || { lat: 12.9752, lng: 77.6384 };
        containerEl.querySelectorAll('img, svg').forEach(function (el) { el.style.display = 'none'; });
        var mapDiv = containerEl.querySelector('.nb-gmap');
        if (!mapDiv) {
          mapDiv = document.createElement('div');
          mapDiv.className = 'nb-gmap w-full h-64 sm:h-80 lg:h-96 rounded-well';
          if (containerEl.classList.contains('h-36')) mapDiv.className = 'nb-gmap w-full h-36 rounded-well';
          containerEl.appendChild(mapDiv);
        }
        var map = new global.google.maps.Map(mapDiv, {
          center: { lat: rider.lat || cust.lat, lng: rider.lng || cust.lng },
          zoom: 14,
          disableDefaultUI: true,
          zoomControl: true
        });
        new global.google.maps.Marker({
          position: { lat: cust.lat, lng: cust.lng },
          map: map,
          title: 'Delivery Destination'
        });
        var riderMarker = new global.google.maps.Marker({
          position: { lat: rider.lat || cust.lat, lng: rider.lng || cust.lng },
          map: map,
          title: 'Delivery Partner'
        });
        global.addEventListener('nb:rider-location', function (ev) {
          var loc = ev && ev.detail && ev.detail.telemetry;
          if (loc && loc.lat != null && loc.lng != null) {
            var pos = { lat: Number(loc.lat), lng: Number(loc.lng) };
            riderMarker.setPosition(pos);
            map.panTo(pos);
          }
        });
      }
      if (global.google && global.google.maps) {
        mountMap();
      } else {
        var script = document.createElement('script');
        script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(cfg.googleMapsApiKey);
        script.async = true;
        script.onload = mountMap;
        document.head.appendChild(script);
      }
    });
  }

  function connectOrderTracking(orderId) {
    if (!orderId) return null;
    var cleanId = String(orderId).replace(/^#/, '');
    var closed = false;
    var pollTimer = null;
    var ws = null;

    function handleTelemetry(data) {
      if (!data) return;
      if (data.status_badge) {
        updateOrder(orderId, {
          status_badge: data.status_badge,
          badge: data.status_badge,
          otp_status: data.otp_status || undefined,
          otpStatus: data.otp_status || undefined
        });
      }
      if (data.lat != null && data.lng != null) {
        updateRiderLocation(orderId, {
          lat: data.lat,
          lng: data.lng,
          etaMin: data.etaMin || 10,
          distanceKm: data.distanceKm || 1.2,
          progress: typeof data.progress === 'number' ? data.progress : 0.5
        });
      }
      if (data.status_badge === 'Delivered') {
        stop();
      }
    }

    function pollOnce() {
      if (closed) return;
      nbApi('/api/v1/orders/' + encodeURIComponent(cleanId) + '/track')
        .then(handleTelemetry)
        .catch(function () {});
    }

    function startPolling() {
      if (pollTimer || closed) return;
      pollOnce();
      pollTimer = setInterval(pollOnce, 5000);
    }

    try {
      var proto = global.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + global.location.host + '/api/v1/orders/' + encodeURIComponent(cleanId) + '/track');
      ws.onmessage = function (ev) {
        try { handleTelemetry(JSON.parse(ev.data)); } catch (e) {}
      };
      ws.onerror = function () { startPolling(); };
      ws.onclose = function () { if (!closed) startPolling(); };
    } catch (e) {
      startPolling();
    }

    function stop() {
      closed = true;
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    }

    return { stop: stop };
  }

  function renderAdminAuthGate(statusCode, currentRole) {
    if (document.getElementById('nb-admin-auth-gate')) return;
    var overlay = document.createElement('div');
    overlay.id = 'nb-admin-auth-gate';
    overlay.setAttribute('data-nb-local', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(43,38,34,0.58);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Nunito",sans-serif;';

    var title = statusCode === 403 ? 'Admin Operations Gate' : 'Admin Dashboard Sign-In';
    var subtitle = statusCode === 403
      ? 'Currently signed in as "' + (currentRole || 'customer') + '". Sign in with an approved Admin number or enter the local UI preview gate to inspect Orders, Catalog, Pricing, Quotes & Customers.'
      : 'Restricted Operations Portal (Orders, Catalog, Pricing & Slots, Quotes & Dispatch, Customers). Sign in with an Admin number or unlock local preview.';

    overlay.innerHTML =
      '<div style="width:100%;max-width:440px;background:#F7F4EE;color:#2B2622;border:1px solid #E2DDD3;border-radius:24px;padding:28px;box-shadow:0 16px 38px rgba(43,38,34,0.18);display:flex;flex-direction:column;gap:16px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
          '<span style="padding:4px 12px;border-radius:9999px;background:#EFC7A4;color:#2B2622;border:1px solid #E2DDD3;font-size:12px;font-weight:800;">/admin gate · ' + (statusCode || 'UI') + '</span>' +
          '<a href="../nityabloom_landing/code.html" id="nb-admin-gate-back" style="font-size:13px;font-weight:700;color:#5C554D;text-decoration:underline;">Back to storefront</a>' +
        '</div>' +
        '<h2 style="font-family:\'Fraunces\',serif;font-weight:600;font-size:24px;line-height:30px;margin:0;color:#2B2622;">' + title + '</h2>' +
        '<p style="font-size:14px;line-height:20px;margin:0;color:#5C554D;">' + subtitle + '</p>' +
        '<form id="nb-admin-gate-form" style="display:flex;flex-direction:column;gap:12px;">' +
          '<label style="font-size:12px;font-weight:700;color:#2B2622;">Admin Phone (+91XXXXXXXXXX)</label>' +
          '<input id="nb-admin-gate-phone" type="tel" required placeholder="+91 99001 11222" value="+91 99001 11222" style="width:100%;min-height:44px;padding:10px 14px;border:1px solid #E2DDD3;border-radius:16px;background:#FFFFFF;color:#2B2622;font-size:15px;" />' +
          '<div id="nb-admin-gate-otp-wrap" style="display:none;flex-direction:column;gap:6px;">' +
            '<label style="font-size:12px;font-weight:700;color:#2B2622;">4-digit OTP</label>' +
            '<input id="nb-admin-gate-otp" type="text" maxlength="4" placeholder="1234" style="width:100%;min-height:44px;padding:10px 14px;border:1px solid #E2DDD3;border-radius:16px;background:#FFFFFF;color:#2B2622;font-size:15px;" />' +
          '</div>' +
          '<p id="nb-admin-gate-err" style="display:none;font-size:13px;font-weight:700;color:#B3261E;margin:0;"></p>' +
          '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:4px;">' +
            '<button type="submit" id="nb-admin-gate-demo" style="flex:1;min-height:44px;padding:10px 16px;border:1px solid #2B2622;border-radius:22px;background:#2B2622;color:#FFFFFF;font-weight:800;font-size:14px;cursor:pointer;">Enter Admin Dashboard</button>' +
            '<button type="button" id="nb-admin-gate-send-otp" style="min-height:44px;padding:10px 16px;border:1px solid #E2DDD3;border-radius:22px;background:#FFFFFF;color:#2B2622;font-weight:700;font-size:13px;cursor:pointer;">Use OTP</button>' +
          '</div>' +
        '</form>' +
      '</div>';

    document.body.appendChild(overlay);

    var backLink = document.getElementById('nb-admin-gate-back');
    if (backLink) {
      backLink.addEventListener('click', function (e) {
        e.preventDefault();
        navigate('nityabloom_landing', '../nityabloom_landing/code.html');
      });
    }

    var errEl = document.getElementById('nb-admin-gate-err');
    var otpWrap = document.getElementById('nb-admin-gate-otp-wrap');
    var otpInput = document.getElementById('nb-admin-gate-otp');
    var phoneInput = document.getElementById('nb-admin-gate-phone');
    var otpMode = false;

    document.getElementById('nb-admin-gate-send-otp').addEventListener('click', function () {
      errEl.style.display = 'none';
      var phone = phoneInput.value.trim();
      sendOtp(phone, 'NityaBloom Admin').then(function (res) {
        if (res && res.whatsappConfigured === false) {
          return directEntry(phone, 'NityaBloom Admin').then(function (d) {
            if (d && d.user && d.user.role === 'admin') {
              overlay.remove();
              hydrateProfileChrome();
              hydrateFromBackend();
            } else {
              errEl.textContent = 'Phone is not authorized as Admin (403).';
              errEl.style.display = 'block';
            }
          });
        }
        otpMode = true;
        otpWrap.style.display = 'flex';
        var code = res && (res.dev_otp || res.devOtp);
        if (code) otpInput.value = code;
        document.getElementById('nb-admin-gate-demo').textContent = 'Verify OTP & Enter';
      }).catch(function (err) {
        errEl.textContent = err.message || 'Could not send OTP.';
        errEl.style.display = 'block';
      });
    });

    document.getElementById('nb-admin-gate-form').addEventListener('submit', function (e) {
      e.preventDefault();
      errEl.style.display = 'none';
      var phone = phoneInput.value.trim();
      var promise = otpMode
        ? verifyOtp(phone, otpInput.value.trim(), 'NityaBloom Admin')
        : directEntry(phone, 'NityaBloom Admin');
      promise.then(function (res) {
        if (!res || !res.user || res.user.role !== 'admin') {
          errEl.textContent = 'Access denied (403): This phone is not listed in ADMIN_PHONES.';
          errEl.style.display = 'block';
          return;
        }
        overlay.remove();
        hydrateProfileChrome();
        hydrateFromBackend();
      }).catch(function (err) {
        // If running static preview without Worker API, allow local UI preview unlock
        if (!err || !err.status || err.status === 404 || err.status === 405) {
          setUser({ name: 'NityaBloom Admin', phone: phone.replace(/\D/g, '').slice(-10), role: 'admin', verified: true });
          overlay.remove();
          hydrateProfileChrome();
          return;
        }
        errEl.textContent = err.message || 'Admin sign-in failed.';
        errEl.style.display = 'block';
      });
    });
  }

  function hydrateFromBackend() {
    fireBackground(
      nbApi('/api/v1/catalog').then(function (cat) {
        if (cat && cat.home && cat.hotel && cat.custom) {
          var norm = normalizeCatalogData(cat);
          writeJSON(KEYS.CATALOG_PUBLISHED, norm);
          writeJSON(KEYS.CATALOG_DRAFT, norm);
        }
      })
    );

    fireBackground(
      Promise.all([
        nbApi('/api/v1/zones'),
        nbApi('/api/v1/slots')
      ]).then(function (zs) {
        var zRes = zs[0];
        var sRes = zs[1];
        var cfg = getPricingConfig();
        if (zRes && Array.isArray(zRes.zones) && zRes.zones.length) {
          ['home', 'hotel', 'custom'].forEach(function (p) {
            var pZones = zRes.zones.filter(function (z) { return z.portal === p; }).map(function (z) {
              return {
                id: z.id,
                name: z.name,
                areas: z.areas,
                fee: Math.round((Number(z.fee_paise) || 0) / 100),
                adj: Number(z.rate_adjustment_pct) || 0
              };
            });
            if (pZones.length) cfg[p].zones = pZones;
          });
        }
        if (sRes && Array.isArray(sRes.slots) && sRes.slots.length) {
          ['home', 'hotel', 'custom'].forEach(function (p) {
            var pSlots = sRes.slots.filter(function (s) { return s.portal === p; }).map(function (s) {
              return {
                id: s.id,
                name: s.name,
                window: s.window_label,
                fee: Math.round((Number(s.fee_paise) || 0) / 100),
                enabled: Number(s.enabled) === 1
              };
            });
            if (pSlots.length) cfg[p].slots = pSlots;
          });
        }
        writeJSON(KEYS.PRICING_CONFIG, cfg);
      })
    );

    fireBackground(
      nbApi('/api/v1/auth/me').then(function (me) {
        var onAdminPage = detectPortalFromPage() === 'admin';
        var hrefLower = (global.location.href || '').toLowerCase();
        var isPublicOrAuth =
          hrefLower.indexOf('nityabloom_landing') !== -1 ||
          hrefLower.indexOf('nityabloom_login') !== -1 ||
          hrefLower.indexOf('nityabloom_otp_verification') !== -1 ||
          onAdminPage;

        if (!me || !me.user) {
          var curU = getUser();
          if (curU && curU.verified) {
            setUser(Object.assign({}, curU, { verified: false }));
          }
          if (onAdminPage) {
            renderAdminAuthGate(401, null);
            return;
          }
          if (!isPublicOrAuth) {
            var matchScreen = hrefLower.match(/(nityabloom_[a-z0-9_]+)/i);
            if (matchScreen) setReturnTo(matchScreen[1]);
            navigate('nityabloom_login', '../nityabloom_login/code.html');
          }
          return;
        }
        if (onAdminPage && me.user.role !== 'admin') {
          renderAdminAuthGate(403, me.user.role);
        }
        setUser({
          id: me.user.id,
          name: me.user.name,
          phone: String(me.user.phone || '').replace(/^\+91/, ''),
          phone_e164: me.user.phone,
          role: me.user.role,
          active_portal: me.user.active_portal || null,
          verified: true
        });

        // Strict single-portal isolation: once locked to a portal, prevent seeing other portals until Log out
        var lockedPortal = getActivePortal() || me.user.active_portal || null;
        if (lockedPortal && ['home', 'hotel', 'custom'].indexOf(lockedPortal) !== -1) {
          try { global.localStorage.setItem(KEYS.PORTAL, lockedPortal); } catch (e) {}
          notifyParentShell();
          var curPortal = detectPortalFromPage();
          var onChoosePortal = hrefLower.indexOf('nityabloom_choose_portal') !== -1;
          if ((curPortal && curPortal !== 'admin' && curPortal !== lockedPortal) || onChoosePortal) {
            var homeMap = {
              home: 'nityabloom_home_shop',
              hotel: 'nityabloom_hotel_canteen_bulk_shop',
              custom: 'nityabloom_custom_new_request'
            };
            navigate(homeMap[lockedPortal], '../' + homeMap[lockedPortal] + '/code.html');
            return;
          }
        }
        if (Array.isArray(me.addresses) && me.addresses.length) {
          var addrMap = readJSON(KEYS.ADDRESSES, null) || deepClone(DEFAULT_ADDRESSES);
          ['home', 'hotel', 'custom'].forEach(function (p) {
            var filtered = me.addresses.filter(function (a) { return a.portal === p; }).map(function (a) {
              return { id: a.id, label: a.label, name: a.contact_name, address: a.address_line };
            });
            if (filtered.length) addrMap[p] = filtered;
          });
          writeJSON(KEYS.ADDRESSES, addrMap);
        }
        var extraAdminCalls = me.user.role === 'admin' ? [
          nbApi('/api/v1/admin/riders').then(function (rRes) {
            if (rRes && Array.isArray(rRes.riders) && rRes.riders.length) {
              writeJSON(KEYS.RIDERS, rRes.riders.map(function (r) {
                return {
                  id: r.id,
                  name: r.name,
                  phone: r.phone,
                  hub: r.hub_name || 'Indiranagar Hub',
                  status: r.duty_status === 'on' ? 'On Duty' : 'Off Duty',
                  vehicle: r.vehicle_no || 'Two-wheeler'
                };
              }));
            }
          }).catch(function () {}),
          nbApi('/api/v1/admin/customers').then(function (cRes) {
            if (cRes && Array.isArray(cRes.customers)) {
              writeJSON(KEYS.CUSTOMERS, cRes.customers);
            }
          }).catch(function () {})
        ] : [];

        return Promise.all([
          nbApi('/api/v1/cart').then(function (cartRes) {
            if (cartRes && cartRes.items && Object.keys(cartRes.items).length) {
              writeJSON(KEYS.CART, { initialized: true, items: cartRes.items });
            }
          }).catch(function () {}),
          nbApi(me.user.role === 'admin' ? '/api/v1/admin/orders' : '/api/v1/orders').then(function (ordRes) {
            if (ordRes && Array.isArray(ordRes.orders) && ordRes.orders.length) {
              var grouped = { home: [], hotel: [] };
              ordRes.orders.forEach(function (o) {
                var target = o.portal === 'hotel' ? 'hotel' : 'home';
                grouped[target].push({
                  id: o.id,
                  portal: o.portal,
                  customer: o.customer_name || me.user.name,
                  phone: o.customer_phone || me.user.phone,
                  area: (o.zone_label || '').split('—')[0].trim(),
                  zone: o.zone_label,
                  slot: o.slot_label,
                  itemsText: o.items_summary,
                  status: o.status_badge === 'Delivered' ? 'delivered' : o.status_badge === 'Cancelled' ? 'cancelled' : 'active',
                  badge: o.status_badge,
                  paymentStatus: o.payment_status,
                  rider: o.rider_name || 'Unassigned',
                  deliveryOtp: o.delivery_otp,
                  otpStatus: o.otp_status,
                  riderLocation: o.rider_lat != null ? { lat: o.rider_lat, lng: o.rider_lng, etaMin: o.eta_minutes || 12, distanceKm: 1.4, progress: 0.5 } : undefined,
                  dateISO: o.date_iso,
                  meta: [o.date_iso, o.slot_label, o.items_summary].filter(Boolean).join(' · '),
                  window: [o.date_iso, o.slot_label].filter(Boolean).join(' · '),
                  summary: o.items_summary || '',
                  total: Math.round((Number(o.total_paise) || 0) / 100),
                  address: o.address_text
                });
              });
              if (grouped.home.length || grouped.hotel.length) {
                writeJSON(KEYS.ORDERS, grouped);
              }
            }
          }).catch(function () {}),
          nbApi(me.user.role === 'admin' ? '/api/v1/admin/quotes' : '/api/v1/quotes').then(function (qRes) {
            if (qRes && Array.isArray(qRes.quotes) && qRes.quotes.length) {
              writeJSON(KEYS.QUOTES, qRes.quotes.map(function (q) {
                return {
                  id: q.id,
                  customer: q.customer_name,
                  phone: q.phone,
                  date: (q.created_at || '').slice(0, 10),
                  title: q.title,
                  delivery: q.delivery_label,
                  address: q.address_text,
                  status: q.status,
                  notes: q.notes,
                  items: JSON.parse(q.items_json || '[]'),
                  deliveryFee: Math.round((Number(q.delivery_fee_paise) || 0) / 100),
                  total: Math.round((Number(q.total_paise) || 0) / 100)
                };
              }));
            }
          }).catch(function () {})
        ].concat(extraAdminCalls)).then(function () {
          try { global.dispatchEvent(new CustomEvent('nb:state-hydrated')); } catch (e) {}
        });
      }).catch(function () {
        if (detectPortalFromPage() === 'admin') renderAdminAuthGate(401, null);
      })
    );
  }

  function getUser() { return readJSON(KEYS.USER, null); }
  function setUser(user) { writeJSON(KEYS.USER, user); }
  function getZone() { return readJSON(KEYS.ZONE, null); }
  function setZone(zoneObj) {
    writeJSON(KEYS.ZONE, zoneObj);
    if (zoneObj) {
      fireBackground(nbApi('/api/v1/user/zone', {
        method: 'POST',
        body: {
          lat: zoneObj.lat || null,
          lng: zoneObj.lng || null,
          line1: zoneObj.line1 || '',
          line2: zoneObj.line2 || zoneObj.address || '',
          zoneId: zoneObj.zoneId || 1
        }
      }));
    }
  }

  function getActivePortal() {
    try { return global.localStorage.getItem(KEYS.PORTAL) || null; } catch (e) { return null; }
  }

  function setActivePortal(portal) {
    try {
      if (portal) global.localStorage.setItem(KEYS.PORTAL, portal);
      else global.localStorage.removeItem(KEYS.PORTAL);
    } catch (e) {}
    notifyParentShell();
    fireBackground(nbApi('/api/v1/user/portal', { method: 'POST', body: { portal: portal || null } }));
  }

  function clearPortalLock() { setActivePortal(null); }

  var __nbLoggingOut = false;

  function logoutAll(opts) {
    var skipNav = Boolean(opts && opts.skipNavigate);
    var targetScreen = (opts && opts.redirectScreen) || 'nityabloom_login';
    try {
      global.localStorage.removeItem(KEYS.PORTAL);
      global.localStorage.removeItem(KEYS.USER);
      global.localStorage.removeItem(KEYS.ZONE);
      global.localStorage.removeItem(KEYS.RETURN_TO);
      global.localStorage.removeItem(KEYS.SELECTED_ORDER);
    } catch (e) {}
    notifyParentShell();
    if (__nbLoggingOut) return Promise.resolve();
    __nbLoggingOut = true;

    var logoutReq = nbApi('/api/v1/auth/logout', { method: 'POST' }).catch(function () {});
    var timer = new Promise(function (resolve) { setTimeout(resolve, 900); });
    return Promise.race([logoutReq, timer]).then(function () {
      __nbLoggingOut = false;
      if (!skipNav) {
        navigate(targetScreen, '../' + targetScreen + '/code.html');
      }
    });
  }

  function notifyParentShell() {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbSyncPortalLock === 'function') {
        global.parent.nbSyncPortalLock();
      }
    } catch (e) {}
  }

  function navigate(screenId, fallbackHref, queryString) {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbGo === 'function') {
        global.parent.nbGo(screenId, { query: queryString || '' });
        return;
      }
    } catch (e) {}
    var target = fallbackHref || ('../' + screenId + '/code.html');
    if (queryString) {
      target += (target.indexOf('?') === -1 ? '?' : '&') + queryString.replace(/^\?/, '');
    }
    global.location.href = target;
  }

  function navigateToTrack(orderId) {
    var cleanId = String(orderId || 'NB-10482').trim();
    setSelectedOrder(cleanId);
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbTrack === 'function') {
        global.parent.nbTrack(cleanId);
        return;
      }
    } catch (e) {}
    global.location.href = '/track/' + encodeURIComponent(cleanId);
  }

  function navigateToAdmin() {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.nbAdmin === 'function') {
        global.parent.nbAdmin();
        return;
      }
    } catch (e) {}
    global.location.href = '/admin';
  }

  function setReturnTo(screenId) {
    try {
      if (screenId) global.sessionStorage.setItem('nb_return_to_v1', screenId);
      else global.sessionStorage.removeItem('nb_return_to_v1');
    } catch (e) {}
  }

  function getReturnTo() {
    try { return global.sessionStorage.getItem('nb_return_to_v1') || null; } catch (e) { return null; }
  }

  function clearReturnTo() {
    setReturnTo(null);
  }

  function ensureAuthenticatedSession(returnScreenId) {
    return nbApi('/api/v1/auth/me').then(function (me) {
      if (me && me.user) {
        setUser({
          id: me.user.id,
          name: me.user.name,
          phone: String(me.user.phone || '').replace(/^\+91/, ''),
          phone_e164: me.user.phone,
          role: me.user.role,
          verified: true
        });
        return { authenticated: true, user: me.user };
      }
      if (returnScreenId) setReturnTo(returnScreenId);
      return { authenticated: false, user: null };
    }).catch(function () {
      if (returnScreenId) setReturnTo(returnScreenId);
      return { authenticated: false, user: null };
    });
  }

  function submitCustomQuote(payload) {
    return nbApi('/api/v1/quotes', {
      method: 'POST',
      body: payload
    });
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

  function getHotelWindow() {
    try { return global.localStorage.getItem(KEYS.HOTEL_WINDOW) || 'Within 24 hours'; } catch (e) { return 'Within 24 hours'; }
  }

  function setHotelWindow(w) {
    try { if (w) global.localStorage.setItem(KEYS.HOTEL_WINDOW, w); } catch (e) {}
  }

  /* ==================== ADMIN <-> CLIENT CATALOG SYNC ==================== */
  function normalizeCatalogData(raw) {
    var src = raw && raw.home && raw.hotel && raw.custom ? raw : deepClone(DEFAULT_CATALOG);
    ['home', 'hotel', 'custom'].forEach(function (portal) {
      if (!src[portal]) src[portal] = { categories: [], items: [] };
      src[portal].items = (src[portal].items || []).map(function (it) {
        var copy = deepClone(it);
        if (!copy.clientId) copy.clientId = portal + ':' + copy.id;
        copy.packs = (copy.packs || []).map(function (pk, idx) {
          return {
            label: pk.label || 'Standard',
            packKey: pk.packKey || (pk.label || 'Standard').replace(/\s+/g, ''),
            price: Number(pk.price) || 0,
            perKg: pk.perKg ? Number(pk.perKg) : undefined,
            default: Boolean(pk.default || idx === 0)
          };
        });
        return copy;
      });
    });
    return src;
  }

  function getCatalogPublished() {
    var pub = readJSON(KEYS.CATALOG_PUBLISHED, null);
    if (!pub) {
      pub = normalizeCatalogData(DEFAULT_CATALOG);
      writeJSON(KEYS.CATALOG_PUBLISHED, pub);
    }
    return normalizeCatalogData(pub);
  }

  function getCatalogDraft() {
    var draft = readJSON(KEYS.CATALOG_DRAFT, null);
    if (!draft) {
      draft = getCatalogPublished();
      writeJSON(KEYS.CATALOG_DRAFT, draft);
    }
    return normalizeCatalogData(draft);
  }

  function getCatalogMeta() {
    return readJSON(KEYS.CATALOG_META, { unpublishedCount: 0 });
  }

  function saveCatalogDraft(catalogData, unpublishedCount) {
    var norm = normalizeCatalogData(catalogData);
    writeJSON(KEYS.CATALOG_DRAFT, norm);
    writeJSON(KEYS.CATALOG_META, { unpublishedCount: Number(unpublishedCount) || 0 });
    return norm;
  }

  function publishCatalog(optionalCatalogData) {
    var draft = optionalCatalogData ? normalizeCatalogData(optionalCatalogData) : getCatalogDraft();
    writeJSON(KEYS.CATALOG_DRAFT, draft);
    writeJSON(KEYS.CATALOG_PUBLISHED, draft);
    writeJSON(KEYS.CATALOG_META, { unpublishedCount: 0 });
    ['home', 'hotel', 'custom'].forEach(function (portal) {
      if (draft[portal] && Array.isArray(draft[portal].items)) {
        fireBackground(nbApi('/api/v1/admin/catalog/publish', {
          method: 'POST',
          body: { portal: portal, items: draft[portal].items }
        }));
      }
    });
    return draft;
  }

  function discardCatalogDraft() {
    var pub = getCatalogPublished();
    writeJSON(KEYS.CATALOG_DRAFT, pub);
    writeJSON(KEYS.CATALOG_META, { unpublishedCount: 0 });
    return pub;
  }

  function getPublishedCatalogItems(portal) {
    var pub = getCatalogPublished();
    var p = portal || 'home';
    var items = (pub[p] && pub[p].items) ? pub[p].items : [];
    return items.filter(function (it) { return it.vis !== 'hidden'; });
  }

  function getCatalogItemByClientId(clientId) {
    if (!clientId) return null;
    var pub = getCatalogPublished();
    var portals = ['home', 'hotel', 'custom'];
    for (var i = 0; i < portals.length; i++) {
      var list = pub[portals[i]].items || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j].clientId === clientId || list[j].id === clientId) {
          return list[j];
        }
      }
    }
    if (PRODUCTS[clientId]) {
      var p = PRODUCTS[clientId];
      return {
        id: p.id,
        clientId: p.id,
        name: p.name,
        category: p.shopCat || p.category,
        fullCategory: p.category,
        img: p.img,
        desc: p.desc,
        packs: p.packs,
        stock: p.inStock ? 'in' : 'out',
        vis: 'visible'
      };
    }
    return null;
  }

  /* ==================== ADMIN <-> CLIENT PRICING & SLOTS SYNC ==================== */
  function getPricingConfig() {
    var cfg = readJSON(KEYS.PRICING_CONFIG, null);
    if (!cfg || !cfg.home || !cfg.hotel || !cfg.custom) {
      cfg = deepClone(DEFAULT_PRICING_CONFIG);
      writeJSON(KEYS.PRICING_CONFIG, cfg);
    }
    return cfg;
  }

  function savePricingConfig(cfg) {
    writeJSON(KEYS.PRICING_CONFIG, cfg);
    return cfg;
  }

  function publishDailyRates(portal, rates) {
    var cfg = getPricingConfig();
    if (cfg[portal]) {
      cfg[portal].rates = deepClone(rates);
      savePricingConfig(cfg);
    }
    var pub = getCatalogPublished();
    var draft = getCatalogDraft();
    [pub, draft].forEach(function (catObj) {
      var items = (catObj[portal] && catObj[portal].items) || [];
      rates.forEach(function (r) {
        if (!r.clientId) return;
        var item = items.find(function (it) { return it.clientId === r.clientId || it.name === r.item.split(' (')[0]; });
        if (item && item.packs && item.packs.length) {
          var targetPack = item.packs.find(function (pk) {
            return r.packMatch && pk.label.toLowerCase().indexOf(r.packMatch.toLowerCase()) !== -1;
          }) || item.packs[0];
          if (targetPack) targetPack.price = Number(r.today) || targetPack.price;
        }
      });
    });
    writeJSON(KEYS.CATALOG_PUBLISHED, pub);
    writeJSON(KEYS.CATALOG_DRAFT, draft);
    fireBackground(nbApi('/api/v1/admin/pricing/publish', {
      method: 'POST',
      body: { portal: portal, rates: rates }
    }));
    return cfg;
  }

  /* ==================== ADDRESSES ==================== */
  function getAddresses(portal) {
    var all = readJSON(KEYS.ADDRESSES, null);
    if (!all) {
      all = deepClone(DEFAULT_ADDRESSES);
      writeJSON(KEYS.ADDRESSES, all);
    }
    var p = portal || 'home';
    return all[p] || [];
  }

  function addAddress(portal, entry) {
    var all = readJSON(KEYS.ADDRESSES, null) || deepClone(DEFAULT_ADDRESSES);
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
    fireBackground(nbApi('/api/v1/user/addresses', {
      method: 'POST',
      body: { portal: p, label: item.label, contact_name: item.name, address_line: item.address }
    }));
    return item;
  }

  /* ==================== ORDERS, RIDERS & TELEMETRY SYNC ==================== */
  function getOrders(portal) {
    var all = readJSON(KEYS.ORDERS, null);
    if (!all) {
      all = deepClone(DEFAULT_ORDERS);
      writeJSON(KEYS.ORDERS, all);
    }
    return all[portal || 'home'] || [];
  }

  function getAllOrders() {
    var homeOrders = getOrders('home').map(function (o) {
      return Object.assign({ portal: 'home' }, o);
    });
    var hotelOrders = getOrders('hotel').map(function (o) {
      return Object.assign({ portal: 'hotel' }, o);
    });
    return homeOrders.concat(hotelOrders);
  }

  function addOrder(portal, order) {
    var all = readJSON(KEYS.ORDERS, null) || deepClone(DEFAULT_ORDERS);
    var p = portal || 'home';
    if (!all[p]) all[p] = [];
    var user = getUser();
    var zone = getZone();
    var zLat = (zone && zone.lat) || 12.9718;
    var zLng = (zone && zone.lng) || 77.6412;
    var enriched = Object.assign({
      portal: p,
      customer: (user && user.name) || (p === 'hotel' ? 'Udupi Grand Kitchen' : 'Kavitha Subramanian'),
      phone: (user && user.phone) ? ('+91 ' + user.phone) : '+91 98450 12345',
      area: (zone && zone.shortArea) ? zone.shortArea.split(',')[0] : 'Indiranagar',
      zone: zone ? ('Zone ' + zone.zoneId) : 'Zone 1',
      customerCoords: { lat: zLat, lng: zLng },
      paymentStatus: 'Paid · PhonePe',
      rider: 'Unassigned',
      deliveryOtp: String(Math.floor(1000 + Math.random() * 9000)),
      otpStatus: 'Pending verification',
      riderLocation: {
        lat: Number((zLat + 0.0045).toFixed(5)),
        lng: Number((zLng - 0.0032).toFixed(5)),
        etaMin: 18,
        distanceKm: 2.1,
        progress: 0.25
      },
      dateISO: new Date().toISOString().slice(0, 10)
    }, order);
    all[p].unshift(enriched);
    writeJSON(KEYS.ORDERS, all);
    try { global.localStorage.setItem(KEYS.SELECTED_ORDER, enriched.id); } catch (e) {}
    return enriched;
  }

  function updateOrder(orderId, patch) {
    if (!orderId || !patch) return null;
    var all = readJSON(KEYS.ORDERS, null) || deepClone(DEFAULT_ORDERS);
    var updated = null;
    ['home', 'hotel'].forEach(function (portal) {
      (all[portal] || []).forEach(function (o) {
        if (o.id === orderId || o.id.replace(/^#/, '') === String(orderId).replace(/^#/, '')) {
          Object.assign(o, patch);
          if (patch.badge && !patch.status) {
            var b = patch.badge.toLowerCase();
            if (portal === 'home') {
              o.status = b.indexOf('deliver') !== -1 && b.indexOf('out') === -1 ? 'delivered' : (b.indexOf('cancel') !== -1 ? 'cancelled' : 'active');
            } else {
              o.status = patch.badge;
            }
          }
          if (patch.status && !patch.badge) {
            o.badge = patch.status === 'delivered' ? 'Delivered' : patch.status === 'cancelled' ? 'Cancelled' : (patch.status === 'active' ? (o.badge || 'Out for delivery') : patch.status);
          }
          updated = o;
        }
      });
    });
    if (updated) {
      writeJSON(KEYS.ORDERS, all);
      var curUser = getUser();
      if (curUser && curUser.role === 'admin') {
        if (patch.rider && patch.rider !== 'Unassigned') {
          fireBackground(nbApi('/api/v1/admin/orders/' + encodeURIComponent(orderId) + '/assign-rider', {
            method: 'POST',
            body: { riderName: patch.rider }
          }));
        }
        if (patch.badge) {
          fireBackground(nbApi('/api/v1/admin/orders/' + encodeURIComponent(orderId) + '/status', {
            method: 'POST',
            body: { status_badge: patch.badge }
          }));
        }
      }
    }
    return updated;
  }

  function getSelectedOrder() {
    try { return global.localStorage.getItem(KEYS.SELECTED_ORDER) || null; } catch (e) { return null; }
  }

  function setSelectedOrder(id) {
    try { if (id) global.localStorage.setItem(KEYS.SELECTED_ORDER, id); } catch (e) {}
  }

  function getRiders() {
    var list = readJSON(KEYS.RIDERS, null);
    if (!list) {
      list = deepClone(DEFAULT_RIDERS);
      writeJSON(KEYS.RIDERS, list);
    }
    return list;
  }

  function assignRiderToOrder(orderId, riderName) {
    fireBackground(nbApi('/api/v1/admin/orders/' + encodeURIComponent(orderId) + '/assign-rider', {
      method: 'POST',
      body: { riderName: riderName || 'Manjunath K.' }
    }));
    return updateOrder(orderId, {
      rider: riderName || 'Manjunath K.',
      badge: 'Out for delivery',
      otpStatus: 'Pending verification'
    });
  }

  function updateRiderLocation(orderId, telemetry) {
    if (!orderId || !telemetry) return null;
    var updated = updateOrder(orderId, { riderLocation: telemetry });
    try {
      global.dispatchEvent(new CustomEvent('nb:rider-location', {
        detail: { orderId: orderId, telemetry: telemetry, order: updated }
      }));
    } catch (e) {}
    return updated;
  }

  function verifyDeliveryOtp(orderId, enteredOtp) {
    var order = getAllOrders().find(function (o) {
      return o.id === orderId || o.id.replace(/^#/, '') === String(orderId).replace(/^#/, '');
    });
    if (!order) return { ok: false, error: 'Order not found' };
    if (String(enteredOtp || '').trim() !== String(order.deliveryOtp || '')) {
      return { ok: false, error: 'Invalid delivery OTP' };
    }
    var updated = updateOrder(order.id, {
      otpStatus: 'Verified',
      badge: 'Delivered',
      status: 'delivered',
      riderLocation: Object.assign({}, order.riderLocation || {}, { etaMin: 0, distanceKm: 0, progress: 1 })
    });
    return { ok: true, order: updated };
  }

  /* ==================== CUSTOM QUOTES SYNC ==================== */
  function getQuotes() {
    var list = readJSON(KEYS.QUOTES, null);
    if (!list) {
      list = deepClone(DEFAULT_QUOTES);
      writeJSON(KEYS.QUOTES, list);
    }
    return list;
  }

  function addQuote(quote) {
    var list = getQuotes();
    var user = getUser();
    var enriched = Object.assign({
      customer: (user && user.name) || 'Lakshmi Narayanan',
      phone: (user && user.phone) ? ('+91 ' + user.phone) : '+91 98451 66210',
      deliveryFee: 250,
      notes: 'Custom event quote submitted from portal.'
    }, quote);
    list.unshift(enriched);
    writeJSON(KEYS.QUOTES, list);
    return enriched;
  }

  function updateQuote(quoteId, patch) {
    var list = getQuotes();
    var found = null;
    list.forEach(function (q) {
      if (q.id === quoteId) {
        Object.assign(q, patch);
        if (q.items) {
          var sub = 0;
          q.items.forEach(function (it) { sub += (Number(it.qty) || 0) * (Number(it.rate) || 0); });
          q.total = sub + (Number(q.deliveryFee) || 0);
        }
        found = q;
      }
    });
    if (found) {
      writeJSON(KEYS.QUOTES, list);
      var curUser = getUser();
      if (curUser && curUser.role === 'admin' && patch && patch.status === 'Quoted') {
        fireBackground(nbApi('/api/v1/admin/quotes/' + encodeURIComponent(quoteId) + '/send-quote', {
          method: 'POST',
          body: {
            items: found.items || [],
            deliveryFee: found.deliveryFee || 0,
            notes: found.notes || ''
          }
        }));
      }
    }
    return found;
  }

  function getAdminCustomers() {
    return readJSON(KEYS.CUSTOMERS, []);
  }

  function saveZoneToBackend(portal, zone) {
    return nbApi('/api/v1/admin/zones', {
      method: 'POST',
      body: {
        id: zone.id,
        portal: portal,
        name: zone.name,
        areas: zone.areas,
        fee: zone.fee,
        adj: zone.adj
      }
    });
  }

  function saveSlotToBackend(portal, slot) {
    return nbApi('/api/v1/admin/slots', {
      method: 'POST',
      body: {
        id: slot.id,
        portal: portal,
        name: slot.name,
        window: slot.window,
        fee: slot.fee,
        enabled: slot.enabled
      }
    });
  }

  function markQuotePaid(quoteId) {
    return updateQuote(quoteId, {
      status: 'Paid',
      notes: 'Paid via PhonePe · TXN-PP-' + Math.floor(89000 + Math.random() * 999)
    });
  }

  function getSelectedQuoteId() {
    try { return global.localStorage.getItem(KEYS.SELECTED_QUOTE) || 'NB-Q-2041'; } catch (e) { return 'NB-Q-2041'; }
  }

  function setSelectedQuoteId(id) {
    try { if (id) global.localStorage.setItem(KEYS.SELECTED_QUOTE, id); } catch (e) {}
  }

  /* ==================== CART STORE ==================== */
  function getCartStore() {
    var store = readJSON(KEYS.CART, null);
    if (!store || !store.items) {
      store = deepClone(DEFAULT_CART);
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
    fireBackground(nbApi('/api/v1/cart', {
      method: 'PUT',
      body: { portal: portal, items: store.items }
    }));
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
    fireBackground(nbApi('/api/v1/cart', {
      method: 'PUT',
      body: { portal: portal, items: store.items }
    }));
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
    if (href.indexOf('nityabloom_admin') !== -1) return 'admin';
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
    card.style.cssText = 'width:100%;max-width:480px;max-height:90dvh;overflow-y:auto;background:#F7F4EE;color:#2B2622;border:1px solid #E2DDD3;border-radius:24px;padding:24px;box-shadow:0 16px 38px rgba(43,38,34,0.18);display:flex;flex-direction:column;gap:16px;font-family:"Nunito",sans-serif;';

    function renderModalBody() {
      var list = getAddresses(p);
      var zone = getZone();
      card.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
          '<h2 style="font-family:\'Fraunces\',sans-serif;font-weight:600;font-size:24px;line-height:30px;margin:0;color:#2B2622;">' + (titleMap[p] || 'Saved addresses') + '</h2>' +
          '<button type="button" id="nb-addr-close" data-nb-local="true" aria-label="Close addresses" style="min-width:44px;min-height:44px;border:1px solid #E2DDD3;border-radius:22px;background:#FFFFFF;color:#2B2622;cursor:pointer;font-weight:800;">✕</button>' +
        '</div>' +
        (zone && zone.address ? '<div style="background:#EFEBE4;border:1px solid #E2DDD3;border-radius:16px;padding:12px 14px;font-size:13px;"><strong style="color:#2B2622;">Active Zone ' + zone.zoneId + ':</strong> <span style="color:#5C554D;">' + zone.address + '</span></div>' : '') +
        '<div id="nb-addr-list" style="display:flex;flex-direction:column;gap:10px;">' +
          list.map(function (a) {
            return '<div style="background:#FFFFFF;border:1px solid #E2DDD3;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;">' +
              '<span style="align-self:flex-start;padding:2px 10px;border-radius:22px;background:' + (p === 'hotel' ? '#DCE8CC' : p === 'custom' ? '#EADFC8' : '#EFC7A4') + ';font-size:12px;font-weight:700;color:#2B2622;">' + a.label + '</span>' +
              '<span style="font-weight:700;font-size:14px;color:#2B2622;">' + a.name + '</span>' +
              '<span style="font-size:13px;color:#5C554D;">' + a.address + '</span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<form id="nb-addr-add-form" data-nb-local="true" style="display:flex;flex-direction:column;gap:10px;padding-top:6px;">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            '<input id="nb-addr-label" type="text" placeholder="Label (e.g. Gate 2)" required style="min-height:44px;padding:8px 12px;border:1px solid #E2DDD3;border-radius:16px;background:#FFFFFF;color:#2B2622;font-size:14px;">' +
            '<input id="nb-addr-name" type="text" placeholder="Contact / Bay" required style="min-height:44px;padding:8px 12px;border:1px solid #E2DDD3;border-radius:16px;background:#FFFFFF;color:#2B2622;font-size:14px;">' +
          '</div>' +
          '<input id="nb-addr-text" type="text" placeholder="Full Bengaluru address &amp; pincode" required style="min-height:44px;padding:8px 12px;border:1px solid #E2DDD3;border-radius:16px;background:#FFFFFF;color:#2B2622;font-size:14px;">' +
          '<button type="submit" data-nb-local="true" style="min-height:44px;border:1px solid #C74A17;border-radius:22px;background:#C74A17;color:#FFFFFF;font-weight:800;font-size:14px;cursor:pointer;">Save address</button>' +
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

    document.querySelectorAll('a, button').forEach(function (el) {
      var txt = (el.textContent || '').trim().toLowerCase();
      var href = el.getAttribute('href') || '';
      var isLogoutControl = el.getAttribute('data-portal-logout') === 'true' || txt === 'log out' || txt === 'logout';
      if (isLogoutControl && !el.dataset.logoutBound) {
        el.dataset.logoutBound = '1';
        el.setAttribute('data-nb-local', 'true');
        el.removeAttribute('onclick');
        el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          logoutAll();
        });
      }
      if (el.tagName === 'A' && (href === '#addresses' || txt === 'saved addresses')) {
        var portal = detectPortalFromPage();
        if (portal === 'hotel' || portal === 'custom' || href === '#addresses') {
          el.setAttribute('data-nb-local', 'true');
          el.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (portal === 'home') {
              navigate('nityabloom_home_account', '../nityabloom_home_account/code.html');
            } else {
              openAddressesModal(portal);
            }
          });
        }
      }
    });

    var portal = detectPortalFromPage();
    if (portal === 'home' || portal === 'hotel') {
      var summary = getPortalSummary(portal);
      var countEl = document.getElementById('header-cart-count');
      if (countEl) {
        countEl.setAttribute('aria-live', 'polite');
        countEl.textContent = String(summary.count);
      }
    }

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

  function renderFloatingContactCta() {
    if (document.getElementById('nb-floating-contact-cta')) return;
    var hasBottomDock = Boolean(document.querySelector('.nb-bottom-nav, #sticky-cart-bar, nav[aria-label="Home mobile navigation"]'));
    var wrap = document.createElement('div');
    wrap.id = 'nb-floating-contact-cta';
    wrap.className = 'nb-contact-cta-wrap' + (hasBottomDock ? ' has-bottom-dock' : '');
    wrap.setAttribute('data-nb-local', 'true');

    var btn = document.createElement('a');
    btn.href = CONFIG.CONTACT_CTA_HREF || '#contact-placeholder';
    btn.className = 'nb-contact-cta';
    btn.setAttribute('data-contact-cta', 'true');
    btn.setAttribute('data-contact-href', CONFIG.CONTACT_CTA_HREF || '#contact-placeholder');
    btn.setAttribute('data-nb-local', 'true');
    btn.setAttribute('aria-label', CONFIG.CONTACT_CTA_LABEL || 'Contact NityaBloom');
    btn.innerHTML =
      '<span style="width:8px;height:8px;border-radius:9999px;background:#4F7A3A;flex-shrink:0;" aria-hidden="true"></span>' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>' +
      '<span>Contact us</span>';

    btn.addEventListener('click', function (e) {
      var href = btn.getAttribute('href') || '#contact-placeholder';
      if (href.indexOf('#contact-placeholder') !== -1) {
        e.preventDefault();
        e.stopPropagation();
        var existingCard = document.getElementById('nb-contact-placeholder-card');
        if (existingCard) {
          existingCard.remove();
          return;
        }
        var card = document.createElement('div');
        card.id = 'nb-contact-placeholder-card';
        card.setAttribute('role', 'dialog');
        card.setAttribute('data-nb-local', 'true');
        card.style.cssText = 'pointer-events:auto;width:min(300px, calc(100vw - 32px));background:#F7F4EE;color:#2B2622;border:1px solid #E2DDD3;border-radius:18px;padding:14px 16px;box-shadow:0 14px 34px rgba(43,38,34,0.16);font-family:"Nunito",sans-serif;display:flex;flex-direction:column;gap:8px;';
        card.innerHTML =
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<strong style="font-size:14px;font-weight:800;">Contact NityaBloom</strong>' +
            '<button type="button" data-nb-local="true" aria-label="Close contact card" style="border:1px solid #E2DDD3;background:#FFFFFF;border-radius:9999px;width:28px;height:28px;cursor:pointer;font-weight:800;color:#2B2622;">✕</button>' +
          '</div>' +
          '<p style="margin:0;font-size:13px;line-height:18px;color:#5C554D;">Placeholder contact slot (<code style="font-size:12px;">CONTACT_CTA_HREF</code>). Plug in your WhatsApp or phone link before launch.</p>' +
          '<div style="font-size:13px;font-weight:700;color:#2B2622;padding:8px 10px;border-radius:12px;background:#EFEBE4;border:1px solid #E2DDD3;">' + CONFIG.CONTACT_PHONE_PLACEHOLDER + '</div>';
        card.querySelector('button').addEventListener('click', function () { card.remove(); });
        wrap.prepend(card);
      }
    });

    wrap.appendChild(btn);
    document.body.appendChild(wrap);
  }

  function renderPinnedActiveOrderPill() {
    var href = (global.location.href || '').toLowerCase();
    if (href.indexOf('nityabloom_admin') !== -1 ||
        href.indexOf('nityabloom_login') !== -1 ||
        href.indexOf('nityabloom_otp') !== -1 ||
        href.indexOf('order_tracking') !== -1) {
      return;
    }
    var homeOrders = getOrders('home') || [];
    var activeOrder = homeOrders.find(function (o) {
      var st = String(o.status || '').toLowerCase();
      var b = String(o.badge || '').toLowerCase();
      return st === 'active' || (b.indexOf('deliver') !== -1 && b.indexOf('out') !== -1) || b.indexOf('confirm') !== -1;
    });
    var slot = document.getElementById('nb-pinned-order-slot');
    if (!activeOrder) {
      if (slot) slot.innerHTML = '';
      return;
    }
    if (!slot) {
      var mainEl = document.querySelector('main');
      if (!mainEl) return;
      slot = document.createElement('div');
      slot.id = 'nb-pinned-order-slot';
      slot.className = 'flex justify-start';
      mainEl.prepend(slot);
    }
    slot.innerHTML = '';
    var pill = document.createElement('a');
    pill.href = '/track/' + encodeURIComponent(activeOrder.id);
    pill.className = 'nb-pinned-order-bar';
    pill.setAttribute('data-nb-local', 'true');
    pill.setAttribute('data-active-order-pill', activeOrder.id);
    pill.innerHTML =
      '<span style="width:8px;height:8px;border-radius:9999px;background:#4F7A3A;flex-shrink:0;" aria-hidden="true"></span>' +
      '<span>Active order <strong style="font-variant-numeric:tabular-nums;">' + activeOrder.id + '</strong> · ' + (activeOrder.badge || 'Out for delivery') + '</span>' +
      '<span style="color:#C74A17;font-weight:800;">Track →</span>';
    pill.addEventListener('click', function (e) {
      e.preventDefault();
      navigateToTrack(activeOrder.id);
    });
    slot.appendChild(pill);
  }

  function initStickyHeaderBindings() {
    document.querySelectorAll('[data-admin-access="true"]').forEach(function (el) {
      el.setAttribute('data-nb-local', 'true');
      el.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        navigateToAdmin();
      });
    });

    document.querySelectorAll('[data-zone-trigger="true"]').forEach(function (el) {
      el.setAttribute('data-nb-local', 'true');
      var zone = getZone();
      var labelSpan = el.querySelector('[data-zone-label]');
      if (labelSpan && zone && zone.shortArea) {
        labelSpan.textContent = zone.shortArea;
      }
      el.addEventListener('click', function (e) {
        e.preventDefault();
        navigate('nityabloom_zone_location', '../nityabloom_zone_location/code.html');
      });
    });

    var user = getUser();
    document.querySelectorAll('[data-header-login-btn="true"]').forEach(function (el) {
      el.setAttribute('data-nb-local', 'true');
      var span = el.querySelector('span');
      if (user && user.name && user.verified && span) {
        span.textContent = user.name.split(' ')[0];
      }
      el.addEventListener('click', function (e) {
        e.preventDefault();
        var liveUser = getUser();
        var pagePortal = detectPortalFromPage() || 'home';
        if (liveUser && liveUser.verified) {
          if (pagePortal === 'hotel' || pagePortal === 'custom') {
            openAddressesModal(pagePortal);
          } else {
            navigate('nityabloom_home_account', '../nityabloom_home_account/code.html');
          }
        } else {
          navigate('nityabloom_login', '../nityabloom_login/code.html');
        }
      });
    });

    var portal = detectPortalFromPage() || 'home';
    var summary = getPortalSummary(portal === 'hotel' ? 'hotel' : 'home');
    document.querySelectorAll('#header-cart-count, [data-header-cart-count="true"]').forEach(function (el) {
      el.setAttribute('aria-live', 'polite');
      el.textContent = String(summary.count);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    hydrateProfileChrome();
    initStickyHeaderBindings();
    renderPinnedActiveOrderPill();
    renderFloatingContactCta();
    hydrateFromBackend();
  });

  global.addEventListener('nb:state-hydrated', function () {
    hydrateProfileChrome();
    var user = getUser();
    document.querySelectorAll('[data-header-login-btn="true"] span').forEach(function (span) {
      span.textContent = (user && user.name && user.verified) ? user.name.split(' ')[0] : 'Login';
    });
    renderPinnedActiveOrderPill();
  });

  global.addEventListener('nb:cart-changed', function (ev) {
    var count = ev && ev.detail && ev.detail.summary ? ev.detail.summary.count : getPortalSummary('home').count;
    document.querySelectorAll('[data-header-cart-count="true"], #header-cart-count').forEach(function (el) {
      el.textContent = String(count);
    });
  });

  global.addToCart = addToCart;
  global.NityaBloomState = {
    nbApi: nbApi,
    sendOtp: sendOtp,
    directEntry: directEntry,
    verifyOtp: verifyOtp,
    initiatePhonePeCheckout: initiatePhonePeCheckout,
    connectOrderTracking: connectOrderTracking,
    initLiveGoogleMap: initLiveGoogleMap,
    getPublicConfig: getPublicConfig,
    hydrateFromBackend: hydrateFromBackend,
    KEYS: KEYS,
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
    navigateToTrack: navigateToTrack,
    navigateToAdmin: navigateToAdmin,
    setReturnTo: setReturnTo,
    getReturnTo: getReturnTo,
    clearReturnTo: clearReturnTo,
    ensureAuthenticatedSession: ensureAuthenticatedSession,
    submitCustomQuote: submitCustomQuote,
    CONFIG: CONFIG,
    getSelectedProduct: getSelectedProduct,
    setSelectedProduct: setSelectedProduct,
    getSearchQuery: getSearchQuery,
    setSearchQuery: setSearchQuery,
    getHotelWindow: getHotelWindow,
    setHotelWindow: setHotelWindow,
    getCatalogPublished: getCatalogPublished,
    getCatalogDraft: getCatalogDraft,
    getCatalogMeta: getCatalogMeta,
    saveCatalogDraft: saveCatalogDraft,
    publishCatalog: publishCatalog,
    discardCatalogDraft: discardCatalogDraft,
    getPublishedCatalogItems: getPublishedCatalogItems,
    getCatalogItemByClientId: getCatalogItemByClientId,
    getPricingConfig: getPricingConfig,
    savePricingConfig: savePricingConfig,
    publishDailyRates: publishDailyRates,
    getAddresses: getAddresses,
    addAddress: addAddress,
    openAddressesModal: openAddressesModal,
    getOrders: getOrders,
    getAllOrders: getAllOrders,
    getAdminCustomers: getAdminCustomers,
    saveZoneToBackend: saveZoneToBackend,
    saveSlotToBackend: saveSlotToBackend,
    addOrder: addOrder,
    updateOrder: updateOrder,
    getSelectedOrder: getSelectedOrder,
    setSelectedOrder: setSelectedOrder,
    getRiders: getRiders,
    assignRiderToOrder: assignRiderToOrder,
    updateRiderLocation: updateRiderLocation,
    verifyDeliveryOtp: verifyDeliveryOtp,
    getQuotes: getQuotes,
    addQuote: addQuote,
    updateQuote: updateQuote,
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

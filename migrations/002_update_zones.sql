-- Migration 002: Update Zone 1-5 to Malur, Chikka Tirupathi, Varthur, Yeshwanthpur, Jayanagar & JP Nagar
UPDATE delivery_zones SET name = 'Zone 1 — Malur', areas = 'Malur, Kolar Road, Malur Town', hub_lat = 13.0037, hub_lng = 77.9383 WHERE id = 'z1';
UPDATE delivery_zones SET name = 'Zone 2 — Chikka Tirupathi', areas = 'Chikka Tirupathi, Sarjapur-Malur Rd', hub_lat = 12.8936, hub_lng = 77.8689 WHERE id = 'z2';
UPDATE delivery_zones SET name = 'Zone 3 — Varthur', areas = 'Varthur, Whitefield Main Rd, Gunjur', hub_lat = 12.9406, hub_lng = 77.7469 WHERE id = 'z3';
UPDATE delivery_zones SET name = 'Zone 4 — Yeshwanthpur', areas = 'Yeshwanthpur, Tumkur Rd, Malleswaram West', hub_lat = 13.0250, hub_lng = 77.5340 WHERE id = 'z4';
UPDATE delivery_zones SET name = 'Zone 5 — Jayanagar & JP Nagar', areas = 'Jayanagar, JP Nagar, BTM, Basavanagudi', hub_lat = 12.9299, hub_lng = 77.5838 WHERE id = 'z5';

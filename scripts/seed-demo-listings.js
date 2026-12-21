"use strict";

// One-time, clearly labelled examples for the Render demonstration site.
module.exports = function seedDemoListings(db, root) {
  const fs = require("node:fs");
  const path = require("node:path");
  if (process.env.RENDER !== "true" || process.env.DEMO_LISTINGS_ENABLED === "false") return;
  if (db.prepare("SELECT 1 FROM activity_log WHERE event_type = 'demo_seed_v1'").get()) return;
  const rows = [
    ["Vijay Nagar 2 BHK Apartment","home","sale","Vijay Nagar",6800000,1250,2,2],
    ["Nipania Garden Villa","home","sale","Nipania",18500000,2800,4,4],
    ["Scheme 140 Family Flat","home","rent","Scheme 140",24000,1450,3,2],
    ["Super Corridor Studio","home","rent","Super Corridor",14500,620,1,1],
    ["Bicholi Mard Independent House","home","sale","Bicholi Mard",12800000,2250,3,3],
    ["Palasia Terrace Apartment","home","sale","Palasia",9200000,1680,3,3],
    ["Rau Compact Residence","home","sale","Rau",4800000,980,2,2],
    ["MR 10 Premium Rental","home","rent","MR 10 Road",36000,1950,3,3],
    ["AB Road Office Suite","commercial","rent","AB Road",48000,1600,null,null],
    ["Vijay Nagar Retail Shop","commercial","sale","Vijay Nagar",7800000,850,null,null],
    ["Ring Road Workspace","commercial","rent","Ring Road",62000,2200,null,null],
    ["Palasia Commercial Floor","commercial","sale","Palasia",21500000,3100,null,null],
    ["Rau Warehouse Space","commercial","rent","Rau",85000,4800,null,null],
    ["Nipania Showroom","commercial","sale","Nipania",16000000,1850,null,null],
    ["Super Corridor Residential Plot","plot","sale","Super Corridor",5200000,1500,null,null],
    ["Rau Corner Plot","plot","sale","Rau",3900000,1200,null,null],
    ["Depalpur Farm Parcel","agricultural","sale","Depalpur",7200000,43560,null,null],
    ["Sanwer Cultivation Land","agricultural","sale","Sanwer",9800000,65340,null,null],
    ["Mhow Orchard Land","agricultural","sale","Mhow",11500000,87120,null,null],
    ["Hatod Farm Parcel","agricultural","sale","Hatod",5600000,32670,null,null]
  ];
  const files = {};
  for (const file of fs.readdirSync(path.join(root, "demo-photos"))) {
    const kind = file.split("-")[0];
    (files[kind] ||= []).push(file);
  }
  const insert = db.prepare(`INSERT INTO listings
    (id,title,category,listing_type,status,price,address,locality,city,state,description,
     bedrooms,bathrooms,area_sqft,photos_json,featured,created_at,updated_at,published_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => {
    rows.forEach(([title, category, type, locality, price, area, beds, baths], index) => {
      const pool = files[category] || [];
      if (pool.length < 2) throw Error("Missing demo photos for " + category);
      const photos = [pool[index % pool.length], pool[(index + 1) % pool.length]].map(file => ({
        url: "/demo-photos/" + file, alt: "Illustrative stock photograph for " + title
      }));
      const now = new Date().toISOString();
      insert.run("demo-" + (index + 1), "Demo · " + title, category, type, "published", price,
        locality + ", Indore region (illustrative location)", locality, "Indore", "Madhya Pradesh",
        "Fictional demonstration listing. Price, area and location are illustrative. Stock photos do not depict an available property.",
        beds, baths, area, JSON.stringify(photos), index < 6 ? 1 : 0, now, now, now);
    });
    db.prepare("INSERT INTO activity_log (event_type, summary, created_at) VALUES (?, ?, ?)")
      .run("demo_seed_v1", "Created 20 labelled demonstration listings", new Date().toISOString());
  })();
};

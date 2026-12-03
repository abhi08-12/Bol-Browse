import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { categories, colors, productTraits, products } from './catalog.js';
import { matchCatalogText } from './search-text.js';

export class ShopError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 3000, enableForeignKeyConstraints: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      photo_color TEXT NOT NULL,
      price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
      audience TEXT CHECK (audience IN ('men', 'women', 'unisex')),
      material TEXT,
      fit TEXT
    );
    CREATE TABLE IF NOT EXISTS variants (
      id INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id),
      color TEXT NOT NULL,
      size TEXT NOT NULL,
      stock INTEGER NOT NULL CHECK (stock >= 0),
      UNIQUE (product_id, color, size)
    );
    CREATE TABLE IF NOT EXISTS cart_items (
      session_id TEXT NOT NULL,
      variant_id INTEGER NOT NULL REFERENCES variants(id),
      quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
      PRIMARY KEY (session_id, variant_id)
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      checkout_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      total_paise INTEGER NOT NULL,
      UNIQUE (session_id, checkout_key)
    );
    CREATE TABLE IF NOT EXISTS order_items (
      order_id TEXT NOT NULL REFERENCES orders(id),
      variant_id INTEGER NOT NULL REFERENCES variants(id),
      product_name TEXT NOT NULL,
      color TEXT NOT NULL,
      size TEXT NOT NULL,
      unit_price_paise INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      PRIMARY KEY (order_id, variant_id)
    );
  `);

  function transaction(run) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = run();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  transaction(() => {
    const columns = new Set(db.prepare("SELECT name FROM pragma_table_info('products')").all().map(({ name }) => name));
    for (const [name, type] of [['audience', "TEXT CHECK (audience IN ('men', 'women', 'unisex'))"], ['material', 'TEXT'], ['fit', 'TEXT']]) {
      if (!columns.has(name)) db.exec(`ALTER TABLE products ADD COLUMN ${name} ${type}`);
    }
    const insertProduct = db.prepare(`
      INSERT INTO products (slug, name, description, category, photo_color, price_paise, audience, material, fit)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO NOTHING
      RETURNING id
    `);
    const tagExistingProduct = db.prepare(`
      UPDATE products SET audience = coalesce(audience, ?), material = coalesce(material, ?), fit = coalesce(fit, ?)
      WHERE slug = ? AND (audience IS NULL OR (material IS NULL AND ? IS NOT NULL) OR (fit IS NULL AND ? IS NOT NULL))
    `);
    const insertVariant = db.prepare('INSERT INTO variants (product_id, color, size, stock) VALUES (?, ?, ?, ?)');
    for (const product of products) {
      const { material = null, fit = null } = productTraits[product.slug] ?? {};
      const inserted = insertProduct.get(
        product.slug, product.name, product.description, product.category, product.color, product.price * 100, product.audience, material, fit
      );
      if (!inserted) {
        tagExistingProduct.run(product.audience, material, fit, product.slug, material, fit);
        continue;
      }
      for (const [color, sizes] of Object.entries(product.variants)) {
        for (const size of sizes) insertVariant.run(inserted.id, color, size, 12);
      }
    }
  });

  const productSelect = `
    SELECT p.id, p.slug, p.name, p.description, p.category, p.audience, p.material, p.fit, p.photo_color AS photoColor, p.price_paise AS pricePaise
    FROM products p
  `;
  const getVariants = db.prepare('SELECT id, color, size, stock FROM variants WHERE product_id = ? ORDER BY id');
  const seededProducts = new Map(products.map((product) => [product.slug, product]));
  function variantPhoto(slug, color, photoColor) {
    return color !== photoColor && Object.hasOwn(seededProducts.get(slug)?.variants ?? {}, color)
      ? `/images/${slug}-${color}.webp` : `/images/${slug}.webp`;
  }
  function withVariants(product) {
    const { slug, photoColor } = product;
    const variants = getVariants.all(product.id);
    const images = Object.fromEntries([...new Set(variants.map(({ color }) => color))].map((color) => [
      color, variantPhoto(slug, color, photoColor)
    ]));
    return { ...product, image: `/images/${slug}.webp`, images, source: seededProducts.get(slug)?.source ?? null, variants };
  }

  function search(filters, { allowTypos = false } = {}) {
    const conditions = ['v.product_id = p.id', 'v.stock > 0'];
    const argumentsList = [];
    for (const [value, clause] of [
      [filters.category, 'p.category = ?'],
      [filters.audience, "p.audience IN (?, 'unisex')"],
      [filters.material, 'p.material = ?'],
      [filters.fit, filters.fit === 'relaxed' ? "p.fit IN (?, 'oversized')" : 'p.fit = ?'],
      [filters.color, 'v.color = ?'],
      [filters.size, 'v.size = ?']
    ]) {
      if (!value) continue;
      conditions.push(clause);
      argumentsList.push(value);
    }
    if (filters.colorOptions) {
      const choices = filters.colorOptions.split(',');
      conditions.push(`v.color IN (${choices.map(() => '?').join(',')})`);
      argumentsList.push(...choices);
    }
    for (const [value, clause] of [[filters.minPrice, 'p.price_paise >= ?'], [filters.maxPrice, 'p.price_paise <= ?']]) {
      if (value === null) continue;
      conditions.push(clause);
      argumentsList.push(Math.round(value * 100));
    }
    const sort = { 'price-asc': 'p.price_paise ASC, p.id', 'price-desc': 'p.price_paise DESC, p.id', featured: 'p.id' };
    const available = db.prepare(`
      ${productSelect} WHERE EXISTS (SELECT 1 FROM variants v WHERE ${conditions.join(' AND ')})
      ORDER BY ${sort[filters.sort]}
    `).all(...argumentsList);
    const matches = filters.q ? available.filter((product) => matchCatalogText(
      filters.q,
      [product.name, product.description, product.slug, categories[product.category], colors[product.photoColor]?.name].join(' '),
      { allowTypos }
    )) : available;
    return matches.map(withVariants);
  }

  const findProduct = db.prepare(`${productSelect} WHERE p.slug = ?`);
  const findCartQuantity = db.prepare('SELECT quantity FROM cart_items WHERE session_id = ? AND variant_id = ?');
  const findStock = db.prepare('SELECT stock FROM variants WHERE id = ?');
  const setItem = db.prepare(`
    INSERT INTO cart_items (session_id, variant_id, quantity) VALUES (?, ?, ?)
    ON CONFLICT(session_id, variant_id) DO UPDATE SET quantity = excluded.quantity
  `);
  const removeItem = db.prepare('DELETE FROM cart_items WHERE session_id = ? AND variant_id = ?');
  const cartRows = db.prepare(`
    SELECT c.variant_id AS variantId, c.quantity, v.color, v.size, v.stock,
           p.name, p.slug, p.photo_color AS photoColor, p.price_paise AS pricePaise
    FROM cart_items c JOIN variants v ON v.id = c.variant_id JOIN products p ON p.id = v.product_id
    WHERE c.session_id = ? ORDER BY p.id, v.id
  `);

  function cart(sessionId) {
    const items = cartRows.all(sessionId).map((row) => {
      const image = variantPhoto(row.slug, row.color, row.photoColor);
      return { ...row, image, photoColor: image === `/images/${row.slug}.webp` ? row.photoColor : row.color };
    });
    return {
      items,
      count: items.reduce((sum, item) => sum + item.quantity, 0),
      totalPaise: items.reduce((sum, item) => sum + item.quantity * item.pricePaise, 0)
    };
  }

  function changeCart(sessionId, variantId, value, add = false) {
    return transaction(() => {
      if (!Number.isSafeInteger(variantId) || variantId < 1 || !Number.isInteger(value) || value < 0 || value > 20 || (add && value === 0)) {
        throw new ShopError(400, 'Choose a valid variant and quantity.');
      }
      if (value === 0) {
        removeItem.run(sessionId, variantId);
        return cart(sessionId);
      }
      const variant = findStock.get(variantId);
      if (!variant) throw new ShopError(404, 'That product variant could not be found.');
      const current = add ? (findCartQuantity.get(sessionId, variantId)?.quantity ?? 0) : 0;
      const quantity = current + value;
      if (quantity > variant.stock || quantity > 20) throw new ShopError(409, 'There isn’t enough stock for that quantity.');
      setItem.run(sessionId, variantId, quantity);
      return cart(sessionId);
    });
  }

  const orderByKey = db.prepare(`
    SELECT id, created_at AS createdAt, total_paise AS totalPaise FROM orders
    WHERE session_id = ? AND checkout_key = ?
  `);
  const insertOrder = db.prepare('INSERT INTO orders (id, session_id, checkout_key, created_at, total_paise) VALUES (?, ?, ?, ?, ?)');
  const insertOrderItem = db.prepare(`
    INSERT INTO order_items (order_id, variant_id, product_name, color, size, unit_price_paise, quantity)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const getOrderItems = db.prepare(`
    SELECT variant_id AS variantId, product_name AS name, color, size, unit_price_paise AS pricePaise, quantity
    FROM order_items WHERE order_id = ? ORDER BY variant_id
  `);
  const takeStock = db.prepare('UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ?');
  const clearCart = db.prepare('DELETE FROM cart_items WHERE session_id = ?');

  function checkout(sessionId, key) {
    return transaction(() => {
      const existing = orderByKey.get(sessionId, key);
      if (existing) return { ...existing, items: getOrderItems.all(existing.id) };
      const { items, totalPaise } = cart(sessionId);
      if (!items.length) throw new ShopError(409, 'Your bag is empty.');
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      insertOrder.run(id, sessionId, key, createdAt, totalPaise);
      for (const item of items) {
        const { changes } = takeStock.run(item.quantity, item.variantId, item.quantity);
        if (!changes) throw new ShopError(409, `${item.name} has less stock now. Update your bag and try again.`);
        insertOrderItem.run(id, item.variantId, item.name, item.color, item.size, item.pricePaise, item.quantity);
      }
      clearCart.run(sessionId);
      return { id, createdAt, totalPaise, items: getOrderItems.all(id) };
    });
  }

  return {
    search,
    product: (slug) => {
      const product = findProduct.get(slug);
      return product ? withVariants(product) : null;
    },
    cart,
    changeCart,
    checkout,
    close: () => db.close()
  };
}

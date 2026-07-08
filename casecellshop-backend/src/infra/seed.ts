import { config } from "../config";
import { db, transaction } from "./db";

const MODELS = [
  "iPhone 15",
  "iPhone 15 Pro",
  "iPhone 14",
  "Galaxy S24",
  "Galaxy A55",
  "Moto G84",
  "Xiaomi 13",
  "Pixel 8",
];

const STYLES = [
  "Transparente",
  "Silicone",
  "Antichoque",
  "Couro",
  "MagSafe",
  "Fibra de Carbono",
  "Fosca",
  "Carteira",
  "Glitter",
  "Prova d’água",
];

const COLORS = ["", " Preta", " Azul", " Verde", " Rosa", " Grafite", " Lilás"];

function generateProducts(count: number) {
  const combos = MODELS.length * STYLES.length * COLORS.length;

  return Array.from({ length: count }, (_, i) => {
    const model = MODELS[i % MODELS.length];
    const style = STYLES[Math.floor(i / MODELS.length) % STYLES.length];
    const color =
      COLORS[Math.floor(i / (MODELS.length * STYLES.length)) % COLORS.length];
    const gen = Math.floor(i / combos);

    return {
      id: `prod_${String(i + 1).padStart(4, "0")}`,
      name: `Capinha ${model} - ${style}${color}${
        gen > 0 ? ` v${gen + 1}` : ""
      }`,
      priceCents: 2990 + ((i * 137) % 120) * 50,
      stock: (i * 13) % 23,
    };
  });
}

export function seed(): void {
  const target = config.seedCount;

  const { c } = db.prepare("SELECT COUNT(*) AS c FROM products").get() as {
    c: number;
  };

  if (c === target) return;

  db.exec("DELETE FROM products");

  const insert = db.prepare(`
    INSERT INTO products
      (id, name, price_cents, stock, image_url)
    VALUES (?, ?, ?, ?, NULL)
  `);

  transaction(() => {
    for (const product of generateProducts(target)) {
      insert.run(product.id, product.name, product.priceCents, product.stock);
    }
  });
}

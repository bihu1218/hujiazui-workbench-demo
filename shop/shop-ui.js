'use strict';

const deliveryNames = { local: '同城配送', express: '快递' };
const products = [
  {
    id: 'eggs-daily', name: '鲜土鸡蛋', category: '土鸡蛋', modes: ['local'],
    skus: [
      { id: 'eggs-5', label: '5 斤 · 粉壳绿壳混装', priceFen: 4500 },
      { id: 'eggs-10', label: '10 斤 · 粉壳绿壳混装', priceFen: 9000 },
    ],
  },
  {
    id: 'eggs-gift', name: '散养土鸡蛋礼盒', category: '土鸡蛋', modes: ['local'],
    skus: [{ id: 'eggs-60', label: '60 枚礼盒', priceFen: 5000 }],
  },
  {
    id: 'chicken-local', name: '林间散养土鸡', category: '土鸡', modes: ['local'],
    skus: [
      { id: 'chicken-1', label: '1 只 · 每只净重约 2 斤', priceFen: 6500 },
      { id: 'chicken-2', label: '2 只 · 每只净重约 2 斤', priceFen: 12500 },
    ],
  },
  {
    id: 'chicken-dried', name: '风干土鸡', category: '土鸡', modes: ['local', 'express'],
    skus: [
      { id: 'dried-1', label: '1 袋 · 每袋净重 500–700 克', priceFen: 6500 },
      { id: 'dried-2', label: '2 袋 · 每袋净重 500–700 克', priceFen: 12000 },
    ],
  },
  {
    id: 'turtle', name: '鲜活甲鱼', category: '鲜活水产', modes: ['local'],
    skus: [{ id: 'turtle-1', label: '1 份 · 规格由客服核对', priceFen: 14000 }],
  },
];

const catalog = document.getElementById('catalog');
const checkout = document.getElementById('checkout-form');
const cart = document.getElementById('cart');
const cartLines = document.getElementById('cart-lines');
const delivery = document.getElementById('delivery-mode');
const submit = document.getElementById('submit-order');
const receipt = document.getElementById('order-receipt');
const quantities = [];
let receiptCount = 0;

function make(tag, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}

function money(fen) {
  return '¥' + (fen / 100).toFixed(2);
}

function renderCatalog() {
  for (const product of products) {
    const card = make('article', '', 'product');
    card.id = 'product-' + product.id;
    const image = make('img');
    image.src = './assets/product-' + product.id + '.webp';
    image.alt = product.name + '示意图';
    const title = make('h3', product.name);
    title.tabIndex = -1;
    card.append(
      image,
      make('p', product.category, 'eyebrow'),
      title,
      make('p', product.modes.map(mode => deliveryNames[mode]).join(' · '), 'muted'),
    );

    for (const sku of product.skus) {
      const label = make('label', sku.label + ' · ' + money(sku.priceFen), 'sku');
      const input = make('input');
      input.id = 'qty-' + sku.id;
      input.type = 'number';
      input.inputMode = 'numeric';
      input.min = '0';
      input.max = '20';
      input.step = '1';
      input.value = '0';
      input.setAttribute('form', checkout.id);
      input.setAttribute('aria-label', product.name + '，' + sku.label + '，数量');
      label.append(input);
      card.append(label);
      quantities.push({ product, sku, input });
    }

    catalog.append(card);
  }
}

function lineDescription({ product, sku, quantity }) {
  return product.name + '（' + sku.label + '）× ' + quantity + ' · ' + money(sku.priceFen * quantity);
}

function syncCart() {
  const valid = quantities.every(({ input }) => input.validity.valid);
  const selected = quantities
    .map(row => ({ ...row, quantity: Number(row.input.value) }))
    .filter(({ input, quantity }) => input.validity.valid && quantity > 0);
  const count = selected.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = selected.reduce((sum, line) => sum + line.sku.priceFen * line.quantity, 0);
  for (const option of delivery.options) {
    option.disabled = selected.some(({ product }) => !product.modes.includes(option.value));
  }
  if (delivery.selectedOptions[0].disabled) {
    delivery.value = [...delivery.options].find(option => !option.disabled).value;
  }
  delivery.disabled = count === 0;
  submit.disabled = !valid || count === 0;
  cart.textContent = count
    ? count + ' 件 · 商品小计 ' + money(subtotal)
    : '请先选择商品规格和数量。';
  if (!valid) {
    cart.textContent = '请输入 0–20 之间的整数作为各规格数量。';
  }
  cartLines.replaceChildren(...selected.map(line => make('li', lineDescription(line))));
  cartLines.hidden = count === 0;
  return { valid, selected, subtotal };
}

renderCatalog();
syncCart();
catalog.addEventListener('input', syncCart);

checkout.addEventListener('submit', event => {
  event.preventDefault();
  const { valid, selected, subtotal } = syncCart();
  if (!valid || selected.length === 0) return;

  receiptCount += 1;
  const code = 'HJZ-DEMO-' + String(receiptCount).padStart(3, '0');
  const summary = make('ul', '', 'order-lines');
  summary.append(...selected.map(line => make('li', lineDescription(line))));
  receipt.replaceChildren(
    make('h3', '演示回执'),
    make('p', code + ' · 模拟提交成功'),
    summary,
    make('p', '商品小计 ' + money(subtotal) + ' · ' + deliveryNames[delivery.value]),
  );
  receipt.hidden = false;
});

const productId = new URLSearchParams(location.search).get('product');
const featured = products.find(product => product.id === productId);
if (featured) {
  const card = document.getElementById('product-' + featured.id);
  card.classList.add('featured');
  if (!location.hash) {
    card.querySelector('h3').focus({ preventScroll: true });
    card.scrollIntoView({ block: 'start' });
  }
}

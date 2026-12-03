export const categories = {
  tees: 'T-shirts',
  shirts: 'Shirts',
  kurtas: 'Kurtas',
  jeans: 'Jeans',
  sneakers: 'Sneakers',
  hoodies: 'Hoodies',
  jackets: 'Jackets',
  bags: 'Bags'
};

export const audiences = { men: 'Men', women: 'Women', unisex: 'Unisex' };
export const materials = { cotton: 'Cotton', denim: 'Denim', canvas: 'Canvas', mesh: 'Mesh' };
export const fits = { relaxed: 'Relaxed', oversized: 'Oversized', straight: 'Straight' };

export const productTraits = {
  'sage-tee': { material: 'cotton', fit: 'oversized' },
  'midnight-runner': { material: 'mesh' },
  'indigo-kurta': { material: 'cotton', fit: 'straight' },
  'stone-jeans': { material: 'denim', fit: 'straight' },
  'sand-overshirt': { material: 'cotton', fit: 'relaxed' },
  'ivory-tee': { material: 'cotton' },
  'olive-kurta': { material: 'cotton', fit: 'relaxed' },
  'black-studio-tee': { fit: 'relaxed' },
  'rose-button-shirt': { fit: 'relaxed' },
  'black-denim': { material: 'denim' },
  'indigo-straight-jeans': { material: 'denim', fit: 'straight' },
  'black-hoodie': { fit: 'relaxed' },
  'patchwork-denim-jacket': { material: 'denim' },
  'canvas-tote': { material: 'canvas' }
};

export const colors = {
  green: { name: 'Green', hex: '#788d65' },
  black: { name: 'Black', hex: '#242527' },
  blue: { name: 'Blue', hex: '#4e7396' },
  beige: { name: 'Beige', hex: '#c7b498' },
  white: { name: 'White', hex: '#f1ede4' },
  grey: { name: 'Grey', hex: '#909296' },
  pink: { name: 'Pink', hex: '#cf8494' }
};

const apparel = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const footwear = ['UK 5', 'UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11', 'UK 12'];
const denim = ['28', '30', '32', '34', '36', '38'];
export const sizes = [...apparel, ...denim, ...footwear, 'One size'];

const pexels = (path, author, license = 'Pexels License') => ({
  url: `https://www.pexels.com/photo/${path}/`,
  author,
  license
});

export const products = [
  {
    slug: 'sage-tee', name: 'The Everyday Oversized Tee', category: 'tees', price: 799, audience: 'unisex',
    color: 'green', variants: { green: apparel, white: ['XS', 'S', 'M'], black: ['S', 'M', 'L', 'XL'] },
    description: 'A relaxed, heavyweight cotton tee with a dropped shoulder and a ribbed crew neckline.'
  },
  {
    slug: 'midnight-runner', name: 'Midnight Runner', category: 'sneakers', price: 1899, audience: 'unisex',
    color: 'black', variants: { black: footwear.slice(1), grey: ['UK 6', 'UK 7', 'UK 9'] },
    description: 'Breathable mesh and a cushioned sole keep this everyday runner light on your feet.'
  },
  {
    slug: 'indigo-kurta', name: 'Indigo Cotton Kurta', category: 'kurtas', price: 1299, audience: 'women',
    color: 'blue', variants: { blue: apparel.slice(0, 5), white: ['S', 'M', 'L'] },
    description: 'A straight-cut cotton kurta with a band collar, button placket, and a softly textured weave.'
  },
  {
    slug: 'stone-jeans', name: 'Stonewash Straight Jeans', category: 'jeans', price: 1699, audience: 'unisex',
    color: 'blue', variants: { blue: denim, black: ['30', '32', '34', '36'] },
    description: 'Easy straight-leg denim in a light stonewash, with five pockets and a comfortable mid-rise.'
  },
  {
    slug: 'sand-overshirt', name: 'The Weekender Overshirt', category: 'shirts', price: 1499, audience: 'men',
    color: 'beige', variants: { beige: apparel.slice(1), black: ['S', 'M', 'L'] },
    description: 'A roomy cotton layer with a soft textured finish and an oversized chest pocket.'
  },
  {
    slug: 'ivory-tee', name: 'Ivory Studio Tee', category: 'tees', price: 899, audience: 'women',
    color: 'white', variants: { white: apparel, grey: ['S', 'M', 'L', 'XL'] },
    description: 'A clean crewneck with a generous fit and structured cotton that holds its shape.'
  },
  {
    slug: 'olive-kurta', name: 'Olive Everyday Kurta', category: 'kurtas', price: 1399, audience: 'men',
    color: 'green', variants: { green: apparel.slice(1), beige: ['M', 'L', 'XL'] },
    description: 'Breathable cotton, a simple band collar, and a relaxed shape for everyday wear.'
  },
  {
    slug: 'court-sneaker', name: 'Baseline Court Sneaker', category: 'sneakers', price: 2199, audience: 'unisex',
    color: 'white', variants: { white: footwear.slice(0, 7) },
    description: 'An off-white court sneaker with forest-green details and a versatile low profile.'
  },
  {
    slug: 'white-cotton-tee', name: 'White Rack Tee', category: 'tees', price: 699, audience: 'unisex',
    color: 'white', variants: { white: apparel },
    description: 'A plain white crewneck with short sleeves and a clean, easy-to-layer silhouette.',
    source: pexels('white-t-shirt-hanging-on-a-rack-11671964', 'Marina Podrez')
  },
  {
    slug: 'black-studio-tee', name: 'Black Studio Tee', category: 'tees', price: 749, audience: 'unisex',
    color: 'black', variants: { black: apparel },
    description: 'A plain black crewneck tee with short sleeves and a relaxed everyday fit.',
    source: pexels('a-black-shirt-hanging-on-the-wall-8532638', 'Hanna Pad')
  },
  {
    slug: 'blue-poplin-shirt', name: 'Sky Blue Button-Up', category: 'shirts', price: 1199, audience: 'men',
    color: 'blue', variants: { blue: apparel.slice(1) },
    description: 'A light blue collared shirt with a full button front, easy to wear on its own or layered.',
    source: pexels('blue-button-up-shirt-hanging-on-white-metal-bar-9558723', 'MART PRODUCTION')
  },
  {
    slug: 'rose-button-shirt', name: 'Rose Relaxed Tee', category: 'tees', price: 999, audience: 'unisex',
    color: 'pink', variants: { pink: apparel.slice(0, 5) },
    description: 'A muted rose crewneck with a roomy shape, wide short sleeves, and a simple finish.',
    source: pexels('pink-long-sleeve-shirt-hanging-on-white-metal-bar-9558761', 'MART PRODUCTION')
  },
  {
    slug: 'black-denim', name: 'Black Fold Denim', category: 'jeans', price: 1599, audience: 'men',
    color: 'black', variants: { black: denim },
    description: 'Dark denim with visible seam detail and a simple finish that pairs easily with tees and shirts.',
    source: pexels('black-denim-jeans-on-white-panel-65676', 'Pixabay', 'CC0')
  },
  {
    slug: 'indigo-straight-jeans', name: 'Indigo Straight Jeans', category: 'jeans', price: 1899, audience: 'men',
    color: 'blue', variants: { blue: denim },
    description: 'A classic blue pair of jeans with a straight leg and an easy everyday shape.',
    source: pexels('a-person-wearing-denim-jeans-with-it-s-hand-on-pocket-9775463', 'SHVETS production')
  },
  {
    slug: 'skyline-white-sneaker', name: 'White Low-Top Sneakers', category: 'sneakers', price: 1999, audience: 'unisex',
    color: 'white', variants: { white: footwear },
    description: 'An understated pair of white lace-up trainers for everyday outfits.',
    source: pexels('white-shoes-on-white-background-7193626', 'Kaboompics')
  },
  {
    slug: 'heather-pullover', name: 'Heather Grey Pullover', category: 'hoodies', price: 1399, audience: 'unisex',
    color: 'grey', variants: { grey: apparel },
    description: 'A heather grey pullover hoodie with a roomy hood and contrasting white drawcords.',
    source: pexels('crop-woman-wearing-casual-hoodie-6995863', 'Alena Shekhovtcova')
  },
  {
    slug: 'black-hoodie', name: 'Black Everyday Hoodie', category: 'hoodies', price: 1599, audience: 'unisex',
    color: 'black', variants: { black: apparel.slice(1) },
    description: 'A plain black pullover hoodie with an easy, relaxed shape.',
    source: pexels('woman-in-black-hoodie-sweater-posing-8346215', 'Ron Lach')
  },
  {
    slug: 'patchwork-denim-jacket', name: 'Blue Patchwork Denim Jacket', category: 'jackets', price: 2499, audience: 'unisex',
    color: 'blue', variants: { blue: apparel.slice(1, 5) },
    description: 'A blue patchwork jacket with contrast denim panels, metal buttons, and visible stitching.',
    source: pexels('close-up-photo-of-a-denim-jacket-6765179', 'cottonbro studio')
  },
  {
    slug: 'rose-kurta', name: 'Rose Printed Kurta', category: 'kurtas', price: 1499, audience: 'women',
    color: 'pink', variants: { pink: apparel.slice(0, 5) },
    description: 'A rose-toned kurta with a repeating print, designed to pair with simple trousers.',
    source: pexels('south-asian-woman-in-pink-kurta-on-mumbai-street-35445207', 'Kunal Yadav photography')
  },
  {
    slug: 'canvas-tote', name: 'Market Canvas Tote', category: 'bags', price: 899, audience: 'unisex',
    color: 'white', variants: { white: ['One size'], beige: ['One size'] },
    description: 'A simple canvas tote with long handles and room for daily essentials.',
    source: pexels('marketing-fashion-man-person-6786896', 'Artem Podrez')
  }
];

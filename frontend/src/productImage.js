import catalogImages from './catalogImages.json'

// Keep uploaded photos, including those saved in a returning shopper's cart.
export function productImage({ name, imageUrl }) {
  if (imageUrl && !/^https?:\/\/placehold\.co\//i.test(imageUrl)) return imageUrl
  const title = name?.trim().toLowerCase()
  const match = Object.keys(catalogImages).find(key => key.toLowerCase() === title)
  return catalogImages[match] || '/about.webp'
}

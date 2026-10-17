export const SUPER_STICKERS = [
  { id: "thumbs-up", name: "Thumbs up", emoji: "👍", priceRupees: 10, animated: false },
  { id: "heart", name: "Heart", emoji: "❤️", priceRupees: 12, animated: false },
  { id: "laugh", name: "Laughing", emoji: "😂", priceRupees: 10, animated: false },
  { id: "fire", name: "Fire", emoji: "🔥", priceRupees: 12, animated: false },
  { id: "star", name: "Star", emoji: "⭐", priceRupees: 10, animated: false },
  { id: "clap", name: "Clapping", emoji: "👏", priceRupees: 10, animated: false },
  { id: "hundred", name: "One hundred", emoji: "💯", priceRupees: 12, animated: false },
  { id: "pray", name: "Thank you", emoji: "🙏", priceRupees: 15, animated: false },
  { id: "party", name: "Party", emoji: "🎉", priceRupees: 20, animated: true },
  { id: "love-eyes", name: "Love eyes", emoji: "😍", priceRupees: 25, animated: true },
  { id: "star-eyes", name: "Star eyes", emoji: "🤩", priceRupees: 30, animated: true },
  { id: "cool", name: "Cool", emoji: "😎", priceRupees: 30, animated: true },
  { id: "heart-hands", name: "Heart hands", emoji: "🫶", priceRupees: 25, animated: true },
  { id: "rocket", name: "Rocket", emoji: "🚀", priceRupees: 40, animated: true },
  { id: "crown", name: "Crown", emoji: "👑", priceRupees: 50, animated: true },
  { id: "diamond", name: "Diamond", emoji: "💎", priceRupees: 40, animated: true },
];

export function findSuperSticker(id) {
  return SUPER_STICKERS.find((sticker) => sticker.id === id) || null;
}

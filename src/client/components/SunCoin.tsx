export function SunCoin({ size = 18 }: { size?: number }) {
  return <img className="sun-coin" src="assets/sun-coin.webp" alt="" width={size} height={size} draggable={false} />;
}

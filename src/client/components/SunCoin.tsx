import { coinArt } from "../cardArt";

export function SunCoin({ size = 18 }: { size?: number }) {
  return <img className="sun-coin" src={coinArt} alt="" width={size} height={size} draggable={false} />;
}

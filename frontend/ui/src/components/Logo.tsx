import ciaSeal from "../assets/cia-seal.png";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <img
      className="w-logo__mark"
      src={ciaSeal}
      width={size}
      height={size}
      alt="CIA emblem used as an educational reference"
      draggable={false}
    />
  );
}

export function Logo({ size = 36, sub }: { size?: number; sub?: string }) {
  return (
    <span className="w-logo">
      <LogoMark size={size} />
      <span className="w-logo__copy">
        <span className="w-logo__word" style={{ fontSize: Math.round(size * 0.58) }}>WATCHER</span>
        {sub && <span className="w-logo__sub">{sub}</span>}
      </span>
    </span>
  );
}

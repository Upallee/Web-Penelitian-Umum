export function BrandMark({ size = 36, radius = 11 }: { size?: number; iconSize?: number; radius?: number }) {
  return (
    <div
      className="brand-mark"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        padding: Math.max(3, Math.round(size * 0.1)),
      }}
    >
      <img
        src="/logo.png"
        alt="Logo AgroNote"
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </div>
  );
}

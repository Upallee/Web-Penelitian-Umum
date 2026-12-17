export function BrandMark({ size = 36, iconSize = 20, radius = 11 }: { size?: number; iconSize?: number; radius?: number }) {
  return (
    <div className="brand-mark" style={{ width: size, height: size, borderRadius: radius }}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="#FFF" strokeOpacity="0.32" strokeWidth="1.5" />
        <path d="M12 2.5V21.5M2.5 12H21.5" stroke="#FFF" strokeOpacity="0.18" strokeWidth="1" />
        <path d="M12 18.5V11" stroke="#F3F4EE" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 12.8C12 9.4 14.8 7 18.2 7C18.2 10.6 15.6 12.8 12 12.8Z" fill="#34D399" />
        <path d="M12 14.5C12 11.4 9.5 9.2 6.5 9.2C6.5 12.2 8.8 14.5 12 14.5Z" fill="#E6B65C" />
      </svg>
    </div>
  );
}

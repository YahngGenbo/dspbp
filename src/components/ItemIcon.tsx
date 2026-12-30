import iconRects from '../data/icons.json';
import { itemsById } from '../lib/engine';

type Rect = [number, number, number, number, number, number];
const RECTS = iconRects as unknown as Record<string, Rect>;
const SPRITE_URL = `${import.meta.env.BASE_URL}assets/dsp-icons.webp`;

interface Props {
  itemId: number;
  size?: number;
  className?: string;
  /** Tile adds a padded glass tile; false renders the bare glyph. */
  tile?: boolean;
  title?: string;
}

/** Game item glyph cut from the local 14×14 sprite sheet. */
export function ItemIcon({ itemId, size = 40, className = '', tile = true, title }: Props) {
  const item = itemsById[itemId];
  const icon = item?.icon ?? '';
  const rect = RECTS[icon];
  const scale = size / 80;
  const glyph = rect ? (
    <span
      className="item-icon-glyph"
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${SPRITE_URL})`,
        backgroundPosition: `${-rect[0] * scale}px ${-rect[1] * scale}px`,
        backgroundSize: `${rect[4] * scale}px ${rect[5] * scale}px`,
      }}
    />
  ) : (
    <span className="item-icon-fallback" style={{ fontSize: Math.max(12, size * 0.42) }}>
      {(item?.name ?? '?').replace(/^增产剂\s*/, '').slice(0, 1)}
    </span>
  );
  const radius = tile ? Math.max(7, Math.min(14, size * 0.26)) : 0;
  return (
    <span
      className={`item-icon ${tile ? 'item-icon--tile' : 'item-icon--bare'} ${className}`}
      style={{ width: size, height: size, borderRadius: radius }}
      title={title ?? item?.name}
      aria-label={item?.name}
      role="img"
    >
      {glyph}
    </span>
  );
}

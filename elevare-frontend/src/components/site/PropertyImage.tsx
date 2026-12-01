/* a listing's database photo filling its box, or a neutral placeholder when it has none.
   While the photo downloads, the box shows a soft background with a small spinner and the photo fades in when it's
   ready (never the alt text). A photo that fails is tried once more, then the placeholder is shown instead. */
import {useState} from 'react';
import mark from '@/assets/elevare-mark.png';
import {listingPhoto} from '@/concierge/photos';
import type {Listing} from '@/concierge/data';
import {cx} from '@/lib/format';

const BOX_BG = 'bg-[linear-gradient(135deg,var(--color-surface-2),var(--color-surface))]';

function Placeholder({alt, className}: {alt: string; className?: string}) {
  return (
    <span
      role="img"
      aria-label={alt ? `${alt} (no photo yet)` : 'No photo yet'}
      className={cx('grid place-items-center content-center gap-[8px] text-faint text-[12px]', BOX_BG, className)}
    >
      <img src={mark} alt="" className="w-[38px] opacity-40" />
      Photo coming soon
    </span>
  );
}

export const Spinner = ({className}: {className?: string}) => (
  <span
    aria-hidden="true"
    className={cx(
      'block w-[26px] h-[26px] rounded-full border-[2.5px] border-[rgba(255,255,255,.14)] border-t-pink animate-spin',
      className
    )}
  />
);

export default function PropertyImage({
  listing,
  alt = '',
  eager,
  className
}: {
  listing: Pick<Listing, 'photo'>;
  alt?: string;
  eager?: boolean;
  className?: string;
}) {
  const ph = listingPhoto(listing);
  const [state, setState] = useState<'loading' | 'loaded' | 'retry' | 'failed'>('loading');

  /* a new photo (e.g. the gallery moved on) starts loading again */
  const src = ph?.src;
  const [shown, setShown] = useState(src);
  if (shown !== src) {
    setShown(src);
    setState('loading');
  }
  if (!ph || state === 'failed') return <Placeholder alt={alt} className={className} />;

  /* the box keeps its size from the classes it was given; without a height or aspect ratio the photo sets it */
  const sized = /\baspect-|\bh-/.test(className ?? '');
  const loaded = state === 'loaded';
  return (
    <span className={cx('relative block overflow-hidden', BOX_BG, className)} aria-busy={!loaded || undefined}>
      <img
        key={state === 'retry' ? 'retry' : 'first'}
        src={state === 'retry' ? `${ph.src}${ph.src.includes('?') ? '&' : '?'}retry=1` : ph.src}
        width={ph.w}
        height={ph.h}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding="async"
        onLoad={() => setState('loaded')}
        onError={() => setState(s => (s === 'retry' ? 'failed' : 'retry'))}
        className={cx(
          'object-cover w-full transition-opacity duration-500',
          sized ? 'absolute inset-0 h-full' : 'block h-auto',
          /* hidden until ready: the browser would otherwise show the alt text over a half-loaded or failed photo */
          loaded ? 'opacity-100' : 'opacity-0 [color:transparent]'
        )}
      />
      {!loaded && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      )}
    </span>
  );
}

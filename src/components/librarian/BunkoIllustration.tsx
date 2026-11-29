import React, { useId } from 'react';

export type BunkoPoseVariant =
  | 'peeking'
  | 'sitting-books'
  | 'curious-butterfly'
  | 'avatar'
  | 'vase-branches'
  | 'resting'
  | 'searching';

interface BunkoIllustrationProps {
  variant?: BunkoPoseVariant;
  className?: string;
}

/**
 * Custom lightweight Japanese woodblock / watercolor inline SVG illustrations for Bunko.
 * Strictly consumes centralized CSS theme tokens (`--bunko-*`, `--surface`, `--primary`, `--border`)
 * so artwork adapts harmoniously across all 19 light and dark theme presets.
 */
export const BunkoIllustration: React.FC<BunkoIllustrationProps> = ({
  variant = 'peeking',
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  if (variant === 'avatar') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`av_bg_${uid}`} cx="45%" cy="38%" r="65%">
            <stop offset="0%" stopColor="var(--bunko-cream)" />
            <stop offset="100%" stopColor="var(--bunko-hill)" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill={`url(#av_bg_${uid})`} stroke="var(--border)" strokeWidth="1.5" />
        {/* Scarf collar */}
        <path
          d="M17 53 C21 43, 43 43, 47 53 C42 58, 22 58, 17 53 Z"
          fill="var(--bunko-scarf)"
        />
        <path
          d="M28 48 L36 48 L39 57 L27 57 Z"
          fill="var(--bunko-scarf-shade)"
          opacity="0.8"
        />
        {/* Fox ears */}
        <path d="M17 29 L15 12 L27 20 Z" fill="var(--bunko-fur)" />
        <path d="M18.5 26 L17.3 15.5 L24.5 20.5 Z" fill="var(--bunko-cream)" opacity="0.72" />
        <path d="M47 29 L49 12 L37 20 Z" fill="var(--bunko-fur)" />
        <path d="M45.5 26 L46.7 15.5 L39.5 20.5 Z" fill="var(--bunko-cream)" opacity="0.72" />
        {/* Fox head */}
        <ellipse cx="32" cy="32" rx="16.5" ry="14" fill="var(--bunko-fur)" />
        {/* Cream cheeks */}
        <path
          d="M15.8 33 C17.5 41, 24.5 45.5, 32 45.5 C39.5 45.5, 46.5 41, 48.2 33 C43 32, 37.5 34.5, 32 39 C26.5 34.5, 21 32, 15.8 33 Z"
          fill="var(--bunko-cream)"
        />
        {/* Happy curved eyes */}
        <path d="M23 30.5 Q25.5 28 28 30.5" stroke="var(--bunko-ink)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M36 30.5 Q38.5 28 41 30.5" stroke="var(--bunko-ink)" strokeWidth="1.8" strokeLinecap="round" />
        {/* Nose & subtle smile */}
        <ellipse cx="32" cy="37.2" rx="2.3" ry="1.6" fill="var(--bunko-ink)" />
        <path d="M29.6 40.2 Q32 42.2 34.4 40.2" stroke="var(--bunko-ink)" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'vase-branches') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Soft distant hill wash */}
        <path d="M12 126 Q65 92 118 112 T174 118 L174 134 L12 134 Z" fill="var(--bunko-hill)" opacity="0.45" />
        {/* Branch stems */}
        <path d="M128 84 C118 62, 102 44, 72 24" stroke="var(--bunko-branch)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M132 82 C136 58, 148 40, 166 22" stroke="var(--bunko-branch)" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M108 52 C92 48, 76 52, 58 46" stroke="var(--bunko-branch)" strokeWidth="1.6" strokeLinecap="round" />
        {/* Blossoms */}
        {[
          [72, 24, 5],
          [86, 33, 4.2],
          [60, 45, 4.5],
          [94, 48, 3.6],
          [148, 42, 4.8],
          [162, 25, 4.2],
          [136, 56, 3.8],
          [44, 34, 3.4],
          [116, 26, 3.6],
        ].map(([cx, cy, r], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill="var(--bunko-blossom)"
            opacity={i % 2 === 0 ? '0.88' : '0.68'}
          />
        ))}
        {/* Stacked books */}
        <rect x="64" y="109" width="52" height="12" rx="2.5" fill="var(--bunko-scarf)" />
        <rect x="68" y="98" width="46" height="11" rx="2.5" fill="var(--bunko-fur-deep)" opacity="0.72" />
        <rect x="72" y="101" width="38" height="3" rx="1.5" fill="var(--bunko-cream)" opacity="0.65" />
        {/* Ceramic vase */}
        <path
          d="M119 86 C119 82, 143 82, 143 86 L147 104 C148 115, 141 122, 131 122 C121 122, 114 115, 115 104 Z"
          fill="var(--bunko-cream)"
          stroke="var(--border)"
          strokeWidth="1.5"
        />
        <ellipse cx="131" cy="85.5" rx="11.5" ry="2.6" fill="var(--bunko-hill)" />
      </svg>
    );
  }

  if (variant === 'curious-butterfly') {
    return (
      <svg
        viewBox="0 0 220 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`cb_fur_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--bunko-fur)" />
            <stop offset="100%" stopColor="var(--bunko-fur-deep)" />
          </linearGradient>
        </defs>
        {/* Distant mist hills */}
        <path d="M10 154 Q70 112 130 138 T212 132 L212 164 L10 164 Z" fill="var(--bunko-hill)" opacity="0.45" />
        {/* Blossom branch on right */}
        <path d="M210 118 C192 108, 178 106, 162 98" stroke="var(--bunko-branch)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="168" cy="96" r="4.5" fill="var(--bunko-blossom)" opacity="0.82" />
        <circle cx="184" cy="104" r="3.8" fill="var(--bunko-blossom)" opacity="0.7" />
        <circle cx="195" cy="94" r="3.5" fill="var(--bunko-blossom)" opacity="0.6" />
        {/* Butterfly */}
        <g transform="translate(136, 36)">
          <path d="M0 10 C-10 0, -14 12, -3 15 C-11 19, -5 27, 1 18" fill="var(--bunko-blossom)" opacity="0.85" />
          <path d="M3 10 C12 2, 16 13, 5 16 C12 20, 6 27, 2 18" fill="var(--bunko-fur)" opacity="0.82" />
          <line x1="1.5" y1="9" x2="1.5" y2="20" stroke="var(--bunko-ink)" strokeWidth="1.3" strokeLinecap="round" />
        </g>
        {/* Rock / book perch */}
        <path d="M48 156 C52 140, 128 138, 146 156 Z" fill="var(--bunko-hill)" stroke="var(--border)" strokeWidth="1.2" />
        {/* Bushy Tail */}
        <path
          d="M72 143 C44 142, 34 114, 52 102 C62 96, 74 112, 76 132 Z"
          fill={`url(#cb_fur_${uid})`}
        />
        <path d="M45 113 C45 103, 55 98, 61 105 C56 112, 50 115, 45 113 Z" fill="var(--bunko-cream)" />
        {/* Body */}
        <path d="M74 146 C72 114, 86 92, 102 92 C116 92, 122 118, 118 146 Z" fill={`url(#cb_fur_${uid})`} />
        <path d="M92 146 C92 122, 98 104, 108 104 C115 104, 117 126, 114 146 Z" fill="var(--bunko-cream)" />
        {/* Flowing Sage Scarf */}
        <path d="M84 96 C96 102, 114 98, 118 90 C112 85, 92 86, 84 96 Z" fill="var(--bunko-scarf)" />
        <path d="M86 95 C68 102, 56 114, 48 122 C58 124, 74 114, 90 100 Z" fill="var(--bunko-scarf-shade)" opacity="0.92" />
        {/* Head tilted slightly up */}
        <path d="M87 65 L85 45 L99 56 Z" fill="var(--bunko-fur)" />
        <path d="M111 58 L119 42 L123 62 Z" fill="var(--bunko-fur)" />
        <path d="M113 57 L118 46 L121 59 Z" fill="var(--bunko-cream)" opacity="0.7" />
        <ellipse cx="105" cy="72" rx="20" ry="16" transform="rotate(-10 105 72)" fill="var(--bunko-fur)" />
        <path
          d="M88 79 C95 88, 115 86, 125 74 C119 72, 111 75, 104 79 C98 76, 92 76, 88 79 Z"
          fill="var(--bunko-cream)"
        />
        {/* Eye & nose */}
        <path d="M104 66 Q108 63 111 66" stroke="var(--bunko-ink)" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="124" cy="70" r="2.2" fill="var(--bunko-ink)" />
      </svg>
    );
  }

  if (variant === 'sitting-books') {
    return (
      <svg
        viewBox="0 0 220 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path d="M16 154 Q80 120 144 136 T208 144 L208 164 L16 164 Z" fill="var(--bunko-hill)" opacity="0.4" />
        {/* Stacked books base */}
        <rect x="64" y="140" width="92" height="16" rx="3.5" fill="var(--bunko-scarf-shade)" />
        <rect x="70" y="144" width="80" height="4" rx="2" fill="var(--bunko-cream)" opacity="0.55" />
        <rect x="70" y="124" width="82" height="16" rx="3.5" fill="var(--bunko-fur-deep)" opacity="0.78" />
        <rect x="76" y="128" width="70" height="4" rx="2" fill="var(--bunko-cream)" opacity="0.65" />
        {/* Tail */}
        <path d="M84 122 C54 122, 46 94, 62 84 C72 78, 82 95, 86 116 Z" fill="var(--bunko-fur)" />
        <path d="M55 96 C54 86, 63 82, 68 88 C64 95, 59 98, 55 96 Z" fill="var(--bunko-cream)" />
        {/* Fox body */}
        <path d="M84 124 C84 96, 96 76, 112 76 C126 76, 134 98, 130 124 Z" fill="var(--bunko-fur)" />
        <path d="M104 124 C104 102, 110 86, 119 86 C126 86, 128 106, 125 124 Z" fill="var(--bunko-cream)" />
        {/* Scarf */}
        <path d="M94 80 C105 86, 124 83, 128 74 C121 70, 102 70, 94 80 Z" fill="var(--bunko-scarf)" />
        <path d="M96 79 C79 84, 70 95, 65 103 C74 104, 86 96, 99 84 Z" fill="var(--bunko-scarf-shade)" />
        {/* Ears & Head */}
        <path d="M96 52 L94 33 L107 43 Z" fill="var(--bunko-fur)" />
        <path d="M122 44 L132 30 L135 50 Z" fill="var(--bunko-fur)" />
        <ellipse cx="114" cy="58" rx="19" ry="15" fill="var(--bunko-fur)" />
        <path
          d="M97 62 C102 72, 124 73, 133 61 C126 59, 119 61, 114 66 C109 61, 102 59, 97 62 Z"
          fill="var(--bunko-cream)"
        />
        <path d="M107 53 Q110 50 113 53" stroke="var(--bunko-ink)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M121 53 Q124 50 127 53" stroke="var(--bunko-ink)" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="129" cy="60" r="2.2" fill="var(--bunko-ink)" />
      </svg>
    );
  }

  if (variant === 'resting') {
    return (
      <svg
        viewBox="0 0 200 130"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Open book */}
        <path d="M40 96 C62 88, 86 90, 100 98 C114 90, 138 88, 160 96 L154 114 C135 108, 114 108, 100 116 C86 108, 65 108, 46 114 Z" fill="var(--bunko-cream)" stroke="var(--border)" strokeWidth="1.5" />
        <line x1="100" y1="98" x2="100" y2="116" stroke="var(--border)" strokeWidth="1.4" />
        {/* Curled sleeping fox */}
        <ellipse cx="104" cy="78" rx="34" ry="20" fill="var(--bunko-fur)" />
        <path d="M72 82 C60 72, 68 56, 84 62 C78 70, 78 78, 72 82 Z" fill="var(--bunko-cream)" />
        <path d="M84 62 L81 48 L93 56 Z" fill="var(--bunko-fur)" />
        <path d="M110 58 L119 46 L122 60 Z" fill="var(--bunko-fur)" />
        <circle cx="104" cy="70" r="14" fill="var(--bunko-fur)" />
        <path d="M92 73 C98 81, 114 81, 118 72 C112 71, 107 73, 104 76 C100 73, 96 71, 92 73 Z" fill="var(--bunko-cream)" />
        <path d="M97 68 Q100 70 103 68" stroke="var(--bunko-ink)" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M107 68 Q110 70 113 68" stroke="var(--bunko-ink)" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="105" cy="75" r="2" fill="var(--bunko-ink)" />
      </svg>
    );
  }

  if (variant === 'searching') {
    return (
      <svg
        viewBox="0 0 180 130"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path d="M16 112 Q82 88 164 108 L164 122 L16 122 Z" fill="var(--bunko-hill)" opacity="0.45" />
        <path d="M68 46 L65 26 L80 37 Z" fill="var(--bunko-fur)" />
        <path d="M112 46 L115 26 L100 37 Z" fill="var(--bunko-fur)" />
        <ellipse cx="90" cy="56" rx="22" ry="17" fill="var(--bunko-fur)" />
        <path d="M70 59 C76 70, 104 70, 110 59 C103 57, 96 60, 90 64 C84 60, 77 57, 70 59 Z" fill="var(--bunko-cream)" />
        <circle cx="82" cy="53" r="2" fill="var(--bunko-ink)" />
        <circle cx="98" cy="53" r="2" fill="var(--bunko-ink)" />
        <ellipse cx="90" cy="61" rx="2.3" ry="1.6" fill="var(--bunko-ink)" />
        {/* Open book held up */}
        <path d="M46 78 C64 72, 78 75, 90 82 C102 75, 116 72, 134 78 L130 104 C114 98, 102 100, 90 107 C78 100, 66 98, 50 104 Z" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.6" />
        <line x1="90" y1="82" x2="90" y2="107" stroke="var(--border)" strokeWidth="1.5" />
        {/* Magnifier */}
        <circle cx="126" cy="70" r="12" fill="var(--bunko-cream)" fillOpacity="0.6" stroke="var(--bunko-scarf-shade)" strokeWidth="2.4" />
        <line x1="135" y1="79" x2="146" y2="90" stroke="var(--bunko-branch)" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    );
  }

  // Default: 'peeking' (Screen 2 hero)
  return (
    <svg
      viewBox="0 0 320 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`pk_fur_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--bunko-fur)" />
          <stop offset="100%" stopColor="var(--bunko-fur-deep)" />
        </linearGradient>
      </defs>

      {/* Soft misty watercolor hills */}
      <path d="M14 114 Q74 72 135 98 T265 92 T312 106 L312 126 L14 126 Z" fill="var(--bunko-hill)" opacity="0.45" />
      <path d="M180 116 Q226 84 282 102 L310 112 L310 126 L180 126 Z" fill="var(--bunko-hill)" opacity="0.35" />

      {/* Blossom branch on left */}
      <path d="M18 102 C46 84, 72 78, 96 68" stroke="var(--bunko-branch)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M54 83 C62 72, 74 64, 86 58" stroke="var(--bunko-branch)" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="94" cy="67" r="5" fill="var(--bunko-blossom)" opacity="0.88" />
      <circle cx="81" cy="59" r="4.3" fill="var(--bunko-blossom)" opacity="0.74" />
      <circle cx="64" cy="70" r="4.8" fill="var(--bunko-blossom)" opacity="0.85" />
      <circle cx="48" cy="84" r="3.8" fill="var(--bunko-blossom)" opacity="0.68" />
      <circle cx="105" cy="77" r="3" fill="var(--bunko-blossom)" opacity="0.58" />

      {/* Peeking Fox Ears */}
      <path d="M126 62 L120 28 L146 46 Z" fill={`url(#pk_fur_${uid})`} />
      <path d="M128 57 L124 34 L142 46 Z" fill="var(--bunko-cream)" opacity="0.75" />
      <path d="M194 62 L200 28 L174 46 Z" fill={`url(#pk_fur_${uid})`} />
      <path d="M192 57 L196 34 L178 46 Z" fill="var(--bunko-cream)" opacity="0.75" />

      {/* Fox Head */}
      <ellipse cx="160" cy="74" rx="36" ry="28" fill={`url(#pk_fur_${uid})`} />
      {/* Cream cheeks & muzzle */}
      <path
        d="M125 76 C130 94, 145 102, 160 102 C175 102, 190 94, 195 76 C183 74, 171 79, 160 88 C149 79, 137 74, 125 76 Z"
        fill="var(--bunko-cream)"
      />
      {/* Warm closed smiling eyes */}
      <path d="M140 69 Q145 64 150 69" stroke="var(--bunko-ink)" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M170 69 Q175 64 180 69" stroke="var(--bunko-ink)" strokeWidth="2.3" strokeLinecap="round" />
      {/* Nose & gentle smile */}
      <ellipse cx="160" cy="83" rx="3.8" ry="2.6" fill="var(--bunko-ink)" />
      <path d="M155.5 88.5 Q160 92 164.5 88.5" stroke="var(--bunko-ink)" strokeWidth="1.6" strokeLinecap="round" />

      {/* Paper ledge */}
      <path
        d="M6 124 Q160 102 314 124 L314 140 L6 140 Z"
        fill="var(--surface)"
        stroke="var(--border)"
        strokeWidth="1.4"
      />

      {/* Little paws resting over the paper ledge */}
      <ellipse cx="131" cy="112" rx="10" ry="7.5" fill="var(--bunko-fur)" stroke="var(--bunko-fur-deep)" strokeWidth="1" />
      <ellipse cx="189" cy="112" rx="10" ry="7.5" fill="var(--bunko-fur)" stroke="var(--bunko-fur-deep)" strokeWidth="1" />
    </svg>
  );
};

import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { resolveDisplayUrl } from '../utils/apiClient';
import type { ArtworkVariant, Pin } from '../types';

const loadedSrcCache = new Set<string>();

interface ArtworkCardProps {
  pin: Pin;
  priority?: boolean;
  fill?: boolean;
  className?: string;
}

export const STUDIO_ARTWORK_PRESETS: { variant: ArtworkVariant; label: string; aspectRatio: number }[] = [
  { variant: 'bauhaus_arch', label: 'Bauhaus Study', aspectRatio: 0.72 },
  { variant: 'swiss_poster', label: 'Swiss Grid', aspectRatio: 0.7 },
  { variant: 'ceramic_vessels', label: 'Ceramic Trio', aspectRatio: 0.82 },
  { variant: 'japanese_wave', label: 'Indigo Wave', aspectRatio: 0.76 },
  { variant: 'desert_dunes', label: 'Desert Dunes', aspectRatio: 1.15 },
  { variant: 'mediterranean_arch', label: 'Plaster Arch', aspectRatio: 0.68 },
  { variant: 'linen_editorial', label: 'Editorial Note', aspectRatio: 0.72 },
  { variant: 'botanical_leaf', label: 'Botanical Ink', aspectRatio: 0.78 },
];

export function ArtworkVisual({
  variant,
  title,
}: {
  variant: ArtworkVariant;
  title?: string;
}) {
  switch (variant) {
    case 'bauhaus_arch':
      return (
        <svg viewBox="0 0 360 500" className="w-full h-full block" role="img" aria-label={title || 'Bauhaus exhibition print'}>
          <rect width="360" height="500" fill="#F2ECE2" />
          <rect x="28" y="28" width="304" height="444" fill="none" stroke="#1F1D1A" strokeWidth="1" strokeOpacity="0.16" />
          <path d="M56 380 L56 170 A124 124 0 0 1 304 170 L304 380 Z" fill="#C94A32" />
          <circle cx="180" cy="196" r="68" fill="#E6B24C" />
          <path d="M180 196 L304 196 L304 380 L180 380 Z" fill="#1E3548" />
          <rect x="56" y="288" width="124" height="92" fill="#1A1918" />
          <circle cx="118" cy="334" r="24" fill="#F2ECE2" />
          <line x1="56" y1="414" x2="304" y2="414" stroke="#1A1918" strokeWidth="1.5" />
          <text x="56" y="438" fill="#1A1918" fontFamily="DM Sans, sans-serif" fontSize="13" fontWeight="700" letterSpacing="2">
            FORM &amp; BALANCE
          </text>
          <text x="304" y="438" textAnchor="end" fill="#5E574D" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="500">
            NO. 14 / 1923
          </text>
          <text x="56" y="456" fill="#6E665B" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="1.2">
            DESSAU ARCHIVAL LITHOGRAPH
          </text>
        </svg>
      );

    case 'botanical_leaf':
      return (
        <svg viewBox="0 0 360 462" className="w-full h-full block" role="img" aria-label={title || 'Botanical line study'}>
          <rect width="360" height="462" fill="#EFECE6" />
          <rect x="24" y="24" width="312" height="414" fill="#FAF8F4" />
          <path
            d="M182 390 C176 310, 178 210, 186 92"
            fill="none"
            stroke="#242923"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path d="M182 325 C128 310, 96 270, 108 242 C140 245, 168 278, 182 325 Z" fill="#415242" fillOpacity="0.9" />
          <path d="M182 280 C235 262, 268 220, 254 190 C220 194, 195 232, 182 280 Z" fill="#5F725C" fillOpacity="0.82" />
          <path d="M184 224 C135 205, 110 165, 124 138 C154 146, 174 178, 184 224 Z" fill="#2D3B2E" fillOpacity="0.88" />
          <path d="M185 168 C228 152, 248 118, 236 96 C210 102, 194 130, 185 168 Z" fill="#7C8E75" fillOpacity="0.85" />
          <path d="M186 112 C164 96, 158 76, 168 62 C186 68, 192 90, 186 112 Z" fill="#242923" />
          <path d="M182 340 L122 258 M182 292 L242 206 M184 236 L136 156 M185 176 L228 108" stroke="#FAF8F4" strokeWidth="1" strokeOpacity="0.5" />
          <text x="180" y="420" textAnchor="middle" fill="#3B3D38" fontFamily="Playfair Display, Georgia, serif" fontSize="13" fontStyle="italic">
            Olea europaea — Study III
          </text>
        </svg>
      );

    case 'swiss_poster':
      return (
        <svg viewBox="0 0 360 514" className="w-full h-full block" role="img" aria-label={title || 'Swiss typographic poster'}>
          <rect width="360" height="514" fill="#F7F7F5" />
          <rect x="0" y="0" width="360" height="310" fill="#141414" />
          <circle cx="242" cy="184" r="96" fill="#E60023" />
          <rect x="34" y="34" width="120" height="120" fill="#F7F7F5" />
          <line x1="34" y1="358" x2="326" y2="358" stroke="#141414" strokeWidth="2" />
          <text x="34" y="410" fill="#141414" fontFamily="DM Sans, sans-serif" fontSize="54" fontWeight="700" letterSpacing="-3">
            2026
          </text>
          <text x="34" y="446" fill="#141414" fontFamily="DM Sans, sans-serif" fontSize="18" fontWeight="600" letterSpacing="-0.5">
            Kunsthalle Zurich
          </text>
          <text x="34" y="472" fill="#5F5F5F" fontFamily="DM Sans, sans-serif" fontSize="12">
            Typography &amp; Modular Space
          </text>
          <text x="326" y="472" textAnchor="end" fill="#5F5F5F" fontFamily="DM Sans, sans-serif" fontSize="12">
            12.04 — 28.08
          </text>
        </svg>
      );

    case 'ceramic_vessels':
      return (
        <svg viewBox="0 0 360 440" className="w-full h-full block" role="img" aria-label={title || 'Stoneware ceramic vessels'}>
          <rect width="360" height="440" fill="#EAE4DB" />
          <rect x="0" y="328" width="360" height="112" fill="#DFD7CB" />
          <line x1="0" y1="328" x2="360" y2="328" stroke="#C7BEB0" strokeWidth="1" />
          {/* Tall dark vessel */}
          <ellipse cx="114" cy="336" rx="44" ry="8" fill="#1F1C18" fillOpacity="0.14" />
          <path d="M96 154 L132 154 L148 238 C154 276, 150 328, 134 334 L94 334 C78 328, 74 276, 80 238 Z" fill="#322F2C" />
          <ellipse cx="114" cy="154" rx="18" ry="4" fill="#4A4540" />
          {/* Center terracotta amphora */}
          <ellipse cx="204" cy="340" rx="52" ry="9" fill="#1F1C18" fillOpacity="0.16" />
          <path d="M188 188 L220 188 L242 252 C254 288, 240 338, 224 340 L184 340 C168 338, 154 288, 166 252 Z" fill="#B56E52" />
          <path d="M186 202 C158 206, 156 244, 174 252" fill="none" stroke="#B56E52" strokeWidth="7" strokeLinecap="round" />
          <path d="M222 202 C250 206, 252 244, 234 252" fill="none" stroke="#B56E52" strokeWidth="7" strokeLinecap="round" />
          <ellipse cx="204" cy="188" rx="16" ry="3.5" fill="#9A5940" />
          {/* Small bone clay bowl */}
          <ellipse cx="282" cy="336" rx="34" ry="6" fill="#1F1C18" fillOpacity="0.12" />
          <path d="M248 286 L316 286 C312 318, 298 334, 282 334 C266 334, 252 318, 248 286 Z" fill="#F5F1EA" />
          <ellipse cx="282" cy="286" rx="34" ry="6" fill="#E3DBD0" />
          <text x="32" y="52" fill="#5D554B" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="600" letterSpacing="1.8">
            MATTE GLAZE STUDY
          </text>
          <text x="32" y="72" fill="#81786C" fontFamily="Playfair Display, Georgia, serif" fontSize="19" fontStyle="italic">
            Basalt, Terracotta &amp; Bone
          </text>
        </svg>
      );

    case 'japanese_wave':
      return (
        <svg viewBox="0 0 360 474" className="w-full h-full block" role="img" aria-label={title || 'Indigo wave woodblock print'}>
          <rect width="360" height="474" fill="#F3EFE6" />
          <circle cx="180" cy="166" r="68" fill="#C93B2B" />
          <path d="M0 248 Q90 218 180 248 T360 248 L360 474 L0 474 Z" fill="#2A4866" />
          <path d="M0 296 Q90 256 180 296 T360 296 L360 474 L0 474 Z" fill="#1F3650" />
          <path d="M0 348 Q90 308 180 348 T360 348 L360 474 L0 474 Z" fill="#15263A" />
          <path d="M0 404 Q90 374 180 404 T360 404 L360 474 L0 474 Z" fill="#0F1B2B" />
          <path d="M24 252 Q90 230 154 248" fill="none" stroke="#F3EFE6" strokeWidth="1.2" strokeOpacity="0.45" />
          <path d="M180 304 Q256 276 336 298" fill="none" stroke="#F3EFE6" strokeWidth="1.2" strokeOpacity="0.35" />
          <path d="M40 356 Q116 328 190 352" fill="none" stroke="#F3EFE6" strokeWidth="1" strokeOpacity="0.3" />
          <text x="28" y="44" fill="#1F3650" fontFamily="DM Sans, sans-serif" fontSize="10" fontWeight="600" letterSpacing="2">
            KYOTO WOODBLOCK EDITION
          </text>
        </svg>
      );

    case 'color_palette_earth':
      return (
        <svg viewBox="0 0 360 400" className="w-full h-full block" role="img" aria-label={title || 'Earth interior color palette'}>
          <rect width="360" height="400" fill="#FAF8F5" />
          <rect x="24" y="24" width="312" height="92" rx="10" fill="#EFEAE1" />
          <rect x="24" y="128" width="150" height="106" rx="10" fill="#C7B299" />
          <rect x="186" y="128" width="150" height="106" rx="10" fill="#8C6D53" />
          <rect x="24" y="246" width="96" height="82" rx="10" fill="#636B58" />
          <rect x="132" y="246" width="96" height="82" rx="10" fill="#B86B4B" />
          <rect x="240" y="246" width="96" height="82" rx="10" fill="#322F2C" />
          <text x="24" y="362" fill="#1A1918" fontFamily="DM Sans, sans-serif" fontSize="14" fontWeight="700">
            Limewash &amp; Stone Specification
          </text>
          <text x="24" y="381" fill="#6E665C" fontFamily="DM Sans, sans-serif" fontSize="11">
            #EFEAE1 · #C7B299 · #8C6D53 · #636B58 · #B86B4B
          </text>
        </svg>
      );

    case 'spiral_stair_plan':
      return (
        <svg viewBox="0 0 360 424" className="w-full h-full block" role="img" aria-label={title || 'Spiral staircase architectural plan'}>
          <rect width="360" height="424" fill="#182230" />
          <g stroke="#DCE7F3" strokeOpacity="0.12" strokeWidth="1">
            <line x1="0" y1="60" x2="360" y2="60" />
            <line x1="0" y1="120" x2="360" y2="120" />
            <line x1="0" y1="180" x2="360" y2="180" />
            <line x1="0" y1="240" x2="360" y2="240" />
            <line x1="0" y1="300" x2="360" y2="300" />
            <line x1="60" y1="0" x2="60" y2="424" />
            <line x1="120" y1="0" x2="120" y2="424" />
            <line x1="180" y1="0" x2="180" y2="424" />
            <line x1="240" y1="0" x2="240" y2="424" />
            <line x1="300" y1="0" x2="300" y2="424" />
          </g>
          <circle cx="180" cy="200" r="126" fill="none" stroke="#E8EFF7" strokeWidth="2" />
          <circle cx="180" cy="200" r="112" fill="none" stroke="#E8EFF7" strokeWidth="0.9" strokeOpacity="0.6" />
          <circle cx="180" cy="200" r="36" fill="none" stroke="#E8EFF7" strokeWidth="1.8" />
          {Array.from({ length: 18 }).map((_, i) => {
            const angle = (i * 20 * Math.PI) / 180;
            const x1 = 180 + Math.cos(angle) * 36;
            const y1 = 200 + Math.sin(angle) * 36;
            const x2 = 180 + Math.cos(angle) * 126;
            const y2 = 200 + Math.sin(angle) * 126;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#E8EFF7"
                strokeWidth="1"
                strokeOpacity={0.28 + (i / 18) * 0.62}
              />
            );
          })}
          <path d="M180 74 A126 126 0 0 1 306 200" fill="none" stroke="#E9B872" strokeWidth="2.4" />
          <text x="28" y="378" fill="#E8EFF7" fontFamily="DM Sans, sans-serif" fontSize="13" fontWeight="600" letterSpacing="1.2">
            HELICAL STAIR — PLAN 1:50
          </text>
          <text x="28" y="396" fill="#9CB1C9" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="1">
            R 2100 MM · 18 RISERS · CAST CONCRETE
          </text>
        </svg>
      );

    case 'camera_blueprint':
      return (
        <svg viewBox="0 0 400 320" className="w-full h-full block" role="img" aria-label={title || '35mm rangefinder schematic'}>
          <rect width="400" height="320" fill="#F2F3F4" />
          <rect x="24" y="24" width="352" height="272" fill="none" stroke="#22252A" strokeWidth="1" strokeOpacity="0.18" />
          <line x1="40" y1="160" x2="360" y2="160" stroke="#E60023" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.7" />
          {/* Optical lens elements */}
          <path d="M110 88 Q144 160 110 232 L128 232 Q160 160 128 88 Z" fill="#C4D4E0" stroke="#1E242B" strokeWidth="1.5" />
          <path d="M158 104 Q138 160 158 216 L176 216 Q158 160 176 104 Z" fill="#DAE6EF" stroke="#1E242B" strokeWidth="1.5" />
          <rect x="200" y="96" width="8" height="128" fill="#1E242B" />
          <rect x="200" y="136" width="8" height="48" fill="#F2F3F4" />
          <path d="M236 106 Q256 160 236 214 L254 214 Q276 160 254 106 Z" fill="#C4D4E0" stroke="#1E242B" strokeWidth="1.5" />
          <path d="M284 92 Q256 160 284 228 L302 228 Q276 160 302 92 Z" fill="#DAE6EF" stroke="#1E242B" strokeWidth="1.5" />
          <line x1="344" y1="84" x2="344" y2="236" stroke="#1E242B" strokeWidth="2.5" />
          <text x="40" y="52" fill="#1E242B" fontFamily="DM Sans, sans-serif" fontSize="12" fontWeight="700" letterSpacing="1.4">
            35MM F/1.4 DOUBLE-GAUSS
          </text>
          <text x="360" y="52" textAnchor="end" fill="#636A73" fontFamily="DM Sans, sans-serif" fontSize="11">
            SEC. A-A
          </text>
          <text x="40" y="274" fill="#636A73" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="0.8">
            6 ELEMENTS · 4 GROUPS · BRASS HELICOID
          </text>
        </svg>
      );

    case 'espresso_guide':
      return (
        <svg viewBox="0 0 360 486" className="w-full h-full block" role="img" aria-label={title || 'Pour-over coffee ratio guide'}>
          <rect width="360" height="486" fill="#F6F1E9" />
          <text x="180" y="56" textAnchor="middle" fill="#2A201A" fontFamily="Playfair Display, Georgia, serif" fontSize="24" fontWeight="600">
            Morning Pour-Over
          </text>
          <text x="180" y="78" textAnchor="middle" fill="#7D6B5D" fontFamily="DM Sans, sans-serif" fontSize="11" letterSpacing="2">
            RATIO 1 : 16 · 93 DEGREES C
          </text>
          {/* Minimalist dripper silhouette */}
          <path d="M120 130 L240 130 L198 222 L162 222 Z" fill="#FFFFFF" stroke="#2A201A" strokeWidth="2" />
          <rect x="148" y="222" width="64" height="6" rx="2" fill="#2A201A" />
          <path d="M138 228 L222 228 L236 330 C238 344 226 354 212 354 L148 354 C134 354 122 344 124 330 Z" fill="#FFFFFF" fillOpacity="0.6" stroke="#2A201A" strokeWidth="2" />
          <path d="M132 292 L228 292 L234 330 C236 342 225 352 212 352 L148 352 C135 352 124 342 126 330 Z" fill="#5D3A24" />
          <line x1="48" y1="392" x2="312" y2="392" stroke="#D5C8BA" strokeWidth="1" />
          <text x="64" y="422" fill="#2A201A" fontFamily="DM Sans, sans-serif" fontSize="18" fontWeight="700">20g</text>
          <text x="64" y="440" fill="#7D6B5D" fontFamily="DM Sans, sans-serif" fontSize="11">Medium-fine</text>
          <text x="180" y="422" textAnchor="middle" fill="#2A201A" fontFamily="DM Sans, sans-serif" fontSize="18" fontWeight="700">320ml</text>
          <text x="180" y="440" textAnchor="middle" fill="#7D6B5D" fontFamily="DM Sans, sans-serif" fontSize="11">Filtered water</text>
          <text x="296" y="422" textAnchor="end" fill="#2A201A" fontFamily="DM Sans, sans-serif" fontSize="18" fontWeight="700">2:45</text>
          <text x="296" y="440" textAnchor="end" fill="#7D6B5D" fontFamily="DM Sans, sans-serif" fontSize="11">Total brew</text>
        </svg>
      );

    case 'desert_dunes':
      return (
        <svg viewBox="0 0 400 348" className="w-full h-full block" role="img" aria-label={title || 'Sahara dusk dunes'}>
          <rect width="400" height="348" fill="#EBD0B3" />
          <circle cx="292" cy="96" r="42" fill="#FDF3E3" />
          <path d="M0 184 Q112 132 232 178 T400 162 L400 348 L0 348 Z" fill="#D5956B" />
          <path d="M0 226 Q142 182 260 228 T400 206 L400 348 L0 348 Z" fill="#BC6F47" />
          <path d="M0 278 Q128 242 284 282 T400 264 L400 348 L0 348 Z" fill="#8C492B" />
          <path d="M0 320 Q160 292 400 318 L400 348 L0 348 Z" fill="#592C19" />
        </svg>
      );

    case 'coastal_cliff':
      return (
        <svg viewBox="0 0 360 514" className="w-full h-full block" role="img" aria-label={title || 'Amalfi coastal cliff poster'}>
          <rect width="360" height="514" fill="#F4EDE2" />
          <rect x="24" y="24" width="312" height="378" fill="#DCE9F2" />
          <circle cx="268" cy="108" r="34" fill="#F0B95A" />
          <path d="M24 276 L92 170 L172 222 L236 286 L236 402 L24 402 Z" fill="#C97B5E" />
          <path d="M24 318 L112 240 L186 292 L246 402 L24 402 Z" fill="#B26247" />
          <rect x="92" y="218" width="22" height="18" fill="#FBF8F3" />
          <rect x="118" y="232" width="24" height="20" fill="#FBF8F3" />
          <rect x="148" y="246" width="18" height="16" fill="#FBF8F3" />
          <rect x="24" y="330" width="312" height="72" fill="#2A638C" />
          <path d="M40 356 Q120 346 200 356 T320 354" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.55" />
          <text x="24" y="446" fill="#1A2C3B" fontFamily="Playfair Display, Georgia, serif" fontSize="28" fontWeight="700">
            Costiera Amalfitana
          </text>
          <text x="24" y="472" fill="#5F6D78" fontFamily="DM Sans, sans-serif" fontSize="11" letterSpacing="2">
            CAMPANIA · SUMMER EDITION
          </text>
        </svg>
      );

    case 'vinyl_sleeve':
      return (
        <svg viewBox="0 0 360 360" className="w-full h-full block" role="img" aria-label={title || 'Minimal vinyl sleeve'}>
          <rect width="360" height="360" fill="#171717" />
          <circle cx="180" cy="180" r="118" fill="none" stroke="#E5E5E5" strokeWidth="1" strokeOpacity="0.18" />
          <circle cx="180" cy="180" r="96" fill="none" stroke="#E5E5E5" strokeWidth="1" strokeOpacity="0.24" />
          <circle cx="180" cy="180" r="74" fill="none" stroke="#E5E5E5" strokeWidth="1" strokeOpacity="0.32" />
          <circle cx="180" cy="180" r="52" fill="#E60023" />
          <circle cx="180" cy="180" r="10" fill="#171717" />
          <text x="32" y="44" fill="#FFFFFF" fontFamily="DM Sans, sans-serif" fontSize="12" fontWeight="600" letterSpacing="2">
            LATE NIGHT QUARTET
          </text>
          <text x="328" y="330" textAnchor="end" fill="#A8A8A8" fontFamily="DM Sans, sans-serif" fontSize="11" letterSpacing="1.2">
            SIDE A · 33 RPM
          </text>
        </svg>
      );

    case 'chair_elevation':
      return (
        <svg viewBox="0 0 400 338" className="w-full h-full block" role="img" aria-label={title || 'Danish lounge chair elevation'}>
          <rect width="400" height="338" fill="#F5F3EE" />
          <text x="32" y="44" fill="#2A2927" fontFamily="DM Sans, sans-serif" fontSize="12" fontWeight="700" letterSpacing="1.5">
            MODEL 04 — LOUNGE CHAIR
          </text>
          {/* Side profile */}
          <line x1="68" y1="262" x2="216" y2="262" stroke="#C6C0B5" strokeWidth="1" />
          <path d="M98 106 L124 262 M186 154 L178 262" stroke="#362F28" strokeWidth="6" strokeLinecap="round" />
          <path d="M92 178 L194 188" stroke="#8A6542" strokeWidth="10" strokeLinecap="round" />
          <path d="M92 104 L112 182" stroke="#8A6542" strokeWidth="10" strokeLinecap="round" />
          <path d="M104 152 L194 154" stroke="#362F28" strokeWidth="5" strokeLinecap="round" />
          {/* Front profile */}
          <line x1="252" y1="262" x2="358" y2="262" stroke="#C6C0B5" strokeWidth="1" />
          <rect x="268" y="114" width="6" height="148" rx="3" fill="#362F28" />
          <rect x="336" y="114" width="6" height="148" rx="3" fill="#362F28" />
          <rect x="272" y="122" width="66" height="44" rx="4" fill="#8A6542" />
          <rect x="270" y="182" width="70" height="10" rx="4" fill="#8A6542" />
          <text x="32" y="302" fill="#706A61" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="1">
            STEAM-BENT OAK · SADDLE LEATHER · SCALE 1:10
          </text>
        </svg>
      );

    case 'linen_editorial':
      return (
        <svg viewBox="0 0 360 500" className="w-full h-full block" role="img" aria-label={title || 'Slow living editorial typography print'}>
          <rect width="360" height="500" fill="#F3EFE8" />
          <rect x="28" y="28" width="304" height="444" fill="none" stroke="#1E1C19" strokeWidth="0.8" strokeOpacity="0.22" />
          <text x="180" y="96" textAnchor="middle" fill="#6F675C" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="3">
            ISSUE TWELVE
          </text>
          <text x="180" y="206" textAnchor="middle" fill="#181614" fontFamily="Playfair Display, Georgia, serif" fontSize="32" fontStyle="italic">
            Favor clarity
          </text>
          <text x="180" y="248" textAnchor="middle" fill="#181614" fontFamily="Playfair Display, Georgia, serif" fontSize="32" fontStyle="italic">
            over volume.
          </text>
          <line x1="146" y1="288" x2="214" y2="288" stroke="#181614" strokeWidth="1.2" />
          <text x="180" y="328" textAnchor="middle" fill="#5D564D" fontFamily="DM Sans, sans-serif" fontSize="12">
            Good rooms, honest objects,
          </text>
          <text x="180" y="348" textAnchor="middle" fill="#5D564D" fontFamily="DM Sans, sans-serif" fontSize="12">
            and unhurried morning light.
          </text>
          <text x="180" y="438" textAnchor="middle" fill="#8A8175" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="2">
            NORDIC CALM PRESS
          </text>
        </svg>
      );

    case 'textile_weave':
      return (
        <svg viewBox="0 0 360 424" className="w-full h-full block" role="img" aria-label={title || 'Autumn fabric swatch card'}>
          <rect width="360" height="424" fill="#F8F6F2" />
          <rect x="28" y="28" width="144" height="156" rx="6" fill="#D5CABB" />
          <rect x="188" y="28" width="144" height="156" rx="6" fill="#A98562" />
          <rect x="28" y="200" width="144" height="156" rx="6" fill="#464B4F" />
          <rect x="188" y="200" width="144" height="156" rx="6" fill="#7D8078" />
          <text x="28" y="392" fill="#1E1C1A" fontFamily="DM Sans, sans-serif" fontSize="13" fontWeight="700">
            Autumn Wool &amp; Linen Archive
          </text>
          <text x="28" y="408" fill="#706B64" fontFamily="DM Sans, sans-serif" fontSize="11">
            Belgian Flax · Camel · Slate Twill · Sage
          </text>
        </svg>
      );

    case 'sourdough_notes':
      return (
        <svg viewBox="0 0 360 462" className="w-full h-full block" role="img" aria-label={title || 'Sourdough fermentation schedule'}>
          <rect width="360" height="462" fill="#F4EDE2" />
          <text x="36" y="64" fill="#2A211A" fontFamily="Playfair Display, Georgia, serif" fontSize="26" fontWeight="600">
            Country Loaf
          </text>
          <text x="36" y="88" fill="#7C6A5B" fontFamily="DM Sans, sans-serif" fontSize="11" letterSpacing="1.6">
            78% HYDRATION · 24 HOURS
          </text>
          <line x1="36" y1="112" x2="324" y2="112" stroke="#D1C3B2" strokeWidth="1" />
          {[
            ['08:00', 'Feed stiff levain (1:2:2)'],
            ['12:30', 'Mix flour & water, autolyse'],
            ['13:30', 'Add salt & levain, fold gently'],
            ['14:00', 'Four coil folds every 30 min'],
            ['17:30', 'Pre-shape & bench rest 25 min'],
            ['18:00', 'Cold proof overnight at 4C'],
            ['08:30', 'Bake at 250C in Dutch oven'],
          ].map(([time, label], idx) => (
            <g key={time}>
              <text x="36" y={154 + idx * 42} fill="#A34F31" fontFamily="DM Sans, sans-serif" fontSize="12" fontWeight="700">
                {time}
              </text>
              <text x="96" y={154 + idx * 42} fill="#2A211A" fontFamily="DM Sans, sans-serif" fontSize="13">
                {label}
              </text>
              <line x1="36" y1={168 + idx * 42} x2="324" y2={168 + idx * 42} stroke="#E3D7C8" strokeWidth="1" />
            </g>
          ))}
        </svg>
      );

    case 'mediterranean_arch':
      return (
        <svg viewBox="0 0 360 528" className="w-full h-full block" role="img" aria-label={title || 'Sunlit Mediterranean archway'}>
          <rect width="360" height="528" fill="#EBE3D5" />
          <path d="M74 528 L74 224 A106 106 0 0 1 286 224 L286 528 Z" fill="#2A5B8C" />
          <path d="M74 446 L286 382 L286 528 L74 528 Z" fill="#D48D6A" />
          <path d="M74 224 A106 106 0 0 1 180 118 L180 414 L74 446 Z" fill="#F2EAE0" fillOpacity="0.22" />
          <line x1="0" y1="528" x2="360" y2="528" stroke="#C7BAA5" strokeWidth="1" />
        </svg>
      );

    case 'nordic_lamp':
      return (
        <svg viewBox="0 0 360 450" className="w-full h-full block" role="img" aria-label={title || 'Nordic pleated paper lamp'}>
          <rect width="360" height="450" fill="#E6E4DF" />
          <ellipse cx="180" cy="364" rx="84" ry="10" fill="#1C1B19" fillOpacity="0.14" />
          {/* Shade */}
          <path d="M126 116 L234 116 L264 252 Q180 268 96 252 Z" fill="#FAF7F0" />
          <line x1="152" y1="116" x2="132" y2="258" stroke="#E4DDD0" strokeWidth="1.5" />
          <line x1="180" y1="116" x2="180" y2="262" stroke="#E4DDD0" strokeWidth="1.5" />
          <line x1="208" y1="116" x2="228" y2="258" stroke="#E4DDD0" strokeWidth="1.5" />
          {/* Glow */}
          <ellipse cx="180" cy="252" rx="82" ry="12" fill="#F3E6C9" fillOpacity="0.7" />
          {/* Base */}
          <rect x="171" y="258" width="18" height="90" fill="#2A2B2E" />
          <path d="M132 348 L228 348 L236 364 L124 364 Z" fill="#222326" />
          <text x="32" y="48" fill="#4D4B47" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="600" letterSpacing="1.8">
            DIFFUSED LIGHT STUDY
          </text>
        </svg>
      );

    case 'monochrome_grid':
    case 'botanical_sun':
    default:
      return (
        <svg viewBox="0 0 360 440" className="w-full h-full block" role="img" aria-label={title || 'Studio print composition'}>
          <rect width="360" height="440" fill="#F0ECE5" />
          <circle cx="180" cy="184" r="88" fill="#D27D56" />
          <rect x="92" y="232" width="176" height="128" fill="#26282A" />
          <circle cx="180" cy="296" r="28" fill="#F0ECE5" />
        </svg>
      );
  }
}

export function ArtworkCard({
  pin,
  priority = false,
  fill = false,
  className = '',
}: ArtworkCardProps) {
  const displayUrl = resolveDisplayUrl(pin.thumbnailUrl || pin.imageUrl);
  const [imgError, setImgError] = useState(false);
  const [loaded, setLoaded] = useState(
    () => priority || Boolean(displayUrl && loadedSrcCache.has(displayUrl))
  );

  const sizeStyle = fill ? undefined : { aspectRatio: String(pin.aspectRatio) };
  const sizeClass = fill ? 'h-full w-full' : 'w-full';

  if (displayUrl && !imgError) {
    return (
      <div
        className={`relative overflow-hidden bg-[#F1F1F1] ${sizeClass} ${className}`}
        style={sizeStyle}
      >
        {!loaded && (
          <div className="absolute inset-0 bg-[#EFEFEF] animate-pulse" aria-hidden="true" />
        )}
        <img
          src={displayUrl}
          alt={pin.title}
          loading={priority ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) {
              loadedSrcCache.add(displayUrl);
              if (!loaded) setLoaded(true);
            }
          }}
          onLoad={() => {
            loadedSrcCache.add(displayUrl);
            setLoaded(true);
          }}
          onError={() => setImgError(true)}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    );
  }

  if (pin.artworkVariant) {
    return (
      <div
        className={`relative overflow-hidden bg-[#F1F1F1] ${sizeClass} ${className}`}
        style={sizeStyle}
      >
        <ArtworkVisual variant={pin.artworkVariant} title={pin.title} />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#EFECE8] flex flex-col items-center justify-center p-6 text-center ${sizeClass} ${className}`}
      style={sizeStyle}
    >
      <ImageOff className="w-6 h-6 text-[#767676] mb-2" strokeWidth={1.6} />
      <p className="text-xs font-medium text-[#5F5F5F] line-clamp-2">{pin.title}</p>
    </div>
  );
}

import { memo } from "react";
import blueNote from "./note-blue.webp";
import redNote from "./note-red.webp";
import splitNote from "./note-split.webp";

function Sparks() {
  return (
    <g transform="translate(368 116)" fill="#d2f6ff">
      {Array.from({ length: 35 }, (_, i) => {
        const angle = (i % 2) * 180 - 82 + ((i * 127.23) % 53);
        const radius = 7 + ((i * 17) % 61);
        const length = 4 + ((i * 43) % 27);
        const width = 0.25 + (i % 5) * 0.11;
        return (
          <path
            key={i}
            transform={`rotate(${angle}) translate(${radius} ${(i % 15) - 7})`}
            d={`M0 0 Q0 -${width} 2 -${width} L${length} 0 L2 ${width} Q0 ${width} 0 0`}
            opacity={0.32 + (i % 6) / 10}
          />
        );
      })}
    </g>
  );
}

export const Artwork = memo(function Artwork() {
  return (
    <div className="art" aria-hidden>
      <svg preserveAspectRatio="none" viewBox="0 0 540 240">
        <defs>
          <linearGradient id="wave">
            <stop stopColor="#ff314b" stopOpacity="0" />
            <stop offset=".32" stopColor="#ff455c" />
            <stop offset=".58" stopColor="#d0edff" />
            <stop offset=".74" stopColor="#129dff" />
            <stop offset="1" stopColor="#6cdfff" />
          </linearGradient>
        </defs>
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={`M0 ${118 + i * 4} C160 ${-36 + i * 8} 275 ${350 - i * 6} 550 ${26 + i * 5}`}
            stroke="url(#wave)"
            fill="none"
            opacity={0.58 - i * 0.026}
            strokeWidth={i % 7 === 0 ? 1.6 : 0.8}
          />
        ))}
      </svg>
      <svg viewBox="0 0 540 240">
        <defs>
          <radialGradient id="mist">
            <stop stopColor="#e7fdff" stopOpacity=".92" />
            <stop offset=".13" stopColor="#9aeaff" stopOpacity=".47" />
            <stop offset=".48" stopColor="#129dff" stopOpacity=".09" />
            <stop offset="1" stopColor="#158aff" stopOpacity="0" />
          </radialGradient>
          <filter id="beamGlow" x="-80%" y="-30%" width="260%" height="160%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
          <path id="beam" d="M426 -12L307 252" />
        </defs>
        <image href={splitNote} x="219" y="12" width="324" height="216" />
        <image
          href={blueNote}
          x="-34"
          y="-34"
          width="68"
          height="68"
          transform="translate(79 155) rotate(-17)"
        />
        <image
          href={redNote}
          x="-58"
          y="-58"
          width="116"
          height="116"
          transform="translate(181 135) rotate(-12)"
        />
        <ellipse cx="368" cy="116" rx="43" ry="48" fill="url(#mist)" />
        <Sparks />
        <g stroke="#48dfff">
          <use href="#beam" strokeWidth="10" filter="url(#beamGlow)" />
          <use href="#beam" strokeWidth="5" />
          <use href="#beam" stroke="white" strokeWidth="2.7" />
        </g>
      </svg>
    </div>
  );
});

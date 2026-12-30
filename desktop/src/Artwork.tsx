import { memo } from "react";

function Beat({
  id,
  x,
  y,
  angle,
  scale,
  light,
  base,
  shade,
}: {
  id: string;
  x: number;
  y: number;
  angle: number;
  scale: number;
  light: string;
  base: string;
  shade: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
      <defs>
        <linearGradient id={id} x2="0.75" y2="1">
          <stop stopColor={light} />
          <stop offset=".44" stopColor={base} />
          <stop offset="1" stopColor={shade} />
        </linearGradient>
        <linearGradient id={id + "s"} x2="0" y2="1">
          <stop stopColor={base} />
          <stop offset=".94" stopColor={shade} />
        </linearGradient>
      </defs>
      <g stroke={light} strokeWidth="1.25" strokeLinejoin="round">
        <path
          d="M-50 -43 L-26 -63 Q-22 -66 -16 -66 H65 Q74 -66 74 -56 V21 Q74 29 69 34 L49 51 H-47Z"
          fill={`url(#${id}s)`}
        />
        <path
          d="M-49 -46 L-27 -63 Q-22 -66 -16 -66 H66 Q70 -66 72 -63 L49 -44Z"
          fill={light}
          opacity=".68"
        />
        <rect
          x="-52"
          y="-49"
          width="104"
          height="104"
          rx="13"
          fill={`url(#${id})`}
          strokeWidth="2"
        />
        <rect
          x="-47"
          y="-44"
          width="94"
          height="94"
          rx="10"
          fill="none"
          stroke="white"
          opacity=".34"
        />
      </g>
      <path
        d="M-31 -26 Q-33 -31 -27 -31 H27 Q33 -31 31 -26 L3 7 Q0 10 -3 7Z"
        fill="white"
        style={{ filter: "drop-shadow(0 0 7px white)" }}
      />
    </g>
  );
}

export const Artwork = memo(function Artwork() {
  return (
    <svg className="art" viewBox="0 0 540 240" aria-hidden>
      <defs>
        <linearGradient id="wave">
          <stop stopColor="#8547ff" stopOpacity="0" />
          <stop offset=".36" stopColor="#bb82ff" />
          <stop offset=".67" stopColor="#7b67ff" />
          <stop offset="1" stopColor="#53dfff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 25 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${130 + i * 3} C145 ${-94 + i * 8} 249 ${385 - i * 7} 550 ${20 + i * 3}`}
          stroke="url(#wave)"
          fill="none"
          opacity={0.65 - i * 0.018}
          strokeWidth={i % 8 === 0 ? 1.6 : 0.8}
        />
      ))}
      {Array.from({ length: 90 }, (_, i) => (
        <circle
          key={i}
          cx={58 + ((i * 103) % 485)}
          cy={(i * i * 31) % 237}
          r={(i % 4) * 0.44 + 0.35}
          opacity={0.3 + (i % 5) * 0.12}
          fill={i % 2 ? "#95ccff" : "#e6beff"}
        />
      ))}
      <Beat
        id="pink"
        x={162}
        y={146}
        scale={0.53}
        angle={-24}
        light="#ffb5eb"
        base="#f340a5"
        shade="#780950"
      />
      <Beat
        id="aqua"
        x={421}
        y={135}
        scale={0.74}
        angle={68}
        light="#acffff"
        base="#00bcef"
        shade="#003881"
      />
      <Beat
        id="violet"
        x={278}
        y={111}
        scale={1.08}
        angle={13}
        light="#e0baff"
        base="#914cff"
        shade="#350989"
      />
    </svg>
  );
});

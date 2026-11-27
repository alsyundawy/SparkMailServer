import React from "react";

interface TelemetryPoint {
  readonly label: string;
  readonly value: number;
}

interface TelemetryAreaChartProps {
  readonly points: ReadonlyArray<TelemetryPoint>;
  readonly strokeColor?: string;
}

export const TelemetryAreaChart: React.FC<TelemetryAreaChartProps> = ({
  points,
  strokeColor = "#2563EB",
}) => {
  const width = 420;
  const height = 110;
  const maxVal = Math.max(100, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? width / (points.length - 1) : width;
  const coords = points.map((p, idx) => {
    const x = Math.round(idx * stepX);
    const y = Math.round(height - 10 - (p.value / maxVal) * (height - 20));
    return `${x},${y}`;
  });
  const linePath =
    coords.length > 0 ? `M ${coords.join(" L ")}` : `M 0,${height - 10}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-28 w-full"
        role="img"
        aria-label="Live Telemetry Series"
      >
        <path d={areaPath} fill={strokeColor} fillOpacity={0.14} />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth={2} />
      </svg>
      <div className="mt-1 flex justify-between text-[11px] font-mono text-text-muted">
        <span>{points[0]?.label ?? "00:00"}</span>
        <span>{points[points.length - 1]?.label ?? "Now"}</span>
      </div>
    </div>
  );
};
